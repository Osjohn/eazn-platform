const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const ctx=vm.createContext({Date,Intl});
for(const file of ['frontend/assets/schedule.js','frontend/assets/calendar-query.js'])vm.runInContext(read(file),ctx);
const plan=vm.runInContext('input=>scheduleView.eventDraft(calendarQuery.normalizeAction(input),new Date(2026,11,31,13,30))',ctx);
for(const [prompt,date,provider,conference] of [
 ['Set up a call today','2026-12-31','google','meet'],
 ['Book a call tomorrow','2027-01-01','google','meet'],
 ['Schedule a Microsoft Teams call tomorrow','2027-01-01','office','teams'],
 ['Book a Zoom call today','2026-12-31','google','zoom'],
 ['bok a clal on googel calender tomorrw','2027-01-01','google','meet']
]){
 const p=plan(prompt);
 assert.equal(p.draftDate,date,prompt);
 assert.equal(p.start,undefined,prompt);
 assert.equal(p.end,undefined,prompt);
 assert.equal(p.provider,provider,prompt);
 assert.equal(p.conference,conference,prompt);
}
const full=plan('Book a call today at 2 PM');
assert.equal(full.start,+new Date(2026,11,31,14));
assert.equal(full.draftDate,undefined);
assert.equal(plan('Book a call today or tomorrow').draftDate,undefined);
assert.equal(plan('Book a daily call today').draftDate,undefined);
assert.equal(plan('Book a call called "Today"').draftDate,undefined);
const localAt=vm.runInContext('scheduleView.localAt',ctx);
assert.equal(+localAt('2027-01-01','09:30'),+new Date(2027,0,1,9,30));
assert.ok(Number.isNaN(+localAt('2027-01-01','')));
assert.ok(Number.isNaN(+localAt('2027-02-30','09:30')));
const html=read('frontend/index.html');
for(const [group,date,time] of [['draftDateOnly','draftDate','draftStartTime'],['zoomDateOnly','zoomDate','zoomStartTime']]){
 assert.ok(html.includes('id="'+group+'" hidden disabled'));
 assert.ok(html.includes('id="'+date+'" type="date" required'));
 assert.ok(html.includes('id="'+time+'" type="time" required'));
}
const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{});return nodes.get(id)};
const part=read('frontend/assets/drafts.js').split("  const dateOnly=el('draftDateOnly')")[1].split("\n  }")[0];
const fixture=vm.createContext({el});
vm.runInContext("const start=el('draftStart'),end=el('draftEnd');const dateOnly=el('draftDateOnly')"+part+"\n}",fixture);
vm.runInContext("showDateOnly('2027-01-01')",fixture);
assert.equal(el('draftDate').value,'2027-01-01');
assert.equal(el('draftStartTime').value,'');assert.equal(el('draftEndTime').value,'');
assert.equal(el('draftStart').disabled,true);
vm.runInContext("showDateOnly()",fixture);
assert.equal(el('draftDateOnly').disabled,true);
assert.equal(el('draftStart').disabled,false);
console.log("Date-only booking, year rollover, provider handling, blank time, and form reset passed.");
assert.equal(full.end,+new Date(2026,11,31,15));
assert.match(full.hint,/I used one hour/);
const fixed=plan('Book a call tomorrow at 9 AM for 20 minutes');
assert.equal(fixed.end-fixed.start,20*60000);
const range=plan('Book a call tomorrow from 9 AM to 9:45 AM');
assert.equal(range.end-range.start,45*60000);
const zoomHour=plan('Book a Zoom call tomorrow at 9 AM');
assert.equal((zoomHour.end-zoomHour.start)/60000,60);
assert.equal(plan('Book a call tomorrow at 9').start,undefined);

for(const prompt of [
 'set up a call today on google at 9am',
 'set up a call at 9am today on google',
 'set up a call on Google for 9 a.m. today',
 'book a call today 9am',
 'book a call 09:00 today on Google Calendar',
 'book a call today, on google, at 9am please'
]){
 const p=plan(prompt);
 assert.equal(p.start,+new Date(2026,11,31,9),prompt);
 assert.equal(p.end,+new Date(2026,11,31,10),prompt);
 assert.equal(p.title,'Call',prompt);
 assert.equal(p.past,true,prompt);
 assert.match(p.hint,/has already passed/,prompt);
}
assert.equal(plan('set up a call tomorrow on google at 9am').past,false);
assert.equal(plan('book a Zoom call today at 9am').past,true);
assert.equal(plan('book a call today at 9').start,undefined);
assert.equal(plan('book a call today after 9am').start,undefined);
assert.match(read('frontend/assets/drafts.js'),/!booking&&\+a<=Date\.now\(\)\)return invalid/);
for(const [phrase,provider,conference,auto] of [
 ['set up a call today on google at 9am','google','meet',true],
 ['book a meeting tomorrow on Outlook at 9am','office','teams',true],
 ['schedule a call tomorrow at 9am on Microsoft Calendar','office','teams',true],
 ['book a call tomorrow at 9am','google','meet',true],
 ['book a call on Zoom tomorrow at 9am','google','zoom',false],
 ['book an event on Outlook tomorrow at 9am','office','none',false],
 ['book an in-person meeting on Outlook tomorrow at 9am','office','none',false],
 ['book a meeting tomorrow at 9am on Google Calendar without a call link','google','none',false],
 ['book a meeting tomorrow with no video link on Outlook at 9am','office','none',false]
]){
 const p=plan(phrase);assert.ok(p?.start,phrase);
 assert.deepEqual([p.provider,p.conference,p.autoConference],[provider,conference,auto],phrase);
}
