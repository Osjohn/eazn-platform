const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
test("Gmail uses the local calendar day, drops yesterday at midnight, and leaves other badges alone",async()=>{
  const source=fs.readFileSync("frontend/assets/notifications.js","utf8");
  let now=new Date(2026,11,18,23,59,50).getTime(), reset;
  const FakeDate=class extends Date{
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  };
  const stub=()=>({addEventListener(){},replaceChildren(){},setAttribute(){},append(){},close(){}});
  const els=new Map, badge=stub(), outlookBadge=stub(), options=[];
  const el=id=>{if(!els.has(id))els.set(id,stub());return els.get(id);};
  const controls=[{...stub(),dataset:{notice:"gmail"},querySelector:()=>badge},{...stub(),dataset:{notice:"outlook-inbox"},querySelector:()=>outlookBadge}];
  const c=vm.createContext({
    document:{getElementById:el,querySelectorAll:()=>controls,addEventListener(){}},
    Date:FakeDate, AbortSignal, activeId:"user",token:"test",base:"https://example.invalid",key:"test",
    tabMail:{owner:"user",until:now+60000,pass:"sample"},
    zoomMeetings:{notificationSnapshot:async()=>({ids:[]})},
    setInterval:()=>1,clearInterval(){},clearTimeout(){},
    setTimeout:(fn,delay)=>{reset=fn;assert.ok(delay>0);return 2;},
    fetch:async(url,req)=>{
      const body=JSON.parse(req.body);options.push(body);
      return {ok:true,json:async()=>body.service==="gmail"
        ?{ids:options.filter(x=>x.service==="gmail").length===1?["today1","today2"]:[],dayStart:body.options.day.from}
        :{ids:["older1","older2","older3"]}};
    }
  });
  vm.runInContext(source+"\nmessageNotifications.start();",c);
  await new Promise(setImmediate);
  assert.equal(badge.textContent,"2");
  assert.equal(outlookBadge.textContent,"3");
  assert.deepEqual(options[0].options.day,{from:new Date(2026,11,18).getTime(),to:new Date(2026,11,19).getTime()});
  assert.equal(options[0].action,"notify-reuse");
  assert.equal(options.find(x=>x.service==="outlook-inbox").options,undefined);
  now=new Date(2026,11,19).getTime();
  reset();
  assert.equal(badge.hidden,true);
  await new Promise(setImmediate);
  assert.equal(badge.hidden,true);
  assert.equal(outlookBadge.textContent,"3");
  assert.equal(options.at(-1).options.day.from,now);
});
