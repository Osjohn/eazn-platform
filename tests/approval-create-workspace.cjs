const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
require('node:test').test('create form stays hidden for requester while invitations stay actionable',async()=>{
 const items=new Map(), node=()=>({value:'',children:[],hidden:true,open:false,replaceChildren(...children){this.children=children},append(...children){this.children.push(...children)},addEventListener(){},showModal(){this.open=true},close(){this.open=false}});
 const el=id=>{if(!items.has(id))items.set(id,node());return items.get(id)};
 const ctx=vm.createContext({document:{getElementById:el,createElement:node}});
 vm.runInContext(fs.readFileSync('frontend/assets/approval-members.js','utf8'),ctx);
 let allowed=false;const calls=[];
 const ui=vm.runInContext('approvalMembers',ctx).mount({getOwner:()=>'signed-in',request:async ({action})=>{
  calls.push(action);
  return {can_create_workspace:allowed,workspaces:[],invites:[{id:'invite',role:'requester',name:'Sample'}]};
 }});
 await ui.open();
 assert.equal(el('approvalCreateWorkspaceSection').hidden,true);
 assert.equal(el('approvalInviteList').children[0].children[1].textContent,'Accept');
 el('approvalNewOrg').onclick();
 assert.deepEqual(calls,['list']);
 allowed=true;
 await ui.open();
 assert.equal(el('approvalCreateWorkspaceSection').hidden,false);
 ui.clear();
 assert.equal(el('approvalCreateWorkspaceSection').hidden,true);
});
require('node:test').test('organization tiles route only to permitted pages and preserve selected admin workspace',async()=>{
 const items=new Map(),node=()=>({value:'',children:[],hidden:true,open:false,dataset:{},replaceChildren(...children){this.children=children;this.value=children[0]?.value||''},append(...children){this.children.push(...children)},addEventListener(){},showModal(){this.open=true},close(){this.open=false},focus(){}});
 const el=id=>{if(!items.has(id))items.set(id,node());return items.get(id)};
 const ctx=vm.createContext({document:{getElementById:el,createElement:node}});
 vm.runInContext(fs.readFileSync('frontend/assets/approval-members.js','utf8'),ctx);
 let admin=true,allowed=true;const calls=[];
 const ui=vm.runInContext('approvalMembers',ctx).mount({getOwner:()=>'signed-in',request:async x=>{
  calls.push(x);if(x.action==='list')return {can_create_workspace:allowed,workspaces:admin?[{id:'one',name:'One'},{id:'two',name:'Two'}]:[],invites:[]};
  return {members:[],invites:[]};
 }});
 await ui.open('two','history');assert.equal(ui.currentPage(),'history');
 assert.equal(el('companyOnboardingAudit').open,true);assert.equal(el('approvalAdminWorkspace').value,'two');
 el('approvalOrgPageBack').onclick();assert.equal(ui.currentPage(),'home');assert.equal(el('companyOnboardingAudit').open,false);
 for(const name of ['Create','Invitations','Members','Invite','Bulk','History','Export']){
  el('orgTile'+name).onclick();assert.equal(ui.currentPage(),name.toLowerCase());assert.equal(el('approvalOrgPageBack').hidden,false);
  el('approvalOrgPageBack').onclick();assert.equal(ui.currentPage(),'home');
 }
 assert.ok(calls.every(x=>['list','members'].includes(x.action))); // no writes from route changes
 admin=false;allowed=false;await ui.open('one','members');assert.equal(ui.currentPage(),'home');
 assert.equal(el('orgTileCreate').hidden,true);assert.equal(el('approvalAdminSettings').hidden,true);
 for(const name of ['Create','Members','Invite','Bulk','History','Export']){el('orgTile'+name).onclick();assert.equal(ui.currentPage(),'home');}
 el('orgTileInvitations').onclick();assert.equal(ui.currentPage(),'invitations');
 ui.clear();assert.equal(ui.currentPage(),'home');assert.equal(el('approvalMembersPanel').open,false);
});
