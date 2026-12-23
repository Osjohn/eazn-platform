import { test } from "node:test";
import assert from "node:assert/strict";
import { slackConnection } from "../supabase/functions/slack-connection/handler.mjs";

const origin="https://eazn.com.ng",base="https://synthetic-project.supabase.co";
const callback=base+"/functions/v1/slack-connection";
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const session="33333333-3333-4333-8333-333333333333",alternate="44444444-4444-4444-8444-444444444444";
const channel="D123456",slackUser="U123456",peer="U654321",team="T123456",ts="1234567890.123456";
const token=(ownerId=owner,sid=session)=>"synthetic."+Buffer.from(JSON.stringify({sub:ownerId,session_id:sid})).toString("base64url")+".verified-by-fixture";
const reply=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers});
function backend(changes={}){
  const cfg={SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:"test-service-key",EAZN_SLACK_ENABLED:"true",EAZN_SLACK_APP_ORIGIN:origin,
    EAZN_SLACK_CLIENT_ID:"123.456",EAZN_SLACK_CLIENT_SECRET:"fixture-slack-secret",
    EAZN_SLACK_ENCRYPTION_KEY:Buffer.alloc(32,7).toString("base64url"),EAZN_SLACK_PILOT_USERS:owner+","+other,
    EAZN_SLACK_PILOT_TEAM_ID:team,...changes};
  const store=new Map(),calls=[],sends=[];
  let timedOut=false, rateLimited=false, otherTeam=false, wrongIdentity=false, now=Date.parse("2026-12-17T17:00:00.123Z");
  const transport=async (address,init)=>{
    const url=new URL(address),path=url.pathname;
    if(path==="/auth/v1/user"){
      const access=init.headers.Authorization.split(" ")[1];
      if(!access.endsWith(".verified-by-fixture"))return reply({},401);
      const {sub}=JSON.parse(Buffer.from(access.split(".")[1],"base64url").toString());
      return reply({id:sub});
    }
    if(path==="/rest/v1/rpc/eazn_workspace_allowed_for_service"){
      const {p_user}=JSON.parse(init.body);return reply([owner,other].includes(p_user));
    }
    if(path==="/rest/v1/eazn_slack_ephemeral"){
      assert.equal(init.headers.Authorization,"Bearer test-service-key");
      const matches=[...store.values()].filter(row=>[...url.searchParams].every(([field,where])=>{
        const [kind,...rest]=where.split(".");const value=rest.join(".");
        if(kind==="eq")return row[field]===value;
        if(kind==="gt")return Date.parse(row[field])>Date.parse(value);
        if(kind==="in")return value.slice(1,-1).split(",").includes(row[field]);
        throw Error("unknown filter");
      }));
      if(init.method==="DELETE")for(const row of matches)store.delete(row.key);
      if(init.method==="POST"){
        const row=JSON.parse(init.body);
        if(store.has(row.key))return reply({},409);
        row.expires_at=row.expires_at.replace("Z","+00:00");
        store.set(row.key,row);return reply([row],201);
      }
      return reply(matches);
    }
    assert.equal(url.origin,"https://slack.com");
    calls.push(path);
    if(path==="/api/oauth.v2.access"){
      assert.equal(init.body.get("redirect_uri"),callback);
      return reply({ok:true,team:{id:otherTeam?"T999999":team,name:"Practice Slack"},
        authed_user:{id:slackUser,access_token:"xoxp-test-only",scope:"im:read,im:history,chat:write"}});
    }
    assert.equal(init.headers.Authorization,"Bearer xoxp-test-only");
    if(path==="/api/auth.test")return reply({ok:true,team_id:team,user_id:wrongIdentity?peer:slackUser});
    if(path==="/api/conversations.list"){
      assert.equal(url.searchParams.get("types"),"im");
      return reply({ok:true,channels:[{id:channel,user:peer,is_im:true},{id:"C123456",user:peer,is_im:false},
        {id:"D999999",user:peer,is_im:true,is_ext_shared:true}]});
    }
    if(path==="/api/conversations.info")return reply({ok:true,channel:{id:url.searchParams.get("channel"),is_im:true,user:peer}});
    if(path==="/api/conversations.history"){
      if(rateLimited)return reply({},429,{"Retry-After":"45"});
      return reply({ok:true,messages:[{ts,user:peer,text:"Synthetic enquiry only"}]});
    }
    if(path==="/api/conversations.replies")return reply({ok:true,messages:[{ts,user:peer,text:"Original test thread"}]});
    if(path==="/api/chat.postMessage"){
      const payload=JSON.parse(init.body);
      sends.push(payload);
      if(timedOut)throw Error("synthetic network timeout");
      return reply({ok:true,channel:payload.channel,ts});
    }
    throw Error("unsupported provider call " + path);
  };
  const fn=slackConnection({env:key=>cfg[key],transport,now:()=>now});
  const post = async (data,auth=token(),source=origin) => {
    const res=await fn(new Request(callback,{method:"POST",body:JSON.stringify(data),headers:{Authorization:"Bearer "+auth,Origin:source}}));
    return [res.status,await res.json()];
  };
  const doReturn = async ticket => fn(new Request(callback+"?"+new URLSearchParams({state:ticket,code:"synthetic-provider-code"})));
  async function connect(){
    const [start,offer]=await post({action:"start"});
    assert.equal(start,200);assert.equal(new URL(offer.url).origin,"https://slack.com");
    assert.equal(new URL(offer.url).searchParams.get("user_scope"),"im:read,im:history,chat:write");
    assert.equal((await doReturn(offer.ticket)).status,200);
    const [done,link]=await post({action:"complete",ticket:offer.ticket});
    assert.equal(done,200);assert.match(link.pass,/^[0-9a-f]{64}$/);
    return link.pass;
  }
  return {store,calls,sends,post,connect,doReturn,timeout:()=>timedOut=true,rate:()=>rateLimited=true,otherTeam:()=>otherTeam=true,
    wrongIdentity:()=>wrongIdentity=true,tick:delta=>now+=delta};
}

