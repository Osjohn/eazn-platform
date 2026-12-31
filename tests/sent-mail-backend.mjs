import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGoogle} from '../supabase/functions/google-connection/google.js';
import {gmailBody,outlookBody,outlookPreviewUrl,outlookNext} from '../supabase/functions/google-connection/inbox-reading.js';
const ids=['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'];
const bytes=x=>new TextEncoder().encode(x), secret='mock|mock-key';
const env=k=>({SUPABASE_URL:'https://supabase.test',SUPABASE_SERVICE_ROLE_KEY:'mock-key',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'mock',MICROSOFT_CLIENT_ID:'fake',MICROSOFT_CLIENT_SECRET:'fake'})[k];
async function seal(user,subject,ticket,purpose,value){
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',bytes('eazn-preview-v1:'+secret)),'AES-GCM',false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(JSON.stringify([user,subject,ticket,purpose]))},key,bytes(value));
 return btoa(String.fromCharCode(...iv,...new Uint8Array(data)));
}
let user=ids[0],log=[],methods=[],gmailSent=false,recoverMode=false,patches=[],briefMode=false;
const oldIds=['cccccccc-cccc-4ccc-8ccc-cccccccccccc','dddddddd-dddd-4ddd-8ddd-dddddddddddd','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'];

const links=Object.fromEntries(await Promise.all(ids.map(async(id,i)=>[id,{subject:'google'+i,email:'fiction@example.test',linked_at:'link'+i,gmail_sealed:await seal(id,'google'+i,'link'+i,'saved-gmail-v1','refresh')} ])));
const outlookLinks=Object.fromEntries(await Promise.all(ids.map(async(id,i)=>[id,{subject:'outlook'+i,email:'fiction@example.test',sealed_refresh:await seal(id,'outlook'+i,'v1','outlook-inbox-saved-v1','refresh')} ])));
const full='Hello from a fictional account.\n\n'+('This is a long paragraph with a date. '.repeat(500))+'\n> Prior message\nhttps://example.invalid/path';
const briefText='The supplier quote arrived. Delivery takes three days. Please approve by Friday at 5 pm.\nRegards,\nNora';
const payload={mimeType:'text/plain',headers:[{name:'Subject',value:'Invented message'},{name:'From',value:'fiction@example.test'},{name:'To',value:'recipient@example.test'},{name:'Message-ID',value:'fake@message'}],body:{data:Buffer.from(full).toString('base64url')}};
globalThis.fetch=async(url,opt={})=>{
 url=String(url);log.push(url);methods.push([url,opt.method||'GET']);const u=new URL(url),p=u.pathname,i=ids.indexOf(user);
 if(p==='/auth/v1/user')return Response.json({id:user});
 if(p.endsWith('eazn_workspace_allowed_for_service'))return Response.json(true);
 if(p.endsWith('eazn_google_links'))return Response.json([links[user]]);
 if(p.endsWith('eazn_outlook_mail_connections'))return Response.json([outlookLinks[user]]);
 if(p.endsWith('eazn_activity_history')&&recoverMode){
  assert.equal(u.searchParams.get('user_id'),'eq.'+user);
  assert.equal(u.searchParams.get('operation'),'eq.mail-send');
  assert.equal(u.searchParams.get('status'),'eq.completed');
  if(opt.method==='PATCH'){
   assert.equal(u.searchParams.get('request_id'),'eq.'+oldIds[0]);
   assert.equal(u.searchParams.get('action_context'),'is.null');
   assert.equal(u.searchParams.get('recipient_addresses'),'is.null');
   patches.push(JSON.parse(opt.body));return Response.json([{}]);
  }
  return Response.json(user===ids[0]?oldIds.map((request_id,i)=>({request_id,provider:i===2?'outlook':null,action_context:null,recipient_addresses:null})):[]);
 }
 if(p.endsWith('eazn_action_receipts')){
  if(!recoverMode)return Response.json([]);
  assert.equal(u.searchParams.get('user_id'),'eq.'+user);
  assert.equal(u.searchParams.get('follow_up_subject'),'eq.google'+i);
  assert.equal(u.searchParams.get('status'),'eq.sent');
  assert.equal(u.searchParams.get('request_id'),'in.('+oldIds.slice(0,2).join(',')+')');
  return Response.json([{request_id:oldIds[0],follow_up_message:'exact1',follow_up_thread:'thread1'},{request_id:oldIds[1],follow_up_message:'exact2',follow_up_thread:'thread2'}]);
 }
 if(u.hostname==='oauth2.googleapis.com')return Response.json({access_token:'gmail'+i,expires_in:3600,scope:'https://www.googleapis.com/auth/gmail.readonly'});
 if(u.hostname==='openidconnect.googleapis.com')return Response.json({email_verified:true,sub:'google'+i});
 if(u.hostname==='gmail.googleapis.com'){
  assert.equal(opt.headers.Authorization,'Bearer gmail'+i);
  if(recoverMode){
   assert.equal(opt.method||'GET','GET');
   assert.equal(u.searchParams.get('format'),'metadata');
   assert.deepEqual(u.searchParams.getAll('metadataHeaders'),['Subject','To']);
   assert.equal(u.searchParams.get('fields'),'id,threadId,labelIds,payload(headers)');
   assert.match(p,/lookup_does_not_match|\/messages\/exact[12]$/);
   return Response.json({id:p.split('/').at(-1),threadId:'thread1',labelIds:['SENT'],payload});
  }
  if(p.endsWith('/messages')){
   assert.equal(u.searchParams.get('maxResults'),'5');
   gmailSent=u.searchParams.get('labelIds')==='SENT';
   const next=u.searchParams.get('pageToken');
   return Response.json(next?{messages:[{id:'m6',threadId:'t6'}]}:{messages:[1,2,3,4,5].map(n=>({id:'m'+n,threadId:'t'+n})),nextPageToken:'opaque-page'});
  }
  return Response.json({id:p.split('/').at(-1),payload:briefMode?{...payload,body:{data:Buffer.from(briefText).toString('base64url')}}:payload,snippet:'Fictional snippet',internalDate:'1700000000000',labelIds:[gmailSent?'SENT':'INBOX']});
 }
 if(u.hostname==='login.microsoftonline.com')return Response.json({access_token:'ms'+i,scope:'https://graph.microsoft.com/Mail.Read'});
 if(u.hostname==='graph.microsoft.com'){
  if(p.endsWith('/me'))return Response.json({id:'outlook'+i});
  assert.equal(opt.headers.Authorization,'Bearer ms'+i);
  if(p.endsWith('/inbox/messages')||p.endsWith('/sentitems/messages')){
   const sent=p.endsWith('/sentitems/messages');
   assert.equal(u.searchParams.get('$orderby')|| (sent?'sentDateTime desc':'receivedDateTime desc'),sent?'sentDateTime desc':'receivedDateTime desc');
   assert.equal(u.searchParams.get('$top'),'5');
   const first=!u.searchParams.get('$skip');
   return Response.json({value:(first?[1,2,3,4,5]:[6]).map(n=>({id:'ms'+n,subject:'Fiction '+n,bodyPreview:'Preview only',...(briefMode&&u.searchParams.get('$select')?.includes(',body')?{body:{contentType:'text',content:briefText}}:{}),isRead:false,receivedDateTime:'2026-12-22T00:00:00Z',sentDateTime:'2026-12-22T01:00:00Z',toRecipients:[{emailAddress:{address:'recipient@example.test'}}]})),...(first?{'@odata.nextLink':'https://graph.microsoft.com/v1.0/me/mailFolders/'+(sent?'sentitems':'inbox')+'/messages?$top=5&$skip=5'}:{})});
  }
  assert.equal(opt.headers.Prefer,'outlook.body-content-type="text"');
  return Response.json({id:p.split('/').at(-1),body:{contentType:'text',content:full}});
 }
 throw Error('Unexpected '+url);
};
const handler=createGoogle(env).connection;
async function req(service,action,options){
 const response=await handler(new Request('https://supabase.test',{method:'POST',headers:{origin:'https://eazn.com.ng',authorization:'Bearer mock'},body:JSON.stringify({service,action,options})}));
 return [response.status,await response.json()];
}
const plan={summary:true,paged:true,count:5,filter:'recent'};
test('Gmail signed page and body proofs; complete plain text only on demand; reject different linked account',async()=>{
 let [status,first]=await req('gmail','saved',plan);assert.equal(status,200);assert.equal(first.items.length,5);assert.ok(first.cursor);assert.equal(first.providerCursor,undefined);assert(!first.items[0].body);
 let [s,next]=await req('gmail','saved',{...plan,cursor:first.cursor});assert.equal(s,200);assert.equal(next.items.length,1);assert.equal(next.cursor,null);
 log=[];let [bStatus,body]=await req('gmail','saved',{bodyProof:first.items[0].bodyProof});assert.equal(bStatus,200);assert.equal(body.body,full);assert.equal(body.bodyTruncated,false);assert.equal(log.filter(x=>x.includes('gmail.googleapis.com')).length,1);
 user=ids[1];log=[];assert.equal((await req('gmail','saved',{bodyProof:first.items[0].bodyProof}))[0],400);assert(!log.some(x=>x.includes('gmail.googleapis.com')));
 assert.equal((await req('gmail','saved',{...plan,cursor:first.cursor}))[0],400);user=ids[0];
 assert.equal((await req('gmail','saved',{...plan,filter:'unread',cursor:first.cursor}))[0],400);
});
test('Outlook real entrypoint returns pages and body; scoped proofs and existing Mail.Read',async()=>{
 let [status,first]=await req('outlook-inbox','summary-page',{filter:'recent'});assert.equal(status,200);assert.equal(first.items.length,5);assert.ok(first.cursor);assert(!first.items[0].body);
 const [s,next]=await req('outlook-inbox','summary-page',{filter:'recent',cursor:first.cursor});assert.equal(s,200);assert.equal(next.items.length,1);assert.equal(next.cursor,null);
 const [bStatus,body]=await req('outlook-inbox','summary-body',{bodyProof:first.items[0].bodyProof});assert.equal(bStatus,200);assert.equal(body.body,full);
 user=ids[1];assert.notEqual((await req('outlook-inbox','summary-body',{bodyProof:first.items[0].bodyProof}))[0],200);user=ids[0];
});
test('body rendering text only, no attachments, clipping honestly reported and unsafe cursors rejected',()=>{
 const escaped={mimeType:'text/html',body:{data:Buffer.from('<p>Text &amp; details</p><script>bad()</script><img src="https://tracking.invalid">').toString('base64url')}};
 const result=gmailBody({mimeType:'multipart/alternative',parts:[escaped,{mimeType:'text/plain',body:{attachmentId:'never-fetch'}}]});
 assert.equal(result.body,'Text & details');assert.equal(result.bodyTruncated,true);
 assert.equal(outlookBody({contentType:'html',content:'<img src="https://tracking.invalid"><b>word</b>'}).body,'word');
 assert.equal(outlookNext('https://untrusted.invalid/v1.0/me/mailFolders/inbox/messages?$top=5&$skip=5'),null);
 assert.equal(outlookNext('https://graph.microsoft.com/v1.0/me/messages?$top=5&$skip=5'),null);
 assert.throws(()=>outlookPreviewUrl({providerCursor:{kind:'url',value:'https://evil.invalid'}}));
});

