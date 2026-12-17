import assert from 'node:assert/strict';
import {createGoogle} from '../supabase/functions/_shared/google.js';
const base='https://example.invalid',origin='https://eazn.com.ng',scope='https://www.googleapis.com/auth/gmail.compose';
const {connection,callback}=createGoogle(k=>({SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:'test-key',
 GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-secret'}[k]));
const links=[{user_id:'one',subject:'google-one',email:'one@example.org',linked_at:'2026-12-17T00:00:00Z'}],rows=[];
let verifiedSub='google-one',revoked=false,refreshCalls=0,mailCalls=0;
const token=session=>'x.'+Buffer.from(JSON.stringify({sub:'one',session_id:session})).toString('base64url')+'.x';
globalThis.fetch=async(url,opts={})=>{
 const u=new URL(url),json=d=>Response.json(d);
 if(u.pathname==='/auth/v1/user')return json({id:'one'});
 if(u.hostname==='oauth2.googleapis.com'){
  if(opts.body.get('grant_type')==='refresh_token'){
   refreshCalls++;assert.equal(opts.body.get('refresh_token'),'fixture-refresh');
   return revoked?Response.json({error:'invalid_grant'},{status:400}):json({access_token:'fixture-access',scope,expires_in:3600});
  }
  return json({access_token:'fixture-access',scope,expires_in:3600,refresh_token:'fixture-refresh'});
 }
 if(u.hostname==='openidconnect.googleapis.com')return json({sub:verifiedSub,email:'one@example.org',email_verified:true});
 if(u.hostname==='gmail.googleapis.com'){mailCalls++;throw Error('No live mail operations in tests');}
 const table=u.pathname.endsWith('eazn_google_links')?links:rows;
 const matches=table.filter(r=>[...u.searchParams].every(([k,v])=>k==='select'||(v.startsWith('eq.')?r[k]===v.slice(3):
  v==='is.null'?r[k]==null:v==='not.is.null'?r[k]!=null:v.startsWith('gt.')?r[k]>v.slice(3):r[k]<=v.slice(4))));
 const body=opts.body&&JSON.parse(opts.body);
 if(opts.method==='POST'){table.push(body);return json([body])}
 if(opts.method==='PATCH')matches.forEach(r=>Object.assign(r,body));
 if(opts.method==='DELETE')matches.forEach(r=>table.splice(table.indexOf(r),1));
 return json(matches);
};
async function act(action,extra={},session='a'){
 return (await connection(new Request(base,{method:'POST',headers:{origin,authorization:'Bearer '+token(session)},
  body:JSON.stringify({service:'google-mail',action,...extra})}))).json();
}
assert.equal((await act('saved')).connectRequired,true);
const {url,ticket}=await act('start',{keep:true});
const params=new URL(url).searchParams;
assert.equal(params.get('access_type'),'offline');assert.match(params.get('prompt'),/consent/);
assert.equal((await callback(new Request(base+'?code=fixture&state='+params.get('state')))).status,200);
const first=await act('authorize',{ticket});
assert.ok(first.pass);assert.ok(links[0].gmail_compose_sealed);assert.ok(!links[0].gmail_compose_sealed.includes('fixture-refresh'));
assert.ok(!JSON.stringify(first).includes('fixture-refresh'));
assert.equal((await act('status')).saved,true);
const second=await act('saved',{},'b');
assert.ok(second.pass);assert.equal(refreshCalls,1);
const options={to:'other@example.org',subject:'Re: Review',body:'Thank you.',mode:'send',requestId:crypto.randomUUID()};
assert.ok((await act('prepare',{pass:first.pass,options},'b')).reconnect);
const prepared=await act('prepare',{pass:second.pass,options},'b');assert.ok(prepared.proof);
const unconfirmed=await act('execute',{pass:second.pass,options,ticket:prepared.proof,confirmed:false},'b');
assert.ok(!unconfirmed.completed);assert.equal(mailCalls,0);
verifiedSub='different';assert.equal((await act('saved')).connectRequired,true);
verifiedSub='google-one';revoked=true;assert.equal((await act('saved')).connectRequired,true);
assert.equal(links[0].gmail_compose_sealed,null);
await act('forget');assert.equal((await act('status')).saved,false);
console.log('Saved Gmail sending consent, session binding, identity, revocation and confirmation passed');
