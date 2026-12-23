const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({Date,Intl});
vm.runInContext(fs.readFileSync(require.resolve('../frontend/assets/schedule.js'),'utf8'),ctx);
const summaryCard=vm.runInContext('scheduleView.summaryCard',ctx);
const doc={createElement(tagName){return {tagName,className:'',textContent:'',children:[],append(...args){this.children.push(...args)}}}};
test('seven-event schedule renders exactly three metrics and full-width note in separate calendar card',()=>{
 const card=summaryCard(doc,'Schedule summary',['7 events · 0 all-day','1h 45m of scheduled time','No overlapping timed events'],'Time and overlaps exclude all-day events and events marked free.');
 assert.equal(card.className,'calendarDigest');assert.equal(card.children[0].textContent,'Schedule summary');
 assert.deepEqual(card.children[1].children.map(x=>x.textContent),['7 events · 0 all-day','1h 45m of scheduled time','No overlapping timed events']);
 assert.equal(card.children[2].className,'calendarDigestNote');assert.match(card.children[2].textContent,/exclude all-day/);
});
test('focused answer and free windows stay normal-flow, one full-width metric',()=>{
 const card=summaryCard(doc,'Calendar answer',['Your first meeting tomorrow starts at 9:00 AM.']);
 assert.match(card.children[1].className,/calendarDigestSingle/);assert.equal(card.children.length,2);
});
test('calendar stylesheet is linked and never uses sticky positioning',()=>{
 const html=fs.readFileSync(require.resolve('../frontend/index.html'),'utf8'),css=fs.readFileSync(require.resolve('../frontend/assets/calendar-preview-layout.css'),'utf8');
 assert.match(html,/calendar-preview-layout\.css\?v=132/);
 assert.match(html,/scheduleView\.summaryCard\(document,title,focused/);
 assert.match(css,/grid-template-columns: repeat\(3,minmax\(0,1fr\)\)/);
 assert.match(css,/grid-column: 1\s*\/\s*-1/);
 assert.match(css,/position: static/);
 assert.doesNotMatch(css,/position\s*:\s*sticky/);
 assert.match(css,/@media\(max-width: 680px\)/);
});
