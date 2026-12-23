const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const context=vm.createContext({Date,Intl});
for(const file of ["schedule.js","calendar-query.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../frontend/assets",file),"utf8"),context);
const parse=vm.runInContext("calendarQuery.parse",context);
const select=vm.runInContext("scheduleView.select",context);
const now=new Date(2026,11,16,11,30);
const q=parse("what are my afternoon meetings for the rest of the week",now);
assert.equal(q.plan.from,+now);
assert.equal(new Date(q.plan.to).getDay(),1);
assert.equal(q.selection.part,"afternoon");
assert.equal(q.providers.join(","),"Google,Outlook");
const event=(title,day,hour,provider)=>({title,provider,start:{dateTime:new Date(2026,11,day,hour).toISOString()},end:{dateTime:new Date(2026,11,day,hour+1).toISOString()}});
const events=[event("Morning",17,10,"Google"),event("Afternoon",17,14,"Outlook"),event("Next",18,15,"Google")];
assert.equal(select(events,q.selection,q.plan,false,+now).items.length,2);
const first=parse("What is my first meeting tomorrow?",now);
assert.equal(select(events,first.selection,first.plan,false,+now).items[0].title,"Morning");
const after=parse("Do I have any meeting after 12 noon tomorrow?",now);
assert.equal(select(events,after.selection,after.plan,false,+now).items[0].title,"Afternoon");
assert.equal(parse("Show my Google calendar meetings tomorrow",now).providers.join(","),"Google");
assert.equal(parse("Show my Outlook meetings tomorrow",now).providers.join(","),"Outlook");
for(const prompt of ["List meetings on Friday","Show meetings last week","Show meetings next three days","Show meetings on December 18, 2026","Show meetings this weekend","What meetings are left today","Show my Outlook calendar","What is on my calendar tomorrow afternoon","Show meetings yesterday","Show meetings with David tomorrow"])
  assert.ok(parse(prompt,now)?.plan,prompt);
assert.ok(parse("Show meetings next month",now).error);
assert.equal(parse("Draft an email about my meeting",now),null);
assert.equal(parse("Create a meeting tomorrow",now),null);
console.log("Calendar language, provider selection, date windows and focused results passed");

const person=parse("Show meetings with David tomorrow",now);
assert.equal(person.plan.includeAttendees,true);
const people=[{...events[0],attendees:["David Smith david@example.org"]},{...events[1],attendees:["Other"]}];
assert.equal(select(people,person.selection,person.plan,false,+now).items[0].title,"Morning");
assert.equal(parse("EazN, pull up my calls after noon tomorrow",now).selection.clock.from,720);
assert.equal(parse("I'd like to see my appointments on 31st Dec",now).plan.from,+new Date(2026,11,31));
assert.equal(parse("How many meetings am I hosting tomorrow?",now).selection.count,true);
assert.equal(parse("When is my next call?",now).selection.order,"next");
assert.equal(parse("Can you pull up my email?",now),null);
const counted=parse("How many meetings am I hosting tomorrow?",now);
const countedResults=select(events,counted.selection,counted.plan,false,+now);
assert.equal(countedResults.items.length,2);
assert.match(countedResults.answer,/2 meetings/);

for(const [prompt,period,provider] of [
 ["meetings tomorrow","tomorrow","Google,Outlook"],
 ["meetings before noon today","today","Google,Outlook"],
 ["google calendar meetings today","today","Google"],
 ["next meetings today","today","Google,Outlook"],
 ["shoe my meetngs todya","today","Google,Outlook"],
 ["googl calender mtgs tmrw","tomorrow","Google"],
 ["outlok meetings tommorow","tomorrow","Outlook"],
 ["outlook cal mtgs after nono 2day","today","Outlook"],
 ["gcal appts tomorrow","tomorrow","Google"],
 ["before noon meetings today","today","Google,Outlook"],
 ["mtgs b4 noon todya","today","Google,Outlook"],
 ["meetings after nono tmr","tomorrow","Google,Outlook"],
 ["appointments tmrw","tomorrow","Google,Outlook"],
 ["upcoming meetings","upcoming","Google,Outlook"],
 ["google calendar","upcoming","Google"]
]){
 const q=parse(prompt,now);
 assert.ok(q?.plan,prompt+": "+q?.error);
 assert.equal(q.plan.period,period,prompt);
 assert.equal(q.providers.join(","),provider,prompt);
}
assert.equal(parse("meetings before noon today",now).selection.clock.from,720);
const remaining=parse("next meetings today",now);
assert.equal(remaining.plan.from,+now);
assert.equal(select([event("Past",16,10,"Google"),event("Next one",16,13,"Google"),event("Later",16,15,"Google")],remaining.selection,remaining.plan,false,+now).items.length,2);
assert.equal(parse("meetings with Todya tomorrow",now).selection.person,"todya");
for(const text of ["book mtg tmrw","cancel my meetng todya","shoe maintenance","draft email about meetings todya","create outlook meeting tomorrow"])
 assert.equal(parse(text,now),null,text);
