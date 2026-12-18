const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const page=read('frontend/index.html'),css=read('frontend/assets/schedule.css'),privacy=read('frontend/privacy.html');
assert.match(page,/if\(mail && mailPlan\.summary && items\.length\)/);
assert.match(page,/body\.textContent=item\.summary\|\|/);
assert.match(page,/when\.textContent=\(item\.date/);
assert.match(css,/\.mailReport article/);
assert.match(privacy,/reads sender, subject, date, labels, snippets and message text/);
console.log('Email summary view checks passed');
