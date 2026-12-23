const dayNames=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const months=["January","February","March","April","May","June","July","August","September","October","November","December"];
const messageKey=/^[A-Za-z0-9_-]{1,128}$/;
const optionLine=/^• (Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),? (\d{1,2}) ([A-Za-z]+) (\d{4}), (\d{2}):(\d{2})[–-](\d{2}):(\d{2}) \(UTC(?:([+-])(\d{2}):(\d{2}))?\)$/;
export function latestText(raw){
 return String(raw||"").replace(/\r\n?/g,"\n").split(/(?:^\s*On [^\n]{1,300} wrote:\s*$|^\s*-{2,}\s*(?:Original Message|Forwarded message)\b|^\s*>)/im)[0].trim();
}
export function parseOffers(sent,now=Date.now()){
 const current=latestText(sent);
 const block=/(?:^|\n)Here are two 30-minute options for a call:\s*\n\s*(•[^\n]+)\n(•[^\n]+)\s*\n\s*Please let me know which time works for you\./.exec(current);
 if(!block||current.split("Here are two 30-minute options for a call:").length!==2)return null;
 const out=[];
 for(const line of block.slice(1)){
  const m=optionLine.exec(line.trim());
  if(!m)return null;
  const [,day,ds,month,year,hs,ms,he,me,sign,oh="0",om="0"]=m;
  const d=+ds,mo=months.indexOf(month),yr=+year,offsetH=+oh,offsetM=+om;
  if(mo<0||yr<2025||+hs>23||+he>23||+ms>59||+me>59||offsetH>14||offsetM>59||offsetH===14&&offsetM)return null;
  const local=new Date(Date.UTC(yr,mo,d,+hs,+ms));
  if(local.getUTCDate()!==d||dayNames[local.getUTCDay()]!==day)return null;
  const shift=(offsetH*60+offsetM)*(sign==="-"?-1:1)*60000;
  const start=+local-shift,end=Date.UTC(yr,mo,d,+he,+me)-shift;
  if(end-start!==1800000||end>now+15*86400000)return null;
  out.push({start,end,day,dayOfMonth:d,month,year:yr,hour:+hs,minute:+ms,label:line.trim().slice(2)});
 }
 return out[0].end<=out[1].start?out:null;
}
export function matchReply(text,slots){
 const s=latestText(text).toLowerCase().replace(/[’‘]/g,"'").replace(/[‐‑‒–—]/g,"-").replace(/\s+/g," ").slice(0,1500);
 if(!s||/\?|\b(?:not|instead|different|either|both|or|maybe|tentative|if|cannot|cancel|reschedule|alternative|earlier|later|won't|can't)\b/.test(s))return null;
 const numbered=[
  /\b(?:option[\s:#-]*(?:1|one)|(?:the (?:first|1st)(?: (?:option|slot|time|one|choice))?|(?:first|1st) (?:option|slot|time|one|choice))|(?:1|one)(?= (?:works?|is fine|is good)))(?![\w:])/,
  /\b(?:option[\s:#-]*(?:2|two)|(?:the (?:second|2nd)(?: (?:option|slot|time|one|choice))?|(?:second|2nd) (?:option|slot|time|one|choice))|(?:2|two)(?= (?:works?|is fine|is good)))(?![\w:])/
 ];
 const choices=numbered.map((p,i)=>p.test(s)?i:null).filter(i=>i!==null);
 if(choices.length>1)return null;
 const positive=/\b(?:works?|fine|perfect|confirm|confirmed|yes|great|good|happy|available|take|book|choose|prefer|go with|pick|see you|let's do|can do|okay|ok)\b/.test(s);
 const bareChoice=/^(?:yes[,.! ]+)?(?:(?:the )?(?:first|second|1st|2nd)(?: (?:option|slot|time|one|choice))?|option[\s:#-]*(?:1|2|one|two))(?:[,! ]+(?:please|thanks|thank you))?[.! ]*$/.test(s);
 if(!positive&&!bareChoice)return null;
 const weekdays=[...s.matchAll(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/g)].map(m=>m[1]);
 const hours=[...s.matchAll(/\b(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])|\b(?:at\s+)(\d{1,2})(?::([0-5]\d))?\b|\b(\d{1,2}):([0-5]\d)\b/g)];
 if(new Set(weekdays).size>1||hours.length>1)return null;
 const clock=hours[0];let possible=null;
 if(clock){
  let h=Number(clock[1]??clock[4]??clock[6]), min=Number(clock[2]??clock[5]??clock[7]??0);
  const ampm=clock[3]?.replaceAll(".","");
  if(h>23||ampm&&(h<1||h>12))return null;
  if(ampm)h=h%12+(ampm==="pm"?12:0);
  possible=slot=>slot.minute===min&&(slot.hour===h||!ampm&&h>0&&h<12&&slot.hour===h+12);
 }
 const matches=slots.map((slot,i)=>({slot,i})).filter(({slot,i})=>
  (!choices.length||i===choices[0])&&(!weekdays.length||slot.day.toLowerCase()===weekdays[0])&&(!possible||possible(slot)));
 const explicitDate=/\b(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)|\d{1,4}[/-]\d{1,2}(?:[/-]\d{1,4})?)\b/i;
 const timezone=/\b(?:w[ae]t|utc|gmt|est|edt|cst|cdt|mst|mdt|pst|pdt|cet|cest|ist|bst|my time|your time|next week|this week|tomorrow|today)\b/i;
 if(explicitDate.test(s)||timezone.test(s)||/\b(?:first|second) (?:week|month|year|day)\b/.test(s))return null;
 if(!choices.length&&!weekdays.length)return null;
 return matches.length===1?matches[0].i:null;
}
function address(raw){
 const value=String(raw||"").trim();
 if(/[\r\n]/.test(value))return "";
 const candidate=value.match(/^[^<>]*<([^<>,]+)>$/)?.[1]||value;
 return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(candidate)?candidate.toLowerCase():"";
}
const header=(m,field)=>m?.payload?.headers?.find(h=>h.name?.toLowerCase()===field)?.value||"";
export async function getOffer({get,proof,readBody,account,now=Date.now()}){
 if(!messageKey.test(proof?.threadId||"")||!messageKey.test(proof?.id||"")||!address(proof.recipient)||!address(account))return null;
 const base="https://gmail.googleapis.com/gmail/v1/users/me/";
 const qp=new URLSearchParams({format:"metadata",fields:"messages(id,internalDate,labelIds,payload(headers))"});
 for(const name of ["From","To","Cc","Bcc","Message-ID","In-Reply-To","References"])qp.append("metadataHeaders",name);
 const thread=await get(base+"threads/"+encodeURIComponent(proof.threadId)+"?"+qp);
 if(!Array.isArray(thread.messages)||thread.messages.length<2||thread.messages.length>80)return null;
 const sorted=[...thread.messages].sort((a,b)=>Number(a.internalDate)-Number(b.internalDate));
 const incoming=sorted.at(-1);
 if(incoming.id!==proof.id||!incoming.labelIds?.includes("INBOX")||incoming.labelIds?.includes("SENT")||
    address(header(incoming,"from"))!==address(proof.recipient)||address(header(incoming,"to"))!==address(account)||
    header(incoming,"cc")||header(incoming,"bcc"))return null;
 const previous=sorted.slice(0,-1).reverse().find(m=>m.labelIds?.includes("SENT"));
 if(!messageKey.test(previous?.id||"")||address(header(previous,"from"))!==address(account)||
    address(header(previous,"to"))!==address(proof.recipient)||header(previous,"cc")||header(previous,"bcc"))return null;
 const rfcId=header(previous,"message-id").trim();
 if(!/^<[^<>\s]{1,250}>$/.test(rfcId)||![...header(incoming,"in-reply-to").split(/\s+/),...header(incoming,"references").split(/\s+/)].includes(rfcId))return null;
 const latest=Number(incoming.internalDate),offered=Number(previous.internalDate);
 if(!Number.isFinite(latest)||!Number.isFinite(offered)||offered>=latest||offered<now-21*86400000)return null;
 const fetchBody=async id=>{
  const x=await get(base+"messages/"+encodeURIComponent(id)+"?format=full&fields=id,snippet,payload");
  if(x?.id!==id)throw Error("Incomplete mail response");
  return readBody(x.payload,x.snippet||"");
 };
 const sent=await fetchBody(previous.id);
 const offers=parseOffers(sent,now);
 if(!offers||!offers.some(s=>s.start>now))return null;
 const answer=latestText(await fetchBody(incoming.id)).slice(0,2000);
 const choice=matchReply(answer,offers);
 if(!answer)return null;
 return {threadId:proof.threadId,slots:offers.map(({start,end,label})=>({start,end,label})),
  choice:choice!==null&&offers[choice].start>now?choice:null,answer};
}
export function busyStatus(result){
 if(!result||result.error||result.nextPageToken||!Array.isArray(result.items))return "unavailable";
 if(result.items.some(x=>!x||typeof x!=="object"))return "unavailable";
 return result.items.some(x=>x.status!=="cancelled"&&x.transparency!=="transparent")?"busy":"free";
}
