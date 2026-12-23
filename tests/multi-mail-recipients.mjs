import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import {createGoogle,mailRecipients} from '../supabase/functions/google-connection/google.js';
const code=fs.readFileSync(new URL('../frontend/assets/drafts.js',import.meta.url),'utf8');
const parseMailRecipients=vm.runInNewContext(code.slice(code.indexOf('const parseMailRecipients='),code.indexOf('function safeCallLink(value)'))+'\nparseMailRecipients');
const expected=['alpha@fiction.invalid','beta@fiction.invalid','gamma@fiction.invalid'];
test('client supports pasted plain addresses and server requires canonical comma list, both deduplicate',()=>{
 const raw='alpha@fiction.invalid; beta@fiction.invalid\n gamma@fiction.invalid\nALPHA@fiction.invalid';
 const list=Array.from(parseMailRecipients(raw));
 assert.deepEqual(list,expected);
 assert.deepEqual(mailRecipients(list.join(', ')),expected);
 for(const invalid of ['valid@example.invalid, invalid','bad@','name <x@example.invalid>','valid@example.invalid\r\nBcc: evil@example.invalid','',Array(51).fill('x@example.invalid').join(',')]){
  assert.equal(parseMailRecipients(invalid),null);
  assert.equal(mailRecipients(invalid),null);
 }
 assert.equal(mailRecipients(expected.join(', '),true),null);
 assert.equal(parseMailRecipients(expected.join(', '),true),null);
 assert.equal(mailRecipients('a@example.invalid\r\n,b@example.invalid'),null);
});
const env=k=>({SUPABASE_URL:'https://supabase.test',SUPABASE_SERVICE_ROLE_KEY:'mock-key',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'mock',MICROSOFT_CLIENT_ID:'mock-ms',MICROSOFT_CLIENT_SECRET:'mock-ms-secret'})[k];
const bytes=x=>new TextEncoder().encode(x),encode=arr=>Buffer.from(arr).toString('base64url');
const digest=async x=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(x))));
const account='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
let signedIn=account, providerRequests=[], receipts=new Map(), reads=0, failAddress='', historyRows=[];
const secret='mock|mock-key',auth='Bearer fixture-token',session=await digest(auth);
async function seal(ctx,value){
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',bytes('eazn-preview-v1:'+secret)),'AES-GCM',false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(JSON.stringify(ctx))},key,bytes(value));
 return btoa(String.fromCharCode(...iv,...new Uint8Array(data)));
}
const grant=(service,id=account)=>seal([id,service==='outlook-mail'?'outlook':'google-identity',session,service+(service==='google-mail'?':linked-v1':'')],JSON.stringify({subject:service==='google-mail'?'google-identity':'ms-identity',email:'owner@example.invalid',token:'fixture-provider',until:Date.now()+3600000}));
globalThis.fetch=async(url,opt={})=>{
 const u=new URL(url),p=u.pathname,method=opt.method||'GET';
 if(u.hostname==='supabase.test'){
  if(p==='/auth/v1/user')return Response.json({id:signedIn,email:'signed-in@example.invalid'});
  if(p.endsWith('/eazn_workspace_allowed_for_service'))return Response.json(true);
  if(p.endsWith('/eazn_google_links'))return Response.json([{subject:'google-identity',linked_at:'linked-v1',email:'owner@example.invalid'}]);
  if(p.endsWith('/eazn_action_receipts')){
   if(method==='POST'){
    const row=JSON.parse(opt.body),key=row.request_id;
    if(receipts.has(key))return Response.json({}, {status:409});
    receipts.set(key,row);return Response.json([row]);
   }
   const id=u.searchParams.get('request_id')?.slice(3);
   if(method==='PATCH'){receipts.set(id,{...receipts.get(id),...JSON.parse(opt.body)});return Response.json([receipts.get(id)]);}
   return Response.json(receipts.has(id)?[receipts.get(id)]:[]);
  }
  if(p.endsWith('/eazn_activity_history')){if(method==='POST')historyRows.push(JSON.parse(opt.body));return Response.json([]);}
 }
 if(u.hostname==='gmail.googleapis.com'||u.hostname==='graph.microsoft.com'){
  providerRequests.push({url:String(url),method,body:opt.body?JSON.parse(opt.body):undefined});
  if(p.endsWith('/drafts/send'))return Response.json({id:'sent-message',threadId:'sent-thread'});
  if(p.endsWith('/send'))return new Response(null,{status:202});
  const request=providerRequests.at(-1).body;
  const address=u.hostname==='gmail.googleapis.com'?Buffer.from(request.message.raw,'base64url').toString('utf8').split('\r\n')[0].slice(4):request.toRecipients[0].emailAddress.address;
  if(address===failAddress)return new Response(null,{status:403});
  return Response.json({id:'fixture-draft-'+providerRequests.length});
 }
 throw Error('Unexpected test endpoint '+u.hostname+p);
};
const handle=createGoogle(env).connection;
async function req(service,action,pass,options,extra={}){
 const r=await handle(new Request('https://supabase.test',{method:'POST',headers:{origin:'https://eazn.com.ng',authorization:auth},body:JSON.stringify({service,action,pass,options,...extra})}));
 return {status:r.status,body:await r.json()};
}
const plan=()=>({to:expected.join(', '),subject:'Fictional subject',body:'Hello from isolated QA.',mode:'send',requestId:crypto.randomUUID()});
for(const service of ['google-mail','outlook-mail']){
 test(service+' review covers all recipients, duplicate retries do not send twice',async()=>{
  const pass=await grant(service),opts=plan();providerRequests=[];
  const prep=await req(service,'prepare',pass,opts);
  assert.equal(prep.status,200);assert.ok(prep.body.proof);assert.equal(prep.body.privateCopies,true);
  assert.equal(providerRequests.length,0);
  const ticket=prep.body.proof;
  assert.equal((await req(service,'execute',pass,opts,{ticket})).status,400);
  assert.equal(providerRequests.length,0);
  assert.equal((await req(service,'execute',pass,{...opts,to:'changed@example.invalid'},{ticket,confirmed:true})).body.review,true);
  assert.equal(providerRequests.length,0);
  signedIn=other;assert.equal((await req(service,'execute',pass,opts,{ticket,confirmed:true})).body.reconnect,true);signedIn=account;
  assert.equal(providerRequests.length,0);
  const sent=await req(service,'execute',pass,opts,{ticket,confirmed:true});
  assert.equal(sent.body.completed,'sent');
  const logged=historyRows.find(x=>x.request_id===opts.requestId);
  assert.equal(logged.action_context,opts.subject);
  assert.equal(logged.actor_email,'signed-in@example.invalid');
  assert.deepEqual(logged.recipient_addresses,expected);
  assert.ok(!Object.hasOwn(logged,'body'));
  assert.equal(providerRequests.length,6);
  assert.deepEqual(sent.body.results,expected.map(address=>({address,status:'sent'})));
  const creates=providerRequests.filter(x=>!x.url.endsWith('/send'));
  assert.equal(creates.length,3);
  if(service==='google-mail'){
   assert.deepEqual(creates.map(x=>Buffer.from(x.body.message.raw,'base64url').toString('utf8').split('\r\nSubject:')[0]),expected.map(x=>'To: '+x));
   for(const x of creates)assert.ok(!/\r\n(?:Cc|Bcc):/i.test(Buffer.from(x.body.message.raw,'base64url').toString('utf8')));
  }else{
   assert.deepEqual(creates.map(x=>x.body.toRecipients.map(r=>r.emailAddress.address)),expected.map(x=>[x]));
   assert.ok(creates.every(x=>!x.body.ccRecipients&&!x.body.bccRecipients));
  }
  const repeated=await req(service,'execute',pass,opts,{ticket,confirmed:true});
  assert.equal(repeated.body.completed,'sent');assert.equal(providerRequests.length,6);
  const invalid=await req(service,'prepare',pass,{...opts,requestId:crypto.randomUUID(),to:'a@example.invalid\r\nBcc: bad@example.invalid'});
  assert.equal(invalid.status,400);assert.equal(providerRequests.length,6);
 });
}
test('reply proof remains restricted to one exact recipient',async()=>{
 const pass=await grant('google-mail');
 const result=await req('google-mail','prepare',pass,{...plan(),replyTo:'fixture-message',replyProof:'fixture-proof'});
 assert.equal(result.status,400);
});

