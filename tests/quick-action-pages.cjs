const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync(require.resolve('../frontend/index.html'),'utf8'),css=fs.readFileSync(require.resolve('../frontend/assets/quick-action-pages.css'),'utf8'),js=fs.readFileSync(require.resolve('../frontend/assets/workspace-modes.js'),'utf8');
test('all nine Quick Actions tiles and handoff views use full page only in quick mode',()=>{
 assert.match(html,/quick-action-pages\.css\?v=153/);
 const selector=css.split('{')[0];
 assert.match(selector,/#desk\[data-mode="quick"\]:not\(\[hidden\]\)/);
 for(const id of ['quickPicker','dailyBriefing','taskQueue','taskDetail','approvalPanel','draftReview','cancelReview','calendarResults','outlookDialog','zoomDialog']){
  assert.ok(selector.includes('#'+id),id);assert.match(html,new RegExp('<dialog id="'+id+'"'));
 }
 assert.match(css,/width:\s*100vw/);assert.match(css,/height:\s*100dvh/);
 assert.match(html,/id="quickPickerClose">Back to Action Center/);
 assert.match(js,/el\("quickPickerClose"\)\.onclick=\(\)=>picker.close\(\)/);
 assert.match(js,/form.scrollTop=0;picker.scrollTop=0/);
});
test('every summary fills one column and each body stays in normal flow',()=>{
 assert.match(css,/#quickPickerResults > \.qaSummaryList\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\)/s);
 assert.match(css,/#quickPickerResults \.qaSummaryEntry\s*\{[^}]*grid-column:\s*1 \/ -1[^}]*width:\s*100%/s);
 assert.match(css,/#settings.reading #readResults > \.mailReport\s*\{[^}]*max-width:\s*none[^}]*width:\s*100%/s);
 assert.match(js,/pageSize:5/);
 assert.match(js,/button\("View full email",\(\)=>openEmail\(entry,index\)\)/);
});
