const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 showModal(){this.open=true;}
 addEventListener(){}
 setAttribute(key,value){this[key]=value;}
}
test('the calendar prompt accepts an explicit request for call links',()=>{
 const ctx=vm.createContext({Date,Intl});
 for(const f of ['schedule.js','calendar-query.js'])vm.runInContext(read('frontend/assets/'+f),ctx);
 const parse=vm.runInContext('calendarQuery.parse',ctx), now=new Date(2026,11,19,10);
 for(const prompt of ['Show my meetings tomorrow with their join links','List my meetings tomorrow and include call links']){
  assert.equal(parse(prompt,now).plan?.period,'tomorrow',prompt);
 }
});
test('Daily Briefing renders a safe Join call action only for events that have a supported link',async()=>{
 const els=new Map();
 const document={getElementById(id){if(!els.has(id))els.set(id,new Element(id));return els.get(id);},createElement:tag=>new Element(tag)};
 const ctx=vm.createContext({document,Date,Intl,URL});
 const drafts=read('frontend/assets/drafts.js');
 vm.runInContext(drafts.slice(0,drafts.indexOf('// Booking grants')),ctx);
 for(const f of ['results-workspace.js','daily-briefing.js'])vm.runInContext(read('frontend/assets/'+f),ctx);
 const href='https://meet.google.com/abc-defg-hij', start='2026-12-20T09:00:00Z',end='2026-12-20T09:30:00Z';
 const e=(title,joinUrl)=>({title,joinUrl,start:{dateTime:start},end:{dateTime:end}});
 const request=async service=>({service,items:service==='calendar'?[e('Morning Meeting',href),e('Unsafe','javascript:alert(1)'),e('In person','')]:[]});
 vm.runInContext('dailyBriefing.mount',ctx)({request,getOwner:()=>1,getGmailGrant:()=>null,getRange:()=>({from:Date.parse(start),to:Date.parse(end)}),readApprovals:async()=>({items:[],total:0})}).open();
 await new Promise(setImmediate);
 const rows=els.get('briefGoogle').children.find(x=>x.tag==='ul').children;
 assert.equal(rows[0].children[2].textContent,'Join call');
 assert.equal(rows[0].children[2].href,href);
 assert.equal(rows[0].children[2]['aria-label'],'Join call: Morning Meeting');
 assert.equal(rows[1].children.length,2);
 assert.equal(rows[2].children.length,2);
 assert.match(read('frontend/index.html'),/if\(!mail\)resultsWorkspace\.joinCall\(li,item\.joinUrl,item\.title\)/);
});
