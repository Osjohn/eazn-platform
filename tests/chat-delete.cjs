const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(new URL('../frontend/index.html','file://'+__filename),'utf8');
test('Delete appears as a separate accessible button on saved chats',()=>{
 assert.match(html,/row.append\(b\);\s*if\(searchText.has\(id\)\)/);
 assert.match(html,/remove.setAttribute\("aria-label","Delete chat: "\+title\)/);
 assert.match(html,/remove.onclick=act\(\(\)=>deleteChat\(id,title\)\)/);
});
test('Cancel leaves chats alone; confirmation removes only the selected chat',async()=>{
 let confirm=false;const calls=[];
 const c=vm.createContext({activeId:'owner',version:2,thread:'a',savedWebTurns:[{thread_id:'a'},{thread_id:'b'}],publicWebTurns:[{thread_id:'a'},{thread_id:'b'}],window:{confirm:()=>confirm},db:async(...a)=>calls.push(a),refresh:async()=>{},resetMessage:()=>{},tell:()=>{}});
 vm.runInContext(html.slice(html.indexOf('    let chatDeletePending'),html.indexOf('    function renderThreads')),c);
 await vm.runInContext("deleteChat('a','First')",c);
 assert.equal(calls.length,0);assert.equal(c.savedWebTurns.length,2);
 confirm=true;await vm.runInContext("deleteChat('a','First')",c);
 assert.equal(calls.length,1);assert.equal(calls[0][0],'rpc/eazn_delete_chat');assert.equal(calls[0][2].p_thread_id,'a');
 assert.equal(c.savedWebTurns.length,1);assert.equal(c.savedWebTurns[0].thread_id,'b');assert.equal(c.publicWebTurns[0].thread_id,'b');assert.equal(c.thread,'');
});
