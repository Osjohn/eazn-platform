const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const nodes=new Map(), requests=[];
function element(id){
 if(!nodes.has(id))nodes.set(id,{children:[],hidden:false,open:false,value:'',textContent:'',
 addEventListener(){},removeAttribute(){},replaceChildren(){this.children=[]},append(child){this.children.push(child)},showModal(){this.open=true}});
 return nodes.get(id);
}
const ctx=vm.createContext({document:{getElementById:element,createElement:()=>({})},activeId:'fixture',Date,Intl,URL});
for(const f of ['schedule.js','calendar-query.js','actions.js'])vm.runInContext(read('frontend/assets/'+f),ctx);
vm.runInContext(`actionLinks.ensure=(_service,_ui,fn)=>fn('fixture-pass');
actionLinks.request=async(service,action,data)=>{
  recordRequest(service,action,data);
  return action==='find-cancel'?{items:[{title:'Review',start:'2026-12-20T14:00:00Z',end:'2026-12-20T14:30:00Z',proof:'selected-proof'}]}:{cancelled:true};
};`,Object.assign(ctx,{recordRequest:(...args)=>requests.push(args)}));
const fix=vm.runInContext('calendarQuery.normalizeAction',ctx),draft=vm.runInContext('scheduleView.eventDraft',ctx),cancel=vm.runInContext('cancelMeetings.route',ctx);
const now=new Date(2026,11,19,11);
const plan=draft(fix('buk mtg tmrw at 2 PM'),now);
assert.equal(plan.start,+new Date(2026,11,20,14));
assert.equal(plan.end,+new Date(2026,11,20,15,0));
const titled=draft(fix('could you sched a meetng called "Today Review" tmrw at noon'),now);
assert.equal(titled.title,'Today Review');assert.equal(titled.start,+new Date(2026,11,20,12));
assert.equal(draft(fix('bok Outlook mtg tmrw at 2 PM'),now).provider,'office');
assert.equal(draft(fix('bok Zoom mtg tmrw at 2 PM'),now).conference,'zoom');
assert.equal(draft(fix('bk mtg tmrw'),now).start,undefined);
for(const s of ["shoe meetings tomorrow","do not cacel mtg tmrw","please delete draft about a meeting","book flight tomorrow"]){
 assert.equal(fix(s),s);assert.equal(draft(fix(s),now),null);assert.equal(cancel(fix(s)),false);
}
assert.ok(cancel(fix('cacel Outlook mtg tmrw')));
assert.equal(element('cancelProvider').value,'office');
assert.equal(element('cancelTitle').value,'');
assert.ok(cancel(fix('cncl Outlook meetng named "Today Review" tmrw at 2 PM')));
assert.equal(element('cancelTitle').value,'Today Review');
assert.deepEqual(requests,[]);
(async()=>{
 await element('cancelSearch').onsubmit({preventDefault(){}});
 // The real handler launches an async search; wait one turn for its fixture response.
 await new Promise(setImmediate);
 assert.deepEqual(requests.map(r=>r[1]),['find-cancel']);
 assert.equal(element('cancelNext').hidden,true);
 element('cancelRows').children[0].onclick();
 assert.deepEqual(requests.map(r=>r[1]),['find-cancel']);
 assert.equal(element('cancelNext').textContent,'Confirm cancellation');
 await element('cancelNext').onclick();
 assert.deepEqual(requests.map(r=>r[1]),['find-cancel','cancel']);
 assert.equal(requests[1][2].ticket,'selected-proof');assert.equal(requests[1][2].confirmed,true);
})().catch(e=>{console.error(e);process.exitCode=1});

for(const input of ['book a cal on google calendar for 9am tomorrw','**book a cal on google calendar for 9am tomorrw**']){
 const actual=draft(fix(input),now);
 assert.equal(actual.title,'Call');
 assert.equal(actual.provider,'google');
 assert.equal(actual.start,+new Date(2026,11,20,9));
 assert.equal(actual.end,+new Date(2026,11,20,10,0));
}
const withDuration=draft(fix('book a cal on Outlook for 9am tomorrw for 45 minutes'),now);
assert.equal(withDuration.provider,'office');
assert.equal(withDuration.end-withDuration.start,45*60000);
assert.equal(draft(fix('book a call on google calendar for 9 tomorrow'),now).start,undefined);

for(const [input,conference,provider] of [
 ['bok a clal on googel calender for 9am tomrow','meet','google'],
 ['scedule a caal via zomm tmrw at 9 AM','zoom','google'],
 ['bk a cll with Teasm for 9 am tomorow','teams','office'],
 ['book a googel met cal for 9am tomorrw','meet','google'],
 ['book a call tmrw ta 9am','meet','google'],
 ['book a video cal in outlok for 9am tmorow','teams','office']
]){
 const p=draft(fix(input),now);
 assert.equal(p?.start,+new Date(2026,11,20,9),input+': '+fix(input));
 assert.equal(p.conference,conference,input);
 assert.equal(p.provider,provider,input);
}
assert.equal(draft(fix('book a call for 9 tmrw'),now).start,undefined);
assert.equal(fix('show cal tmrw'),'show cal tmrw');
