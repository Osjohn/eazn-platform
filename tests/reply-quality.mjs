import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {makeDraft} from '../supabase/functions/google-connection/built-in-draft.js';
import {generate} from '../supabase/functions/chat-worker/worker.mjs';
const context=vm.createContext({TextDecoder,atob});
vm.runInContext(readFileSync(new URL('../frontend/assets/mail-assistance.js',import.meta.url),'utf8'),context);
const ui=vm.runInContext('mailAssistance',context);
const fixtures=[
 ['coordinated requests','Could you review the quarterly report and share the meeting notes? Thanks, Nora.',[/Hi Nora,/i,/review the quarterly report/i,/share the meeting notes/i],[]],
 ['polite indirect request with deadline','Would you mind sending the updated agenda by Friday? Regards, Alex.',[/Hi Alex,/i,/share the updated agenda by Friday/i,/check whether/i],[/already sent/i]],
 ['reschedule proposed time','Could we move our meeting to Friday at 3 pm? Best, Nora.',[/Friday at 3 pm/i,/check whether/i],[/has been rescheduled/i]],
 ['cancellation','Please cancel the meeting tomorrow. Regards, James.',[/check the meeting details/i,/confirm the cancellation/i],[/has been cancel/i]],
 ['complaint with evidence supplied','My blender arrived damaged. I have attached photos. Order #NK123. Can I get a replacement? Thanks, Ada.',[/sorry your blender arrived damaged/i,/replacement or refund options/i,/thank you for sending the photos/i],[/share your order number/i,/send a photo/i,/approved/i]],
 ['late reply plus inquiry','We are sorry for the late reply. Could you confirm delivery timing? Best, Alex.',[/thanks for getting back/i,/check the delivery timing/i],[]],
 ['receipt acknowledgement','Please confirm receipt of this email.',[/I’ve received it/i],[/receipt of this email/i]],
 ['private information','Could you send our account password?',[/can’t share passwords or verification codes/i],[/I’ll share the/i]],
 ['conditional request','Please send the confidential report if legal approves.',[/check what I’m able to share/i],[/I’ll share the/i,/already sent/i]],
 ['unverified status','Could you confirm whether the document has been submitted?',[/verify the current status/i],[/has been submitted successfully/i]]
];
for (const [name,body,required,forbidden] of fixtures)test(name+' — backend and browser drafts agree',()=>{
 const msg={from:'Sam <sam@example.test>',title:'Unrelated test label',bodyContext:body};
 const draft=makeDraft(msg,{optional:true}),browser=ui.outlookDraft(msg);
 assert.ok(draft&&browser);assert.equal(browser.body,draft.body);
 for(const re of required)assert.match(draft.body,re);
 for(const re of forbidden)assert.doesNotMatch(draft.body,re);
 assert.doesNotMatch(draft.body,/unrelated test label/i);
});
test('chat worker sends reply quality guidance without changing data contract or tool permissions',async()=>{
 const packet={display_name:'Fictional',preferences:{style:'Concise'},history:[{request:'Draft a reply to Alex',answer:'Hi Alex'}],request:{task:'Return JSON',message:'Make it warmer'}};
 const reply=await generate(packet,{key:'fake',fetcher:async(url,opts)=>{
  const b=JSON.parse(opts.body),p=b.systemInstruction.parts[0].text;
  for (const phrase of ['Address every substantive point','Match the requested tone','preserve the meaningful content','Do not invent','Never claim','current user','cannot access email or calendar'])assert.ok(p.toLowerCase().includes(phrase.toLowerCase()),phrase);
  assert.deepEqual(JSON.parse(b.contents[0].parts[0].text),packet);
  assert.equal(b.tools,undefined);
  return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"answer":"Hi Alex, thanks so much.","changes":{}}'}]}}]});
 }});
 assert.equal(reply.answer,'Hi Alex, thanks so much.');
});
