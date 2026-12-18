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
