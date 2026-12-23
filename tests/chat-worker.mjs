import {test} from "node:test";
import assert from "node:assert/strict";
import {makeWorker,generate,normalizeReply} from "../supabase/functions/chat-worker/worker.mjs";
const token="a".repeat(64),ticket="11111111-1111-4111-8111-111111111111";
const envelope={display_name:"Fictional",preferences:{style:"Concise"},history:[{request:"A synthetic earlier message",answer:"A synthetic answer"}],request:{task:"Return only JSON answer and changes",message:"Draft a fictional thank-you."}};
function fixture({authorized=true,job=null,fail=0,finish=true,key=true}={}){
 let claims=0,models=0,finished=[],retries=0,probes=0,calls=[];
 const handler=makeWorker({env:k=>({SUPABASE_URL:"https://fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:"fake-service",EAZN_CHAT_GEMINI_KEY:key?"fake-model-key":""}[k]),fetcher:async(address,opts)=>{
  const url=new URL(address);calls.push(url.hostname);
  const body=JSON.parse(opts.body);
  if(url.hostname==="generativelanguage.googleapis.com"){
   models++;assert.equal(opts.headers["x-goog-api-key"],"fake-model-key");assert.ok(!url.search);assert.equal(body.generationConfig.responseMimeType,"application/json");
   const content=JSON.parse(body.contents[0].parts[0].text);assert.ok(body.systemInstruction.parts[0].text.includes("Never claim"));
   if(fail)return Response.json({}, {status:fail});
   const answer=content.request.message.includes("connectivity test")?"EAZN_CHAT_OK":"Fictional reply";
   if(answer!=="EAZN_CHAT_OK")assert.deepEqual(content,envelope);
   return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({answer,changes:{}})}]}}]});
  }
  assert.equal(body.p_secret,token);assert.equal(opts.headers.Authorization,"Bearer fake-service");
  if(url.pathname.endsWith("authorized"))return Response.json(authorized);
  if(url.pathname.endsWith("record_probe")){probes++;return Response.json(true);}
  if(url.pathname.endsWith("claim"))return Response.json(claims++===0?job:null);
  if(url.pathname.endsWith("finish")){finished.push(body);return Response.json(finish);}
  if(url.pathname.endsWith("retry")){retries++;return Response.json(true);}
  throw Error("Unknown route");
 }});
 return {invoke:async(mode="work",secret=token,extra={})=>{const r=await handler(new Request("https://fixture.invalid/chat",{method:"POST",headers:{"x-eazn-chat-worker":secret},body:JSON.stringify({mode,...extra})}));return [r.status,await r.json()];},get counts(){return {claims,models,finished,retries,probes,calls}}};
}
test("invalid worker token and arbitrary payload cannot call Gemini",async()=>{
 const f=fixture();assert.equal((await f.invoke("work","bad"))[0],401);assert.equal(f.counts.calls.length,0);
 assert.equal((await f.invoke("work",token,{prompt:"not accepted"}))[0],400);assert.equal(f.counts.models,0);
 const blocked=fixture({authorized:false});assert.equal((await blocked.invoke())[0],401);assert.equal(blocked.counts.claims,0);
});
test("synthetic probe verifies Gemini without claiming or processing inbox data",async()=>{
 const f=fixture();assert.deepEqual(await f.invoke("probe"),[200,{status:"probe_ok",model:"gemini-3.5-flash-lite"}]);assert.equal(f.counts.claims,0);assert.equal(f.counts.probes,1);assert.equal(f.counts.models,1);
 const missing=fixture({key:false});assert.equal((await missing.invoke("probe"))[0],503);assert.equal(missing.counts.claims,0);
});
test("existing private envelope is processed and saved under one lease",async()=>{
 const f=fixture({job:{ticket,attempt:1,payload:envelope}});assert.deepEqual(await f.invoke(),[200,{status:"idle",completed:1}]);
 assert.equal(f.counts.models,1);assert.equal(f.counts.finished.length,1);
 assert.equal(f.counts.finished[0].p_ticket,ticket);assert.equal(f.counts.finished[0].p_success,true);
 assert.deepEqual(JSON.parse(f.counts.finished[0].p_reply),{answer:"Fictional reply",changes:{}});
});
test("provider failures retry the same lease without claiming another turn",async()=>{
 const f=fixture({job:{ticket,attempt:1,payload:envelope},fail:429});
 assert.equal((await f.invoke())[0],503);assert.equal(f.counts.retries,1);assert.equal(f.counts.finished.length,0);
 const last=fixture({job:{ticket,attempt:3,payload:envelope},fail:503});
 assert.equal((await last.invoke())[0],503);assert.equal(last.counts.finished[0].p_success,false);assert.equal(last.counts.retries,0);
});
test("strict response validation keeps unsupported profile proposals out",()=>{
 assert.deepEqual(normalizeReply('{"answer":"Hi","changes":{"favorite_color":"blue","secret":"bad","style":"password 123456"}}'),{answer:"Hi",changes:{favorite_color:"blue"}});
 assert.throws(()=>normalizeReply('{"answer":"Hi","changes":[]}')); assert.throws(()=>normalizeReply("invalid"));
});
test("lost lease does not retry or process a second job",async()=>{
 const f=fixture({job:{ticket,attempt:1,payload:envelope},finish:false});assert.equal((await f.invoke())[0],409);assert.equal(f.counts.claims,1);
});
