const {test}=require("node:test"),vm=require("node:vm"),fs=require("node:fs"),assert=require("node:assert/strict");
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync("frontend/assets/approvals.js","utf8"),ctx);
const {requestEvidence,downloadEvidenceData}=vm.runInContext("purchaseApprovals",ctx);
const fixture=(name,hex)=>{const bytes=Uint8Array.from(Buffer.from(hex,"hex"));return {name,size:bytes.length,arrayBuffer:async()=>bytes.buffer};};
test("approval evidence accepts PDFs and common receipt images without trusting the extension alone",async()=>{
 for(const [name,hex] of [["Quote.pdf","255044462d312e37"],["Invoice.png","89504e470d0a1a0a0001"],["Receipt.jpeg","ffd8ff0001020304"]]){
  const result=await requestEvidence(fixture(name,hex));
  assert.equal(result.supplier_evidence_name,name);assert.equal(result.supplier_evidence_data,"\\x"+hex);
  assert.equal(Buffer.from(downloadEvidenceData(name,result.supplier_evidence_data)).toString("hex"),hex);
 }
 assert.match((await requestEvidence(fixture("wrong.pdf","89504e470d0a1a0a"))).error,/don’t match/);
 assert.match((await requestEvidence({...fixture("too-big.pdf","255044462d312e37"),size:2097153})).error,/up to 2 MB/);
 assert.throws(()=>downloadEvidenceData("wrong.jpg","\\x255044462d312e37"),/Invalid evidence/);
});
test("a team requester submits the file atomically and a reviewer gets a download button",async()=>{
 const owner="10000000-0000-4000-8000-000000000001",org="10000000-0000-4000-8000-000000000002";
 const id="10000000-0000-4000-8000-000000000003",reviewer="10000000-0000-4000-8000-000000000004";
 const els=new Map(),node=(tag="")=>({tag,hidden:false,open:false,value:"",files:[],textContent:"",dataset:{},childNodes:[],
  append(...nodes){this.childNodes.push(...nodes)},replaceChildren(...nodes){this.childNodes=nodes},setAttribute(){},addEventListener(){},
  showModal(){this.open=true},close(){this.open=false},reset(){},focus(){}});
 const get=id=>{if(!els.has(id))els.set(id,node());return els.get(id);};
 const file=fixture("Quote.pdf","255044462d312e37");
 const sc=vm.createContext({crypto:{randomUUID:()=>id},Intl,Date,workQueue:{fileLink:u=>({url:u})},
  document:{getElementById:get,createElement:node}});
 vm.runInContext(fs.readFileSync("frontend/assets/approvals.js","utf8"),sc);
 let actor=owner,row,posted;
 const instance=vm.runInContext("purchaseApprovals",sc).mount({getOwner:()=>actor,db:async(q,method,body)=>{
   if(q.startsWith("eazn_approval_members"))return [{organization_id:org,role:actor===owner?"requester":"reviewer",eazn_approval_organizations:{name:"Cedar"}}];
   if(method==="POST"){posted={q,body};row={...body,requester_id:owner,status:"pending",version:1};return [row];}
   assert.ok(!q.includes("supplier_evidence_data"));return row?[row]:[];
 }});
 await instance.show();
 get("approvalAdd").onclick();
 assert.equal(get("approvalRequestExtras").hidden,false);
 Object.assign(get("approvalItem"),{value:"Office chair"});get("approvalAmount").value="29";
 get("approvalCurrency").value="USD";get("approvalReason").value="Replace broken chair";
 get("approvalQuoteLink").value="https://drive.google.com/file/d/example/view";
 get("approvalEvidenceFile").files=[file];
 get("approvalEvidenceFile").onchange();
 assert.equal(get("approvalEvidenceName").textContent,"Attached: Quote.pdf");
 await get("approvalForm").onsubmit({preventDefault(){}});
 assert.equal(posted.body.supplier_evidence_name,"Quote.pdf");
 assert.equal(posted.body.supplier_evidence_data,"\\x255044462d312e37");
 assert.equal(posted.body.supplier_quote_url,"https://drive.google.com/file/d/example/view");
 assert.equal(posted.body.organization_id,org);
 instance.clear();actor=reviewer;
 await instance.show("assigned");await get("approvalQueuePending").onclick();await new Promise(setImmediate);
 const card=get("approvalItems").childNodes[0];
 card.childNodes.find(n=>n.tag==="button"&&n.textContent==="Review request").onclick();
 assert.equal(get("approvalRequestExtras").hidden,true);
 assert.equal(get("approvalReviewExtras").childNodes.find(n=>n.tag==="button").textContent,"Download attachment: Quote.pdf");
});
