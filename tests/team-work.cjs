const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {actions,status}=require('../frontend/assets/team-work.js');
test('team work action choices and urgency are scoped to the server role',()=>{
 assert.deepEqual(actions({can_manage:true,status:'review'}),['approve','return','reassign','cancel']);
 assert.deepEqual(actions({can_manage:true,status:'revoked'}),['reassign']);
 assert.deepEqual(actions({can_manage:true,status:'waiting'}),['clarify_approve','clarify_deny','reassign','cancel']);
 assert.deepEqual(actions({can_work:true,status:'waiting'}),['start','wait','submit']);
 assert.deepEqual(actions({can_manage:true,status:'in_progress'}),['reassign','cancel']);
 assert.deepEqual(actions({can_work:true,status:'assigned'}),['start','wait','submit']);
 assert.deepEqual(actions({can_work:true,status:'review'}),[]);
 assert.deepEqual(actions({can_work:true,status:'completed'}),[]);
 assert.deepEqual(actions({can_manage:false,can_work:false,status:'assigned'}),[]);
 assert.match(status({status:'assigned',due_date:'2026-12-30'},'2026-12-31'),/Overdue/);
 assert.match(status({status:'waiting',due_date:'2027-01-05',next_check:'2026-12-31'},'2026-12-31'),/Follow-up due/);
 assert.equal(status({status:'completed',due_date:'2026-12-30'},'2026-12-31'),'Completed');
});
test('team queue integration has personal and quick-mode entry points and clears on session change',()=>{
 const html=fs.readFileSync(require.resolve('../frontend/index.html'),'utf8');
 for(const id of ['teamWorkPanel','teamWorkOpen','quickTeamWorkOpen','teamWorkFromQueue','teamWorkForm','teamWorkClose'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/teamWorkView\.clear\(\)/);
 assert.match(html,/db\("rpc\/eazn_team_work","POST"/);
 assert.match(html,/case "teamWorkPanel": await teamWorkView.show/);
 const src=fs.readFileSync(require.resolve('../frontend/assets/team-work.js'),'utf8');
 assert.doesNotMatch(src,/innerHTML|localStorage|sessionStorage|fetch\(|google-connection|sendEmail|bookMeeting/);
 assert.match(src,/owner===getOwner\(\)/);
 assert.match(src,/crypto.randomUUID/);
});
