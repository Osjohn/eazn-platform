const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const html=readFileSync('frontend/index.html','utf8');
const css=readFileSync('frontend/assets/workspace-refresh.css','utf8');
test('preview fonts reach app text, controls, Today and dialog headings',()=>{
 assert.match(css,/--eazn-display-font:Georgia,serif/);
 assert.match(css,/--eazn-text-font:Inter,ui-sans-serif,system-ui,-apple-system,sans-serif/);
 assert.match(css,/body, :is\(button,input,select,textarea\), dialog,[^{]+\{\s*font-family:var\(--eazn-text-font\)/);
 assert.match(css,/#login \.sceneCopy h1,#space #start #hello\{\s*font-family:var\(--eazn-display-font\)/);
 assert.match(css,/body > dialog h2\{\s*font-family:var\(--eazn-display-font\)/);
 const dialogRule=css.match(/:is\((#[^)]+)\) h2\{\s*font-family:var\(--eazn-display-font\)/);
 assert.ok(dialogRule);
 for(const id of ['taskQueue','taskEditor','dailyBriefing','approvalPanel','approvalEditor']){
   assert.ok(dialogRule[1].split(',').includes('#'+id));
   assert.match(html,new RegExp('<dialog id="'+id+'"'));
 }
 const stylesheet=html.match(/workspace-refresh\.css\?v=\d+/);
 assert.ok(stylesheet && stylesheet.index>html.lastIndexOf('daily-briefing.css'));
});
