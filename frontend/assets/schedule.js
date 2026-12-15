"use strict";
const scheduleView=(()=>{
  const labels={upcoming:"Upcoming events",today:"Today",tomorrow:"Tomorrow",week:"This week",next:"Next week"};
  function availability(input){
    const match=input.trim().toLowerCase().replace(/[?.!]+$/,'').replace(/\s+/g,' ').match(/^(?:(?:can|could|would) you )?(?:please )?(?:when am i (?:free|available)|(?:show|find|list|check)(?: me)?(?: my)? (?:availability|free time|(?:open|free|available)(?: time)? slots?)|what(?:'s|’s| is) my availability|what (?:times|slots) (?:am i free|are available))(?: for)? (today|tomorrow|this week|next week)$/);
    return match?({today:'today',tomorrow:'tomorrow','this week':'week','next week':'next'})[match[1]]:null;
  }
  function openings(items,plan,more,now=Date.now()){
    if(more)return null;
    const busy=[],gaps=[];
    for(const item of items){
      if(item.free)continue;
      const stamp=point=>Date.parse(point?.date?point.date+'T00:00:00':point?.dateTime);
      const a=stamp(item.start),b=stamp(item.end);
      if(!(b>a))return null;
      busy.push([a,b]);
    }
    busy.sort((a,b)=>a[0]-b[0]);
    for(const day=new Date(plan.from);+day<plan.to;day.setDate(day.getDate()+1)){
      let cursor=Math.max(new Date(day).setHours(9,0,0,0),Math.ceil(now/60000)*60000);
      const end=Math.min(new Date(day).setHours(17,0,0,0),plan.to);
      const gap=to=>{
        const from=Math.ceil(cursor/60000)*60000;
        to=Math.floor(to/60000)*60000;
        if(to-from>=1800000)gaps.push([from,to]);
      };
      for(const [a,b] of busy){
        if(a>=end||cursor>=end)break;
        if(b<=cursor)continue;
        gap(a);
        cursor=Math.max(cursor,b);
      }
      gap(end);
    }
    return gaps;
  }
  // Keep the user's selection local. Only the date window goes to Google.
  function focus(input){
    let s=input.trim().toLowerCase().replace(/’/g,"'").replace(/[?.!,]+$/,"").replace(/\s+/g," ");
    const calendarRank=/\b(calendar|schedule|agenda)\b/.test(s)&&/\b(first|last|earliest|latest|second|third|final|shortest|longest|\d+(?:st|nd|rd|th))\b/.test(s);
    if(!calendarRank&&!/\b(meetings?|events?|appointments?|bookings?|calls?)\b/.test(s))return null;
    if(/\b(mail|emails?|inbox|create|book|cancel|move|invite|reschedule|add|delete|send|draft|plan|set up|schedule (a|an|my|the)|explain|write|help|should)\b/.test(s))return null;
    if(!/^(?:(?:can|could|would) you )?(?:please )?(?:what|when|which|show|tell|list|find|give|check|do i|how many|my|first|last|next|today|tomorrow|is there|are there)\b/.test(s))return null;
    const count=/\bhow many\b/.test(s);
    const bad={error:"Please narrow your calendar request. Try “What is my first meeting tomorrow?” or “Show meetings after 2 PM today.”"};
    const periods=s.match(/\b(today|tomorrow|this week|next week|next (?:7|seven) days)\b/g)||[];
    if(periods.length>1)return bad;
    const period=({today:'today',tomorrow:'tomorrow','this week':'week','next week':'next'})[periods[0]]||'upcoming';
    if(periods.length)s=s.replace(periods[0], " ").replace(/\s's\b/," ").replace(/\s+/g," ").trim();
    const named=s.match(/\b(?:called|named|titled|about|with) ["“]?([^"”]+?)["”]?$/);
    if(named)s=s.replace(named[0]," ");
    const conflicts=conflictsOnly(s);
    const ordinal=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'];
    const numbers=['zero','one','two','three','four','five','six','seven','eight','nine','ten'];
    const rank=s.match(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)|earliest|latest|next|last|final|longest|shortest)(?: (\d+|one|two|three|four|five|six|seven|eight|nine|ten))?\b/);
    const clock=s.match(/\b(at|before|after) (\d{1,2})(?::([0-5]\d))?\s*(am|pm)?\b/);
    const part=s.match(/\b(morning|afternoon|evening)\b/);
    if(!calendarRank&&!rank&&!count&&!clock&&!part&&!named&&!/\b(appointments?|bookings?|calls?)\b/.test(s)){
      if(conflicts || /\b(upcoming|summari[sz]e)\b/.test(s))return null;
      if(!/\b(meeting|appointment|event|booking|call)\b/.test(s) && !/\b(only|before|after|at|with|between|from|on)\b/.test(s)){
        const extra=s.replace(/\b(what|are|my|the|show|me|list|which|do|i|have|any|all|for|meetings|events|please|check|calendar|scheduled|give|find)\b/g,'').trim();
        if(!extra)return null;
      }
    }
    if(/\b(last (week|month|year)|yesterday|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.test(s))return bad;
    if(rank)s=s.replace(rank[0]," ");
    if(clock)s=s.replace(clock[0]," ");
    if(part)s=s.replace(part[0]," ");
    const rest=s.replace(/\b(can|could|would|you|please|what's|when's|what|when|time|item|thing|is|was|are|does|which|show|tell|list|find|give|check|do|i|have|there|any|how|many|my|me|the|a|an|for|of|in|on|only|all|upcoming|scheduled|start|starts|calendar|agenda|schedule|meetings?|events?|appointments?|bookings?|calls?|conflicting|overlapping|conflicts?|overlaps?)\b/g," ").trim();
    if(rest||count&&rank)return bad;
    const order=rank?.[1], size=rank?.[2], limit=size?(Number(size)||numbers.indexOf(size)):1;
    const offset=order?(ordinal.includes(order)?ordinal.indexOf(order):/^\d/.test(order)?parseInt(order)-1:0):0;
    if(limit<1||limit>50||offset<0||offset>=50||size&&!['first','next','last','earliest','latest'].includes(order))return bad;
    let minute;
    if(clock){
      const hour=Number(clock[2]),suffix=clock[4];
      if(suffix?(hour<1||hour>12):(hour>23||(!clock[3]&&hour>=1&&hour<=12)))return {...bad,error:"Please specify a time such as 10 AM or 14:00."};
      minute=(suffix?hour%12+(suffix==='pm'?12:0):hour)*60+Number(clock[3]||0);
    }
    return {period,count,order,limit,offset,part:part?.[1],minute,op:clock?.[1],name:named?.[1].trim(),conflicts,
      single:/\b(meeting|appointment|event|booking|call)\b/.test(input.toLowerCase())};
  }
  function select(items,q,plan,more,now=Date.now()){
    const when=({today:'today',tomorrow:'tomorrow',week:'this week',next:'next week',upcoming:'in the next seven days'})[plan.period];
    const none=answer=>({items:[],answer});
    if(more)return none("I couldn’t check the full schedule. Try a shorter date range.");
    const start=e=>Date.parse(e.start?.dateTime), duration=e=>Date.parse(e.end?.dateTime)-start(e);
    const conflicts=q.conflicts?summarize(items,plan).overlaps:null;
    const matches=items.filter(e=>{
      const t=start(e),d=new Date(t),m=d.getHours()*60+d.getMinutes();
      if(!(t>=plan.from&&t<plan.to&&duration(e)>0)||q.order==='next'&&t<now)return false;
      if(conflicts&&!conflicts.has(e))return false;
      if(q.name&&!String(e.title).toLowerCase().includes(q.name))return false;
      if(q.part&&q.part!==(m<720?'morning':m<1020?'afternoon':'evening'))return false;
      return !q.op||(q.op==='at'?m===q.minute:q.op==='before'?m<q.minute:m>q.minute);
    }).sort((a,b)=>start(a)-start(b));
    const n=matches.length;
    if(q.count)return none('You have '+n+(q.conflicts||q.name||q.part||q.op?' matching meeting':' meeting')+(n===1?'':'s')+' '+when+'.');
    if(!n)return none('No matching meetings '+when+'.');
    if(q.offset>=n)return none('There is no '+q.order+' meeting '+when+'.');
    if(['last','latest','final'].includes(q.order))matches.reverse();
    if(['longest','shortest'].includes(q.order))matches.sort((a,b)=>(duration(a)-duration(b))*(q.order==='longest'?-1:1));
    if(!q.order&&q.single&&n>1)return none('Several meetings match. Ask for the first, last, or a specific start time.');
    const chosen=q.order?matches.slice(q.offset,q.offset+q.limit).sort((a,b)=>start(a)-start(b)):matches;
    if(chosen.length!==1)return {items:chosen,answer:chosen.length+' matching meetings '+when+'.'};
    const e=chosen[0],d=new Date(start(e));
    const clock=d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',hour12:true}).replace(/\s+/g,' ');
    const day=['today','tomorrow'].includes(plan.period)?when:'on '+d.toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'});
    const tied=matches.some(other=>other!==e&&start(other)===start(e));
    const label=q.order&&q.limit===1?'Your '+q.order+' meeting':'Your meeting';
    return {items:chosen,answer:label+' '+day+' starts at '+clock+'.'+(tied?' Another meeting starts at the same time.':'')};
  }
  function parse(input){
    const freePeriod=availability(input);
    if(freePeriod)return freePeriod;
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
  return {focus,select,availability,openings,labels,parse,range,summarize,conflictsOnly,meetingTime};
})();
