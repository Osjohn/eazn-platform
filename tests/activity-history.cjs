const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const read=(file)=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function node(){
 return {open:false,hidden:false,dataset:{},focus(){this.focused=true;},textContent:'',children:[],append(...x){this.children.push(...x)},
  replaceChildren(){this.children=[]},get childElementCount(){return this.children.length},
  addEventListener(n,f){this[n+'Listener']=f;},showModal(){this.open=true}};
}
function harness(db){
 const nodes={activityHistory:{...node(),hidden:true}};
 const context=vm.createContext({URL,Date,activeId:'owner',token:'access',db,closeMobile(){},
  document:{documentElement:{lang:'en'},getElementById:id=>nodes[id]??=node(),createElement:node}});
 vm.runInContext(read('frontend/assets/activity-history.js'),context);
 return {nodes,context};
}
test('Activity history displays provider-confirmed and unconfirmed differently, never links the latter',async()=>{
 const rows=[
  {operation:'mail-send',status:'completed',provider:'gmail',actor_email:'jane@example.test',action_context:'<script>safe literal</script>',recipient_addresses:['a@example.test','b@example.test'],event_at:'2026-12-19T18:00:00Z',result_url:'https://mail.google.com/mail/#all/abc'},
  {operation:'meeting-book',status:'unconfirmed',provider:'zoom',event_at:'2026-12-19T18:00:00Z',result_url:'https://evil.example/'},
  {operation:'meeting-book',status:'failed',provider:'outlook',event_at:'2026-12-19T18:00:00Z'},
 ];
 const {nodes}=harness(async param=>{assert.match(param,/actor_email,action_context/);assert.match(param,/limit=50/);return rows;});
 nodes.activityHistoryOpen.onclick();
 await new Promise(setImmediate);
 const list=nodes.activityHistoryList.children;
 assert.equal(list.length,3);
 assert.equal(list[0].children[0].children[0].textContent,'Email sent');
 assert.equal(list[0].children[1].href,rows[0].result_url);
 const meta=list[0].children[0].children.at(-1);
 assert.deepEqual(meta.children.map(x=>x.textContent),['Performed by','jane@example.test','Email subject','<script>safe literal</script>','Recipients','a@example.test, b@example.test']);
 assert.deepEqual(list[2].children[0].children.at(-1).children.map(x=>x.textContent),['Performed by','Your account','Meeting title','Not recorded']);
 assert.equal(list[1].children.length,1);
 assert.equal(list[1].children[0].children[0].textContent,'Meeting booking not confirmed');
 assert.equal(list[2].children[0].children[0].textContent,'Meeting booking failed');
});
test('Owner changes and page closure discard in-flight history responses',async()=>{
 let complete;
 const {nodes,context}=harness(()=>new Promise(r=>complete=r));
 nodes.activityHistoryOpen.onclick();
 context.activeId='other';
 complete([{operation:'mail-send',status:'completed',event_at:'2026-12-19T18:00:00Z'}]);
 await new Promise(setImmediate);
 assert.equal(nodes.activityHistoryList.childElementCount,0);
});
test('Activity links require the expected HTTPS provider and shape',()=>{
 const {context}=harness(async()=>[]);
 const safe=vm.runInContext('activityHistory.resultUrl',context);
 assert.equal(safe('gmail','https://mail.google.com/mail/#all/abc'),'https://mail.google.com/mail/#all/abc');
 for(const url of ['javascript:alert(1)','https://mail.google.com.other-site.com/mail/#all/abc','https://mail.google.com@bad.test/mail/#all/abc','https://mail.google.com/mail/?next=https://bad.test/#all/abc'])
  assert.equal(safe('gmail',url),'');
 assert.equal(safe('zoom','https://zoom.us/j/123?pwd=secret'),'');
});
test('Quick Actions sidebar opens the full private activity page without changing modes',async()=>{
 const html=read('frontend/index.html');
 const rail=html.match(/<nav class="qaRail"[\s\S]*?<\/nav>/)[0];
 assert.match(rail,/<button[^>]*id="quickActivityHistoryOpen"[^>]*>Activity history<\/button>/);
 let reads=0;
 const {nodes,context}=harness(async()=>{reads++;return [];});
 assert.equal(nodes.quickActivityHistoryOpen.onclick,nodes.activityHistoryOpen.onclick);
 context.token='';
 nodes.quickActivityHistoryOpen.onclick();
 assert.equal(nodes.activityHistory.hidden,true);
 assert.equal(reads,0);
 context.token='access';
 nodes.quickActivityHistoryOpen.onclick();
 await new Promise(setImmediate);
 assert.equal(nodes.activityHistory.hidden,false);
 assert.equal(nodes.desk.dataset.page,'activity');
 assert.equal(nodes.activityHistoryHeading.focused,true);
 assert.equal(reads,1);
 assert.equal(nodes.activityHistoryStatus.textContent,'No recorded actions yet.');
});

