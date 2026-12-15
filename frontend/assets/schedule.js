"use strict";
const scheduleView=(()=>{
  const labels={upcoming:"Upcoming events",today:"Today",tomorrow:"Tomorrow",week:"This week",next:"Next week"};
  function parse(input){
    const s=input.toLowerCase().trim().replace(/’/g,"'").replace(/[?.!]+$/,"").replace(/\s+/g," ");
    if(!/\b(calendar|schedule|agenda|events?|meetings?|overlap(?:s|ping)?|conflict(?:s|ing)?|double[ -]booked)\b/.test(s))return null;
    if(!/^(?:(?:can|could|would) you )?(?:please )?(?:show|list|check|display|preview|summari[sz]e|give|find|what|do i|am i|are there|any|my|today|tomorrow|this week|next week)\b/.test(s))return null;
    if(/^what is (?:a|an|the) /.test(s))return null;
    if(/\b(emails?|mail|inbox|create|book|cancel|move|invite|reschedule|add|delete|send|draft|plan|set up|schedule (?:a|an|my|the)|how|explain|suggest|write|help|should|could i)\b/.test(s))return null;
    if(/\b(yesterday|last|month|year|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tonight|afternoon|morning|evening|between|before|after|with|at|on \d+)\b/.test(s))return null;
    if(/\btomorrow\b/.test(s))return 'tomorrow';
    if(/\btoday\b/.test(s))return 'today';
    if(/\bnext week\b/.test(s))return 'next';
    if(/\bthis week\b|\bweekly\b/.test(s))return 'week';
    if(/\b(upcoming|next (7|seven) days|calendar|schedule|agenda|overlap(?:s|ping)?|conflict(?:s|ing)?|double[ -]booked)\b/.test(s))return 'upcoming';
    return null;
  }
  function conflictsOnly(prompt){
    return /\b(?:overlap(?:s|ping)?|conflict(?:s|ing)?|double[ -]booked)\b/i.test(prompt);
  }
  function meetingTime(start,end){
    const from=new Date(start),to=new Date(end);
    const date=d=>d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
    const clock=d=>d.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",hour12:true}).replace(/\s+/g," ");
    return date(from)+", "+clock(from)+" – "+(date(from)===date(to)?"":date(to)+", ")+clock(to);
  }
  function range(period,now=new Date()){
    const start=new Date(now);
    if(period!=='upcoming')start.setHours(0,0,0,0);
    if(period==='tomorrow')start.setDate(start.getDate()+1);
    if(period==='week'||period==='next')start.setDate(start.getDate()-(start.getDay()+6)%7+(period==='next'?7:0));
    const end=new Date(start);
    end.setDate(end.getDate()+(['today','tomorrow'].includes(period)?1:7));
    return {period,from:+start,to:+end};
  }
  function summarize(items,plan){
    const overlaps=new Set(),slots=[];
    let allDay=0,total=0,until=0;
    for(const e of items){
      if(e.start?.date){allDay++;continue}
      if(e.free)continue;
      const from=Math.max(Date.parse(e.start?.dateTime),plan.from);
      const to=Math.min(Date.parse(e.end?.dateTime),plan.to);
      if(to>from)slots.push({e,from,to});
    }
    slots.sort((a,b)=>a.from-b.from);
    let longest;
    for(const x of slots){
      if(x.from<until){overlaps.add(longest.e);overlaps.add(x.e)}
      if(x.to>until){
        total+=x.to-Math.max(until,x.from);
        until=x.to;longest=x;
      }
    }
    const minutes=Math.round(total/60000);
    const duration=[minutes>=60?Math.floor(minutes/60)+'h':'',minutes%60?minutes%60+'m':''].filter(Boolean).join(' ')||'0m';
    return {overlaps,lines:[
      items.length+(items.length===1?' event':' events')+' · '+allDay+' all-day',
      duration+' of scheduled time',
      overlaps.size?overlaps.size+' events overlap':'No overlapping timed events',
      'Time and overlaps exclude all-day events and events marked free.'
    ]};
  }
  return {labels,parse,range,summarize,conflictsOnly,meetingTime};
})();
