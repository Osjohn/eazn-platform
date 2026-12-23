const test=require("node:test");
const assert=require("node:assert/strict");
require("../frontend/assets/approval-bulk-invites.js");
const util=globalThis.EazNBulkInvites;
test("accepts a list of 100 addresses, normalizes duplicates, rejects malformed and oversized inputs",()=>{
 const many=Array.from({length:100},(_,i)=>"e"+i+"@example.invalid").join("\n");
 assert.equal(util.parse(many).addresses.length,100);
 assert.match(util.parse(many+"\nextra@example.invalid").error,/100/);
 assert.deepEqual(util.parse(" TEAM@example.invalid; team@example.invalid "),{addresses:["team@example.invalid"],duplicates:1});
 assert.match(util.parse("bad@example.invalid,not-an-address").error,/Check this address/);
});
test("review and confirmation are distinct, and a switched workspace can't submit the old list",async()=>{
 const element=()=>({value:"",textContent:"",children:[],focus(){},append(x){this.children.push(x)},replaceChildren(){this.children=[]}});
 const input=element(),role=element(),review=element(),box=element(),list=element(),confirm=element(),status=element();
 list.ownerDocument={createElement:element};
 input.value="new@example.invalid";role.value="reviewer";
 let scope={org:"a",key:"owner:a",name:"A"},writes=[];
 util.mount({input,role,review,box,list,confirm,status,getScope:()=>scope,save:async(org,rows)=>{
  writes.push({org,rows});return {ok:true,saved:1,queued:1};
 }});
 review.onclick();
 assert.equal(writes.length,0);assert.equal(list.children[0].textContent,"new@example.invalid · Reviewer");
 scope={org:"b",key:"owner:b",name:"B"};
 await confirm.onclick();assert.equal(writes.length,0);
 review.onclick();await confirm.onclick();assert.deepEqual(writes,[{org:"b",rows:[{email:"new@example.invalid",role:"reviewer"}]}]);
 assert.match(status.textContent,/1 emails queued/);
});
test("email provider gets isolated recipients and reports acceptance separately from in-app save",async()=>{
 const {notifyBulkInvites,bulkInviteRequest}=await import("../supabase/functions/approval-members/bulk-invite.mjs");
 const id="10000000-0000-4000-8000-000000000001";
 assert.equal(bulkInviteRequest({action:"invite_bulk",org:id,rows:[{email:" a@example.invalid ",role:"admin"}]}),null);
 const delivery=[{id,newly_created:true,email:"a@example.invalid",role:"requester"},{id:id.slice(0,-1)+"2",newly_created:true,email:"b@example.invalid",role:"reviewer"}];
 const result=await notifyBulkInvites(delivery,{key:"test",send:async(url,opts)=>{
  assert.match(url,/\/emails\/batch$/);const body=JSON.parse(opts.body);
  assert.deepEqual(body.map(m=>m.to),[["a@example.invalid"],["b@example.invalid"]]);
  assert.match(body[1].text,/reviewer/);
  return Response.json({data:[{id:"receipt-a"},{id:"receipt-b"}]});
 }});
 assert.deepEqual(result,{submitted:2,unconfirmed:0,failed:0});
 assert.equal((await notifyBulkInvites(delivery,{key:"test",send:async()=>new Response(null,{status:429})})).failed,2);
});
test("queue delivery is individually addressed, idempotent, and distinguishes rate limits",async()=>{
 const {sendQueuedApprovalEmail}=await import("../supabase/functions/approval-invite-mail-worker/email.mjs");
 const id="10000000-0000-4000-8000-000000000001",job={id,attempt_id:id,email:"a@example.invalid",role:"requester"};
 assert.equal(await sendQueuedApprovalEmail(job,{key:"test",send:async(_,req)=>{
   assert.equal(req.headers["Idempotency-Key"],"eazn-approval-invite/"+id);
   assert.deepEqual(JSON.parse(req.body).to,["a@example.invalid"]);
   return Response.json({id:"receipt"});
 }}),"submitted");
 assert.equal(await sendQueuedApprovalEmail(job,{key:"test",send:async()=>new Response(null,{status:429})}),"rate_limited");
 assert.equal(await sendQueuedApprovalEmail(job,{key:"test",send:async()=>{throw Error("timeout");}}),"uncertain");
 assert.equal(await sendQueuedApprovalEmail(job,{key:"test",send:async()=>new Response(null,{status:422})}),"failed");
});
