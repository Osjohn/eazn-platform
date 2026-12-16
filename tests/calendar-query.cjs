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
