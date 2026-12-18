const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'frontend/index.html'),'utf8');
const source=file=>fs.readFileSync(path.join(root,'frontend/assets',file),'utf8');
test('homepage examples are clearly illustrative and the email/calendar shortcuts use working routes',()=>{
 const c=vm.createContext({});
 for(const file of ['inbox.js','schedule.js'])vm.runInContext(source(file),c);
 const start=html.indexOf('    const prompts={'),end=html.indexOf('    function showPrompts',start);
 vm.runInContext(html.slice(start,end),c);
 const prompts=vm.runInContext('prompts',c);
 const inbox=vm.runInContext('inbox',c),schedule=vm.runInContext('scheduleView',c);
 assert.equal(inbox.parse(prompts.personal[0][3]).count,5);
 assert.equal(schedule.parse(prompts.personal[1][3]),'today');
 assert.equal(schedule.availability(prompts.personal[2][3]),'tomorrow');
 assert.equal(schedule.parse(prompts.personal[3][3]),'week');
 assert.equal(schedule.conflictsOnly(prompts.personal[3][3]),true);
 assert.equal(prompts.team.length,4);
 assert.match(html,/Example workflow/);
 assert.match(html,/You decide what gets sent or saved/);
 assert.match(html,/dist|productivity\.css/);
});

test('redesigned sign-in retains real auth and Today links use live app handlers',()=>{
 for(const id of ["auth","recover","reset","email","pass","rememberDevice","todayOverview","todayWork","todayApprovals","todayTasks","filesOpen"]){
  assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
 }
 assert.match(html,/workspace-refresh\.css/);
 assert.match(html,/\$\("todayOverview"\).onclick=\(\)=>briefingView.open/);
 assert.match(html,/\$\("filesOpen"\).onclick=\(\)=>\{closeMobile\(\);taskQueue.show\("files"\)/);
 assert.match(html,/\$\("todayApprovals"\).onclick=\(\)=>approvalsView.show\("assigned"\)/);
 assert.match(html,/<figure class="routeVisual"/);
 assert.doesNotMatch(html,/Fictional data · Nothing connects or sends/);
});
