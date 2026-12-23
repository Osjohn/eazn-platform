import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGoogle,validMeetingGuests} from '../supabase/functions/google-connection/google.js';
const bytes=x=>new TextEncoder().encode(x), secret='mock|mock-key';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const env=k=>({SUPABASE_URL:'https://supabase.test',SUPABASE_SERVICE_ROLE_KEY:'mock-key',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'mock',MICROSOFT_CLIENT_ID:'fake',MICROSOFT_CLIENT_SECRET:'fake'})[k];
const hash=async value=>Buffer.from(await crypto.subtle.digest('SHA-256',bytes(value))).toString('base64url');
async function grant(ms){
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',bytes('eazn-preview-v1:'+secret)),'AES-GCM',false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12)),subject=ms?'outlook':'google',ticket=await hash('Bearer mock'),purpose=ms?'outlook-create':'google-create:link0';
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(JSON.stringify([id,subject,ticket,purpose]))},key,bytes(JSON.stringify({subject,email:'owner@example.test',token:'fixture',until:Date.now()+1000000})));
 return Buffer.concat([iv,Buffer.from(data)]).toString('base64');
}
const writes=[],logs=[],events={};
const guests=['alice@example.test','bob@example.test'];
const start=Date.now()+3600000,end=start+3600000;
globalThis.fetch=async(url,opt={})=>{
 const u=new URL(url), p=u.pathname, ms=u.hostname==='graph.microsoft.com';
 if(p==='/auth/v1/user')return Response.json({id});
 if(p.endsWith('eazn_workspace_allowed_for_service'))return Response.json(true);
 if(p.endsWith('eazn_google_links'))return Response.json([{subject:'google',email:'owner@example.test',linked_at:'link0'}]);
 if(p.endsWith('eazn_activity_history'))return Response.json([]);
 logs.push([String(url),opt.method||'GET']);
 if(p.endsWith('/calendar'))return Response.json({allowedOnlineMeetingProviders:['teamsForBusiness']});
 if(opt.method==='POST'){
   const data=JSON.parse(opt.body);writes.push([u,data]);const saved=ms?{...data,id:'msevent',changeKey:'v1',isOrganizer:true,onlineMeeting:{joinUrl:'https://teams.microsoft.com/l/meetup-join/fixture'}}:{...data,etag:'"v1"',organizer:{self:true},hangoutLink:'https://meet.google.com/abc-defg-hij'};
   events[ms?'ms':'google']=saved;
   return Response.json(saved);
 }
 if(opt.method==='DELETE'){writes.push([u,null]);return new Response(null,{status:204})}
 const event=events[ms?'ms':'google'];
 if(p.endsWith('/calendarView')||p.endsWith('/events'))return Response.json(ms?{value:[event]}:{items:[event]});
 if(event.id===p.split('/').at(-1))return Response.json(event);
 throw Error('Unexpected '+url);
};
const handler=createGoogle(env).connection;
async function req(ms,action,pass,options,ticket,confirmed=false){
 const response=await handler(new Request('https://supabase.test',{method:'POST',headers:{origin:'https://eazn.com.ng',authorization:'Bearer mock'},body:JSON.stringify({service:ms?'outlook-create':'google-create',action,pass,options,ticket,confirmed})}));
 return [response.status,await response.json()];
}
test('guest validation rejects header injection, malformed and duplicate addresses and >50',()=>{
 assert.deepEqual(validMeetingGuests(guests),guests);
 for(const invalid of [['a@example.test\r\nBcc:bad@example.test'],['foo'],['alice@example.test','ALICE@example.test'],Array.from({length:51},(_,i)=>'p'+i+'@example.test')])assert.equal(validMeetingGuests(invalid),null);
});
for(const ms of [false,true])test((ms?'Outlook':'Google')+' guests bound to review, invitation payload, organizer-only cancellation',async()=>{
 const pass=await grant(ms),details={title:'Fictional meeting',description:'Practice only',start,end,requestId:crypto.randomUUID(),conference:ms?'teams':'meet',joinUrl:'',guests};
 const before=writes.length;
 const [status,prepare]=await req(ms,'prepare',pass,details);
 assert.equal(status,200); assert.ok(prepare.proof,JSON.stringify(prepare));
 assert.equal(writes.length,before);
 assert.equal((await req(ms,'create',pass,details,prepare.proof,false))[0],400);
 assert.equal((await req(ms,'create',pass,{...details,guests:['other@example.test']},prepare.proof,true))[1].review,true);
 assert.equal(writes.length,before);
 const result=(await req(ms,'create',pass,details,prepare.proof,true))[1];assert.equal(result.created,true);
 const [url,payload]=writes.at(-1);
 assert.deepEqual(payload.attendees,ms?guests.map(address=>({emailAddress:{address},type:'required'})):guests.map(email=>({email})));
 if(!ms){assert.equal(url.searchParams.get('sendUpdates'),'all');assert.equal(url.searchParams.get('conferenceDataVersion'),'1')}
 const items=(await req(ms,'find-cancel',pass,{from:start-1000,to:end+1000}))[1].items;
 assert.equal(items[0].guests,2);
 const count=writes.length;
 assert.equal((await req(ms,'cancel',pass,null,items[0].proof,false))[0],400);
 assert.equal(writes.length,count);
 assert.equal((await req(ms,'cancel',pass,null,items[0].proof,true))[1].cancelled,true);
 const [cancel]=writes.at(-1);
 assert.equal(cancel.searchParams.get('sendUpdates'),ms?null:'all');
});
