import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const helper=await readFile(new URL('../supabase/functions/_shared/booking-handoff.js',import.meta.url),'utf8');
const writer=await readFile(new URL('../supabase/functions/_shared/built-in-draft.js',import.meta.url),'utf8');
const backend=(await readFile(new URL('../supabase/functions/_shared/google.js',import.meta.url),'utf8'))
 .replace('./built-in-draft.js','data:text/javascript;base64,'+Buffer.from(writer).toString('base64'))
 .replace('./booking-handoff.js','data:text/javascript;base64,'+Buffer.from(helper).toString('base64'))+"\nexport {protect};";
const {createGoogle,protect}=await import('data:text/javascript;base64,'+Buffer.from(backend).toString('base64'));
const now=Date.now(), start=Math.floor(now/60000)*60000+86400000,end=start+1800000;
const id='fixture',subject='acct-1',session='fake-session',linkedAt='fake-linked',email='pilot@example.net';
const secret='fixture-secret|fixture-service';
const basic={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',
 GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture-secret'};
const auth='Bearer aaa.'+Buffer.from(JSON.stringify({sub:id,session_id:session})).toString('base64url')+'.zzz';
const link={email,subject,linked_at:linkedAt};
const cap={user_id:id,subject,ticket:session,purpose:'google-create:'+linkedAt};
const pass=await protect(secret,cap,JSON.stringify({email,subject,until:now+60000,token:'mock-calendar'}));
const bookingContext={user_id:id,subject,ticket:linkedAt,purpose:'gmail-booking-v1'};
const bookingProof=await protect(secret,bookingContext,JSON.stringify({
 threadId:'thread-x',slots:[{start,end},{start:start+86400000,end:end+86400000}],until:now+60000}));
const options={title:'Client call',description:'',start,end,requestId:'a'.repeat(36),bookingProof};
test('live-route contract: approval, last-minute busy block, one idempotent hold',async()=>{
 let mode='free',checks=0,writes=0,stored=null;
 const savedFetch=globalThis.fetch;
 globalThis.fetch=async(url,input={})=>{
  const u=new URL(url),js=(x,status=200)=>Response.json(x,{status});
  if(u.pathname==='/auth/v1/user')return js({id});
  if(u.pathname==='/rest/v1/eazn_google_links')return js([link]);
  if(u.hostname!=='www.googleapis.com')throw Error('Unexpected outbound route '+u.hostname);
  if(u.pathname.endsWith('/events')){
   if(input.method==='POST'){
    const event=JSON.parse(input.body);assert.equal(event.attendees,undefined);assert.equal(event.start.dateTime,new Date(start).toISOString());
    writes++;stored=event;return js(event);
   }
   checks++;return js({items:mode==='busy'?[{status:'confirmed'}]:[]});
  }
  return stored&&u.pathname.endsWith('/'+stored.id)?js(stored):js({},404);
 };
 const {connection}=createGoogle(k=>basic[k]);
 const req=async(action,fields={})=>(await connection(new Request('https://fixture.invalid/functions/v1/google-connection',{
  method:'POST',headers:{Origin:'https://eazn.com.ng',Authorization:auth},body:JSON.stringify({service:'google-create',action,pass,options,...fields})}))).json();
 try{
  const malformed=await req('prepare',{options:{...options,start:start+60000,end:end+60000}});assert.equal(malformed.bookingUnavailable,true);assert.equal(checks,0);
  const draft=await req('prepare');assert.ok(draft.proof);assert.equal(writes,0);assert.equal(checks,1);
  const before=await req('create',{ticket:draft.proof});assert.equal(before.created,undefined);assert.equal(writes,0);
  mode='busy';
  const conflict=await req('create',{ticket:draft.proof,confirmed:true});assert.deepEqual(conflict,{bookingConflict:true});assert.equal(writes,0);assert.equal(checks,2);
  mode='free';
  const fresh=await req('prepare');assert.ok(fresh.proof);
  const confirmed=await req('create',{ticket:fresh.proof,confirmed:true});assert.equal(confirmed.created,true);assert.equal(writes,1);
  const again=await req('create',{ticket:fresh.proof,confirmed:true});assert.equal(again.alreadyBooked,true);assert.equal(writes,1);
  const newDraft=await req('prepare');assert.equal(newDraft.alreadyBooked,true);assert.equal(writes,1);
 }finally{globalThis.fetch=savedFetch}
});

test('Google Meet request is applied only to the approved new or previously saved hold, without invitations',async()=>{
 const old=globalThis.fetch;
 let writes=0,patches=0,checks=0,stored=null,addedMeet=false;
 globalThis.fetch=async(url,input={})=>{
  const u=new URL(url),js=(x,status=200)=>Response.json(x,{status});
  if(u.pathname==='/auth/v1/user')return js({id});
  if(u.pathname==='/rest/v1/eazn_google_links')return js([link]);
  if(u.hostname!=='www.googleapis.com')throw Error('Unexpected outbound route');
  if(u.pathname.endsWith('/events')){
   if(input.method==='POST'){
    const event=JSON.parse(input.body);
    assert.equal(event.attendees,undefined);
    assert.equal(u.searchParams.get('sendUpdates'),'none');
    if(event.conferenceData){
     assert.equal(u.searchParams.get('conferenceDataVersion'),'1');
     assert.equal(event.conferenceData.createRequest.conferenceSolutionKey.type,'hangoutsMeet');
     event.conferenceData.entryPoints=[{entryPointType:'video',uri:'https://meet.google.com/abc-defg-hij'}];
    }
    writes++;stored={...event,etag:'"etag-test"',organizer:{self:true},htmlLink:'https://calendar.google.com/calendar/event?eid=trial'};return js(stored);
   }
   checks++;return js({items:[]});
  }
  if(input.method==='PATCH'){
   assert.ok(stored&&u.pathname.endsWith('/'+stored.id));
   assert.equal(input.headers['If-Match'],'"etag-test"');
   assert.equal(u.searchParams.get('conferenceDataVersion'),'1');
   assert.equal(u.searchParams.get('sendUpdates'),'none');
   assert.equal(JSON.parse(input.body).conferenceData.createRequest.conferenceSolutionKey.type,'hangoutsMeet');
   patches++;addedMeet=true;
   stored.conferenceData={entryPoints:[{entryPointType:'video',uri:'https://meet.google.com/abc-defg-hij'}]};
   return js(stored);
  }
  return stored&&u.pathname.endsWith('/'+stored.id)?js(stored):js({},404);
 };
 const {connection}=createGoogle(k=>basic[k]);
 const req=async(action,fields={})=>(await connection(new Request('https://fixture.invalid/functions/v1/google-connection',{
  method:'POST',headers:{Origin:'https://eazn.com.ng',Authorization:auth},body:JSON.stringify({service:'google-create',action,pass,options,...fields})}))).json();
 try{
  const d=await req('prepare');await req('create',{confirmed:true,ticket:d.proof});
  assert.equal(writes,1);assert.equal(patches,0);
  const meet={...options,conference:'meet'};
  const upgrade=await req('prepare',{options:meet});assert.ok(upgrade.proof);assert.equal(patches,0);
  const denied=await req('create',{options:meet,ticket:upgrade.proof});assert.equal(denied.created,undefined);assert.equal(patches,0);
  const upgraded=await req('create',{options:meet,ticket:upgrade.proof,confirmed:true});assert.equal(upgraded.alreadyBooked,true);
  assert.equal(upgraded.joinUrl,'https://meet.google.com/abc-defg-hij');assert.ok(upgraded.eventUrl);
  assert.equal(writes,1);assert.equal(patches,1);assert.equal(addedMeet,true);
  const again=await req('prepare',{options:meet});assert.ok(again.joinUrl);assert.equal(patches,1);assert.equal(writes,1);
  stored=null;const meetNew=await req('prepare',{options:meet});
  const newBooking=await req('create',{options:meet,ticket:meetNew.proof,confirmed:true});
  assert.equal(writes,2);assert.equal(patches,1);assert.ok(newBooking.joinUrl);
 }finally{globalThis.fetch=old}
});

test('saved Google booking permission reuses only verified Calendar write access, and forget invalidates it',async()=>{
 const old=globalThis.fetch;
 const key={user_id:id,subject,ticket:linkedAt,purpose:'saved-google-calendar-write-v1'};
 const encrypted=await protect(secret,key,'offline-refresh');
 const writingScope='https://www.googleapis.com/auth/calendar.events.owned';
 let value=encrypted, granted=writingScope, providerSubject=subject,calls=0, calendarWrites=0;
 globalThis.fetch=async(target,opts={})=>{
  const u=new URL(target);
  if(u.pathname==='/auth/v1/user')return Response.json({id});
  if(u.pathname==='/rest/v1/eazn_google_links'){
   assert.equal(u.searchParams.get('user_id'),'eq.'+id);
   if(opts.method==='PATCH')value=JSON.parse(opts.body).calendar_write_sealed;
   return Response.json([{...link,calendar_write_sealed:value,calendar_sealed:'separate-read-only-binding'}]);
  }
  if(u.pathname==='/rest/v1/eazn_google_requests'&&opts.method==='DELETE')return Response.json([]);
  if(u.hostname==='oauth2.googleapis.com'){
   assert.equal(opts.body.get('refresh_token'),'offline-refresh');calls++;
   return Response.json({access_token:'write-token',expires_in:3600,scope:granted});
  }
  if(u.hostname==='openidconnect.googleapis.com')return Response.json({sub:providerSubject,email_verified:true});
  if(u.hostname==='www.googleapis.com'){
   if(opts.method==='POST'||opts.method==='PATCH')calendarWrites++;
   return u.pathname.endsWith('/events')?Response.json({items:[]}):Response.json({}, {status:404});
  }
  throw Error('Unexpected route');
 };
 const {connection}=createGoogle(k=>basic[k]);
 const req=async(action,extra={})=>(await connection(new Request('https://fixture.invalid/functions/v1/google-connection',{
  method:'POST',headers:{Origin:'https://eazn.com.ng',Authorization:auth},body:JSON.stringify({service:'google-create',action,options,...extra})
 }))).json();
 try{
  assert.deepEqual(await req('status'),{saved:true});
  granted=writingScope+'.readonly';
  assert.deepEqual(await req('saved'),{connectRequired:true});
  granted=writingScope;providerSubject='wrong-account';
  assert.deepEqual(await req('saved'),{connectRequired:true});
  providerSubject=subject;
  const restored=await req('saved');assert.ok(restored.pass);assert.equal(restored.saved,true);
  assert.doesNotMatch(JSON.stringify(restored),/offline-refresh|write-token/);
  assert.ok((await req('prepare',{pass:restored.pass})).proof);
  assert.equal(calendarWrites,0);
  assert.deepEqual(await req('forget'),{saved:false});
  assert.deepEqual(await req('prepare',{pass:restored.pass}),{reconnect:true});
  assert.deepEqual(await req('saved'),{connectRequired:true});
  assert.equal(calendarWrites,0);assert.equal(calls,3);
 }finally{globalThis.fetch=old}
});
