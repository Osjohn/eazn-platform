import {fixtureSnapshot} from "./fixture-snapshot.js";

const api = "https://fantasy.premierleague.com/api/";
const dateWord = /\b(today|tomorrow|yesterday|tonight|(?:next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|20\d{2}-\d{2}-\d{2})\b/i;
const weekdays=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
function dateFor(q,ts,zone){
 const today=day(ts,zone);
 const spec=q.match(dateWord)?.[1]?.toLowerCase()||"today";
 const base=new Date(today+"T12:00:00Z");
 if(/^\d/.test(spec)){
  const dt=new Date(spec+"T12:00:00Z");
  return Number.isFinite(+dt)&&dt.toISOString().slice(0,10)===spec?spec:null;
 }
 const named=weekdays.indexOf(spec.replace(/^next /,""));
 const distance=named===-1?0:(named-base.getUTCDay()+7)%7;
 const offset=spec==="tomorrow"?1:spec==="yesterday"?-1:named!==-1?(distance|| (spec.startsWith("next ")?7:0)):0;
 return new Date(+base+offset*86400000).toISOString().slice(0,10);
}
export const isDailyEpl = q => /\b(?:english premier league|premier league|epl)\b/i.test(q) &&
  /\b(?:fixtures?|games?|matches|schedule|match(?:es)?\s+on)\b/i.test(q) && dateWord.test(q) &&
  !/\b(?:fantasy|women|u-?21|historical|results?|scores?|odds|predictions?|betting)\b/i.test(q);
const dayFmt = zone => new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
function day(ms,zone) {
  const parts=Object.fromEntries(dayFmt(zone).formatToParts(ms).map(({type,value})=>[type,value]));
  return [parts.year,parts.month,parts.day].join("-");
}
const blank={answer:null,sources:[]};
const scheduleMemo=new Map();
export async function officialFixtures(q,ts,fetcher,{fallback,allowSnapshot=true}={}) {
  const zone=/\b(?:WAT|Nigeria|Lagos|Abuja)\b/i.test(q)?"Africa/Lagos":"Europe/London";
  const target=dateFor(q,ts,zone);
  const word=q.match(dateWord)?.[1]?.toLowerCase()||"today";
  if(!target)return {...blank,notice:"That date isn’t valid. Try a date like 2026-12-20."};
  const k=zone+":"+target+":"+(word==="tonight"?"evening":"day");
  for(const [key,v] of scheduleMemo)if(ts-v.time>=90000||ts<v.time)scheduleMemo.delete(key);
  if(scheduleMemo.has(k))return scheduleMemo.get(k).data;
  let result=await fetchOfficialFixtures(q,ts,fetcher);
  if(!result.answer&&fallback){try{const alternate=await fallback();if(alternate?.answer&&alternate?.checked_at&&alternate?.sources?.length)return alternate;}catch{}}
  if(!result.answer){
    const snapshot=allowSnapshot?fixtureSnapshot(q,ts,zone,target,word):null;
    if(snapshot)return snapshot;
    return {...blank,notice:"The official Premier League fixtures feed didn’t return a verifiable schedule. Try again shortly."};
  }
  const data={...result,checked_at:new Date(ts).toISOString()};
  scheduleMemo.set(k,{time:ts,data});
  return data;
}
async function fetchOfficialFixtures(q, ts, fetcher) {
  try {
    const zone=/\b(?:WAT|Nigeria|Lagos|Abuja)\b/i.test(q)?"Africa/Lagos":"Europe/London";
    const tag=zone==="Africa/Lagos"?"Nigeria time (WAT)":"UK time";
    const today=day(ts,zone);
    const target=dateFor(q,ts,zone);
    const dayMs=Date.parse(target+"T12:00:00Z");
    const word=q.match(dateWord)?.[1]?.toLowerCase();
    const hour=new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",hourCycle:"h23"});
    const [feed,boot]=await Promise.all(["fixtures/","bootstrap-static/"].map(async path=>{
      const r=await fetcher(api+path,{redirect:"error",headers:{accept:"application/json"},signal:AbortSignal.timeout(5500)});
      if(!r.ok) throw Object.assign(Error("feed"),{status:r.status});
      return r.json();
    }));
    if(!Array.isArray(feed)||feed.length!==380||!Array.isArray(boot?.teams)||boot.teams.length!==20)return blank;
    const clubs=new Map(boot.teams.filter(x=>Number.isInteger(x?.id)&&typeof x.name==="string"&&/^[\p{L}\p{N} .’'-]{2,45}$/u.test(x.name)).map(x=>[x.id,x.name]));
    if(clubs.size!==20||new Set(clubs.values()).size!==20)return blank;
    const ids=new Set(), pairs=new Set(), match=[];
    const sample=[];
    for(const row of feed) {
      if(!Number.isInteger(row?.id)||ids.has(row.id)||!clubs.has(row.team_h)||!clubs.has(row.team_a)||row.team_h===row.team_a)return blank;
      const pair=row.team_h+":"+row.team_a;
      if(pairs.has(pair))return blank;
      pairs.add(pair);ids.add(row.id);
      if(row.kickoff_time===null) continue;
      if(typeof row.kickoff_time!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(row.kickoff_time))return blank;
      const ms=Date.parse(row.kickoff_time);
      if(!Number.isFinite(ms))return blank;
      sample.push(ms);
      if(day(ms,zone)===target&&(word!=="tonight"||Number(hour.format(ms))>=18))match.push({row,ms});
    }
    if(!sample.length||dayMs<Math.min(...sample)-86400000||dayMs>Math.max(...sample)+86400000||match.length>10)return blank;
    if(new Set(match.flatMap(({row})=>[row.team_h,row.team_a])).size!==match.length*2)return blank;
    if(match.some(({row})=>row.provisional_start_time===true))return blank;
    match.sort((a,b)=>a.ms-b.ms);
    const pretty=new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",dateStyle:"full"}).format(dayMs);
    const times=new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    const events=[...new Set(match.map(({row})=>row.event))];
    const seasonY=Number(today.slice(0,4))-(Number(today.slice(5,7))<7?1:0);
    const link=events.length===1&&Number.isInteger(events[0])&&events[0]>=1&&events[0]<=38?
      "https://draft.premierleague.com/fixtures/"+events[0]:
      "https://www.premierleague.com/en/matches/premier-league/"+seasonY+"-"+String(seasonY+1).slice(-2);
    return {answer:match.length?"Premier League fixtures for "+pretty+" ("+tag+"):\n"+match.map(({row,ms})=>"• "+times.format(ms)+" — "+clubs.get(row.team_h)+" vs "+clubs.get(row.team_a)).join("\n"):
      "No Premier League fixtures are listed "+(word==="tonight"?"this evening ":"")+"for "+pretty+" ("+tag+").",sources:[{url:link,title:"Official Premier League fixtures"}]};
  }catch(err){return err?.status===undefined||err.status>=500?{...blank,retry:true}:blank;}
}
