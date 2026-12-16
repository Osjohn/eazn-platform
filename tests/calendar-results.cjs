const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
class Element{
 constructor(){this.children=[];this.textContent="";this.open=false}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 showModal(){this.open=true}
 close(){this.open=false}
 addEventListener(){}
}
const els=new Map(),get=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id)};
const document={getElementById:get,createElement:()=>new Element()};
const base="https://example.invalid",key="public",token="fixture",activeId="user";
let mode="both",calls=[];
const now=new Date(2026,11,16,9);
const event=(title,hour)=>({title,start:{dateTime:new Date(2026,11,17,hour).toISOString()},end:{dateTime:new Date(2026,11,17,hour+1).toISOString()}});
const fetch=async(url,opts)=>{
 const body=JSON.parse(opts.body);calls.push(body.service);
 assert.equal(opts.headers.Authorization,"Bearer fixture");
 if(body.service==="calendar")return Response.json(mode==="google-missing"?{reconnect:true}:{items:[event("Google meeting",10)]});
 if(mode==="outlook-error")return Response.json({error:"temporary_failure"},{status:503});
 return Response.json(mode==="google-missing"?{connectRequired:true}:{items:[event("Outlook meeting",14)]});
};
const ctx=vm.createContext({document,base,key,token,activeId,fetch,Response,Date,Intl,console});
for(const f of ["schedule.js","calendar-query.js","calendar-results.js"])vm.runInContext(fs.readFileSync(path.join(__dirname,"../frontend/assets",f),"utf8"),ctx);
const query=vm.runInContext("calendarQuery.parse",ctx)("What are my afternoon meetings for the rest of the week",now);
const open=vm.runInContext("calendarResults.open",ctx);
(async()=>{
 await open(query);
 assert.deepEqual(calls,["calendar","outlook-calendar"]);
 assert.ok(get("calendarRows").children.some(x=>x.children[0]?.textContent==="Outlook meeting"&&x.children[1].textContent.includes("Outlook Calendar")));
 assert.ok(!get("calendarRows").children.some(x=>x.children[0]?.textContent==="Google meeting"));
 mode="google-missing";calls=[];await open(query);
 assert.equal(get("calendarConnections").children.length,2);
 mode="outlook-error";await open(query);
 assert.ok(get("calendarRows").children.some(x=>x.children[0]?.textContent==="Outlook unavailable"));
 console.log("Combined calendar reads, source labels and partial failures passed");
})().catch(e=>{console.error(e);process.exitCode=1});
