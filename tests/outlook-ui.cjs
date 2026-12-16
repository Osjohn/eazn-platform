const fs=require('fs'),vm=require('vm'),assert=require('assert');
const ctx={Date,tell:s=>{ctx.message=s}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('frontend/assets/schedule.js','utf8'),ctx);
let js=fs.readFileSync('frontend/assets/outlook.js','utf8').replace('open(range,focus,scheduleView.conflictsOnly(input));return true;','globalThis.captured={range,focus};return true;');
vm.runInContext(js+';globalThis.view=outlookView;',ctx);
for(const [q,period,order] of [
 ['Show me my Outlook calendar meetings for December 17, 2026','date',undefined],
 ['What is my first Outlook meeting tomorrow?','tomorrow','first'],
 ['Show my Outlook meetings after 12 noon tomorrow','tomorrow',undefined],
 ['Do I have any conflicting Outlook meetings tomorrow?','tomorrow',undefined],
 ['Show my Outlook calendar this week','week',undefined]
]){
 ctx.captured=null;ctx.message=null;
 assert.equal(ctx.view.route(q),true,q);assert.ok(ctx.captured,q+' '+ctx.message);
 assert.equal(ctx.captured.range.period,period,q);
 if(order)assert.equal(ctx.captured.focus.order,order,q);
}
assert.equal(ctx.view.route('Create an Outlook meeting tomorrow'),false);
assert.equal(ctx.view.route('Show my Outlook emails'),false);
assert.equal(ctx.view.route('Show my Outlook meetings last month'),true);
assert.ok(ctx.message);
console.log('Outlook date, rank, time, conflicts and unsupported query routing passed');
