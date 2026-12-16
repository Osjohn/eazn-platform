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
  function normalizeQuestion(s){
    const hours=['one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
    return s.replace(/\b(\d{1,2})\.([0-5]\d)\b/g,'$1:$2')
      .replace(/\b([ap])\.?\s*m\b\.?/g,'$1m')
      .replace(/(\d)([ap])\.m\.?/g,'$1$2m')
      .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?=\s+(?:noon|midday|midnight|am|pm|in the (?:morning|afternoon|evening))\b)/g,word=>String(hours.indexOf(word)+1))
      .replace(/\b(?:12(?::00)?\s*(?:pm\s*)?)?(?:noon|mid[ -]?day)\b/g,'12 pm')
      .replace(/\b(?:12(?::00)?\s*(?:am\s*)?)?midnight\b/g,'12 am')
      .replace(/\b(\d{1,2}(?::\d\d)?)\s+(?:o'clock )?in the (morning|afternoon|evening)\b/g,(_,h,p)=>h+(p==='morning'?' am':' pm'))
      .replace(/\b(?:at or after|on or after|no earlier than|starting from)\b/g,'from')
      .replace(/\b(?:at or before|no later than)\b/g,'by')
      .replace(/\b(?:later than|past|following)\b/g,'after')
      .replace(/\b(?:earlier than|prior to|ahead of)\b/g,'before')
      .replace(/\b(?:onwards?|onward|going forward)\b/g,'')
      .replace(/\b(?:have i got|have i|have we got|do we have|am i scheduled for|am i booked for|am i having|will i have|will there be|is anything scheduled|is there|are there|would i have)\b/g,'do i have')
      .replace(/\b(?:let me know|tell me|check|see|confirm) (?:whether|if) i have\b/g,'do i have')
      .replace(/\bdo i have scheduled\b/g,'do i have meetings')
      .replace(/\b(?:anything|something) (?:booked|scheduled|planned)\b/g,'meetings')
      .replace(/\b(?:anything|something) (?:on|in) my (?:calendar|schedule|agenda)\b/g,'meetings')
      .replace(/\b(?:anything|something)(?= (?:before|after|at|from|tomorrow|today)\b)/g,'meetings')
      .replace(/\b(?:tomm?or+ow|tmrw|tmr)\b/g,'tomorrow')
      .replace(/\s*,\s*/g,' ').replace(/\s+/g,' ').trim();
  }
  function readClock(s){
    const token='(\\d{1,2})(?::([0-5]\\d))?\\s*(am|pm)?\\b';
    const pair=s.match(new RegExp('\\b(?:between|from) '+token+'\\s+(?:and|to|until|till) '+token));
    const match=pair||s.match(new RegExp('\\b(at|before|after|from|by) '+token));
    if(!match)return null;
    function minute(h,m,suffix){
      h=Number(h);
      if(suffix?(h<1||h>12):(h>23||(!m&&h>=1&&h<=12)))return NaN;
      return (suffix?h%12+(suffix==='pm'?12:0):h)*60+Number(m||0);
    }
    const op=pair?'between':match[1];
    const from=pair?minute(...pair.slice(1,4)):minute(...match.slice(2,5));
    const to=pair?minute(...pair.slice(4,7)):null;
    if(!Number.isFinite(from)||pair&&!(to>from))return {error:"Please specify a time like 2 PM or a range like 10 AM to 3 PM on the same day."};
    const label=m=>m===720?'noon':m===0?'midnight':(Math.floor(m/60)%12||12)+(m%60?':'+String(m%60).padStart(2,'0'):'')+(m<720?' AM':' PM');
    return {text:match[0],op,from,to,label:op+' '+label(from)+(pair?' and '+label(to):'')};
  }
  function focus(input){
    let s=input.trim().toLowerCase().replace(/’/g,"'").replace(/[?.!,]+$/,"").replace(/\s+/g," ");
    if(/\b(?:mail|mails|emails?|inbox|send|create|cancel|move|add|delete|reschedule|draft|messages?)\b/.test(s))return null;
    s=normalizeQuestion(s);
    const calendarRank=/\b(calendar|schedule|agenda)\b/.test(s)&&/\b(first|last|earliest|latest|second|third|final|shortest|longest|\d+(?:st|nd|rd|th))\b/.test(s);
    if(!calendarRank&&!/\b(meetings?|events?|appointments?|bookings?|calls?)\b/.test(s))return null;
    if(/\b(mail|emails?|inbox|create|book|cancel|move|invite|reschedule|add|delete|send|draft|plan|set up|schedule (a|an|my|the)|explain|write|help|should)\b/.test(s))return null;
    const yesNo=/\bdo i have\b|^any\b|^(?:today|tomorrow) any\b/.test(s);
    if(!/^(?:(?:can|could|would) you )?(?:please )?(?:any|after|before|from|between|meetings?|events?|what|when|which|show|tell|list|find|give|check|do i|how many|my|first|last|next|today|tomorrow|is there|are there)\b/.test(s))return null;
    const count=/\bhow many\b/.test(s);
    const bad={error:"Please narrow your calendar request. Try “What is my first meeting tomorrow?” or “Show meetings after 2 PM today.”"};
    const periods=s.match(/\b(today|tomorrow|this week|next week|next (?:7|seven) days)\b/g)||[];
    if(periods.length>1)return bad;
    const period=({today:'today',tomorrow:'tomorrow','this week':'week','next week':'next'})[periods[0]]||'upcoming';
    if(periods.length)s=s.replace(periods[0], " ").replace(/\s's\b/," ").replace(/\s+/g," ").trim();
    if(/\b(?:after|before|at|from|by) (?:\d{1,2}(?::\d\d)?\s*(?:am|pm)? )?(?:or|and)\b/.test(s))return bad;
    const clock=readClock(s);
    if(clock?.error)return clock;
    if(clock)s=s.replace(clock.text," ").replace(/\s+/g," ").trim();
    const named=s.match(/\b(?:called|named|titled|about|with) ["“]?([^"”]+?)["”]?$/);
    if(named)s=s.replace(named[0]," ");
    const conflicts=conflictsOnly(s);
    const ordinal=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'];
    const numbers=['zero','one','two','three','four','five','six','seven','eight','nine','ten'];
    const rank=s.match(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)|earliest|latest|next|last|final|longest|shortest)(?: (\d+|one|two|three|four|five|six|seven|eight|nine|ten))?\b/);
    const part=s.match(/\b(morning|afternoon|evening)\b/);
    if(!calendarRank&&!rank&&!count&&!clock&&!part&&!named&&!/\b(appointments?|bookings?|calls?)\b/.test(s)){
      if(conflicts || /\b(upcoming|summari[sz]e)\b/.test(s))return null;
      if(!/\b(meeting|appointment|event|booking|call)\b/.test(s) && !/\b(only|before|after|at|with|between|from|on)\b/.test(s)){
        const extra=s.replace(/\b(what|are|my|the|show|me|list|which|do|i|have|any|all|for|meetings|events|please|check|calendar|scheduled|give|find)\b/g,'').trim();
        if(!extra&&!yesNo)return null;
      }
    }
    if(/\b(last (week|month|year)|yesterday|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.test(s))return bad;
    if(rank)s=s.replace(rank[0]," ");

    if(part)s=s.replace(part[0]," ");
    const rest=s.replace(/\b(can|could|would|you|please|what's|when's|what|when|time|item|thing|is|was|are|does|which|show|tell|list|find|give|check|do|i|have|there|any|how|many|my|me|the|a|an|for|of|in|on|only|all|upcoming|scheduled|booked|planned|coming|up|starting|that|start|starts|calendar|agenda|schedule|meetings?|events?|appointments?|bookings?|calls?|conflicting|overlapping|conflicts?|overlaps?)\b/g," ").trim();
    if(rest||count&&rank)return bad;
    const order=rank?.[1], size=rank?.[2], limit=size?(Number(size)||numbers.indexOf(size)):1;
    const offset=order?(ordinal.includes(order)?ordinal.indexOf(order):/^\d/.test(order)?parseInt(order)-1:0):0;
    if(limit<1||limit>50||offset<0||offset>=50||size&&!['first','next','last','earliest','latest'].includes(order))return bad;
    return {period,count,order,limit,offset,part:part?.[1],yesNo,clock,op:clock?.op,name:named?.[1].trim(),conflicts,
      single:/\b(meeting|appointment|event|booking|call)\b/.test(input.toLowerCase())};
  }
  function select(items,q,plan,more,now=Date.now()){
    const when=plan.label||({today:'today',tomorrow:'tomorrow',week:'this week',next:'next week',upcoming:'in the next seven days'})[plan.period];
    const none=answer=>({items:[],answer});
    if(more)return none("I couldn’t check the full schedule. Try a shorter date range.");
    const point=p=>Date.parse(p?.dateTime||(p?.date?p.date+'T00:00:00':''));
    const start=e=>point(e.start), duration=e=>point(e.end)-start(e);
    const conflicts=q.conflicts?summarize(items,plan).overlaps:null;
    const matches=items.filter(e=>{
      const t=start(e),d=new Date(t),m=d.getHours()*60+d.getMinutes();
      if(!(t>=plan.from&&t<plan.to&&duration(e)>0)||q.order==='next'&&t<now)return false;
      if(conflicts&&!conflicts.has(e))return false;
      if(q.name&&!String(e.title).toLowerCase().includes(q.name))return false;
      if(q.person&&!(e.attendees||[]).some(a=>String(a).toLowerCase().includes(q.person)))return false;
      if(q.part&&(e.allDay||e.start?.date||q.part!==(m<720?'morning':m<1020?'afternoon':'evening')))return false;
      if(!q.clock)return true;
      const {op,from,to}=q.clock;
      return {at:m===from,before:m<from,after:m>from,from:m>=from,by:m<=from,between:m>=from&&m<to}[op];
    }).sort((a,b)=>start(a)-start(b));
    const n=matches.length;
    if(q.count)return {items:matches,answer:'You have '+n+(q.conflicts||q.name||q.part||q.op?' matching meeting':' meeting')+(n===1?'':'s')+' '+when+'.'};
    if(q.yesNo&&!q.order&&!q.conflicts){
      const scope=q.clock?' starting '+q.clock.label:'';
      const noun=q.name||q.part?'matching meeting':'meeting';
      const answer=n?'Yes, you have '+n+' '+noun+(n===1?'':'s'):'No, you have no '+noun+'s';
      const times=matches.slice(0,3).map(e=>new Date(start(e)).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',hour12:true}).replace(/\s+/g,' '));
      const detail=n&&n<=3&&['today','tomorrow'].includes(plan.period)?' Start time'+(n===1?'':'s')+' — '+times.join(', ')+'.':'';
      return {items:matches,answer:answer+scope+' '+when+'.'+detail};
    }
    if(!n)return none('No matching meetings '+when+'.');
    if(q.offset>=n)return none('There is no '+q.order+' meeting '+when+'.');
    if(['last','latest','final'].includes(q.order))matches.reverse();
    if(['longest','shortest'].includes(q.order))matches.sort((a,b)=>(duration(a)-duration(b))*(q.order==='longest'?-1:1));
    if(!q.order&&!q.clock&&q.single&&n>1)return none('Several meetings match. Ask for the first, last, or a specific start time.');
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
      if(e.start?.date||e.allDay){allDay++;continue}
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
  function eventDraft(input,now=new Date()){
    const request=input.trim().replace(/[?.!]+$/,'').match(/^(?:(?:can|could|would) you )?(?:please )?(?:schedule|book|arrange|set up|plan|create|add)(?: me)? (?:an? |the |my )?(.+)$/i);
    if(!request||!(/\b(?:meeting|event|appointment|call|sync|check-in|reminder|google meet|zoom|microsoft teams)\b/i.test(request[1]))||
       /\b(?:email|mail|draft|delete|cancel|reschedule|send|reminder)\b/i.test(request[1]))return null;
    const raw=request[1];
    const conference=/\b(?:google meet|meet link)\b/i.test(raw)?'meet':/\b(?:microsoft teams|teams meeting|teams call|teams link|(?:on|via|using|with) teams)\b/i.test(raw)?'teams':/\bzoom\b/i.test(raw)?'zoom':'none';
    const provider=/\b(?:outlook|microsoft 365)\b/i.test(raw)||conference==='teams'?'office':'google';
    let text=raw.replace(/\s+/g,' ').replace(/\s+(?:to|on) my calendar\b/i,'')
      .replace(/\b(?:on|via|using|with|in) (?:google meet|microsoft teams|teams|zoom|outlook|google calendar|microsoft 365)(?:\s+with (?:a )?(?:meeting|call) link)?\b/ig,' ')
      .replace(/\b(?:google meet|microsoft teams|zoom) (?=meeting|call)\b/ig,'')
      .replace(/\s+/g,' ').trim();
    const hint='Review the title and choose the local start and end times. No guests will be invited.';
    const manual=()=>({title:text.length<=160?text:'',hint,conference,provider});
    if(/\b(?:every|daily|weekly|monthly|recurring|repeat|except|until further|and then|invite|utc|gmt|est|pst|wat|cet|time zone)\b/i.test(text))return manual();
    const days=text.match(/\b(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})\b/gi);
    if(days?.length!==1||/\b(?:next|last|this) (?:mon|tue|wed|thu|fri|sat|sun)/i.test(text))return manual();
    const day=days[0].toLowerCase(),date=new Date(now);
    if(day.includes('-')){
      const [y,m,d]=day.split('-').map(Number);
      date.setFullYear(y,m-1,d);
      if(date.getFullYear()!==y||date.getMonth()!==m-1||date.getDate()!==d)return manual();
    }else if(day!=='today'){
      const weekday=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(day);
      date.setDate(date.getDate()+(day==='tomorrow'?1:(weekday-date.getDay()+7)%7||7));
    }
    text=text.replace(/\b(?:(?:on|for) )?(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})\b/i,' ').replace(/\s+/g,' ').trim();
    const length=text.match(/\bfor (\d+) (minutes?|mins?|hours?|hrs?)\b/i);
    const duration=length?Number(length[1])*(/^h/i.test(length[2])?60:1):30;
    if(length)text=text.replace(length[0],'').trim();
    const time=text.match(/\b(?:at|from|between) (?:\d|noon|midday|midnight|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve).*/i);
    if(!time||duration<1||duration>1440)return manual();
    const normalized=normalizeQuestion(time[0].toLowerCase());
    const clock=readClock(normalized);
    if(!clock||clock.error||!['at','between'].includes(clock.op)||clock.text.trim()!==normalized||length&&clock.to!==null)return manual();
    const start=new Date(date);
    start.setHours(Math.floor(clock.from/60),clock.from%60,0,0);
    if(start<=now||start.getHours()*60+start.getMinutes()!==clock.from)return manual();
    const end=new Date(+start+duration*60000);
    if(clock.to!==null){
      end.setTime(+date);
      end.setHours(Math.floor(clock.to/60),clock.to%60,0,0);
      if(end<=start||end.getHours()*60+end.getMinutes()!==clock.to)return manual();
    }
    let title=text.slice(0,time.index).replace(/[, ]+$/,'').replace(/^(?:meeting|event|appointment|call) (?:called|named|titled|about) /i,'').replace(/^["“](.*)["”]$/,'$1');
    if(!title||title.length>160||/\b(?:before|after|between|at \d|for \d)\b/i.test(title))return manual();
    title=title.charAt(0).toUpperCase()+title.slice(1);
    return {title,start:+start,end:+end,conference,provider,hint:(!length&&clock.to===null?'I used 30 minutes. ':'')+'Review these local times. No guests will be invited. Review the details before confirming.'};
  }
  return {eventDraft,focus,select,availability,openings,labels,parse,range,summarize,conflictsOnly,meetingTime};
})();
