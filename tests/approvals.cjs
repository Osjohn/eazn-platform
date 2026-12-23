const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const root=path.join(__dirname,".."),ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root,"frontend/assets/approvals.js"),"utf8"),ctx);
const a=vm.runInContext("purchaseApprovals",ctx);
const row={item:"Replacement laptop",amount:"850.25",currency:"USD",reason:"Replace failed laptop"};
assert.equal(a.requestData(row).amount,"850.25");
for (const amount of ["0","-1","1e5","4.999","10000000000"]) assert.ok(a.requestData({...row,amount}).error);
assert.ok(a.requestData({...row,reason:" "}).error);
assert.ok(a.requestData({...row,currency:"BTC"}).error);
assert.equal(a.decisionData("needs_info"," Add the quote ").review_note,"Add the quote");
assert.ok(a.decisionData("declined","  ").error);
assert.equal(a.decisionData("approved","").status,"approved");
assert.equal(a.editable("assigned","pending"),"review");
assert.equal(a.editable("mine","needs_info"),"revise");
assert.equal(a.editable("mine","pending"),null);
assert.equal(a.editable("assigned","approved"),null);
const html=fs.readFileSync(path.join(root,"frontend/index.html"),"utf8");
assert.match(html,/approvalsView\.clear\(\)/);assert.match(html,/approvalsView\.show\(\)/);
assert.match(html,/id="approvalAssigned"/);assert.match(html,/No email is sent/);
console.log("Approvals validators, role-specific controls, entry point and session cleanup passed");
const roles=[{organization_id:"company-a",role:"requester"},{organization_id:"company-b",role:"reviewer"}];
assert.equal(a.canShowReviewerCode(roles,"company-a"),false);
assert.equal(a.canShowReviewerCode(roles,"company-b"),true);
assert.equal(a.canShowReviewerCode([roles[0]],""),false);
assert.equal(a.canShowReviewerCode([],""),true);
assert.equal(a.canShowReviewerCode([{...roles[0],role:"reviewer"}],"company-a"),true);
assert.match(html,/<details id="approvalCodeDetails" hidden>/);

require("node:test").test("Approvals conceals and clears reviewer controls across membership updates",async()=>{
 const els=new Map(),node=()=>({hidden:false,open:false,value:"",textContent:"",children:[],
  setAttribute(){},replaceChildren(...c){this.children=c},append(...c){this.children.push(...c)},
  addEventListener(){},showModal(){this.open=true},close(){this.open=false},reset(){},focus(){}});
 const get=id=>{if(!els.has(id))els.set(id,node());return els.get(id)};
 ctx.document={getElementById:get,createElement:node};
 const orgId="10000000-0000-4000-8000-000000000002",owner="10000000-0000-4000-8000-000000000001";
 let role="requester",fail=false;
 const view=a.mount({getOwner:()=>owner,db:async query=>{
  if(!query.startsWith("eazn_approval_members?"))return [];
  if(fail)throw Error();
  assert.match(query,new RegExp("user_id=eq."+owner));
  return [{role,organization_id:orgId,eazn_approval_organizations:{name:"Company A"}}];
 }});
 await view.show();
 assert.equal(get("approvalCodeDetails").hidden,true);
 assert.equal(get("approvalCode").value,"");
 assert.equal(get("approvalAssigned").hidden,true);
 role="reviewer";await get("approvalRefresh").onclick();
 assert.equal(get("approvalCodeDetails").hidden,false);
 assert.equal(get("approvalCode").value,owner);
 assert.equal(get("approvalAssigned").hidden,false);
 role="requester";await get("approvalRefresh").onclick();
 assert.equal(get("approvalCodeDetails").hidden,true);
 assert.equal(get("approvalCode").value,"");
 fail=true;await get("approvalRefresh").onclick();
 assert.equal(get("approvalCodeDetails").hidden,true);
 view.clear();
 assert.equal(get("approvalCode").value,"");
});

vm.runInContext(fs.readFileSync(path.join(root,"frontend/assets/work-queue.js"),"utf8"),ctx);
ctx.URL=URL;
const parse=vm.runInContext("workQueue.fileLink",ctx);
assert.equal(a.requestExtras({review_due_date:"2028-02-29",supplier_quote_url:"https://drive.google.com/file/d/fixture/view"},parse).review_due_date,"2028-02-29");
assert.ok(a.requestExtras({review_due_date:"2026-02-29"},parse).error);
assert.ok(a.requestExtras({supplier_quote_url:"https://drive.google.com.evil.test/file/d/fixture"},parse).error);
assert.equal(a.requestExtras({},parse).supplier_quote_url,null);
assert.match(a.reviewDueLabel("2026-12-18","pending",new Date(2026,11,18,23)),/^Due today/);
assert.match(a.reviewDueLabel("2026-12-17","pending",new Date(2026,11,18,1)),/^Overdue/);
assert.doesNotMatch(a.reviewDueLabel("2026-12-17","approved",new Date(2026,11,18,1)),/Overdue/);

