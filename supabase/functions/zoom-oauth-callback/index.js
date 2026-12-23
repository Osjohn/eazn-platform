import { workspaceAllowed } from "./workspace-access.js";
import { activityStatus, makeHistory } from './action-history.js';
const origin = 'https://eazn.com.ng';
const base = Deno.env.get('SUPABASE_URL');
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const history = makeHistory(base,service);
const id = Deno.env.get('ZOOM_CLIENT_ID');
const secret = Deno.env.get('ZOOM_CLIENT_SECRET');
const callback = base + '/functions/v1/zoom-oauth-callback';
const encoder = new TextEncoder();
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode = value => Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
const hash = async value => b64(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))));
const key = crypto.subtle.digest('SHA-256',encoder.encode('eazn-zoom-v1:'+service+':'+secret))
 .then(material=>crypto.subtle.importKey('raw',material,'AES-GCM',false,['encrypt','decrypt']));
async function seal(value){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key,encoder.encode(JSON.stringify(value)));
 return b64(new Uint8Array([...iv,...new Uint8Array(data)]));
}
async function unseal(value){
 if(typeof value!=='string'||value.length>16000)throw Error();
 const bytes=decode(value);
 return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},await key,bytes.slice(12))));
}
const request=(url,options={})=>fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type',
 'Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const json=(data,status=200)=>Response.json(data,{status,headers:cors});
const table=(name,query={},method='GET',data)=>request(base+'/rest/v1/'+name+'?'+new URLSearchParams(query),{
 method,headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json',Prefer:'return=representation'},
 body:data===undefined?undefined:JSON.stringify(data)});
const expiry=()=>new Date().toISOString();
const zoom=(path,token,options={})=>request('https://api.zoom.us/v2'+path,{...options,
 headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}});
