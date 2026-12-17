const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({});
const {replyTimes,scheduleView}=vm.runInContext(
  fs.readFileSync('frontend/assets/schedule.js','utf8')+'\n'+fs.readFileSync('frontend/assets/reply-times.js','utf8')+'\n({replyTimes,scheduleView})',ctx);
const ms=(day,h,m=0)=>+new Date(2026,11,day,h,m);
const event=(a,b)=>({start:{dateTime:new Date(a).toISOString()},end:{dateTime:new Date(b).toISOString()}});
const now=ms(17,11);
const plan=scheduleView.range('next',new Date(now));
const simple=()=>replyTimes.choose(scheduleView.openings([event(ms(21,9),ms(21,10,15))],plan,false,now));
test('takes distinct weekdays and rounds up after a conflict',()=>{
  const [[a,b],[c,d]]=simple();
  assert.equal(a,ms(21,10,30));assert.equal(b,ms(21,11));assert.equal(c,ms(22,9));assert.equal(d,ms(22,9,30));
  assert.match(replyTimes.format(simple()),/21 December 2026, 10:30–11:00 \(UTC/);
});
test('no suggestion on partial results, weekends only, or insufficient time',()=>{
  assert.equal(replyTimes.choose(scheduleView.openings([],plan,true,now)),null);
  assert.equal(replyTimes.choose([[ms(26,9),ms(26,13)]]),null);
  assert.equal(replyTimes.choose([[ms(21,9),ms(21,9,30)]]),null);
});
test('supports a single weekday with separate non-overlapping slots',()=>{
  const [first,second]=replyTimes.choose([[ms(21,9),ms(21,10)]]);
  assert.equal(first[1],second[0]);
});
test('requires both choices to remain free and respects busy all-day events',()=>{
  const slots=simple(),events=[event(ms(21,10,45),ms(21,11,15))];
  assert.equal(replyTimes.stillFree(slots,scheduleView.openings(events,plan,false,now)),false);
  const allDay={start:{date:'2026-12-21'},end:{date:'2026-12-22'}};
  const replacement=replyTimes.choose(scheduleView.openings([allDay],plan,false,now));
  assert.equal(replacement[0][0],ms(22,9));
});
test('answers only a narrow scheduling prompt and preserves unrelated asks',()=>{
  const msg='Hi Tina,\n\n⟦Add your answer: Could you share your availability next week?⟧\n\n⟦Add your answer: Can you confirm the price?⟧\n\nBest,';
  const block=replyTimes.format(simple());
  const draft=replyTimes.add(msg,block);
  assert.ok(draft.includes(block));assert.ok(draft.includes('confirm the price'));assert.ok(!draft.includes('your availability'));
  assert.ok(!replyTimes.add(draft,'New verified options',block).includes(block));
  const compound='Hi,\n\n⟦Add your answer: Could you share your availability next week and confirm the price?⟧\n\nBest,';
  assert.ok(replyTimes.add(compound,block).includes('and confirm the price?'));
});