require("node:test").test("Organization reviewer queue filters before pagination without changing access",async()=>{
 const els=new Map(),node=()=>({hidden:false,open:false,value:"",textContent:"",children:[],attributes:{},
  setAttribute(k,v){this.attributes[k]=v},replaceChildren(...c){this.children=c},append(...c){this.children.push(...c)},
  addEventListener(){},showModal(){this.open=true},close(){this.open=false},reset(){},focus(){}});
 const get=id=>{if(!els.has(id))els.set(id,node());return els.get(id)};
 ctx.document={getElementById:get,createElement:node};
 const first="10000000-0000-4000-8000-000000000002",second="10000000-0000-4000-8000-000000000003",owner="10000000-0000-4000-8000-000000000001";
 const requests=[];let role="reviewer";
 const view=a.mount({getOwner:()=>owner,db:async query=>{
  if(query.startsWith("eazn_approval_members?"))return [first,second].map(organization_id=>({organization_id,role,eazn_approval_organizations:{name:"Company"}}));
  requests.push(query);return [];
 }});
 await view.show("mine");assert.equal(get("approvalQueueStatusTiles").hidden,true);
 await view.show("assigned");assert.equal(get("approvalQueueStatusTiles").hidden,false);
 await get("approvalQueuePending").onclick();
 assert.match(requests.at(-1),/&status=eq.pending&order=/);
 assert.equal(get("approvalQueueStatusTiles").hidden,true);
 assert.equal(get("approvalQueuePage").hidden,false);
 assert.equal(get("approvalQueuePageTitle").textContent,"Pending approval");
 assert.equal(get("approvalPanel").attributes["data-queue-page"],"true");
 await get("approvalQueuePageBack").onclick();
 assert.equal(get("approvalQueuePage").hidden,true);
 assert.equal(get("approvalQueueStatusTiles").hidden,false);
 await get("approvalQueueApproved").onclick();
 assert.match(requests.at(-1),/organization_id=eq\..+&or=\(status.eq.pending,reviewed_by.eq\..+\)&status=eq.approved&order=/);
 await get("approvalNext").onclick();
 assert.ok(requests.some(q=>q.includes("&status=eq.approved")&&q.endsWith("&offset=20")));
 await get("approvalQueuePageBack").onclick();
 await get("approvalQueueDeclined").onclick();
 assert.match(requests.at(-1),/organization_id=eq\..+&or=\(status.eq.pending,reviewed_by.eq\..+\)&status=eq.declined&order=/);
 assert.equal(get("approvalQueuePageTitle").textContent,"Declined");
 assert.equal(get("approvalStatus").textContent,"No declined requests are visible to you in this workspace.");
 assert.equal(view.currentQueueStatus(),"declined");
 await view.show("assigned",true,first,"declined");
 assert.equal(view.currentQueueStatus(),"declined");
 assert.match(requests.at(-1),/&status=eq.declined&order=/);
 await get("approvalQueuePageBack").onclick();
 assert.equal(get("approvalPanel").attributes["data-queue-overview"],"true");
 await get("approvalQueueAll").onclick();
 assert.doesNotMatch(requests.at(-1),/&status=eq\./);
 await get("approvalQueuePageBack").onclick();
 get("approvalOrg").value=second;get("approvalOrg").onchange();await view.show("assigned");
 await get("approvalQueueAll").onclick();
 assert.ok(requests.at(-1).includes("organization_id=eq."+second));
 assert.doesNotMatch(requests.at(-1),/&status=eq\./);
 role="requester";await get("approvalRefresh").onclick();assert.equal(get("approvalQueueStatusTiles").hidden,true);
 view.clear();assert.equal(get("approvalQueueStatusTiles").hidden,true);
});

require("node:test").test("Four equal organization queue tiles with responsive columns",()=>{
 const css=fs.readFileSync(path.join(root,"frontend/assets/approvals.css"),"utf8");
 const tiles=html.match(/<button id="approvalQueue(?:Pending|Approved|Declined|All)" type="button">/g);
 assert.equal(tiles.length,4);
 assert.match(css,/approvalQueueStatusTiles:not\(\[hidden\]\)\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\);grid-auto-rows:1fr/);
 assert.match(css,/@media\(max-width:860px\)\{\.approvalQueueStatusTiles:not\(\[hidden\]\)\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
