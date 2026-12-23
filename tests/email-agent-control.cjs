const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');require('../frontend/assets/email-agent-control.js');
function fixture(handler){
 const make=()=>({hidden:true,inert:true,open:false,disabled:true,textContent:'',attrs:{},setAttribute(k,v){this.attrs[k]=v}});
 const panel=make(),toggle=make(),status=make();const calls=[];let value=false;
 const api=EazNEmailAgentControl.install({$:n=>({emailAgentOwner:panel,emailAgentToggle:toggle,emailAgentStatus:status})[n],act:f=>f,db:async(path,method,body)=>{calls.push(body.p_enabled);assert.equal(path,'rpc/eazn_email_agent_control');assert.equal(method,'POST');if(handler)return handler(body);if(body.p_enabled!==null)value=body.p_enabled;return {enabled:value,liveEmailReady:false}}});
 return {panel,toggle,status,api,calls};
}
async function panelReady(f){f.api.manage(true);f.panel.open=true;f.panel.ontoggle();await new Promise(r=>setImmediate(r))}
test('only server-verified owner sees control, reads and toggles persisted flag, default off',async()=>{
 const f=fixture();f.api.manage(false);await f.toggle.onclick();assert.equal(f.panel.hidden,true);assert.deepEqual(f.calls,[]);
 await panelReady(f);assert.equal(f.panel.hidden,false);assert.equal(f.toggle.attrs['aria-checked'],'false');
 await f.toggle.onclick();assert.equal(f.toggle.attrs['aria-checked'],'true');assert.match(f.status.textContent,/No real email is shared/);
 await f.toggle.onclick();assert.equal(f.toggle.attrs['aria-checked'],'false');assert.deepEqual(f.calls,[null,true,false]);
});
test('server failure and unexpected live readiness lock the UI',async()=>{
 for(const handler of [()=>{throw Error('denied')},()=>({enabled:true,liveEmailReady:true})]){
  const f=fixture(handler);await panelReady(f);assert.equal(f.toggle.disabled,true);assert.match(f.status.textContent,/unchanged/);await f.toggle.onclick();assert.deepEqual(f.calls,[null]);
 }
});
test('late response cannot restore owner control after account switch',async()=>{
 let finish;const f=fixture(()=>new Promise(r=>{finish=r}));f.api.manage(true);f.panel.open=true;f.panel.ontoggle();f.api.manage(false);finish({enabled:true,liveEmailReady:false});await new Promise(r=>setImmediate(r));assert.equal(f.panel.hidden,true);assert.equal(f.toggle.disabled,true);assert.equal(f.toggle.attrs['aria-checked'],'false');
});
test('both modes share owner panel; status is checked before draft content can be requested',()=>{
 const h=fs.readFileSync(require.resolve('../frontend/index.html'),'utf8');const draft=fs.readFileSync(require.resolve('../frontend/assets/drafts.js'),'utf8');
 assert.match(h,/emailAgentOwner" hidden inert/);assert.match(h,/emailAgentControl.manage\(owner\)/);
 assert.ok(draft.indexOf("if(!readiness.draftAvailable)")<draft.indexOf("request('improve_draft'"));
});
