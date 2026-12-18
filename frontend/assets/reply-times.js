"use strict";
const replyTimes=(()=>{
  const minute=60000, length=30*minute;
  function inWorkWeek(timestamp){
    const day=new Date(timestamp).getDay();
    return day>=1&&day<=5;
  }
  function choose(gaps){
    const options=[],seen=new Set();
    for(const [from,to] of gaps||[]){
      if(!inWorkWeek(from))continue;
      const day=new Date(from).toDateString();
      const first=new Date(from);
      if(first.getMinutes()%30)first.setMinutes(first.getMinutes()+30-first.getMinutes()%30,0,0);
      for(let a=+first;a+length<=to&&options.length<2;a+=length){
        if(options.length===1&&seen.has(day))break;
        options.push([a,a+length]);seen.add(day);break;
      }
      if(options.length===2)break;
    }
    if(options.length===1){
      for(const [from,to] of gaps||[]){
        if(!inWorkWeek(from))continue;
        const a=new Date(Math.max(from,options[0][1]));
        if(a.getMinutes()%30)a.setMinutes(a.getMinutes()+30-a.getMinutes()%30,0,0);
        if(+a+length<=to){options.push([+a,+a+length]);break;}
      }
    }
    return options.length===2?options:null;
  }
  function stillFree(slots,gaps){
    return Array.isArray(gaps)&&slots.every(([a,b])=>gaps.some(([x,y])=>a>=x&&b<=y));
  }
  function format(slots){
    const day=new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
    const clock=new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    const offset=new Intl.DateTimeFormat("en-GB",{timeZoneName:"longOffset"});
    const label=t=>offset.formatToParts(t).find(p=>p.type==="timeZoneName").value.replace(/^GMT/,"UTC");
    return "Here are two 30-minute options for a call:\n\n"+
      slots.map(([a,b])=>"• "+day.format(a)+", "+clock.format(a)+"–"+clock.format(b)+" ("+label(a)+")").join("\n")+
      "\n\nPlease let me know which time works for you.";
  }
  function add(body,block,previous=""){
    if(previous&&body.includes(previous))return body.replace(previous,()=>block);
    // Leave other questions in the draft for the user to answer. Avoid removing
    // text when the request is compound, conditional, or contains extra details.
    const pending=/^⟦Add your answer: (?:(?:can|could|would) you (?:share|send|suggest|confirm|provide|let me know) (?:me )?(?:your |some |two |a few )?(?:availability|(?:available |free )?times?|(?:time )?slots?)|(?:what|which) (?:times?|days?|slots?) (?:are you (?:free|available)|work for you)|when are you (?:free|available))(?: (?:next week|this week|tomorrow|for (?:a |our )?(?:call|meeting)))?[?.!]?⟧$/im;
    if(pending.test(body))return body.replace(pending,()=>block);
    const planned=/^I’ll check my calendar and send you a couple of options\.$/im;
    if(planned.test(body))return body.replace(planned,()=>block);
    const closing=/\n\nBest,\s*$/;
    return closing.test(body)?body.replace(closing,()=> "\n\n"+block+"\n\nBest,"):body.trimEnd()+"\n\n"+block;
  }
  return {choose,stillFree,format,add};
})();