for(const service of ['google-mail','outlook-mail']){
 test(service+' saves separate private drafts, never sends them',async()=>{
  providerRequests=[];
  const pass=await grant(service),opts={...plan(),mode:'draft'};
  const prep=await req(service,'prepare',pass,opts);
  const res=await req(service,'execute',pass,opts,{ticket:prep.body.proof,confirmed:true});
  assert.equal(res.body.completed,'saved');
  assert.equal(providerRequests.length,3);
  const addresses=providerRequests.map(x=>service==='google-mail'?Buffer.from(x.body.message.raw,'base64url').toString('utf8').split('\r\n')[0].slice(4):x.body.toRecipients.map(r=>r.emailAddress.address).join(','));
  assert.deepEqual(addresses,expected);
 });
 test(service+' stops on partial failure and never replays the batch',async()=>{
  providerRequests=[];
  const addresses=[...expected,'delta@fiction.invalid','epsilon@fiction.invalid'];
  const pass=await grant(service),opts={...plan(),to:addresses.join(', ')};
  const prep=await req(service,'prepare',pass,opts);
  failAddress=expected[1];
  try{
   const res=await req(service,'execute',pass,opts,{ticket:prep.body.proof,confirmed:true});
   assert.equal(res.body.uncertain,true);
   assert.equal(res.body.completed,undefined);
   assert.deepEqual(res.body.results.map(x=>x.status),['sent','failed','sent','sent','not_attempted']);
   const writes=providerRequests.length;
   assert.equal(writes,7);
   const replay=await req(service,'execute',pass,opts,{ticket:prep.body.proof,confirmed:true});
   assert.equal(replay.body.uncertain,true);
   assert.equal(providerRequests.length,writes);
  }finally{failAddress=''}
 });
 test(service+' single recipient remains a single copy',async()=>{
  providerRequests=[];
  const pass=await grant(service),opts={...plan(),to:expected[0]};
  const prep=await req(service,'prepare',pass,opts);
  assert.equal(prep.body.privateCopies,false);
  const res=await req(service,'execute',pass,opts,{ticket:prep.body.proof,confirmed:true});
  assert.equal(res.body.completed,'sent');assert.equal(providerRequests.length,2);
 });
}
test('50-recipient Gmail batch creates and sends 50 unique private copies',async()=>{
 providerRequests=[];
 const pass=await grant('google-mail'),addresses=Array.from({length:50},(_,i)=>'person'+i+'@fiction.invalid'),opts={...plan(),to:addresses.join(', ')};
 const prep=await req('google-mail','prepare',pass,opts);
 const res=await req('google-mail','execute',pass,opts,{ticket:prep.body.proof,confirmed:true});
 assert.equal(res.body.completed,'sent');
 assert.equal(providerRequests.length,100);
 const drafts=providerRequests.filter(x=>!x.url.endsWith('/send'));
 assert.deepEqual(drafts.map(x=>Buffer.from(x.body.message.raw,'base64url').toString('utf8').split('\r\n')[0]),addresses.map(x=>'To: '+x));
 const ids=providerRequests.filter(x=>x.url.endsWith('/send')).map(x=>x.body.id);
 assert.equal(new Set(ids).size,50);
});
