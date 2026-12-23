const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),test=require('node:test');
const read=f=>fs.readFileSync(require.resolve('../'+f),'utf8');
const ids=['workspaceAccess','platformOnboardingAudit','emailAgentOwner','connections','settingsProviderPage','settingsProfilePage','settingsDraftingPage','settingsNamePage','passwordSettings','settingsLanguagePage','settingsPreferencesPage','settingsSignoutPage'];
const owners=ids.slice(0,3),details=[...owners,'connections','passwordSettings'];
function harness(){
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{id,tagName:details.includes(id)?'DETAILS':'SECTION',hidden:owners.includes(id),inert:owners.includes(id),dataset:{},open:false,focus(){this.focused=true;},toggleAttribute(k,v){this[k]=v;},querySelector(){return {textContent:id}},reset(){this.resetCalls=(this.resetCalls||0)+1}});return nodes.get(id);};
 const dialog=$('settings');dialog.dataset.settingsPage='home';dialog.open=true;dialog.classList={contains:()=>false};
 const buttons=ids.map(id=>({...$('tile:'+id),dataset:{settingsOpen:id}}));
 dialog.querySelectorAll=s=>s==='[data-settings-panel]'?ids.map($):buttons;
 const context=vm.createContext({document:{getElementById:$,addEventListener(){}}});
 vm.runInContext(read('frontend/assets/settings-pages.js'),context);
 return {$,api:vm.runInContext('settingsPages',context),buttons,dialog};
}
test('each setting has a dedicated surface and back navigation',()=>{
 const html=read('frontend/index.html');
 for(const id of ids){assert.match(html,new RegExp('data-settings-open="'+id+'"'));assert.match(html,new RegExp('id="'+id+'"[^>]*data-settings-panel'));}
 const {$,api,buttons}=harness();
 for(const id of ids.slice(3)){
  buttons.find(x=>x.dataset.settingsOpen===id).onclick();
  assert.equal(api.current(),id);assert.equal($('settingsPageBack').hidden,false);
  assert.equal($(id)['data-settings-active'],true);assert.equal(ids.filter(x=>$(x)['data-settings-active']).length,1);
  if(details.includes(id))assert.equal($(id).open,true);
  $('settingsPageBack').onclick();assert.equal(api.current(),'home');
  assert.equal($(id).open,false);
 }
 assert.ok($('change').resetCalls>0);assert.equal($('settingsPageBack').hidden,true);
});
test('owner routes fail closed, owner group appears only after verified panels enabled, revocation closes active route',()=>{
 const {$,api}=harness();
 assert.equal($('settingsOwnerTiles').hidden,true);
 for(const id of owners)assert.equal(api.show(id),'home');
 assert.equal(api.show('unknown'),'home');
 for(const id of owners)$(id).hidden=$(id).inert=false;
 api.syncOwner();assert.equal($('settingsOwnerTiles').hidden,false);
 for(const id of owners)assert.equal(api.show(id),id);
 for(const id of owners)$(id).hidden=$(id).inert=true;
 api.syncOwner();assert.equal($('settingsOwnerTiles').hidden,true);assert.equal(api.current(),'home');
});
test('direct connection actions and refresh retain safe settings navigation',()=>{
 const html=read('frontend/index.html');
 assert.match(html,/if\(screen==="settings"\)v.settingsPage=settingsPages.current\(\)/);
 assert.match(html,/settingsPages.show\(v.settingsPage\|\|v.sections\?\.\[0\]\|\|"home"\)/);
 assert.doesNotMatch(html,/connections\.open=true/);
 assert.match(read('frontend/assets/calendar-results.js'),/settingsPages.show\("connections"\)/);
 assert.match(html,/settingsPages.syncOwner\(\)/);
});
