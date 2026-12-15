import assert from 'node:assert/strict';
import {createGoogle} from '../supabase/functions/_shared/google.js';
const origin='https://eazn.com.ng', base='https://example.invalid';
const {connection,callback}=createGoogle(k=>({SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:'fixture',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture'}[k]));
let rows=[],links=[],verified=false;
globalThis.fetch=async (url,options)=>{
 const u=new URL(url), json=d=>Response.json(d);
 if(u.pathname==='/auth/v1/user')return json({id:options.headers.authorization.slice(7)});
 if(u.hostname==='oauth2.googleapis.com'){
   assert.equal(options.body.get('code_verifier'),rows[0].verifier);
   return json({access_token:'fake'});
 }
 if(u.hostname==='openidconnect.googleapis.com')return json({sub:'google-user',email:'example@example.org',email_verified:verified});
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