test("disabled by default and rejects wrong origin before any Slack call",async()=>{
  const w=backend({EAZN_SLACK_ENABLED:undefined});
  assert.deepEqual(await w.post({action:"status"}),[200,{configured:false,connected:false}]);
  assert.equal((await w.post({action:"start"}))[0],503);
  assert.equal((await w.post({action:"status"},token(),"https://wrong.test"))[0],403);
  assert.equal(w.calls.length,0);
});

test("OAuth state is one-use, callback and completion are bound to pilot identity and original EazN session",async()=>{
  const w=backend();const [,start]=await w.post({action:"start"});
  assert.equal((await w.doReturn(start.ticket)).status,200);
  assert.equal((await w.doReturn(start.ticket)).status,400);
  assert.deepEqual(await w.post({action:"complete",ticket:start.ticket},token(owner,alternate)),[200,{pending:true}]);
  assert.deepEqual(await w.post({action:"complete",ticket:start.ticket},token(other)),[200,{pending:true}]);
  const [,grant]=await w.post({action:"complete",ticket:start.ticket});
  assert.equal(grant.workspace,"Practice Slack");
  assert.ok(!JSON.stringify([...w.store]).includes("xoxp-test-only"));
  const w2=backend();const [,second]=await w2.post({action:"start"});w2.otherTeam();
  assert.equal((await w2.doReturn(second.ticket)).status,403);
});

test("only one-to-one local DM data can be read; null is not zero and rate limit is explicit",async()=>{
  const w=backend(),pass=await w.connect();
  assert.deepEqual(await w.post({action:"list",pass}),[200,{items:[{id:channel,user:peer,unread:null}],nextCursor:""}]);
  assert.equal((await w.post({action:"history",pass,channel:"C123456"}))[0],400);
  assert.equal((await w.post({action:"history",pass,channel},token(other)))[0],401);
  assert.equal((await w.post({action:"history",pass,channel},token(owner,alternate)))[0],401);
  const [ok,{items}]=await w.post({action:"history",pass,channel});
  assert.equal(ok,200);assert.equal(items[0].text,"Synthetic enquiry only");
  w.rate();assert.deepEqual(await w.post({action:"history",pass,channel}),[429,{error:"rate_limited",retryAfter:45}]);
});

test("review requires confirmation and approval cannot be replayed concurrently or on another account",async()=>{
  const w=backend(),pass=await w.connect(),text="Two times work. Please let me know.";
  assert.equal((await w.post({action:"send",pass,ticket:"a".repeat(64)}))[0],403);
  const [ready,approval]=await w.post({action:"prepare",pass,channel,threadTs:ts,text});
  assert.equal(ready,200);assert.equal(approval.recipient,peer);assert.equal(w.sends.length,0);
  assert.ok(!JSON.stringify([...w.store]).includes(text));
  const approved={action:"send",pass,ticket:approval.ticket,confirmed:true,text:"not the approved text"};
  assert.equal((await w.post(approved,token(other)))[0],401);
  const results=await Promise.all([w.post(approved),w.post(approved)]);
  assert.deepEqual(results.map(x=>x[0]).sort(),[200,409]);
  assert.equal(w.sends.length,1);assert.equal(w.sends[0].text,text);assert.equal(w.sends[0].thread_ts,ts);
});

test("uncertain send is not replayed; disconnect and expiry fail closed",async()=>{
  const w=backend(),pass=await w.connect();
  const [,draft]=await w.post({action:"prepare",pass,channel,text:"Uncertain delivery practice"});
  const send={action:"send",pass,ticket:draft.ticket,confirmed:true};
  w.timeout();
  assert.deepEqual(await w.post(send),[502,{error:"send_outcome_unknown"}]);
  assert.deepEqual(await w.post(send),[409,{error:"approval_expired_or_used"}]);
  assert.equal(w.sends.length,1);
  assert.deepEqual(await w.post({action:"disconnect",pass}),[200,{disconnected:true}]);
  assert.equal((await w.post({action:"list",pass}))[0],401);
  const second=await w.connect();w.tick(3600*1000);
  assert.equal((await w.post({action:"list",pass:second}))[0],401);
});
