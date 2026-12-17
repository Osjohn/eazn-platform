import assert from 'node:assert/strict';
import {createGoogle} from '../supabase/functions/_shared/google.js';
const origin='https://eazn.com.ng', base='https://example.invalid';
const {connection,callback}=createGoogle(k=>({SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:'fixture',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture'}[k]));
let query,offline=false,expired=false;
let granted='',subject='google-user',reads=0;
let rows=[],links=[],verified=false;
globalThis.fetch=async (url,options)=>{
 const u=new URL(url), json=d=>Response.json(d);
 if(u.pathname==='/auth/v1/user'){
  const jwt=options.headers.authorization.slice(7);
  return json({id:jwt.startsWith('test.')?JSON.parse(Buffer.from(jwt.split('.')[1],'base64url')).sub:jwt});
 }
 if(u.hostname==='oauth2.googleapis.com'){
   if(options.body.get('grant_type')==='refresh_token'){
     assert.equal(options.body.get('refresh_token'),'never-expose');
     if(expired)return Response.json({error:'invalid_grant'},{status:400});
     return json({access_token:'fake',scope:granted,expires_in:3600});
   }
   assert.equal(options.body.get('code_verifier'),rows[0].verifier);
   return json({access_token:'fake',scope:granted,expires_in:3600,refresh_token:offline?'never-expose':undefined});
 }
 if(u.hostname==='openidconnect.googleapis.com')return json({sub:subject,email:'example@example.org',email_verified:verified});
 if(['gmail.googleapis.com','www.googleapis.com'].includes(u.hostname)){
  assert.equal(options.method||'GET','GET');
  assert.equal(options.headers.Authorization,'Bearer fake');
  reads++;
  if(u.pathname.endsWith('/messages')){
   query=u.searchParams;
   if(query.get('q')==='from:"Netflix"'){
    assert.deepEqual(query.getAll('labelIds'),['INBOX','UNREAD']);
    assert.ok(!query.has('fields'));
    return json({resultSizeEstimate:0});
   }
   if(query.get('q')==='from:"Offline"')return new Response(null,{status:503});
   return json({messages:[{id:'example'}]});
  }
  if(u.pathname.endsWith('/messages/example')){
   assert.equal(u.searchParams.get('format'),'metadata');
   return json({snippet:'Preview',payload:{headers:[{name:'Subject',value:'Test'}]}});
  }
  assert.ok(u.pathname.endsWith('/primary/events'));
  if(u.searchParams.get('maxResults')==='50'){
   assert.equal(u.searchParams.get('timeMin'),new Date(now*1000).toISOString());
   assert.equal(u.searchParams.get('timeMax'),new Date(now*1000+86400000).toISOString());
   return json({items:[{summary:'Free',transparency:'transparent'},{status:'cancelled'}],nextPageToken:'more'});
  }
  assert.equal(u.searchParams.get('maxResults'),'5');
  return json({items:[{summary:'Meeting'}]});
 }
 const table=u.pathname.endsWith('_links')?links:rows;
 const match=table.filter(r=>[...u.searchParams].every(([k,v])=>k==='select'||(v.startsWith('eq.')?r[k]===v.slice(3):v==='is.null'?!r[k]:v==='not.is.null'?!!r[k]:v.startsWith('gt.')?r[k]>v.slice(3):r[k]<=v.slice(4))));
 const body=options.body&&JSON.parse(options.body);
 if(options.method==='POST'){table.push(body);return json([body])}
 if(options.method==='PATCH')match.forEach(r=>Object.assign(r,body));
 if(options.method==='DELETE')match.forEach(r=>table.splice(table.indexOf(r),1));
 return json(match);
};
const call=async(action,ticket,id='one')=>(await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer '+id},body:JSON.stringify({action,ticket})}))).json();
assert.equal((await connection(new Request(base,{method:'POST',headers:{origin}}))).status,401);
assert.equal((await connection(new Request(base))).status,403);
const {ticket,url}=await call('start');
const params=new URL(url).searchParams;
assert.equal(params.get('scope'),'openid email');
const finish=()=>callback(new Request(base+'?code=fixture&state='+params.get('state')));
assert.equal((await finish()).status,400);
verified=true;
assert.equal((await finish()).status,200);
assert.equal((await finish()).status,400);
assert.equal((await call('confirm',ticket,'other')).pending,true);
assert.equal((await call('review',ticket)).review,'example@example.org');
assert.equal(links.length,0);
assert.equal((await call('confirm',ticket)).connected,true);
assert.equal(rows.length,0);
assert.equal((await call('status',null,'other')).connected,false);
assert.equal((await call('disconnect')).connected,false);
assert.equal(links.length,0);
assert.equal((await call('confirm',ticket)).pending,true);
await call('start');rows[0].expires_at='2000-01-01';
assert.equal((await call('review',ticket)).pending,true);
console.log('Identity, isolation, approval, replay and disconnect checks passed');
rows.length=0;
links.push({user_id:'one',subject,email:'one@example.org'},{user_id:'two',subject:'another',email:'two@example.org'});
for(const service of ['gmail','calendar']){
 const request=async(action,ticket,user='one',purpose=service)=>(await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer '+user},body:JSON.stringify({action,ticket,service:purpose})}))).json();
 const {url,ticket}=await request('start');
 const params=new URL(url).searchParams;
 const scope=params.get('scope');
 assert.equal(scope,'openid email https://www.googleapis.com/auth/'+(service==='gmail'?'gmail.readonly':'calendar.events.owned.readonly'));
 const finish=()=>callback(new Request(base+'?code=fixture&state='+params.get('state')));
 granted='';
 assert.equal((await finish()).status,400);
 granted=scope;subject='another';
 assert.equal((await finish()).status,400);
 subject='google-user';
 assert.equal((await finish()).status,200);
 assert.ok(rows[0].sealed && !JSON.stringify(rows).includes('fake'));
 const before=reads;
 assert.ok((await request('read',ticket,'two')).pending);
 assert.ok((await request('read',ticket,'one',service==='gmail'?'calendar':'gmail')).pending);
 assert.ok((await request('read','x'.repeat(43))).pending);
 const expiry=rows[0].expires_at;
 rows[0].expires_at='2001-01-01';
 assert.ok((await request('read',ticket)).pending);
 rows[0].expires_at=expiry;
 assert.equal(before,reads);
 const result=await request('read',ticket);
 if(service==='gmail')assert.deepEqual(query.getAll('labelIds'),['INBOX']);
 assert.equal(result.items[0].title,service==='gmail'?'Test':'Meeting');
 assert.equal(rows.length,0);
 assert.ok((await request('read',ticket)).pending);
}
console.log('Read-only scopes, identity matching, encrypted storage, expiry and replay passed');
const now=Math.floor(Date.now()/1000);
for(const filter of ['recent','unread','important','today','week','last']){
 const options={filter,count:10,after:now-86400,before:now,sender:filter==='last'?'David':''};
 const request=async(action,ticket)=>(await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer one'},body:JSON.stringify({action,ticket,service:'gmail',options})}))).json();
 const {url,ticket}=await request('start');
 const params=new URL(url).searchParams;
 granted=params.get('scope');
 assert.equal((await callback(new Request(base+'?code=demo&state='+params.get('state')))).status,200);
 const result=await request('read',ticket);
 assert.equal(result.items.length,1);
 assert.equal(query.get('maxResults'),'10');
 assert.deepEqual(query.getAll('labelIds'),['unread','important'].includes(filter)?['INBOX',filter.toUpperCase()]:['INBOX']);
 if(['today','week','last'].includes(filter))assert.equal(query.get('q'),(filter==='last'?'from:"David" ':'')+'after:'+(now-86401)+' before:'+now);
 else assert.equal(query.get('q'),null);
}
console.log('Gmail label, count, date and sender queries passed');
{
const bearer=(user,sid)=>'test.'+Buffer.from(JSON.stringify({sub:user,session_id:sid})).toString('base64url')+'.test';
const tabCall=async(body,user='one',sid='s1')=>(await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer '+bearer(user,sid)},body:JSON.stringify({service:'gmail',...body})}))).json();
const start=await tabCall({action:'start'});
const params=new URL(start.url).searchParams;
assert.equal(params.get('access_type'),'online');
granted=params.get('scope');
assert.equal((await callback(new Request(base+'?code=test&state='+params.get('state')))).status,200);
const grant=await tabCall({action:'read',ticket:start.ticket,reuse:true});
assert.ok(grant.pass && grant.until>Date.now() && !JSON.stringify(grant).includes('fake'));
assert.equal(rows.length,0);
const repeat={action:'reuse',pass:grant.pass,options:{filter:'unread',count:10}};
assert.equal((await tabCall(repeat)).items[0].title,'Test');
assert.equal(query.get('maxResults'),'10');
const lastReads=reads;
assert.ok((await tabCall(repeat,'two','s1')).reconnect);
assert.ok((await tabCall(repeat,'one','s2')).reconnect);
assert.ok((await tabCall({...repeat,pass:'broken'})).reconnect);
const orig=Date.now;
Date.now=()=>grant.until+1;
assert.ok((await tabCall(repeat)).reconnect);
Date.now=orig;
assert.equal(reads,lastReads);
console.log('Tab-only Gmail reuse, session mismatch, tampering and expiry passed');
}
{
 offline=true;
 links[0].linked_at='2026-12-15T12:00:00+00:00';
 const act=async(action,data={},user='one')=>(await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer '+user},body:JSON.stringify({service:'gmail',action,...data})}))).json();
 async function optIn(){
  const {url,ticket}=await act('start',{keep:true});
  const params=new URL(url).searchParams;
  assert.equal(params.get('access_type'),'offline');
  assert.match(params.get('prompt'),/consent/);
  granted=params.get('scope');
  assert.equal((await callback(new Request(base+'?code=test&state='+params.get('state')))).status,200);
  assert.ok(!JSON.stringify(rows).includes('never-expose'));
  const result=await act('read',{ticket,keep:true,reuse:true});
  assert.ok(result.saved && !result.pass && !JSON.stringify(result).includes('never-expose'));
  assert.ok(links[0].gmail_sealed && !links[0].gmail_sealed.includes('never-expose'));
 }
 await optIn();
 assert.equal((await act('status',{service:'identity'})).saved,true);
 assert.equal((await act('saved')).items[0].title,'Test');
 assert.deepEqual((await act('saved',{options:{filter:'unread',sender:'Netflix'}})).items,[]);
 assert.equal((await act('saved',{options:{sender:'Offline'}})).error,'preview_unavailable');
 const before=reads;
 assert.ok((await act('saved',{},'two')).reconnect);
 subject='mismatch';
 assert.ok((await act('saved')).reconnect);
 subject='google-user';
 assert.equal(before,reads);
 await act('forget');
 assert.equal(links[0].gmail_sealed,null);
 assert.ok((await act('saved')).reconnect);
 await optIn();
 expired=true;
 assert.ok((await act('saved')).reconnect);
 assert.equal(links[0].gmail_sealed,null);
 console.log('Persistent Gmail opt-in, identity checks, removal and expiry passed');
}
{
 expired=false;
 offline=true;
 const cal=async(action,data={},user='one')=>(await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer '+user},body:JSON.stringify({service:'calendar',action,...data})}))).json();
 const link=links.find(l=>l.user_id==='one');
 link.gmail_sealed='other-service';
 const {url,ticket}=await cal('start',{keep:true});
 const params=new URL(url).searchParams;
 assert.equal(params.get('access_type'),'offline');
 granted=params.get('scope');
 assert.equal(granted,'openid email https://www.googleapis.com/auth/calendar.events.owned.readonly');
 assert.equal((await callback(new Request(base+'?code=test&state='+params.get('state')))).status,200);
 assert.ok(!(await cal('read',{ticket,keep:true},'two')).calendarSaved);
 const first=await cal('read',{ticket,keep:true});
 assert.ok(first.calendarSaved && first.items[0].title==='Meeting');
 assert.ok(link.calendar_sealed && !JSON.stringify(link).includes('never-expose'));
 assert.equal((await cal('status',{service:'identity'})).calendarSaved,true);
 const repeated=await cal('saved');
 assert.equal(repeated.items[0].title,'Meeting');
 const windowed=await cal('saved',{options:{period:'today',from:now*1000,to:now*1000+86400000}});
 assert.ok(windowed.more && windowed.items.length===1 && windowed.items[0].free);
 assert.ok(!JSON.stringify(repeated).includes('never-expose'));
 assert.ok((await cal('saved',{},'two')).reconnect);
 const previous=reads;
 subject='wrong';
 assert.ok((await cal('saved')).reconnect);
 subject='google-user';
 assert.equal(previous,reads);
 const saved=link.calendar_sealed;
 await cal('forget');
 assert.equal(link.calendar_sealed,null);
 assert.equal(link.gmail_sealed,'other-service');
 assert.ok((await cal('saved')).reconnect);
 link.calendar_sealed=saved;
 expired=true;
 assert.ok((await cal('saved')).reconnect);
 assert.equal(link.calendar_sealed,null);
 console.log('Calendar access, repeat previews, separation, removal and expiry passed');
}
{
 const prev=globalThis.fetch;
 const writer=createGoogle(k=>({SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:'fixture',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture',MICROSOFT_CLIENT_ID:'mock',MICROSOFT_CLIENT_SECRET:'mock'}[k]));
 let writes=0;const recorded=new Map();
 globalThis.fetch=async(url,opts)=>{
  const u=new URL(url);
  if(u.hostname==='login.microsoftonline.com')return Response.json({access_token:'fake',scope:granted,expires_in:3600});
  if(u.hostname==='graph.microsoft.com'&&u.pathname==='/v1.0/me')return Response.json({id:'ms-one',mail:'ms@example.org'});
  if(u.hostname==='graph.microsoft.com'||u.hostname==='www.googleapis.com'){
   if(opts.method!=='POST')return Response.json(recorded.get(u.pathname.split('/').pop()));
   const body=JSON.parse(opts.body);
   assert.ok(!body.attendees);
   const id=body.id||body.transactionId;
   if(recorded.has(id))return new Response(null,{status:409});
   writes++;recorded.set(id,body);
   return Response.json({...body,id});
  }
  return prev(url,opts);
 };
 for(const service of ['google-create','outlook-create']){
  rows=[];verified=true;subject='google-user';offline=false;
  const send=async(action,extra={},user='one')=>(await writer.connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer '+user},body:JSON.stringify({action,service,...extra})}))).json();
  const before=writes;
  const {url,ticket}=await send('start');
  const args=new URL(url).searchParams;
  granted=args.get('scope');
  const done=()=>writer.callback(new Request(base+'?code=test&state='+args.get('state')));
  if(service==='google-create'){
    subject='wrong';assert.equal((await done()).status,400);subject='google-user';
  }
  assert.equal((await done()).status,200);
  assert.ok((await send('authorize',{ticket},'two')).pending);
  const {pass,email}=await send('authorize',{ticket});
  assert.ok(pass&&email);
  assert.ok((await send('authorize',{ticket})).pending);
  const options={title:'Test',description:'Notes',start:1800000000000,end:1800003600000,requestId:crypto.randomUUID()};
  assert.ok((await send('prepare',{pass,options},'two')).reconnect);
  const {proof}=await send('prepare',{pass,options});
  const confirm={pass,options,ticket:proof,confirmed:true};
  assert.ok(!(await send('create',{...confirm,confirmed:false})).created);
  assert.ok((await send('create',{...confirm,options:{...options,title:'Changed'}})).review);
  assert.equal(writes,before);
  assert.ok((await send('create',confirm)).created);
  await send('create',confirm);
  assert.equal(writes,before+1);
 }
 globalThis.fetch=prev;
 console.log('Provider identity, review binding, confirmation and repeat submission checks passed');
}

{
 // Exercise the authenticated preview handler with synthetic provider and database responses.
 const previousFetch=globalThis.fetch;
 rows.length=0;links.length=0;offline=true;expired=false;verified=true;subject='google-user';
 links.push({user_id:'one',subject:'google-user',email:'test@example.org',linked_at:'2026-12-15T12:00:00+00:00'});
 const clock=Date.now(), dueAt=new Date(clock-1000).toISOString();
 const sent={id:'sent-fixture',labelIds:['SENT'],internalDate:String(clock-3*86400000),
  payload:{headers:[{name:'To',value:'recipient@example.org'},{name:'Subject',value:'Re: Proposal'},{name:'Message-ID',value:'<sent@example.org>'}]}};
 let thread=[sent], patches=0;
 const receipts=[{request_id:'fixture-request',follow_up_thread:'fixture-thread',follow_up_message:'sent-fixture',follow_up_due:dueAt}];
 globalThis.fetch=async(url,opts={})=>{
  const u=new URL(url);
  if(u.pathname==='/rest/v1/eazn_action_receipts'){
   assert.equal(u.searchParams.get('user_id'),'eq.one');
   if(opts.method==='PATCH'){
    patches++;assert.equal(JSON.parse(opts.body).follow_up_due,null);return Response.json([]);
   }
   assert.equal(u.searchParams.get('follow_up_subject'),'eq.google-user');
   return Response.json(receipts);
  }
  if(u.hostname==='gmail.googleapis.com'&&u.pathname.endsWith('/threads/fixture-thread')){
   assert.equal(opts.headers.Authorization,'Bearer fake');
   return Response.json({messages:thread});
  }
  return previousFetch(url,opts);
 };
 const act=async(action,extra={})=>(await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer one'},body:JSON.stringify({service:'gmail',action,...extra})}))).json();
 const {url,ticket}=await act('start',{keep:true});
 const args=new URL(url).searchParams;granted=args.get('scope');
 assert.equal((await callback(new Request(base+'?code=test&state='+args.get('state')))).status,200);
 const initial=await act('read',{ticket,keep:true,reuse:true});
 assert.equal(initial.followUps.length,1);
 assert.ok(initial.followUps[0].replyProof);
 assert.equal(initial.followUps[0].messageId,'sent-fixture');
 thread=[sent,{id:'reply-fixture',labelIds:['INBOX'],internalDate:String(clock-1000)}];
 const replied=await act('saved');
 assert.deepEqual(replied.followUps,[]);assert.equal(patches,1);
 thread=[{...sent,internalDate:'invalid'}];
 const incomplete=await act('saved');
 assert.deepEqual(incomplete.followUps,[]);assert.equal(patches,1);
 globalThis.fetch=previousFetch;
 console.log('Authenticated synthetic follow-up preview, reply closure and incomplete thread passed');
}
