"use strict";
// Read-only Outlook previews with optional encrypted, server-side saved access.
const outlookView=(()=>{
  let grant=null,owner="",ticket=null,plan=null,selection=null,conflicts=false,revision=0,saved=false,pendingKeep=true;
  const el=id=>document.getElementById(id);
  const status=s=>el("outlookNotice").textContent=s;
  function clear(){
    revision++;grant=null;owner="";ticket=null;plan=null;selection=null;conflicts=false;saved=false;pendingKeep=true;
    if(el("outlookDialog").open)el("outlookDialog").close();
    el("outlookItems").replaceChildren();el("outlookLink").hidden=true;
    el("outlookLink").removeAttribute("href");
  }
  function route(input){
    if(!/\b(?:outlook|microsoft 365)\b/i.test(input)||
      !/\b(?:calendar|meetings?|events?|appointments?|schedule|agenda|calls?|conflicts?)\b/i.test(input)||
      /\b(?:create|book|cancel|move|delete|send|draft|reschedule|invite|add|set up)\b/i.test(input)||
      !/^(?:(?:can|could|would) you )?(?:please )?(?:show|list|check|display|summari[sz]e|give|find|what|when|which|do i|am i|are there|any|my|today|tomorrow|this week|next week|how many)\b/i.test(input))return false;
    let s=input.replace(/\boutlook(?:'s)?\b|\bmicrosoft 365\b/ig,"").replace(/\s+/g," ").trim();
    const match=s.match(/\b(?:on |for )?(\d{4}-\d{2}-\d{2}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:,?\s+\d{4})?)\b/i);
    let date=null;
    if(match){
      const raw=match[1],iso=/^\d{4}-/.test(raw);
      date=iso?new Date(...raw.split("-").map((v,i)=>Number(v)-(i===1?1:0))):new Date(raw);
      if(!Number.isFinite(+date)||iso&&[date.getFullYear(),date.getMonth()+1,date.getDate()].join("-")!==raw.split("-").map(Number).join("-")){
        tell("Please use a valid calendar date.");return true;
      }
      s=s.replace(match[0]," today ");
    }
    const focus=scheduleView.focus(s);
    if(focus?.error){tell(focus.error);return true}
    const period=focus?.period||scheduleView.parse(s);
    if(!date&&!period){tell("Please specify a supported Outlook date range, such as tomorrow or this week.");return true;}
    const range=date?scheduleView.range("today",date):scheduleView.range(period);
    if(date){range.period="date";range.label="on "+date.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});}
    open(range,focus,scheduleView.conflictsOnly(input));return true;
  }
  function open(range,focus=null,onlyConflicts=false){
    revision++;plan=range;selection=focus;conflicts=onlyConflicts;ticket=null;
    el("outlookItems").replaceChildren();el("outlookLink").hidden=true;el("outlookAction").hidden=false;
    el("outlookAction").textContent="Connect Outlook";el("outlookAction").dataset.action="start";
    el("outlookAction").disabled=false;el("outlookKeep").disabled=false;
    el("outlookKeepWrap").hidden=false;el("outlookEnd").hidden=!grant&&!saved;
    if(!el("outlookDialog").open)el("outlookDialog").showModal();
    if(grant&&owner===activeId&&grant.until>Date.now())call("reuse");
    else {grant=null;call("saved");}
  }
  async function call(action){
    const rev=revision,account=activeId,auth=token;
    if(!account||!auth)return;
    const button=el("outlookAction");button.disabled=true;
    status(action==="start"?"Preparing Microsoft sign-in…":"Checking Outlook calendar…");
    if(action==="start")pendingKeep=el("outlookKeep").checked;
    try{
      const res=await fetch(base+"/functions/v1/google-connection",{method:"POST",cache:"no-store",
        headers:{apikey:key,Authorization:"Bearer "+auth,"Content-Type":"application/json"},
        body:JSON.stringify({service:"outlook-calendar",action,ticket,pass:grant?.pass,options:plan,keep:pendingKeep})});
      const data=await res.json();
      if(rev!==revision||account!==activeId)return;
      if(!res.ok)throw Error();
      if(data.connectRequired){
        resultsWorkspace.status("outlook","attention");saved=false;grant=null;ticket=null;
        el("outlookKeepWrap").hidden=false;el("outlookKeep").disabled=false;
        el("outlookEnd").hidden=true;button.hidden=false;button.dataset.action="start";button.textContent="Connect Outlook";
        status("Connect Outlook once. Keep Outlook connected to load meetings across EazN sessions.");return;
      }
      if(data.reconnect||data.unavailable){
        resultsWorkspace.status("outlook","attention");saved=false;grant=null;ticket=null;button.dataset.action="start";button.textContent="Connect Outlook";
        el("outlookKeepWrap").hidden=false;el("outlookKeep").disabled=false;
        status(data.unavailable?"Outlook is not configured.":"Outlook access expired. Connect again to continue.");return;
      }
      if(action==="start"&&data.url&&data.ticket){
        const url=new URL(data.url);
        if(url.origin!=="https://login.microsoftonline.com")throw Error();
        ticket=data.ticket;const link=el("outlookLink");link.href=url.href;link.hidden=false;
        el("outlookKeep").disabled=true;
        button.dataset.action="authorize";button.textContent="Check connection";
        status("Continue to Microsoft and approve read-only calendar access, then check the connection.");return;
      }
      if(data.pending){status("Finish Microsoft sign-in first, then check the connection.");return}
      if(data.service!=="outlook-calendar"||!Array.isArray(data.items))throw Error();
      saved=!!data.saved;resultsWorkspace.status("outlook","connected");
      if(data.pass){grant={pass:data.pass,until:data.until};owner=account;}
      ticket=null;el("outlookLink").hidden=true;el("outlookEnd").hidden=false;button.hidden=true;
      el("outlookKeepWrap").hidden=true;
      el("outlookEnd").textContent=saved?"Remove saved Outlook access":"End Outlook access in this tab";
      status("Outlook · "+data.email+" · "+(plan.label||scheduleView.labels[plan.period])+
        (data.more?" · More events available. Try a shorter range.":""));
      render(data.items,data.more);
    }catch{
      if(rev===revision){
        status("Couldn’t read Outlook calendar. Try again.");button.hidden=false;
        button.dataset.action=["saved","reuse"].includes(action)?action:"start";
        button.textContent=["saved","reuse"].includes(action)?"Retry calendar":"Connect Outlook";el("outlookLink").hidden=true;
        el("outlookKeepWrap").hidden=false;el("outlookKeep").disabled=false;
      }
    }finally{if(rev===revision)button.disabled=false;}
  }
  function render(items,more){
    const root=el("outlookItems");root.replaceChildren();
    if(conflicts){
      const overlaps=scheduleView.summarize(items,plan).overlaps;
      items=items.filter(e=>overlaps.has(e));
    }
    const focused=selection?scheduleView.select(items,selection,plan,more):null;
    const shown=focused?focused.items:items;
    const lead=document.createElement("p");
    lead.textContent=focused?focused.answer:conflicts?(more?"Conflicts in the first 50 events: ":"Conflicting meetings: ")+shown.length:
      more?"Showing the first 50 events.":shown.length+" event"+(shown.length===1?"":"s")+".";
    lead.className="resultSummary";root.append(lead);
    const list=document.createElement("ul");
    for(const e of shown){
      const when=e.allDay?"All day · "+new Date(e.start.dateTime).toLocaleDateString():scheduleView.meetingTime(e.start.dateTime,e.end.dateTime);
      const row=resultsWorkspace.row(e.title,when,"Outlook Calendar");
      if(!resultsWorkspace.joinCall(row,e.joinUrl,e.title))resultsWorkspace.action(row,"Open Outlook Calendar","https://outlook.live.com/calendar/");
      list.append(row);
    }
    root.append(list);
  }
  function init(){
    el("outlookAction").onclick=()=>call(el("outlookAction").dataset.action);
    el("outlookEnd").onclick=async()=>{
      if(saved){
        if(!confirm("Remove saved Outlook calendar access from EazN? You can reconnect later."))return;
        const rev=++revision,account=activeId;
        try{
          const res=await fetch(base+"/functions/v1/google-connection",{method:"POST",cache:"no-store",
            headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},
            body:JSON.stringify({service:"outlook-calendar",action:"forget"})});
          if(!res.ok||!(await res.json()).hasOwnProperty("saved"))throw Error();
          if(rev!==revision||account!==activeId)return;
        }catch{if(rev===revision)status("Couldn’t remove saved access. Try again.");return;}
      }
      saved=false;grant=null;owner="";ticket=null;revision++;el("outlookItems").replaceChildren();
      el("outlookLink").hidden=true;el("outlookAction").hidden=false;el("outlookAction").dataset.action="start";
      el("outlookAction").textContent="Connect Outlook";el("outlookEnd").hidden=true;
      el("outlookKeepWrap").hidden=false;el("outlookKeep").disabled=false;status("Outlook access ended in EazN.");};
    el("outlookClose").onclick=()=>el("outlookDialog").close();
    el("outlookDialog").addEventListener("close",()=>{revision++;ticket=null;el("outlookLink").hidden=true;
      el("outlookLink").removeAttribute("href");el("outlookItems").replaceChildren();el("outlookKeep").disabled=false;});
    el("outlookBrowse").onclick=()=>open(scheduleView.range("upcoming"));
  }
  return {route,clear,init,open,currentQuery:()=>plan?{plan,selection,conflicts}:null};
})();