const joinUrl=value=>{
 try {
  const url=new URL(value);
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
   ['zoom.us','zoom.com','zoomgov.com'].some(d=>url.hostname===d||url.hostname.endsWith('.'+d))&&
   /^(?:\/j\/|\/my\/)/.test(url.pathname)?url.href:null;
 }catch{return null}
};
async function oauth(req){
 let stage='request';
 const result=(ok)=>new Response(ok?'Zoom authorized. Return to EazN to finish connecting.':'Zoom connection incomplete ('+stage+'). Return to EazN and try again.',{
  status:ok?200:400,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Type':'text/plain; charset=utf-8'}});
 try{
  const params=new URL(req.url).searchParams;
  const state=params.get('state'),code=params.get('code');
  if(!code||!state||!/^[-\w]{43}$/.test(state)||params.has('error'))return result(false);
  const filter={state:'eq.'+await hash(state),expires_at:'gt.'+expiry(),status:'eq.waiting'};
  stage='authorization state';
  const claim=await table('eazn_zoom_oauth',filter,'PATCH',{status:'processing'});
  if(!claim.ok)return result(false);
  const [oauthOwner]=await claim.json();
  if(!oauthOwner||!await workspaceAllowed(base,service,oauthOwner.user_id))return result(false);
  stage='token exchange';
  const response=await request('https://zoom.us/oauth/token',{method:'POST',headers:{
   Authorization:'Basic '+btoa(id+':'+secret)},body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:callback})});
  if(!response.ok){stage='token exchange HTTP '+response.status;return result(false);}
  stage='token response';
  const {access_token,expires_in,scope}=await response.json();
  if(typeof access_token!=='string'||!Number.isFinite(expires_in)||expires_in<=60||
   !['meeting:read:list_meetings','meeting:write:meeting'].every(s=>scope?.split(/[\s,]+/).includes(s)))return result(false);
  stage='connection storage';
  const saved=await table('eazn_zoom_oauth',{...filter,status:'eq.processing'},'PATCH',{
   status:'ready',grant:await seal({token:access_token,until:Date.now()+(Math.min(3600,expires_in)-30)*1000})});
  return result(saved.ok&&(await saved.json()).length===1);
 }catch{return result(false)}
}
async function connect(req){
 if(req.headers.get('origin')!==origin)return json({},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({},405);
 try{
  const authorization=req.headers.get('authorization');
  if(!authorization?.startsWith('Bearer '))return json({},401);
  const auth=await request(base+'/auth/v1/user',{headers:{authorization,apikey:service}});
  if(!auth.ok)return json({},401);
  const {id:user,email:actorEmail}=await auth.json();
  const claims=JSON.parse(new TextDecoder().decode(decode(authorization.split('.')[1])));
  const session=claims.session_id;
  if(!user||claims.sub!==user||!session)return json({},401);
  if(!await workspaceAllowed(base,service,user))return json({message:"This email is not approved for EazN."},403);
  if(!id||!secret)return json({unavailable:true},503);
  const {action,ticket,pass,options,confirmed}=await req.json();
  const owner={user_id:'eq.'+user,session_id:'eq.'+session};
  if(action==='start'){
   const state=b64(crypto.getRandomValues(new Uint8Array(32)));
   const proof=b64(crypto.getRandomValues(new Uint8Array(32)));
   await table('eazn_zoom_oauth',{expires_at:'lte.'+expiry()},'DELETE');
   const created=await table('eazn_zoom_oauth',{},'POST',{...{user_id:user,session_id:session},
    state:await hash(state),ticket:await hash(proof),expires_at:new Date(Date.now()+600000).toISOString()});
   if(!created.ok)return json({},502);
   const args=new URLSearchParams({client_id:id,redirect_uri:callback,response_type:'code',state});
   return json({url:'https://zoom.us/oauth/authorize?'+args,ticket:proof});
  }
  if(action==='authorize'){
   if(typeof ticket!=='string'||!/^[-\w]{43}$/.test(ticket))return json({},400);
   const response=await table('eazn_zoom_oauth',{...owner,ticket:'eq.'+await hash(ticket),
    expires_at:'gt.'+expiry(),status:'eq.ready'},'DELETE');
   if(!response.ok)return json({},502);
   const [row]=await response.json();
   if(!row)return json({pending:true});
   const grant=await unseal(row.grant);
   return json({pass:await seal({...grant,user,session}),until:grant.until});
  }
  let grant;
  try{grant=await unseal(pass)}catch{return json({reconnect:true})}
  if(grant.user!==user||grant.session!==session||grant.until<=Date.now()||!grant.token)return json({reconnect:true});
  if(action==='list'){
   const response=await zoom('/users/me/meetings?type=upcoming&page_size=50',grant.token);
   if(response.status===401)return json({reconnect:true});
   if(!response.ok)return json({},502);
   const data=await response.json();
   if(!Array.isArray(data.meetings))return json({},502);
   return json({items:data.meetings.filter(m=>Number.isFinite(Date.parse(m.start_time))).map(m=>({
    title:m.topic,start:m.start_time,minutes:m.duration,joinUrl:joinUrl(m.join_url)})),more:!!data.next_page_token});
  }
  const {title,start,minutes,requestId}=options||{};
  if(typeof title!=='string'||!title.trim()||title.length>160||!Number.isSafeInteger(start)||start<=Date.now()||
   start>Date.now()+366*86400000||!Number.isInteger(minutes)||minutes<1||minutes>1440||
   !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId||''))return json({invalid:true},400);
  const fingerprint=await hash(JSON.stringify([title,start,minutes,requestId,await hash(pass)]));
  if(action==='prepare')return json({proof:await seal({fingerprint,user,session,until:Date.now()+300000})});
  if(action!=='create'||confirmed!==true)return json({},400);
  let proof;
  try{proof=await unseal(ticket)}catch{return json({review:true})}
  if(proof.user!==user||proof.session!==session||proof.until<=Date.now()||proof.fingerprint!==fingerprint)return json({review:true});
  const match={user_id:'eq.'+user,request_id:'eq.'+requestId,request_hash:'eq.'+fingerprint};
  const claim=await table('eazn_zoom_writes',{},'POST',{user_id:user,request_id:requestId,request_hash:fingerprint});
  if(!claim.ok){
   const previous=await table('eazn_zoom_writes',match);
   const [row]=previous.ok?await previous.json():[];
   if(row?.result)return json(await unseal(row.result));
   return json({uncertain:true});
  }
  const recordBooking=status=>history(user,requestId,'meeting-book','zoom',status,undefined,actorEmail,title);
  try{
   const response=await zoom('/users/me/meetings',grant.token,{method:'POST',body:JSON.stringify({
    topic:title.trim(),type:2,start_time:new Date(start).toISOString(),duration:minutes,
    settings:{use_pmi:false,join_before_host:false}})});
   if(!response.ok){await recordBooking(activityStatus(response));return json({uncertain:true});}
   const meeting=await response.json();
   if(!meeting.id){await recordBooking('unconfirmed');return json({uncertain:true});}
   await recordBooking('completed');
   const result={created:true,joinUrl:joinUrl(meeting.join_url)};
   await table('eazn_zoom_writes',match,'PATCH',{result:await seal(result)});
   return json(result);
  }catch{await recordBooking('unconfirmed');return json({uncertain:true})}
 }catch{return json({},400)}
}
Deno.serve(req=>req.method==='GET'?oauth(req):connect(req));
