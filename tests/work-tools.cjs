const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const html=fs.readFileSync("frontend/index.html","utf8"),css=fs.readFileSync("frontend/assets/workspace-refresh.css","utf8");
test("the work rail owns the shortcuts and notification controls; Settings has a single workspace avatar",()=>{
 const tools=html.slice(html.indexOf('<aside id="workTools"'),html.indexOf('</main>'));
 const header=html.slice(html.indexOf('<section id="space">'),html.indexOf('</header>'));
 for(const id of ["briefingOpen","approvalsOpen","workQueueOpen"]){
  assert.match(tools,new RegExp('id="'+id+'"'));
  assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 }
 for(const name of ["gmail","zoom","outlook-inbox"]){
  assert.match(tools,new RegExp('data-notice="'+name+'"'));
  assert.equal((html.match(new RegExp('data-notice="'+name+'" type=','g'))||[]).length,1);
 }
 assert.match(tools,/id="briefingOpen"[^\n]+>Daily Briefing<\/button>/);
 assert.match(html,/id="workspaceSettings"[^\n]+<span class="avatar" aria-hidden="true"><\/span><span>Settings<\/span>/);
 assert.doesNotMatch(header,/class="prefs avatar"/);
 assert.match(html,/const profile=\$\("workspaceSettings"\);/);
 assert.match(css,/#desk\.workToolsOpen #workTools\{display:flex\}/);
});
test("opening the compact work panel dismisses left navigation and returns focus on close",()=>{
 const stub=()=>({hidden:false,inert:false,classes:new Set(),setAttribute(k,v){this[k]=v;},focus(){this.focused=true;},addEventListener(){}});
 const els=new Map(),get=id=>{if(!els.has(id))els.set(id,stub());return els.get(id);};
 const desk=get("desk");desk.classList={toggle(n,v){if(v)desk.classes.add(n);else desk.classes.delete(n);},contains:n=>desk.classes.has(n),add:n=>desk.classes.add(n)};
 const context=vm.createContext({$:get,matchMedia:()=>({matches:true}),document:{addEventListener(){}}});
 vm.runInContext(html.slice(html.indexOf("    const narrow=matchMedia"),html.indexOf('    $("mobileFresh").onclick')),context);
 get("expand").onclick();
 assert.equal(get("rail").inert,false);
 get("toolsOpen").onclick();
 assert.ok(desk.classes.has("collapsed"));assert.ok(desk.classes.has("workToolsOpen"));
 assert.equal(get("workTools").inert,false);assert.equal(get("space").inert,true);
 get("toolsClose").onclick();
 assert.equal(get("space").inert,false);assert.equal(get("workTools").inert,true);
 assert.equal(get("toolsOpen").focused,true);
});
test("right-panel shortcuts have taller tiles and notifications use labelled vertical rows",()=>{
 assert.match(css,/#workTools \.workToolsNav button\{[^}]*min-height:76px/);
 assert.match(css,/#workTools \.noticeProviders\{[^}]*flex-direction:column/);
 assert.match(css,/#workTools \.providerNotice\.icon\{[^}]*width:100%/);
 assert.match(css,/#workTools \.providerBadge\{[^}]*position:static/);
 for(const name of ["Gmail","Zoom","Outlook"])assert.ok(html.includes('class="providerNoticeName" aria-hidden="true">'+name+'</span>'));
});
test("notification rows use the remaining panel height while retaining a scrollable minimum",()=>{
 assert.match(css,/\.workToolsNotices\{[^}]*flex:1 0 auto/);
 assert.match(css,/#workTools \.noticeProviders\{[^}]*flex:1 0 auto/);
 assert.match(css,/#workTools \.providerNotice\.icon\{[^}]*flex:1 0 48px[^}]*min-height:48px/);
 assert.match(css,/#workTools\{[^}]*overflow:auto/);
});
