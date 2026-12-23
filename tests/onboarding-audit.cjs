const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
require("../frontend/assets/onboarding-audit.js");
const node=()=>({open:true,children:[],append(...xs){this.children.push(...xs)},replaceChildren(){this.children=[]}});
test("audit history consumes a scoped response and renders content as text",async()=>{
 const panel=node(),list=node(),status=node(),more=node();
 list.ownerDocument={createElement:node};
 const calls=[];
 const audit=globalThis.EazNOnboardingAudit.attach({panel,list,status,more,getScope:()=>({org:"a",key:"u:a"}),
 read:async(...args)=>{calls.push(args);return [{id:"1",action:"member_joined",workspace_name:"<b>A</b>",actor_email:"test@example.invalid",member_role:"reviewer",event_at:"2026-01-01T12:00:00Z"}]}});
 await audit.refresh();
 assert.deepEqual(calls,[["a",null]]);
 assert.equal(list.children[0].children[0].textContent,"Employee joined · <b>A</b>");
 assert.match(list.children[0].children[1].textContent,/Reviewer/);
 assert.equal(list.children[0].children[2].dateTime,"2026-01-01T12:00:00Z");
 assert.equal(more.hidden,true);
});
test("changing organization discards the previous in-flight response",async()=>{
 const panel=node(),list=node(),status=node(),more=node();
 let org="a",resolve;
 const audit=globalThis.EazNOnboardingAudit.attach({panel,list,status,more,getScope:()=>({org,key:org}),read:()=>new Promise(r=>resolve=r)});
 const pending=audit.refresh();org="b";audit.clear();resolve([{id:"1"}]);await pending;
 assert.equal(list.children.length,0);
 assert.equal(more.hidden,true);
 const html=fs.readFileSync(require.resolve("../frontend/index.html"),"utf8");
 assert.match(html,/id="platformOnboardingAudit"[^>]+hidden inert/);
 assert.match(html,/id="approvalAdminSettings"[\s\S]*?id="companyOnboardingAudit"/);
});