test('sent Gmail returns actual SENT-labelled pages and body, not inbox suggestions or follow-up writes',async()=>{
 log=[];methods=[];
 const [status,first]=await req('gmail','saved',{...plan,filter:'sent'});
 assert.equal(status,200);assert.equal(first.items.length,5);assert.ok(first.cursor);
 assert.ok(log.some(x=>x.includes('labelIds=SENT')));
 for(const item of first.items){assert.equal(item.to,'recipient@example.test');assert.equal(item.sent,true);assert.equal(item.unread,false);assert.ok(item.bodyProof);assert.equal(item.replyProof,undefined);assert.equal(item.builtInDraft,undefined);}
 assert(!log.some(x=>x.includes('eazn_action_receipts')));
 assert(!methods.some(([u,m])=>u.includes('gmail.googleapis.com')&&m!=='GET'));
 const [nextStatus,next]=await req('gmail','saved',{...plan,filter:'sent',cursor:first.cursor});
 assert.equal(nextStatus,200);assert.equal(next.items.length,1);
 assert.equal((await req('gmail','saved',{...plan,filter:'recent',cursor:first.cursor}))[0],400);
 const [bStatus,body]=await req('gmail','saved',{bodyProof:first.items[0].bodyProof});assert.equal(bStatus,200);assert.equal(body.body,full);
 user=ids[1];assert.equal((await req('gmail','saved',{bodyProof:first.items[0].bodyProof}))[0],400);user=ids[0];
});
test('Outlook sent folder uses sent timestamp and recipients, cursor cannot leave folder',async()=>{
 log=[];methods=[];
 const [status,first]=await req('outlook-inbox','summary-page',{filter:'sent'});
 assert.equal(status,200);assert.equal(first.items.length,5);assert.ok(first.cursor);
 assert.ok(log.some(x=>x.includes('/sentitems/messages')));
 for(const item of first.items){assert.equal(item.sent,true);assert.equal(item.to,'recipient@example.test');assert.equal(item.date,Date.parse('2026-12-22T01:00:00Z'));assert.equal(item.unread,false);assert.ok(item.bodyProof);}
 const [s,next]=await req('outlook-inbox','summary-page',{filter:'sent',cursor:first.cursor});assert.equal(s,200);assert.equal(next.items.length,1);
 assert.notEqual((await req('outlook-inbox','summary-page',{filter:'recent',cursor:first.cursor}))[0],200);
 const [bStatus,body]=await req('outlook-inbox','summary-body',{bodyProof:first.items[0].bodyProof});assert.equal(bStatus,200);assert.equal(body.body,full);
 assert.equal(outlookNext('https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$skip=5','sent'),null);
 assert.equal(outlookNext('https://graph.microsoft.com/v1.0/me/mailFolders/sentitems/messages?$skip=5','recent'),null);
 assert(!methods.some(([u,m])=>u.includes('graph.microsoft.com')&&m!=='GET'));
});