test('Back clears activity rows, restores focus, and leaves the workspace mode intact',async()=>{
 const {nodes}=harness(async()=>[]);
 nodes.desk.dataset.mode='quick';
 nodes.quickActivityHistoryOpen.onclick({currentTarget:nodes.quickActivityHistoryOpen});
 await new Promise(setImmediate);
 nodes.activityHistoryBack.onclick();
 assert.equal(nodes.activityHistory.hidden,true);
 assert.equal(nodes.desk.dataset.mode,'quick');
 assert.equal(nodes.desk.dataset.page,undefined);
 assert.equal(nodes.quickActivityHistoryOpen.focused,true);
});
test('An older database can still return owner-only history without metadata',async()=>{
 const calls=[];
 const {nodes}=harness(async query=>{
  calls.push(query);if(query.includes('actor_email'))throw Object.assign(Error(),{status:400});
  return [{operation:'meeting-book',status:'completed',event_at:'2026-12-19T18:00:00Z'}];
 });
 nodes.activityHistoryOpen.onclick();
 await new Promise(setImmediate);
 assert.equal(calls.length,3);
 assert.doesNotMatch(calls[2],/actor_email/);
 assert.equal(nodes.activityHistoryList.childElementCount,1);
});
test('Confirmed provider paths record a verified actor and only the review-bound subject or title',async()=>{
 const google=read('supabase/functions/google-connection/google.js');
 const zoom=read('supabase/functions/zoom-oauth-callback/index.js');
 assert.match(google,/const \{id,email:actorEmail\}=await auth\.json\(\)/);
 assert.match(zoom,/const \{id:user,email:actorEmail\}=await auth\.json\(\)/);
 assert.match(google,/'mail-send',ms\?'outlook':'gmail',status,url,actorEmail,subject,recipients\)/);
 assert.match(google,/'meeting-book',ms\?'outlook':'google-calendar',status,url,actorEmail,title\)/);
 assert.match(zoom,/'meeting-book','zoom',status,undefined,actorEmail,title\)/);
 for(const dir of ['google-connection','zoom-oauth-callback']){
  const script=read('supabase/functions/'+dir+'/action-history.js');
  const {activityMetadata}=await import('data:text/javascript;base64,'+Buffer.from(script).toString('base64'));
  assert.deepEqual(activityMetadata('signed-in@example.test','Review ✨\tthis'),{actor_email:'signed-in@example.test',action_context:'Review ✨ this'});
  assert.deepEqual(activityMetadata(null,undefined),{actor_email:null,action_context:null});
  assert.equal(Array.from(activityMetadata(null,'✨'.repeat(170)).action_context).length,160);
 }
});

test('fallback still displays subjects when recipient column is unavailable',async()=>{
 const {nodes}=harness(async q=>{
  if(q.includes('recipient_addresses'))throw Object.assign(Error(),{status:400});
  return [{operation:'mail-send',status:'completed',provider:'gmail',action_context:'Existing subject',event_at:'2026-12-22T23:49:00Z'}];
 });
 nodes.activityHistoryOpen.onclick();
 await new Promise(setImmediate);
 const metadata=nodes.activityHistoryList.children[0].children[0].children.at(-1).children.map(x=>x.textContent);
 assert.ok(metadata.includes('Existing subject'));
 assert.ok(metadata.includes('Unavailable in this history record'));
 assert.equal(nodes.activityRecovery.hidden,false);
});
