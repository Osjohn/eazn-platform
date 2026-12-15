import assert from 'node:assert/strict';
import {createGoogle} from '../supabase/functions/_shared/google.js';
const origin='https://eazn.com.ng', base='https://example.invalid';
const {connection,callback}=createGoogle(k=>({SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:'fixture',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture'}[k]));
let query;
let granted='',subject='google-user',reads=0;
let rows=[],links=[],verified=false;
globalThis.fetch=async (url,options)=>{
 const u=new URL(url), json=d=>Response.json(d);
 if(u.pathname==='/auth/v1/user')return json({id:options.headers.authorization.slice(7)});
 if(u.hostname==='oauth2.googleapis.com'){
   assert.equal(options.body.get('code_verifier'),rows[0].verifier);
   return json({access_token:'fake',scope:granted,expires_in:3600});
 }
 if(u.hostname==='openidconnect.googleapis.com')return json({sub:subject,email:'example@example.org',email_verified:verified});
 if(['gmail.googleapis.com','www.googleapis.com'].includes(u.hostname)){
  assert.equal(options.method||'GET','GET');
  assert.equal(options.headers.Authorization,'Bearer fake');
  reads++;
  if(u.pathname.endsWith('/messages')){
   query=u.searchParams;
   return json({messages:[{id:'example'}]});
  }
  if(u.pathname.endsWith('/messages/example')){
   assert.equal(u.searchParams.get('format'),'metadata');
   return json({snippet:'Preview',payload:{headers:[{name:'Subject',value:'Test'}]}});
  }
  assert.ok(u.pathname.endsWith('/primary/events'));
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
