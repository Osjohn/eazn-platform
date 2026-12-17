import assert from 'node:assert/strict';
import {createGoogle} from '../supabase/functions/_shared/google.js';
const base='https://example.invalid',origin='https://eazn.com.ng',gmailScope='https://www.googleapis.com/auth/gmail.readonly';
const env={SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:'fixture',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',
 GOOGLE_CLIENT_SECRET:'fixture',MICROSOFT_CLIENT_ID:'ms-fixture',MICROSOFT_CLIENT_SECRET:'ms-secret'};
const {connection,callback}=createGoogle(k=>env[k]);
const tables={eazn_google_links:[{user_id:'one',subject:'g-one',email:'one@example.org',linked_at:'2026-12-17T00:00:00Z'}],
 eazn_google_requests:[],eazn_outlook_mail_connections:[],eazn_action_receipts:[]};
let replied=false,msSubject='ms-one',mailWrites=0,revoked=false;
const now=Date.now();
const incoming={id:'abc123',labelIds:['INBOX','UNREAD'],internalDate:String(now-5000),
 payload:{headers:[{name:'From',value:'Olusegun <olu@example.org>'},{name:'Subject',value:'Procurement orders'},
 {name:'Message-ID',value:'<original@example.org>'}]}};
const sent={id:'sent123',labelIds:['SENT'],internalDate:String(now-1000),payload:{headers:[
 {name:'To',value:'Olusegun <olu@example.org>'},{name:'Message-ID',value:'<sent@example.org>'}]}};
globalThis.fetch=async(url,o={})=>{
 const u=new URL(url),json=x=>Response.json(x);
 if(u.pathname==='/auth/v1/user')return json({id:(o.headers.authorization||'').includes('two')?'two':'one'});
 if(u.hostname==='oauth2.googleapis.com'){
  const refresh=o.body.get('grant_type')==='refresh_token';
  if(refresh&&revoked)return Response.json({error:'invalid_grant'},{status:400});
  return json({access_token:'g-access',refresh_token:refresh?undefined:'g-refresh',expires_in:3600,scope:(o.body.get('code')==='google-mail'?'https://www.googleapis.com/auth/gmail.compose':gmailScope)+' openid email'});
 }
 if(u.hostname==='login.microsoftonline.com'){
  const refresh=o.body.get('grant_type')==='refresh_token';
  return json({access_token:'ms-access',refresh_token:refresh?undefined:'ms-refresh',expires_in:3600,scope:'User.Read Mail.Read'});
 }
 if(u.hostname==='openidconnect.googleapis.com')return json({sub:'g-one',email:'one@example.org',email_verified:true});
 if(u.hostname==='graph.microsoft.com'){
  if(u.pathname==='/v1.0/me')return json({id:msSubject,mail:'ms@example.org'});
  if(u.pathname.includes('/mailFolders/inbox/messages')){
   assert.equal(o.headers.Authorization,'Bearer ms-access');
   return json({value:[{id:'ms-message'}]});
  }
 }
 if(u.hostname==='gmail.googleapis.com'){
  if(o.method==='POST'){
   mailWrites++;
   if(u.pathname.endsWith('/drafts/send'))return json({id:'sent123',threadId:'thread123'});
   if(u.pathname.endsWith('/drafts'))return json({id:'draft123'});
   throw Error('Unexpected write');
  }
  if(u.pathname.endsWith('/messages')){
   if(u.searchParams.has('fields'))return json({messages:[{id:'abc123'}]});
   return json({messages:[{id:'abc123',threadId:'thread123'}]});
  }
  if(u.pathname.endsWith('/messages/abc123'))return json({...incoming,snippet:'Please review the procurement orders.'});
  if(u.pathname.includes('/threads/thread123')){
   const reply={id:'response',labelIds:['INBOX'],internalDate:String(now-500),payload:{headers:[]}};
   return json({messages:replied?[incoming,sent,reply]:[incoming,sent]});
  }
 }
 if(u.pathname.startsWith('/rest/v1/')){
  const name=u.pathname.split('/').pop(),table=tables[name];assert.ok(table,name);
  const matches=table.filter(r=>[...u.searchParams].every(([k,v])=>{
   if(['select','order','limit'].includes(k))return true;
   if(v==='is.null')return r[k]==null;
   if(v==='not.is.null')return r[k]!=null;
   if(v.startsWith('eq.'))return r[k]===v.slice(3);
   if(v.startsWith('in.('))return v.slice(4,-1).split(',').includes(r[k]);
   if(v.startsWith('gt.'))return r[k]>v.slice(3);
   if(v.startsWith('lte.'))return r[k]<=v.slice(4);
   return false;
  }));
  const body=o.body?JSON.parse(o.body):null;
  if(o.method==='POST'){
   const i=table.findIndex(r=>r.user_id===body.user_id&&(name!=='eazn_action_receipts'||r.request_id===body.request_id));
   if(i>=0)Object.assign(table[i],body);else table.push(body);
   return json([body]);
  }
  if(o.method==='PATCH')matches.forEach(r=>Object.assign(r,body));
  if(o.method==='DELETE')matches.forEach(r=>table.splice(table.indexOf(r),1));
  return json(matches);
 }
 throw Error('Unexpected fixture URL '+u.hostname+u.pathname);
};
async function act(service,action,extra={},user='one'){
 const r=await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer '+user},
  body:JSON.stringify({service,action,...extra})}));
 return {status:r.status,...await r.json()};
}
async function complete(service,keep){
 const start=await act(service,'start',{keep}),params=new URL(start.url).searchParams;
 const res=await callback(new Request(base+'?code='+service+'&state='+params.get('state')));
 assert.equal(res.status,200);return start.ticket;
}
assert.equal((await act('gmail','notify')).connectRequired,true);
const gmailTicket=await complete('gmail',true);
const preview=await act('gmail','read',{ticket:gmailTicket,keep:true});
assert.ok(preview.items[0].replyProof);
assert.deepEqual((await act('gmail','notify')).ids,['abc123']);
assert.equal((await act('gmail','notify',{},'two')).connectRequired,true);
const mailTicket=await complete('google-mail',false);
const grant=await act('google-mail','authorize',{ticket:mailTicket});
const options={to:'olu@example.org',subject:'Re: Procurement orders',body:'Please confirm when complete.',
 mode:'send',requestId:crypto.randomUUID(),replyTo:'abc123',replyProof:preview.items[0].replyProof,followUp:true};
