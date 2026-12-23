import { workspaceAllowed } from "./workspace-access.js";
const scopes = ["im:read", "im:history", "chat:write"];
const opaque = /^[0-9a-f]{64}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const workspaceId = /^T[A-Z0-9]{5,30}$/;
const userId = /^[UW][A-Z0-9]{5,30}$/;
const dmId = /^D[A-Z0-9]{5,30}$/;
const slackTs = /^\d{1,16}\.\d{1,12}$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,"0")).join("");
const b64 = value => btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const bytes = value => Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
const hash = async value => b64(await crypto.subtle.digest("SHA-256",encoder.encode(value)));
const clean = value => String(value || "").trim();
function routeError(code, status=400, extra={}) { return Object.assign(new Error(code),{code,status,extra}); }
export function slackConnection({env, transport=globalThis.fetch, now=Date.now}) {
  const origin = env("EAZN_SLACK_APP_ORIGIN");
  const base = env("SUPABASE_URL");
  const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
  const clientId = env("EAZN_SLACK_CLIENT_ID"), clientSecret = env("EAZN_SLACK_CLIENT_SECRET");
  const encryption = env("EAZN_SLACK_ENCRYPTION_KEY");
  const team = env("EAZN_SLACK_PILOT_TEAM_ID");
  const owners = (env("EAZN_SLACK_PILOT_USERS")||"").split(",").map(clean).filter(x=>uuid.test(x));
  const secondUser = env("EAZN_SLACK_SECOND_PILOT_USER"), secondTeam = env("EAZN_SLACK_SECOND_PILOT_TEAM_ID");
  const teamFor = owner => uuid.test(secondUser||"") && workspaceId.test(secondTeam||"") && owner===secondUser ? secondTeam :
    owners.includes(owner) ? team : null;
  const configured = env("EAZN_SLACK_ENABLED")==="true" && /^https:\/\/[a-z0-9.-]+$/.test(origin||"") && /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base||"") &&
    !!serviceKey && /^[0-9]+\.[0-9]+$/.test(clientId||"") && !!clientSecret &&
    /^[A-Za-z0-9_-]{43}$/.test(encryption||"") && workspaceId.test(team||"") && !!owners.length;
  const callback = base + "/functions/v1/slack-connection";
  const headers = {
    "Access-Control-Allow-Origin":origin||"https://eazn.com.ng",
    "Access-Control-Allow-Methods":"POST, OPTIONS",
    "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
    "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Vary":"Origin"
  };
  const json = (body,status=200) => new Response(JSON.stringify(body),{status,headers:{...headers,"Content-Type":"application/json"}});
  const page = (body,status=200) => new Response(body,{status,headers:{...headers,"Content-Type":"text/plain;charset=UTF-8","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"}});
  const request = (url,init) => transport(url,{...init,redirect:"error",signal:AbortSignal.timeout(8000)});
  const date = millis => new Date(millis).toISOString();
  let key;
  const cipher = () => key ||= crypto.subtle.importKey("raw", bytes(encryption),{name:"AES-GCM"},false,["encrypt","decrypt"]);
  const aad = row => encoder.encode([row.key,row.owner,row.session,row.kind,date(Date.parse(row.expires_at))].join("|"));
  async function seal(row, payload) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(row)},await cipher(),encoder.encode(JSON.stringify(payload)));
    return b64(iv)+"."+b64(encrypted);
  }
  async function unseal(row) {
    const [iv,data] = row.sealed.split(".");
    try { return JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(iv),additionalData:aad(row)},await cipher(),bytes(data)))); }
    catch { throw routeError("expired",401); }
  }
  async function table(query,method="GET",body) {
    const response = await request(base+"/rest/v1/eazn_slack_ephemeral?"+new URLSearchParams(query),{
      method, headers:{apikey:serviceKey,Authorization:"Bearer "+serviceKey,"Content-Type":"application/json",Prefer:"return=representation"},
      body:body ? JSON.stringify(body) : undefined
    });
    if(!response.ok)throw routeError("storage_unavailable",503);
    return await response.json();
  }
  async function claim(raw,kind,ctx=null,method="GET") {
    if(typeof raw!=="string"||!opaque.test(raw))throw routeError("invalid_ticket");
    const [row] = await table({key:"eq."+await hash(raw),kind:"eq."+kind,expires_at:"gt."+date(now()),
      ...(ctx?{owner:"eq."+ctx.owner,session:"eq."+ctx.session}:{})},method);
    return row || null;
  }
  async function issue(ctx,kind,millis,payload) {
    const value=random();
    const row={ ...ctx, key:await hash(value),kind,expires_at:date(now()+millis) };
    if(payload)row.sealed=await seal(row,payload);
    await table({},"POST",row);
    return value;
  }
  async function authenticate(req) {
    const raw = req.headers.get("Authorization")||"";
    if(!/^Bearer [A-Za-z0-9._-]{16,5000}$/.test(raw))throw routeError("sign_in_required",401);
    const verify=await request(base+"/auth/v1/user",{headers:{apikey:serviceKey,Authorization:raw}});
    if(!verify.ok)throw routeError("sign_in_required",401);
    const actual=await verify.json();
    if(!await workspaceAllowed(base,serviceKey,actual.id,transport))throw routeError("workspace_access_required",403);
    let claims;
    try{claims=JSON.parse(decoder.decode(bytes(raw.split(".")[1])))}catch{throw routeError("sign_in_required",401)}
    if(!uuid.test(actual.id||"")||claims.sub!==actual.id||!uuid.test(claims.session_id||"")||!teamFor(actual.id))
      throw routeError("pilot_not_enabled",403);
    return {owner:actual.id,session:claims.session_id};
  }
  async function slack(method,token,payload={},mode="query") {
    const url=new URL("https://slack.com/api/"+method);
    const headers=token?{Authorization:"Bearer "+token}:{};
    const init={method:mode==="query"?"GET":"POST",headers};
    if(mode==="query")url.search=new URLSearchParams(payload);
    if(mode==="json"){ headers["Content-Type"]="application/json";init.body=JSON.stringify(payload); }
    if(mode==="form"){headers["Content-Type"]="application/x-www-form-urlencoded";init.body=new URLSearchParams(payload);}
    const response=await request(url,init);
    if(response.status===429)throw routeError("rate_limited",429,{retryAfter:Math.min(300,Math.max(1,Number(response.headers.get("Retry-After"))||60))});
    if(!response.ok)throw routeError("slack_unavailable",502);
    const data=await response.json();
    if(data.ok!==true){
      const errors = {invalid_auth:[401,"reconnect"],token_revoked:[401,"reconnect"],token_expired:[401,"reconnect"],account_inactive:[401,"reconnect"],
        missing_scope:[403,"missing_slack_permission"],channel_not_found:[404,"dm_unavailable"],thread_not_found:[404,"thread_unavailable"],
        not_in_channel:[403,"dm_unavailable"],ekm_access_denied:[403,"workspace_restricted"],restricted_action:[403,"workspace_restricted"]};
      const [status,code]=errors[data.error]||[502,"slack_unavailable"];
      throw routeError(code,status);
    }
    return data;
  }
  async function verifyDm(grant, channel) {
    if(!dmId.test(channel||""))throw routeError("invalid_dm");
    const {channel:item}=await slack("conversations.info",grant.token,{channel});
    if(item?.is_im!==true||item.id!==channel||!userId.test(item.user||"")||item.is_ext_shared===true||item.is_user_deleted===true)
      throw routeError("dm_unavailable",404);
    return item;
  }
  async function oauth(req) {
    const url=new URL(req.url), state=url.searchParams.get("state"),code=url.searchParams.get("code");
    if(!configured||typeof state!=="string"||!opaque.test(state)||!code||code.length>512||url.searchParams.has("error"))
      return page("Slack connection was not completed. Return to EazN.",400);
    const pending=await claim(state,"state",null,"DELETE");
    if(!pending)return page("This Slack connection request has expired. Return to EazN.",400);
    const ctx={owner:pending.owner,session:pending.session};
    if(!await workspaceAllowed(base,serviceKey,ctx.owner,transport))return page("This EazN account is not approved for workspace access.",403);
    const expectedTeam=teamFor(ctx.owner);
    if(!expectedTeam)return page("This EazN account is not enabled for Slack.",403);
    const result=await slack("oauth.v2.access",null,{code,client_id:clientId,client_secret:clientSecret,redirect_uri:callback},"form");
    const user=result.authed_user,token=clean(user?.access_token),workspace=result.team;
    if(result.is_enterprise_install===true||workspace?.id!==expectedTeam||!userId.test(user?.id||"")||
      !/^xox(?:p|e\.xoxp)-[A-Za-z0-9-]{1,1000}$/.test(token)||
      !scopes.every(scope=>user.scope?.split(/[, ]+/).includes(scope)))return page("This app is limited to EazN’s designated Slack test workspace. Return to EazN.",403);
    const check=await slack("auth.test",token,{},"form");
    if(check.team_id!==expectedTeam||check.user_id!==user.id)return page("Slack identity could not be verified. Return to EazN.",403);
    const until=now()+Math.min(3600,Number(user.expires_in)||3600)*1000;
    if(until<now()+60000)return page("Slack connection expired. Return to EazN.",400);
    const row={...ctx,key:pending.key,kind:"complete",expires_at:date(now()+5*60000)};
    row.sealed=await seal(row,{token,team:expectedTeam,workspace:clean(workspace.name).slice(0,100),userId:user.id,until});
    await table({},"POST",row);
    return page("Slack approved. Return to your original EazN tab and click Check connection.");
  }
  function options(body) {
    const channel=body.channel, threadTs=body.threadTs||"";
    if(!dmId.test(channel||"") || (threadTs && !slackTs.test(threadTs)))throw routeError("invalid_dm");
    return {channel,threadTs};
  }
  function cursorFor(next) { return typeof next==="string"&&next.length<=400 ? next:""; }
  async function main(req) {
    if(req.method==="GET")return oauth(req);
    if(req.headers.get("Origin")!==(origin||"https://eazn.com.ng"))return json({error:"forbidden"},403);
    if(req.method==="OPTIONS")return new Response(null,{headers,status:204});
    if(req.method!=="POST")return json({error:"method_not_allowed"},405);
    const size=Number(req.headers.get("Content-Length"));
    if(size>32768)throw routeError("request_too_large",413);
    const reader=req.body?.getReader();
    if(!reader)throw routeError("invalid_request");
    const utf8=new TextDecoder();let raw="",received=0;
    while(true){
      const chunk=await reader.read();
      if(chunk.done)break;
      received+=chunk.value.byteLength;
      if(received>32768){await reader.cancel();throw routeError("request_too_large",413)}
      raw+=utf8.decode(chunk.value,{stream:true});
    }
    raw+=utf8.decode();
    let body;
    try{body=JSON.parse(raw)}catch{throw routeError("invalid_request")}
    if(!body || Array.isArray(body) || typeof body!=="object")throw routeError("invalid_request");
    if(!configured){
      if(body.action==="status")return json({configured:false,connected:false});
      throw routeError("slack_not_configured",503);
    }
    const ctx=await authenticate(req);
    const expectedTeam=teamFor(ctx.owner);
    if(body.action==="status"&&!body.pass)return json({configured:true,connected:false});
    if(body.action==="start"){
      // A fresh attempt cancels this session's prior pending handshakes.
      await table({owner:"eq."+ctx.owner,session:"eq."+ctx.session,kind:"in.(state,complete)"},"DELETE");
      const ticket=await issue(ctx,"state",5*60000,null);
      const url=new URL("https://slack.com/oauth/v2/authorize");
      url.search=new URLSearchParams({client_id:clientId,user_scope:scopes.join(","),scope:"",redirect_uri:callback,state:ticket,team:expectedTeam});
      return json({url:url.toString(),ticket});
    }
    if(body.action==="complete"){
      const row=await claim(body.ticket,"complete",ctx,"DELETE");
      if(!row)return json({pending:true});
      const grant=await unseal(row);
      if(grant.until<=now()||grant.team!==expectedTeam)throw routeError("expired",401);
      await table({owner:"eq."+ctx.owner,session:"eq."+ctx.session,kind:"in.(grant,approve)"},"DELETE");
      const pass=await issue(ctx,"grant",grant.until-now(),grant);
      return json({pass,until:grant.until,workspace:grant.workspace,userId:grant.userId});
    }
    const row=await claim(body.pass,"grant",ctx);
    if(!row){
      if(body.action==="status")return json({configured:true,connected:false});
      throw routeError("reconnect",401);
    }
    const grant=await unseal(row);
    if(grant.until<=now()||grant.team!==expectedTeam)throw routeError("reconnect",401);
    if(body.action==="status")return json({configured:true,connected:true,workspace:grant.workspace,userId:grant.userId,until:grant.until});
    if(body.action==="disconnect"){
      await table({owner:"eq."+ctx.owner,session:"eq."+ctx.session},"DELETE");
      return json({disconnected:true});
    }
    if(body.action==="list"){
      const cursor=cursorFor(body.cursor);
      const result=await slack("conversations.list",grant.token,{types:"im",limit:"30",exclude_archived:"true",...(cursor?{cursor}:{})});
      const items=(result.channels||[]).filter(i=>i.is_im===true&&dmId.test(i.id)&&userId.test(i.user)&&i.is_ext_shared!==true&&!i.is_user_deleted)
        .map(i=>({id:i.id,user:i.user,unread:Number.isSafeInteger(i.unread_count_display)&&i.unread_count_display>=0?i.unread_count_display:null}));
      return json({items,nextCursor:cursorFor(result.response_metadata?.next_cursor)});
    }
    if(body.action==="history"){
      const {channel,threadTs}=options(body);
      await verifyDm(grant,channel);
      const cursor=cursorFor(body.cursor);
      const result=await slack(threadTs?"conversations.replies":"conversations.history",grant.token,{channel,limit:"15",...(threadTs?{ts:threadTs}:{}),...(cursor?{cursor}:{})});
      const items=(result.messages||[]).filter(m=>slackTs.test(m.ts||"") && typeof m.text==="string" && m.subtype!=="message_deleted")
        .map(m=>({ts:m.ts,user:userId.test(m.user||"")?m.user:null,text:m.text.slice(0,4000),
          threadTs:slackTs.test(m.thread_ts||"")?m.thread_ts:null,replyCount:Number.isSafeInteger(m.reply_count)?m.reply_count:0}));
      const nextCursor=cursorFor(result.response_metadata?.next_cursor);
      return json({items,hasMore:!!result.has_more||!!nextCursor,nextCursor});
    }
    if(body.action==="prepare"){
      const {channel,threadTs}=options(body), text=typeof body.text==="string"?body.text.trim():"";
      if(!text||text.length>3000||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text))throw routeError("invalid_draft");
      const recipient=(await verifyDm(grant,channel)).user;
      // Slack thread timestamps are tied to this DM; only its messages may be used.
      if(threadTs){
        const replies=await slack("conversations.replies",grant.token,{channel,ts:threadTs,limit:"1"});
        if(replies.messages?.[0]?.ts!==threadTs)throw routeError("thread_unavailable",404);
      }
      const ticket=await issue(ctx,"approve",2*60000,{passKey:row.key,channel,threadTs,recipient,text});
      return json({ticket,recipient,workspace:grant.workspace});
    }
    if(body.action==="send"){
      if(body.confirmed!==true)throw routeError("confirmation_required",403);
      const confirmation=await claim(body.ticket,"approve",ctx,"DELETE");
      if(!confirmation)throw routeError("approval_expired_or_used",409);
      const approved=await unseal(confirmation);
      // A ticket belongs to one specific Slack grant, user, session, message and DM.
      if(approved.passKey!==row.key)throw routeError("approval_expired_or_used",409);
      const fresh=await claim(body.pass,"grant",ctx);
      if(!fresh)throw routeError("reconnect",401);
      if((await verifyDm(grant,approved.channel)).user!==approved.recipient)throw routeError("dm_unavailable",404);
      try {
        const result=await slack("chat.postMessage",grant.token,{
          channel:approved.channel,text:approved.text,...(approved.threadTs?{thread_ts:approved.threadTs}:{}),
          mrkdwn:false,unfurl_links:false,unfurl_media:false
        },"json");
        if(result.channel!==approved.channel||!slackTs.test(result.ts||""))throw Error("unknown");
        return json({sent:true,ts:result.ts});
      } catch (e) {
        if(e.code&&e.code!=="slack_unavailable")throw e;
        // Do not automatically send again after a transport failure: Slack might have posted.
        throw routeError("send_outcome_unknown",502);
      }
    }
    throw routeError("invalid_action");
  }
  return async req => {
    try { return await main(req); }
    catch (err) {
      if(req.method==="GET")return page("Slack connection could not be completed. Return to EazN and try again.",400);
      return json({error:err.code||"temporarily_unavailable",...(err.extra||{})},err.status||503);
    }
  };
}
