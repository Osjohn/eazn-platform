const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const context=vm.createContext({Date,Intl,URL});
for(const file of ['schedule.js','drafts.js']){
 const source=fs.readFileSync(path.join(__dirname,'../frontend/assets',file),'utf8');
 if(file==='drafts.js')vm.runInContext(source.slice(0,source.indexOf('// Booking grants')),context);
 else vm.runInContext(source,context);
}
const draft=vm.runInContext('scheduleView.eventDraft',context),safe=vm.runInContext('safeCallLink',context);
const now=new Date(2026,11,16,9);
for(const [prompt,conference,provider] of [
 ['Schedule a meeting on Google Meet tomorrow at 10 AM','meet','google'],
 ['Schedule a Microsoft Teams meeting tomorrow at 10 AM','teams','office'],
 ['Schedule a Zoom call tomorrow at 10 AM','zoom','google']
]){
 const plan=draft(prompt,now);
 assert.equal(plan.conference,conference,prompt);assert.equal(plan.provider,provider,prompt);
 assert.ok(plan.start&&plan.end>plan.start,prompt);
}
assert.ok(safe('https://us02web.zoom.us/j/123456789'));
for(const url of ['http://zoom.us/j/123','https://zoom.us.evil.example/j/123','https://user@zoom.us/j/123','javascript:alert(1)'])
 assert.equal(safe(url),'');
console.log('Call link draft and URL validation checks passed');
