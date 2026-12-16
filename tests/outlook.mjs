import assert from 'node:assert/strict';
import {createGoogle} from '../supabase/functions/_shared/google.js';
const base='https://example.invalid',origin='https://eazn.com.ng';
const env={SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:'fixture',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture',MICROSOFT_CLIENT_ID:'ms-id',MICROSOFT_CLIENT_SECRET:'ms-secret'};
const {connection,callback}=createGoogle(k=>env[k]);
let rows=[],reads=0,scope='Calendars.Read',session='s1';
const json=d=>Response.json(d);
globalThis.fetch=async(url,opt={})=>{
 const u=new URL(url);
 if(u.pathname==='/auth/v1/user')return json({id:opt.headers.authorization.slice(7).split(':')[0]});
 if(u.hostname==='login.microsoftonline.com'){
  assert.equal(opt.body.get('client_secret'),'ms-secret');
  assert.equal(opt.body.get('code_verifier'),rows[0].verifier);
  return json({access_token:'private-token',scope,expires_in:3600});
 }
 if(u.hostname==='graph.microsoft.com'){
  assert.equal(opt.headers.Authorization,'Bearer private-token');
  if(u.pathname==='/v1.0/me')return json({id:'ms-sub',mail:'test@example.org'});
  assert.equal(u.pathname,'/v1.0/me/calendarView');
  assert.equal(opt.method||'GET','GET');assert.equal(opt.headers.Prefer,'outlook.timezone="UTC"');
  assert.ok(u.searchParams.has('startDateTime'));reads++;
  return json({value:[{subject:'Meeting',start:{dateTime:'2026-12-17T10:00:00.0000000',timeZone:'UTC'},end:{dateTime:'2026-12-17T11:00:00.0000000',timeZone:'UTC'},showAs:'busy'}]});
 }
 const table=u.pathname.endsWith('_links')?[]:rows;
 const matches=table.filter(r=>[...u.searchParams].every(([k,v])=>k==='select'||(v.startsWith('eq.')?r[k]===v.slice(3):v==='is.null'?!r[k]:v==='not.is.null'?!!r[k]:v.startsWith('gt.')?r[k]>v.slice(3):r[k]<=v.slice(4))));
 const body=opt.body&&JSON.parse(opt.body);
 if(opt.method==='POST'){table.push(body);return json([body])}
 if(opt.method==='PATCH')matches.forEach(r=>Object.assign(r,body));
 if(opt.method==='DELETE')matches.forEach(r=>table.splice(table.indexOf(r),1));
 return json(matches);
};
const call=async(body,user='one',sid='s1')=>{
 const jwt='test.'+Buffer.from(JSON.stringify({sub:user,session_id:sid})).toString('base64url')+'.test';
 // The auth fixture verifies the token and returns its subject.
 return (await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer '+jwt},body:JSON.stringify({service:'outlook-calendar',...body})}))).json();
};
// Override auth identity decoding for fixture tokens.
const fetchFixture=globalThis.fetch;
globalThis.fetch=async(url,opt={})=>{
 if(new URL(url).pathname==='/auth/v1/user'){
  const jwt=opt.headers.authorization.slice(7);
  return json({id:JSON.parse(Buffer.from(jwt.split('.')[1],'base64url')).sub});
 }
 return fetchFixture(url,opt);
};
const start=await call({action:'start'}),params=new URL(start.url).searchParams;
assert.equal(params.get('scope'),'openid profile email User.Read Calendars.Read');
assert.ok(!params.get('scope').includes('ReadWrite'));
assert.equal((await callback(new Request(base+'?code=test&state='+params.get('state')))).status,200);
const options={from:Date.now(),to:Date.now()+86400000};
const result=await call({action:'authorize',ticket:start.ticket,options});
assert.equal(result.items[0].title,'Meeting');assert.ok(result.pass);assert.ok(!JSON.stringify(result).includes('private-token'));
assert.equal(rows.length,0);
assert.equal((await call({action:'authorize',ticket:start.ticket,options})).pending,true);
const before=reads;
assert.equal((await call({action:'reuse',pass:result.pass,options},'two')).reconnect,true);
assert.equal((await call({action:'reuse',pass:result.pass,options},'one','other-session')).reconnect,true);
assert.equal(reads,before);
assert.equal((await call({action:'reuse',pass:result.pass,options})).items.length,1);
assert.equal((await call({action:'reuse',pass:result.pass,options:{from:0,to:1}})).error,'preview_unavailable');
assert.equal(reads,before+1);
console.log('Outlook read consent, Graph preview, session isolation, replay and range checks passed');
