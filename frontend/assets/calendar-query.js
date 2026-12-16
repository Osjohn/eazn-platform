"use strict";
const calendarQuery=(()=>{
  const days=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
  function parse(input,now=new Date()){
    let s=input.toLowerCase().trim().replace(/’/g,"'").replace(/[?.!]+$/,"").replace(/\s+/g," ");
    s=s.replace(/^(?:hey eazn[, ]+|eazn[, ]+)/,"")
      .replace(/^(?:(?:can|could|would|will) you )?(?:please )?(?:pull up|bring up|look up|let me see|walk me through|fill me in on|fetch|tell me about|tell me|read out)\b/,"show")
      .replace(/^(?:i(?:'d| would) like to (?:see|know)|i (?:want|need) to (?:see|know))\b/,"show")
      .replace(/^have i (?:got )?/,"do i have ")
      .replace(/^am i (?:booked|scheduled) for (?:any )?/,"do i have any ")
      .replace(/\bwhat(?:'s| is) (?:on (?:my )?(?:plate|diary)|lined up|on the books|coming up)\b/,"show my meetings")
      .replace(/\bwhat (?:have i got|do i have) (?:lined up|scheduled|booked|coming up)\b/,"show my meetings")
      .replace(/\b(diaries|diary|calendars|caledar|calender)\b/g,"calendar")
      .replace(/\b(?:video calls?|video conferences?|conferences?|check-ins?|syncs?|sessions?)\b/g,"meetings")
      .replace(/\b(?:this coming|the coming) week\b/g,"this week")
      .replace(/\b(?:in the next|over the next|within the next)\b/g,"next")
      .replace(/\b(?:end of day|eod)\b/g,"evening")
      .replace(/\bhow many (?:of my )?(?:scheduled )?(?:meetings?|events?|calls?) (?:have i got|am i hosting|are on my calendar|do i have)\b/g,"how many meetings")
      .replace(/\b(?:am i hosting|are booked|are lined up|that's scheduled)\b/g,"scheduled")
      .replace(/\b(?:kindly|thanks|thank you)\b/g," ")
      .replace(/\s+/g," ").trim();
    if(!/\b(calendar|schedule|agenda|meetings?|events?|appointments?|bookings?|calls?)\b/.test(s)||
       !/^(?:(?:can|could|would) you )?(?:please )?(?:show|list|check|display|preview|summari[sz]e|give|find|first|last|next|meetings?|events?|calls?|calendar|agenda|what|when|which|do i|am i|are there|any|my|today|tomorrow|this week|next week|how many|is anything)\b/.test(s)||
       /\b(email|emails|mail|inbox|create|book|cancel|move|invite|reschedule|add|delete|send|draft|set up|plan|write|explain|should)\b/.test(s)||
       /\b(?:schedule (?:a|an|my|the)|free time|availability|available slots)\b/.test(s))return null;
    const google=/\bgoogle(?: calendar)?\b/.test(s),outlook=/\b(?:outlook|microsoft 365)\b/.test(s);
    const providers=google&&!outlook?["Google"]:outlook&&!google?["Outlook"]:["Google","Outlook"];
    s=s.replace(/\b(?:on|in|from) (?:my )?(?:google(?: calendar)?|outlook(?: calendar)?|microsoft 365)(?: and | or )(?:my )?(?:google(?: calendar)?|outlook(?: calendar)?|microsoft 365)\b/g," ");
    s=s.replace(/\b(?:on |in |from )?(?:my )?(?:google calendar|outlook calendar|microsoft 365 calendar|google|outlook|microsoft 365)(?:'s)?\b/g," ")
      .replace(/\b(?:on|in) (?:both |all )?(?:my )?(?:calendars|calendar accounts)\b/g," calendar ")
      .replace(/\s+/g," ").trim();
    let rest=false;
    if(/\b(?:the )?(?:rest|remainder) of (?:the |this |my )?week\b/.test(s)){
      rest=true;s=s.replace(/\b(?:the )?(?:rest|remainder) of (?:the |this |my )?week\b/," this week ");
    }else if(/\b(?:remaining|rest of) (?:today|the day)\b/.test(s)){
      rest=true;s=s.replace(/\b(?:remaining|rest of) (?:today|the day)\b/," today ");
    }
    s=s.replace(/\bthis (morning|afternoon|evening)\b/g,(_,part)=>"today "+part)
      .replace(/\b(?:in|during|for) the (morning|afternoon|evening)\b/g,"$1")
      .replace(/\bafter lunch\b/g,"afternoon").replace(/\bbefore lunch\b/g,"morning")
      .replace(/\b(?:tonight)\b/g,"today evening")
      .replace(/\b(?:for|during|over) (this week|next week|today|tomorrow)\b/g,"$1")
      .replace(/\bwhat(?:'s| is) (?:on|in) my calendar\b/g,"show my meetings")
      .replace(/\b(?:what is|what's|show me|show|check) my (?:schedule|calendar|agenda)\b/g,"show my meetings")
      .replace(/\b(?:my )?(?:schedule|calendar|agenda)\b/g,"my meetings")
      .replace(/\b(?:the )?next few days\b/g,"next 3 days")
      .replace(/\b(?:happening |scheduled )?later today\b/g,"remaining today")
      .replace(/\b(?:have i got|have i|will i have)\b/g,"do i have")
      .replace(/\s+/g," ").trim();
    if(!/\b(?:meetings?|events?|appointments?|bookings?|calls?|calendar|schedule|agenda)\b/.test(s))
      s=/^(?:show(?: me)?|list|check|what is|what's)(?: my)?$/.test(s)?"show my meetings":
        s.replace(/^(show(?: me)?|list|check|what is|what's) (?:my )?/,(_,verb)=>verb+" my meetings ");
    if(/\bwith\b/.test(s))s=s.replace(/\b(?:do i have|have i got|are scheduled)(?= (?:today|tomorrow|this week|next week)\b|$)/g," ").replace(/\s+/g," ").trim();
    s=s.replace(/\b(?:are |is )?(?:left|remaining)(?= (?:today|this week)\b)/g,()=>{rest=true;return "";})
      .replace(/\s+/g," ").trim();
    let date=null,custom=null;
    const dateMatch=s.match(/\b(?:(?:on|for) )?(?:(this|next|last) )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|\d{4}-\d{2}-\d{2})\b/);
    if(dateMatch){
      const raw=dateMatch[2];date=new Date(now);date.setHours(0,0,0,0);
      if(raw.includes("-")){
        const [y,m,d]=raw.split("-").map(Number);date.setFullYear(y,m-1,d);
        if(date.getFullYear()!==y||date.getMonth()!==m-1||date.getDate()!==d)return {error:"Please enter a valid date."};
      }else{
        const target=days.indexOf(raw),delta=(target-date.getDay()+7)%7;
        date.setDate(date.getDate()+(dateMatch[1]==="last"?-((date.getDay()-target+7)%7||7):dateMatch[1]==="next"?(delta||7):delta));
      }
      s=s.replace(dateMatch[0]," today ").replace(/\s+/g," ").trim();
    }
    const abbreviations={jan:"january",feb:"february",mar:"march",apr:"april",jun:"june",jul:"july",aug:"august",sep:"september",sept:"september",oct:"october",nov:"november",dec:"december"};
    s=s.replace(/\b(jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?\b/g,m=>abbreviations[m.replace(".","")])
      .replace(/\b(\d{1,2})(?:st|nd|rd|th)? (?:of )?(january|february|march|april|may|june|july|august|september|october|november|december)\b/g,"$2 $1");
    const monthMatch=!date&&s.match(/\b(?:(?:on|for) )?(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/);
    if(monthMatch){
      const months=["january","february","march","april","may","june","july","august","september","october","november","december"];
      const y=Number(monthMatch[3]||now.getFullYear()),m=months.indexOf(monthMatch[1]),d=Number(monthMatch[2]);
      date=new Date(y,m,d);
      if(date.getFullYear()!==y||date.getMonth()!==m||date.getDate()!==d)return {error:"Please enter a valid date."};
      s=s.replace(monthMatch[0]," today ");
    }
    if(!date){
      const week=s.match(/\b(last|previous|past|this|next) weekend\b/);
      const pastWeek=s.match(/\b(?:last|previous) week\b/);
      const rolling=s.match(/\b(?:the )?(next|last|past) (\d+|one|two|three|four|five|six|seven) days?\b/);
      if(/\b(?:day after tomorrow|day before yesterday|yesterday)\b/.test(s)){
        const phrase=s.match(/\b(?:day after tomorrow|day before yesterday|yesterday)\b/)[0];
        date=new Date(now);date.setHours(0,0,0,0);
        date.setDate(date.getDate()+({"day after tomorrow":2,"day before yesterday":-2,yesterday:-1})[phrase]);
        s=s.replace(phrase," today ");
      }else if(week){
        const start=new Date(now);start.setHours(0,0,0,0);
        start.setDate(start.getDate()-(start.getDay()+1)%7+({last:-7,previous:-7,past:-7,this:0,next:7})[week[1]]);
        const end=new Date(start);end.setDate(end.getDate()+2);
        custom={period:"date",from:+start,to:+end,label:week[0]};s=s.replace(week[0]," this week ");
      }else if(pastWeek){
        const end=new Date(now);end.setHours(0,0,0,0);end.setDate(end.getDate()-(end.getDay()+6)%7);
        const start=new Date(end);start.setDate(start.getDate()-7);
        custom={period:"date",from:+start,to:+end,label:"Last week"};s=s.replace(pastWeek[0]," this week ");
      }else if(rolling){
        const words=["one","two","three","four","five","six","seven"],n=Number(rolling[2])||words.indexOf(rolling[2])+1;
        if(n<1||n>7)return {error:"Choose a range of up to seven days."};
        const end=new Date(now),start=new Date(now);
        if(rolling[1]==="next")end.setDate(end.getDate()+n);else start.setDate(start.getDate()-n);
        custom={period:"date",from:+start,to:+end,label:rolling[0]};s=s.replace(rolling[0]," this week ");
      }
    }
    if(date && Math.abs(+date-+now)>365*86400000)return {error:"Choose a date within one year of today."};
    const supported=/\b(today|tomorrow|this week|next week|next (?:7|seven) days)\b/;
    if(!supported.test(s)&&!date)s+=" next 7 days";
    if(/\b(?:last week|last month|next month|weekend|year|yesterday|fortnight)\b/.test(s))return {error:"Try a date, a weekday, today, tomorrow, this week or next week."};
    const focus=scheduleView.focus(s);
    if(focus?.error)return focus;
    const period=focus?.period||scheduleView.parse(s);
    if(!period)return {error:"Please specify a calendar date or time range."};
    // Plain calendar questions are supported even when no special filter is present.
    const q=focus||{period,single:false,limit:1,offset:0,yesNo:/\bdo i have\b|^any\b/.test(s)};
    const participant=!!(q.name&&/\bwith\b/.test(input.toLowerCase()));
    if(participant){q.person=q.name;q.name=undefined;}
    let plan=scheduleView.range(period,now);
    if(custom)plan=custom;
    else if(date){
      const end=new Date(date);end.setDate(end.getDate()+1);
      plan={period:"date",from:+date,to:+end,label:date.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})};
    }else if(rest){
      plan={...plan,from:+now,label:period==="week"?"Rest of this week":"Rest of today"};
      if(plan.from>=plan.to)return {error:"There is no remaining time in that period."};
    }
    return {providers,plan:{...plan,includeAttendees:participant},selection:q,conflicts:scheduleView.conflictsOnly(input)};
  }
  return {parse};
})();
