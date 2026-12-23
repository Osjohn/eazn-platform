const {test}=require("node:test"),vm=require("node:vm"),fs=require("node:fs"),assert=require("node:assert/strict");
test("reviewers see a pending request deadline and permitted quote link, without editable request fields",async()=>{
 const elems=new Map(),node=(tag="")=>({tag,hidden:false,open:false,value:"",textContent:"",dataset:{},childNodes:[],
  append(...nodes){this.childNodes.push(...nodes)},replaceChildren(...nodes){this.childNodes=nodes},setAttribute(){},addEventListener(){},
  showModal(){this.open=true},close(){this.open=false},reset(){},focus(){}});
 const get=id=>{if(!elems.has(id))elems.set(id,node());return elems.get(id)};
 const owner="10000000-0000-4000-8000-000000000001",org="10000000-0000-4000-8000-000000000002";
 const id="10000000-0000-4000-8000-000000000003",requester="10000000-0000-4000-8000-000000000004";
 const quote="https://drive.google.com/file/d/fixture/view";
 const ctx=vm.createContext({URL,Intl,Date,document:{getElementById:get,createElement:node}});
 for(const file of ["frontend/assets/work-queue.js","frontend/assets/approvals.js"])vm.runInContext(fs.readFileSync(file,"utf8"),ctx);
 const row={id,item:"Replacement chair",amount:"25.00",currency:"USD",status:"pending",version:1,reason:"Broken chair",requester_id:requester,review_due_date:"2026-12-18",supplier_quote_url:quote};
 const a=vm.runInContext("purchaseApprovals",ctx).mount({getOwner:()=>owner,db:async q=>q.startsWith("eazn_approval_members")?[{organization_id:org,role:"reviewer",eazn_approval_organizations:{name:"Cedar"}}]:[row]});
 await a.show("assigned");await get("approvalQueuePending").onclick();
 await new Promise(setImmediate);
 const list=get("approvalItems");
 const card=list.childNodes[0];
 const button=card.childNodes.find(n=>n.tag==="button");
 assert.equal(button.textContent,"Review request");
 button.onclick();
 assert.equal(get("approvalRequestFields").hidden,true);
 assert.equal(get("approvalRequestExtras").hidden,true);
 assert.equal(get("approvalReviewExtras").hidden,false);
 const link=get("approvalReviewExtras").childNodes.find(n=>n.tag==="a");
 assert.equal(link.href,quote);
 assert.equal(link.rel,"noopener noreferrer");
});