const prep=await act('google-mail','prepare',{pass:grant.pass,options});
assert.ok(prep.proof);assert.equal(mailWrites,0);
const result=await act('google-mail','execute',{pass:grant.pass,options,ticket:prep.proof,confirmed:true});
assert.equal(result.completed,'sent');assert.equal(result.followUpScheduled,true);
assert.equal(tables.eazn_action_receipts[0].reply_source,'abc123');
const again=await act('gmail','saved');
assert.equal(again.awaitingReplies.length,1);assert.equal(again.followUps.length,0);
assert.equal(again.items[0].replyState,'awaiting');assert.match(again.items[0].replyRecipient,/Olusegun/);
replied=true;
const after=await act('gmail','saved');assert.equal(after.awaitingReplies.length,0);assert.equal(after.items[0].replyState,'sent');
assert.equal(tables.eazn_action_receipts[0].follow_up_due,null);
assert.equal((await act('outlook-inbox','notify')).connectRequired,true);
const outlookTicket=await complete('outlook-inbox',true);
assert.equal((await act('outlook-inbox','authorize',{ticket:outlookTicket})).saved,true);
assert.ok(!tables.eazn_outlook_mail_connections[0].sealed_refresh.includes('ms-refresh'));
assert.deepEqual((await act('outlook-inbox','notify')).ids,['ms-message']);
assert.equal((await act('outlook-inbox','notify',{},'two')).connectRequired,true);
msSubject='wrong';assert.equal((await act('outlook-inbox','notify')).connectRequired,true);
msSubject='ms-one';await act('outlook-inbox','forget');
assert.equal((await act('outlook-inbox','notify')).connectRequired,true);
revoked=true;assert.equal((await act('gmail','notify')).reconnect,true);
assert.equal(mailWrites,2);
console.log('Synthetic reply states, notification reads, OAuth isolation and revocation passed');
