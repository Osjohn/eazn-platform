"use strict";
const calendarQuery=(()=>{
  const days=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
  const typoWords=["today","tomorrow","tonight","yesterday","meetings","meeting","calendar","appointments","appointment","outlook","google","afternoon","morning","evening","before","after","sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
  const aliases=new Map(Object.entries({tday:"today",td:"today","2day":"today",nono:"noon",tmr:"tomorrow",tmrw:"tomorrow",tmw:"tomorrow",tom:"tomorrow","2mrw":"tomorrow",mtg:"meeting",mtgs:"meetings",mtng:"meeting",mtngs:"meetings",appt:"appointment",appts:"appointments",cal:"calendar",gcal:"google calendar",tommorow:"tomorrow",tommorrow:"tomorrow",tomorow:"tomorrow",tommrow:"tomorrow",tmorrow:"tomorrow",tomrow:"tomorrow",tmrrow:"tomorrow",tmorow:"tomorrow",tomrw:"tomorrow",ttoday:"today",b4:"before",aft:"after",shw:"show",shoe:"show",sho:"show"}));
  function oneEdit(word,target){
    if(word.length===target.length){
      const diff=[];
      for(let i=0;i<word.length;i++)if(word[i]!==target[i])diff.push(i);
      return diff.length===1||diff.length===2&&diff[1]===diff[0]+1&&word[diff[0]]===target[diff[1]]&&word[diff[1]]===target[diff[0]];
    }
    if(Math.abs(word.length-target.length)!==1)return false;
    const [short,long]=word.length<target.length?[word,target]:[target,word];
    let i=0;while(i<short.length&&short[i]===long[i])i++;
    return short.slice(i)===long.slice(i+1);
  }
  function normalizeLookup(text){
    // Never repair a write command. Correct only the small calendar vocabulary,
    // not a contact, title, or other content after a name qualifier.
    if(/\b(?:create|book|cancel|reschedule|move|delete|send|draft|invite|add|update|change|set up)\b/.test(text))return text;
    const nameAt=text.search(/\b(?:with|called|named|titled|about)\b|["“]/);
    const head=nameAt<0?text:text.slice(0,nameAt);
    const corrected=head.replace(/\b(?:[a-z]+|2[a-z0-9]+|b4)\b/g,(word,offset)=>{
      if(aliases.has(word)){
        if(["shoe","sho","shw"].includes(word)&&offset!==0&&!/^(?:(?:can|could|would) you )?(?:please )?$/.test(head.slice(0,offset)))return word;
        return aliases.get(word);
      }
      if(word.length<5||typoWords.includes(word)||["events","event","calls","scheduled","earlier","later","please","microsoft"].includes(word))return word;
      const matches=typoWords.filter(target=>oneEdit(word,target));
      return matches.length===1?matches[0]:word;
    });
    if(!/\b(?:calendar|schedule|agenda|meetings?|events?|appointments?|bookings?|calls?)\b/.test(corrected))return text;
    return corrected+(nameAt<0?"":text.slice(nameAt));
  }
  function normalizeAction(input){
    const text=String(input||"").trim().replace(/^\*\*(.+)\*\*$/s,"$1").trim().replace(/^(?:hey eazn[, ]+|eazn[, ]+)/i,"");
    const request=text.match(/^(?:(?:can|could|would|will) you\s+)?(?:(?:please|kindly)\s+)?([a-z]+(?: up)?)[\s,:]+(.+)$/i);
    if(!request)return input;
    const aliasesVerb={bk:"book",buk:"book",bouk:"book",boook:"book",bok:"book",bokk:"book",boko:"book",bokked:"book",sched:"schedule",scedule:"schedule",shedule:"schedule",schdule:"schedule",cncl:"cancel",cancle:"cancel",cacel:"cancel",canel:"cancel",cancell:"cancel",cacnel:"cancel",cancl:"cancel",cancelling:"cancel",canceling:"cancel",cacelling:"cancel"};
    const rawVerb=request[1].toLowerCase(),tail=request[2];
    const verbs=["schedule","book","arrange","set up","plan","create","add","cancel","delete","remove"];
    const fuzzy=["schedule","cancel"].filter(v=>oneEdit(rawVerb,v));
    const verb=verbs.includes(rawVerb)?rawVerb:aliasesVerb[rawVerb]||(fuzzy.length===1?fuzzy[0]:"");
    if(!verb||/\b(?:don't|do not|never mind|instead of|email|emails|message|messages|inbox|draft|drafts|send|confirm cancellation)\b/i.test(tail))return input;
    if(/\b(?:and|then)\s+(?:cancel|delete|remove|book|schedule|create|reschedule)\b/i.test(tail))return input;
    const callTypos=new Set(["cal","clal","caal","cals","cll","cawl","cakk","calll","cali"]);
    const providerTypos={zom:"zoom",zomm:"zoom",zoon:"zoom",zooom:"zoom",tems:"teams",teasm:"teams",teamz:"teams"};
    const commandWords=["today","tomorrow","meeting","meetings","appointment","appointments","calendar","outlook","google","sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
    const correct=(word,forward,back)=>{
      const w=word.toLowerCase();
      if(commandWords.includes(w))return word;
      let a=aliases.get(w);
      if(a==="show"||a==="before"||a==="after")a="";
      if(!a&&w.length>=5){
        const candidates=commandWords.filter(x=>oneEdit(w,x));
        if(candidates.length===1)a=candidates[0];
      }
      if(!a)return word;
      if(/^(?:today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/.test(a)&&
         !/^(?:\s*(?:[?.!]*$|\b(?:at|ta|around|before|after|on|in|via|using|for|with|called|named|titled)\b|\d))/.test(forward)&&
         !/\b(?:on|for)\s*$/i.test(back))return word;
      return a;
    };
    // Quoted names are opaque. After an explicit title marker, only a final
    // date/time (or a date immediately before it) is corrected.
    const split=tail.match(/\b(?:called|named|titled|about)\s+/i);
    const mark=split?split.index+split[0].length:Infinity;
    const corrected=tail.replace(/"[^"]*"|“[^”]*”|https?:\/\/[^\s]+|\b(?:[a-z]+|2[a-z0-9]+)\b/gi,(word,offset)=>{
      if(!/^(?:[a-z]+|2[a-z0-9]+)$/i.test(word))return word;
      const forward=tail.slice(offset+word.length),back=tail.slice(0,offset),w=word.toLowerCase();
      const editingBooking=!/^(?:cancel|delete|remove)$/.test(verb);
      const nounPosition=/^(?:(?:me|us)\s+)?(?:(?:a|an|the|my)\s+)?(?:(?:video|phone|online)\s+)?$/i.test(back)||
        /(?:^|\s)(?:zoom|teams|meet|met|meat|teasm|zomm)\s+$/i.test(back);
      const dateOrDetails=/^\s*(?:$|[?.!]|(?:on|in|via|using|for|at|ta|with|today|tomorrow|tmr|tmrw|tomorrw|tomrow|called|named|titled)\b)/i.test(forward);
      if(offset<mark&&callTypos.has(w)&&nounPosition&&dateOrDetails)return "call";
      if(editingBooking&&offset<mark){
        const providerPosition=/\b(?:on|via|using|in|with)\s+$/i.test(back)||nounPosition||/^\s+(?:calls?|meetings?|cal|clal|caal)\b/i.test(forward);
        if(providerPosition&&Object.hasOwn(providerTypos,w))return providerTypos[w];
        if(providerPosition&&/^me(?:t|at|te)$/.test(w)&&/\b(?:google|gogle|googel|googl)\s+$/i.test(back))return "meet";
        if(w==="ta"&&/^\s+\d{1,2}(?::[0-5]\d)?\s*(?:am|pm)\b/i.test(forward))return "at";
      }
      const value=correct(word,forward,back);
      if(offset>=mark&&!/^(?:today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday|noon)$/i.test(value))return word;
      if(offset>=mark&&!/^\s*(?:[?.!]*$|at\s+(?:\d|noon|midday|midnight))/i.test(forward))return word;
      return value;
    });
    const searchable=corrected.replace(/"[^"]*"|“[^”]*”|https?:\/\/[^\s]+/g," ");
    if(!/\b(?:meetings?|events?|appointments?|calls?|bookings?|sync|check-in|google meet|zoom|microsoft teams)\b/i.test(searchable))return input;
    return verb+" "+corrected;
  }
  function parse(input,now=new Date()){
    let s=input.toLowerCase().trim().replace(/’/g,"'").replace(/[?.!]+$/,"").replace(/\s+/g," ");
    s=normalizeLookup(s.replace(/^(?:hey eazn[, ]+|eazn[, ]+)/,""));
    s=s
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
      .replace(/\b(?:and\s+(?:(?:include|show|give me)\s+)?(?:their\s+|the\s+)?|with\s+(?:their\s+|the\s+)?)\b(?:join(?:ing)?|call|video meeting|google meet) links?\b/g," ")
      .replace(/\b(?:kindly|thanks|thank you)\b/g," ")
      .replace(/\s+/g," ").trim();
    if(!/\b(calendar|schedule|agenda|meetings?|events?|appointments?|bookings?|calls?)\b/.test(s)||
       !/^(?:(?:can|could|would) you )?(?:please )?(?:show|list|check|display|preview|summari[sz]e|give|find|first|last|next|before|after|upcoming|google|outlook|microsoft 365|meetings?|events?|calls?|appointments?|bookings?|calendar|agenda|what|when|which|do i|am i|are there|any|my|today|tomorrow|this week|next week|how many|is anything)\b/.test(s)||
       /\b(email|emails|mail|inbox|create|book|cancel|move|invite|reschedule|add|delete|send|draft|set up|plan|write|explain|should)\b/.test(s)||
       /\b(?:schedule (?:a|an|my|the)|free time|availability|available slots)\b/.test(s))return null;
    const google=/\bgoogle(?: calendar)?\b/.test(s),outlook=/\b(?:outlook|microsoft 365)\b/.test(s);
    const providers=google&&!outlook?["Google"]:outlook&&!google?["Outlook"]:["Google","Outlook"];
    s=s.replace(/\b(?:on|in|from) (?:my )?(?:google(?: calendar)?|outlook(?: calendar)?|microsoft 365)(?: and | or )(?:my )?(?:google(?: calendar)?|outlook(?: calendar)?|microsoft 365)\b/g," ");
    s=s.replace(/\b(?:on |in |from )?(?:my )?(?:google calendar|outlook calendar|microsoft 365 calendar|google|outlook|microsoft 365)(?:'s)?\b/g," ")
      .replace(/\b(?:on|in) (?:both |all )?(?:my )?(?:calendars|calendar accounts)\b/g," calendar ")
      .replace(/\s+/g," ").trim();
    if(!s)s="show my meetings";
    let rest=false;
    // Plural shorthand asks for all remaining events, not just the next one.
    s=s.replace(/\bnext (meetings|calls|events) (?=(?:for )?today\b)/,(_,noun)=>{rest=true;return noun+" ";});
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
    // Turn noun-first fragments into the normal read-only lookup grammar.
    if(/^(?:my )?(?:meetings?|events?|calls?|appointments?|bookings?)\b/.test(s))s="show "+s;
    else if(/^upcoming (?:meetings?|events?|calls?)\b/.test(s))s="show "+s.replace(/^upcoming /,"");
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
  return {parse,normalizeAction};
})();
