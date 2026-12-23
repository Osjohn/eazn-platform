const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm"), path=require("node:path");
const read=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
class Element {
 constructor(id){this.id=id;this.children=[];this.dataset={};this.hidden=false;this.open=false;this.scrollTop=0;this.handlers={};this.elements={};this.value="";}
 append(...els){for(const el of els){el.parent=this;this.children.push(el);}}
 closest(){return this.parent;}
 replaceChildren(...els){this.children=els;}
 setAttribute(k,v){this[k]=v;}
 addEventListener(k,fn){this.handlers[k]=fn;}
 focus(){this.focused=true;}
 showModal(){this.open=true;}
 close(){this.open=false;this.handlers.close?.();}
}
const map=new Map(), $=id=>{if(!map.has(id))map.set(id,new Element(id));return map.get(id)};
let owner="user-a", posted=[];
const storage=new Map(),ctx=vm.createContext({Date,document:{getElementById:$,createElement:t=>new Element(t)},FormData:class {constructor(){return posted;}}});
vm.runInContext(read("frontend/assets/workspace-modes.js"),ctx);
const modes=vm.runInContext("workspaceModes",ctx);
const now=new Date(2026,11,19,11);
const event=modes.bookingPlan({provider:"office",day:"2026-12-20",title:"Team check-in",time:"540",duration:"30"},now);
assert.equal(event.conference,"teams");
assert.equal(event.start,+new Date(2026,11,20,9));
assert.equal(event.end-event.start,1800000);
assert.ok(modes.bookingPlan({provider:"google",day:"2026-12-19",title:"Call",time:"540",duration:"30"},now).error);
assert.ok(modes.bookingPlan({provider:"google",day:"2027-02-31",title:"Call",time:"540",duration:"30"},now).error);
const trace=[];
const ui=modes.mount({getOwner:()=>owner,storage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  renderIcons(){},actions:{book:p=>trace.push(["booking draft",p]),calendar:(p,r)=>trace.push(["calendar",p,r]),cancel:(p,r)=>trace.push(["cancellation review",p,r]),queue:()=>trace.push(["open queue"]),compose:p=>trace.push(["email draft",p])}});
const click=name=>$("quickTiles").children.find(b=>b["aria-label"]===name).onclick();
assert.equal($("quickTiles").children.length,6);
ui.enter(owner);
assert.equal(storage.get("eazn-workspace-mode-v1:user-a"),undefined);
assert.equal($("desk").dataset.mode,"quick");
assert.equal($("quickWorkspace").hidden,false);
click("Book a call");
assert.equal(trace.length,1);
assert.equal(trace[0][0],"booking draft");
assert.equal(trace[0][1].provider,"google");
assert.equal(trace[0][1].conference,"meet");
assert.equal(trace[0][1].quickBook,true);
assert.equal(trace[0][1].autoConference,true);
assert.equal(trace[0][1].title,"");
assert.equal(trace[0][1].end-trace[0][1].start,1800000);
assert.ok(trace[0][1].start>Date.now());
assert.equal($("quickPicker").open,false);
assert.equal(ui.currentPage().id,"book");
click("Cancel a meeting");
assert.equal(trace.length,1);
posted=[["provider","office"],["range","tomorrow"]];
$("quickPickerForm").onsubmit({preventDefault(){}});
assert.deepEqual(trace[1],["cancellation review","google","next 7 days"]);
$("message").value="unsent chat draft";
ui.showChat();
assert.equal($("message").value,"unsent chat draft");
assert.equal($("desk").dataset.mode,"chat");
assert.equal(storage.get("eazn-workspace-mode-v1:user-a"),undefined);
$("switchQuick").onclick();
assert.equal(storage.get("eazn-workspace-mode-v1:user-a"),"quick");
ui.clear();owner="user-b";ui.enter(owner);
assert.equal($("desk").dataset.mode,"quick");
$("quickToChat").onclick();
assert.equal(storage.get("eazn-workspace-mode-v1:user-b"),"chat");
ui.clear();owner="user-a";ui.enter(owner);
assert.equal($("desk").dataset.mode,"quick");
click("Check calendars");
posted=[["provider","both"],["range","today"]];
$("quickPickerForm").onsubmit({preventDefault(){}});
assert.deepEqual(trace[2],["calendar","both","today"]);
ui.clear();owner="user-b";ui.enter(owner);
assert.equal($("desk").dataset.mode,"chat");
assert.equal($("quickWorkspace").hidden,true);
const html=read("frontend/index.html");
assert.doesNotMatch(html,/id="workspaceModeChooser"/);
assert.match(html,/modes\.enter\(activeId,restored\?\.mode\)/);
assert.match(html,/function clearSession\(\) \{\s*eaznTabNavigation\.clear\(sessionStorage\);\s*modes\.clear\(\);/);
assert.match(html,/else openDraft\("event","",plan\)/);
assert.match(html,/cancelMeetings\.route\("Cancel "/);
assert.match(html,/summary,\.\.\.inbox\.range\(filter\)/);
assert.deepEqual($("quickTiles").children.map(b=>b["aria-label"]),["Book a call","Check calendars","Cancel a meeting","Check email","Summarize email","Send an email"]);
assert.match(read("frontend/assets/workspace-modes.css"),/repeat\(3,minmax\(0,1fr\)\)/);
const rail=html.match(/<nav class="qaRail"[\s\S]*?<\/nav>/)[0];
assert.doesNotMatch(rail,/data-quick-open="(?:calendar|inbox)"/);
assert.match(rail,/Action center[\s\S]*?Daily Briefing[\s\S]*?Work Queue[\s\S]*?Approvals[\s\S]*?Activity history/);
assert.ok(modes.bookingPlan({provider:"office",day:"tomorrow",time:"690",duration:"30",title:"Call",conference:"meet"},now).error);
assert.equal(modes.bookingPlan({provider:"zoom",day:"tomorrow",time:"690",duration:"60",title:"Call",conference:"zoom"},now).conference,"zoom");

// Send an email goes directly to the existing editor, with no intermediate
// quick picker or preview and no mailbox write. The editor itself validates,
// reviews, and awaits confirmation before saving or sending.
ui.enter(owner,"quick");
const count=trace.length;
click("Send an email");
assert.equal(trace.length,count+1);
assert.equal(trace.at(-1)[0],"email draft");
assert.equal(trace.at(-1)[1].provider,"google");
assert.equal(trace.at(-1)[1].to,"");
assert.equal(trace.at(-1)[1].subject,"");
assert.equal(trace.at(-1)[1].body,"");
assert.equal($("quickPicker").open,false);
assert.equal(ui.currentPage().id,"compose");
ui.restorePage({id:"compose",values:{provider:"office"}});
assert.equal(trace.length,count+2);
assert.equal(trace.at(-1)[1].provider,"office");
assert.equal(trace.at(-1)[1].body,"");
assert.match(html,/compose:plan=>\{closeMobile\(\);openDraft\("email",plan.body,plan\);\}/);
assert.match(html,/v.quick.values=\{provider:\$\("draftProvider"\).value==="office"\?"office":"google"\}/);
ui.restorePage({id:"book",values:{provider:"office",conference:"teams"}});
assert.equal(trace.at(-1)[0],"booking draft");
assert.equal(trace.at(-1)[1].conference,"teams");
assert.equal(trace.at(-1)[1].provider,"office");
assert.equal($("quickPicker").open,false);
assert.match(html,/id="quickZoomBooking"/);
assert.match(read("frontend/assets/drafts.js"),/zoomMeetings.openBooking\(plan\)/);
console.log("Mode choice, account-scoped preference, custom email drafting, booking and cancellation entry points verified");
