const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const test=require("node:test"),read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.hidden=false;this.open=false;this.scrollTop=0;this.handlers={};this.elements={};this.isConnected=true;}
 append(...els){this.children.push(...els);}
 replaceChildren(...els){this.children=els;}
 setAttribute(k,v){this[k]=v;}
 addEventListener(k,fn){this.handlers[k]=fn;}
 focus(){}
 showModal(){this.open=true;}
 close(){this.open=false;this.handlers.close?.();}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const descend=(root,p)=>root.children.flatMap(x=>[...(p(x)?[x]:[]),...descend(x,p)]);
function harness(){
 const map=new Map(),$=id=>{if(!map.has(id))map.set(id,new Element(id));return map.get(id)};
 const ctx=vm.createContext({Date,Intl,document:{getElementById:$,createElement:t=>new Element(t)}});
 vm.runInContext(read("frontend/assets/senders.js"),ctx);vm.runInContext(read("frontend/assets/workspace-modes.js"),ctx);
 return {$,inbox:vm.runInContext("inbox",ctx),modes:vm.runInContext("workspaceModes",ctx)};
}
const item=(provider,n)=>({provider,messageId:provider+"-"+n,title:provider+" "+n,from:"fiction@example.test",summary:"Fictional summary "+n,brief:{points:["Quote received"],action:"Please approve the quote",deadline:"by Friday",partial:false},date:n,bodyProof:provider+"-proof-"+n});
test("both providers paginate chronologically without losing buffered items",async()=>{
 const {inbox}=harness(),calls=[];
 const pages={gmail:[[9,7,5,3,1],[-1,-3]],outlook:[[10,8,6,4,2],[0,-2]]};
 const pager=inbox.createPager({sources:["gmail","outlook"],load:async(source,cursor)=>{
  calls.push([source,cursor]);const page=cursor?1:0;return {items:pages[source][page].map(n=>item(source,n)),cursor:page?null:"next-"+source,more:!page};
 }});
 const first=await pager.page(0);assert.deepEqual(Array.from(first.items,x=>x.date),[10,9,8,7,6]);assert.equal(calls.length,2);
 const second=await pager.page(1);assert.deepEqual(Array.from(second.items,x=>x.date),[5,4,3,2,1]);
 const third=await pager.page(2);assert.deepEqual(Array.from(third.items,x=>x.date),[0,-1,-2,-3]);assert.equal(third.more,false);
 await pager.page(0);assert.equal(calls.length,4);
});
test("failed continuation preserves prior page and is retryable",async()=>{
 const {inbox}=harness();let fail=true;
 const pager=inbox.createPager({sources:["gmail"],load:async(_,cursor)=>{
  if(cursor&&fail){fail=false;throw Error("temporary");}
  return {items:(cursor?[1]:[6,5,4,3,2]).map(n=>item("Gmail",n)),cursor:cursor?null:"next",more:!cursor};
 }});
 const first=await pager.page(0);await assert.rejects(pager.page(1));assert.equal(await pager.page(0),first);
 assert.equal((await pager.page(1)).items[0].date,1);
});
test("actual quick action renders five summaries, loads full email only when chosen, and keeps account results scoped",async()=>{
 const {$,modes}=harness();let owner="owner",calls=[],fullCalls=0,finish;
 const data={gmail:[10,8,6,4,2],outlook:[9,7,5,3,1]};
 const app=modes.mount({getOwner:()=>owner,storage:{getItem:()=>null,setItem(){}},renderIcons(){},actions:{
  listMail:async(source,folder,summary,{cursor,brief})=>{calls.push([source,folder,summary,cursor,brief]);return {items:data[source].map(n=>item(source,n)),more:false,cursor:null,missing:[]}},
  loadMailBody:async()=>{fullCalls++;return new Promise(resolve=>finish=resolve)}
 }});
 app.enter(owner);
 $("quickTiles").children.find(x=>x["aria-label"]==="Summarize email").onclick();await tick();
 const list=()=>descend($("quickPickerResults"),x=>x.className==="qaSummaryEntry");
 assert.equal(list().length,5);assert.equal(fullCalls,0);assert.ok(calls.every(c=>c[4]===true));
 const headings=descend(list()[0],x=>x.tag==="h4").map(x=>x.textContent);
 assert.deepEqual(headings,["Key points","Possible action","Stated deadline"]);
 assert.ok(descend(list()[0],x=>x.textContent==="Please approve the quote").length);
 assert.ok(!descend(list()[0],x=>x.textContent==="Fictional summary 10").length);
 const nav=()=>descend($("quickPickerResults"),x=>x.className==="mailPagination")[0];
 assert.equal(nav().children[0].disabled,true);assert.equal(nav().children[2].disabled,false);
 const open=()=>list()[0].children.find(x=>x.textContent==="View full email");
 const back=()=>descend($("quickPickerResults"),x=>x.textContent==="Back to emails"&&x.tag==="button")[0];
 const loading=open().onclick();assert.equal(fullCalls,1);
 assert.equal($("quickPicker").dataset.reader,"true");
 const panel=descend($("quickPickerResults"),x=>x.className==="qaReaderBody")[0];
 finish({body:"<img src='https://tracking.invalid'>\nprior quote",bodyTruncated:false});await loading;
 assert.equal(panel.textContent,"<img src='https://tracking.invalid'>\nprior quote");
 assert.equal(panel.children.length,0);
 const selected=app.currentPage();assert.equal(selected.id,"summary");assert.ok(selected.detail.messageId);
 assert.equal(JSON.stringify(selected).includes("proof"),false);
 back().onclick();await tick();assert.equal(list().length,5);
 nav().children[2].onclick();await tick();assert.equal(list().length,5);assert.equal(nav().children[2].disabled,true);
 nav().children[0].onclick();await tick();assert.equal(list().length,5);assert.equal(calls.length,2);
 const restored=app.restorePage(selected);await tick();finish({body:"restored full body"});await restored;
 assert.equal($("quickPickerStep").textContent,"EMAIL DETAILS");
 assert.equal(fullCalls,2);
 back().onclick();await tick();
 const stale=open().onclick(),stalePanel=descend($("quickPickerResults"),x=>x.className==="qaReaderBody")[0];
 app.clear();owner="other";app.enter(owner);finish({body:"private stale"});await stale;
 assert.notEqual(stalePanel.textContent,"private stale");
});
test("active assets, typed summary path, safe body and distinct provider requests",()=>{
 const html=read("frontend/index.html");
 assert.match(html,/assets\/senders\.js\?v=132/);assert.match(html,/assets\/mail-reading-layout\.css\?v=132/);
 assert.match(html,/count:summary\?Math\.min\(count,5\):count,summary,\.\.\.inbox\.range\(filter\),\.\.\.\(summary\?\{paged:true\}/);
 assert.match(html,/mailSummaryPages\[page\]=data;renderPage/);
 assert.match(html,/Could not load next page/);
 assert.match(read("frontend/assets/senders.js"),/body\.textContent=data\.body/);assert.doesNotMatch(read("frontend/assets/senders.js"),/innerHTML/);
});
test("Sent tab directly loads the sent folder, lists recipient, reads body and paginates after refresh",async()=>{
 const {$,modes}=harness(),calls=[],actions=[],owner="owner";
 const data={gmail:[11,9,7,5,3,1],outlook:[12,10,8,6,4,2]};
 const app=modes.mount({getOwner:()=>owner,storage:{getItem:()=>null,setItem(){}},renderIcons(){},actions:{
  listMail:async(source,folder,summary,{cursor})=>{
   calls.push([source,folder,summary,cursor]);const page=data[source].slice(cursor?5:0,cursor?6:5);
   return {items:page.map(n=>({...item(source,n),to:"recipient@example.test",sent:folder==="sent"})),more:!cursor,cursor:cursor?null:"next-"+source,missing:[]};
  },
  loadMailBody:async()=>({body:"Fictional sent message full body.",bodyTruncated:false}),
  messageActions:(card,entry)=>actions.push(entry.sent)
 }});
 app.enter(owner);
 $("quickTiles").children.find(x=>x["aria-label"]==="Summarize email").onclick();await tick();
 descend($("quickPickerResults"),x=>x.textContent==="Sent"&&x.tag==="button")[0].onclick();await tick();
 const list=()=>descend($("quickPickerResults"),x=>x.className==="qaSummaryEntry");
 assert.equal(list().length,5);
 assert.match(list()[0].children[1].textContent,/To: recipient@example.test/);
 assert.ok(calls.some(c=>c[1]==="sent"&&c[2]===true));assert.equal(actions.length,0);
 await list()[0].children.find(x=>x.textContent==="View full email").onclick();
 assert.equal(descend($("quickPickerResults"),x=>x.className==="qaReaderBody")[0].textContent,"Fictional sent message full body.");
 assert.deepEqual(actions,[true]);
 descend($("quickPickerResults"),x=>x.textContent==="Back to emails"&&x.tag==="button")[0].onclick();await tick();
 const nav=()=>descend($("quickPickerResults"),x=>x.className==="mailPagination")[0];
 nav().children[2].onclick();await tick();assert.equal(list().length,5);
 const saved=app.currentPage();assert.equal(saved.folder,"sent");assert.equal(saved.index,1);
 app.clear();app.enter(owner);await app.restorePage(saved);assert.equal(app.currentPage().index,1);assert.equal(list().length,5);
 assert.doesNotMatch(read("frontend/assets/workspace-modes.js"),/Open your provider’s Sent folder/);
});
test("Check email opens a separate full-body reading page with safe actions and restores selected message on reload",async()=>{
 const {$,modes}=harness(),calls=[],bodyRequests=[],decorated=[];
 let owner="owner";
 const app=modes.mount({getOwner:()=>owner,storage:{getItem:()=>null,setItem(){}},renderIcons(){},actions:{
  listMail:async(source,folder,summary,{cursor,brief})=>{calls.push({source,folder,summary,cursor,brief});return {items:[1,2,3].map(n=>({...item(source,n),messageId:source+n})),cursor:null,more:false,missing:[]}},
  loadMailBody:async(entry)=>{bodyRequests.push(entry.messageId);return {body:"Full fictional text.\n<unsafe markup stays text>",bodyTruncated:false}},
  messageActions:(node,entry,picker,reader)=>{decorated.push({id:entry.messageId,reader});const b=new Element("button");b.textContent="Review suggested reply";node.append(b);}
 }});
 app.enter(owner);$("quickTiles").children.find(x=>x["aria-label"]==="Check email").onclick();await tick();
 assert.equal(bodyRequests.length,0);assert.equal(decorated.length,0);assert.ok(calls.every(c=>c.summary===true&&c.brief===false));
 assert.equal(descend($("quickPickerResults"),x=>x.className==="qaBrief").length,0);
 const get=txt=>descend($("quickPickerResults"),x=>x.tag==="button"&&x.textContent===txt);
 await get("Open email")[0].onclick();await tick();
 assert.equal($("quickPickerStep").textContent,"EMAIL DETAILS");
 assert.equal($("quickPicker").dataset.reader,"true");
 assert.equal(bodyRequests.length,1);assert.equal(decorated[0].reader,true);
 const body=descend($("quickPickerResults"),x=>x.className==="qaReaderBody")[0];
 assert.match(body.textContent,/Full fictional text/);assert.equal(body.children.length,0);
 assert.equal(get("Review suggested reply").length,1);
 const saved=app.currentPage();assert.ok(saved.detail.messageId);assert.equal(saved.id,"inbox");assert.equal(saved.folder,"recent");
 assert.equal(JSON.stringify(saved).includes("proof"),false);
 app.clear();app.enter(owner);await app.restorePage(saved);
 assert.equal($("quickPickerStep").textContent,"EMAIL DETAILS");assert.equal(bodyRequests.length,2);
 get("Back to emails")[0].onclick();await tick();assert.equal(get("Open email").length,5);assert.equal($("quickPicker").dataset.reader,undefined);
});