test('history recovery uses exact receipt message IDs and metadata only, skips mismatched thread and other users',async()=>{
 recoverMode=true;log=[];patches=[];
 try{
  const [status,result]=await req('gmail','history-recover',{messageId:'arbitrary-client-id'});
  assert.equal(status,200);assert.equal(result.recovered,1);assert.equal(result.eligible,2);
  assert.deepEqual(patches,[{action_context:'Invented message',recipient_addresses:['recipient@example.test'],provider:'gmail'}]);
  assert.equal(log.filter(x=>x.includes('gmail.googleapis.com')).length,2);
  assert.ok(!log.some(x=>x.includes('arbitrary-client-id')));
  user=ids[1];log=[];const [s,r]=await req('gmail','history-recover',{});
  assert.equal(s,200);assert.equal(r.recovered,0);
  assert.ok(!log.some(x=>x.includes('gmail.googleapis.com')));
 }finally{recoverMode=false;user=ids[0];}
});

test('structured summaries for Gmail and Outlook use actual readable text, not raw full body or third-party AI',async()=>{
 briefMode=true;log=[];methods=[];
 try{
  for(const [service,action,options] of [['gmail','saved',{...plan,brief:true}],['outlook-inbox','summary-page',{filter:'recent',brief:true}]]){
   const [status,res]=await req(service,action,options);assert.equal(status,200);
   assert.equal(res.items.length,5);
   for(const item of res.items){
    assert.deepEqual(item.brief.points,['The supplier quote arrived.','Delivery takes three days.']);
    assert.equal(item.brief.action,'Please approve by Friday at 5 pm.');
    assert.match(item.brief.deadline,/Friday/);assert.equal(item.brief.partial,false);
    assert.ok(item.bodyProof);assert.equal(item.body,undefined);
   }
   const [s,other]=await req(service,action,{...options,brief:false});assert.equal(s,200);assert.equal(other.items[0].brief,undefined);
   const rejected=await req(service,action,{...options,brief:false,cursor:res.cursor});assert.notEqual(rejected[0],200);
  }
  assert(!log.some(u=>/gemini|generativelanguage|n8n/i.test(u)));
 }finally{briefMode=false;}
});
test('My To-Do bookmarks reopen exact emails after the preview without persisting body or changing access scopes',async()=>{
 user=ids[0];log=[];const [status,first]=await req('gmail','saved',plan);assert.equal(status,200);const saved=first.items[0].taskBookmark;assert.ok(saved);
 const [ok,body]=await req('gmail','saved',{taskBookmark:saved});assert.equal(ok,200);assert.equal(body.body,full);assert.equal(body.mail.messageId,first.items[0].messageId);
 user=ids[1];log=[];assert.notEqual((await req('gmail','saved',{taskBookmark:saved}))[0],200);assert(!log.some(x=>x.includes('gmail.googleapis.com')));
 user=ids[0];const [s,ms]=await req('outlook-inbox','summary-page',{filter:'recent'});assert.equal(s,200);assert.ok(ms.items[0].taskBookmark);
 const [os,out]=await req('outlook-inbox','summary-body',{taskBookmark:ms.items[0].taskBookmark});assert.equal(os,200);assert.equal(out.body,full);assert.equal(out.mail.messageId,ms.items[0].messageId);
 user=ids[1];log=[];assert.notEqual((await req('outlook-inbox','summary-body',{taskBookmark:ms.items[0].taskBookmark}))[0],200);assert(!log.some(x=>x.includes('/me/messages/')));
 user=ids[0];assert.notEqual((await req('gmail','saved',{taskBookmark:first.items[0].bodyProof}))[0],200);
 const [sentResult,sent]=await req('gmail','saved',{...plan,filter:'sent'});assert.equal(sentResult,200);assert(!sent.items[0].taskBookmark);
 assert(!methods.some(([url,method])=>/gmail.googleapis.com|graph.microsoft.com/.test(url)&&method!=='GET'));
});
