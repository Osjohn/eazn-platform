"use strict";
// Calendar previews stay in the browser and are never added to chat history.
const calendarResults=(()=>{
  const el=id=>document.getElementById(id);
  let revision=0;
  function close(){revision++;if(el("calendarResults").open)el("calendarResults").close();el("calendarRows").replaceChildren();}
  async function fetchProvider(provider,plan,auth){
    const res=await fetch(base+"/functions/v1/google-connection",{method:"POST",cache:"no-store",
      headers:{apikey:key,Authorization:"Bearer "+auth,"Content-Type":"application/json"},
      body:JSON.stringify({service:provider==="Google"?"calendar":"outlook-calendar",action:"saved",options:plan})});
    const data=await res.json();
    if(data.reconnect||data.connectRequired||res.status===403)return {provider,needsConnection:true};
    if(!res.ok||!Array.isArray(data.items))throw Error("Calendar unavailable");
    return {provider,items:data.items.map(e=>({...e,provider})),more:!!data.more};
  }
  function row(title,detail){
    const li=document.createElement("li"),strong=document.createElement("strong"),p=document.createElement("p");
    strong.textContent=title;p.textContent=detail;li.append(strong,p);return li;
  }
  async function open(query){
    const rev=++revision,account=activeId,auth=token;
    const dialog=el("calendarResults"),rows=el("calendarRows"),actions=el("calendarConnections");
    rows.replaceChildren();actions.replaceChildren();if(el("calendarAnswer"))el("calendarAnswer").hidden=true;el("calendarResultStatus").textContent="Checking connected calendars…";
    if(!dialog.open)dialog.showModal();
    const result=await Promise.all(query.providers.map(async provider=>{
      try{return await fetchProvider(provider,query.plan,auth)}catch{return {provider,error:true}}
    }));
    if(rev!==revision||account!==activeId||!dialog.open)return;
    const missing=result.filter(r=>r.needsConnection),failed=result.filter(r=>r.error);
    const available=result.filter(r=>r.items);
    const items=available.flatMap(r=>r.items);
    const more=available.some(r=>r.more);
    const partial=!!(missing.length||failed.length||more);
    let chosen=items,answer;
    if(query.selection){
      const selection={...query.selection,conflicts:query.conflicts};
      if(more) {chosen=[];answer="Results are incomplete. Try a shorter date range.";}
      else {
        const focused=scheduleView.select(items,selection,query.plan,false);
        chosen=focused.items;answer=focused.answer;
        if(partial && (selection.order||selection.count||selection.yesNo||query.conflicts))
          answer="Partial results from the calendars checked. "+answer;
      }
    }
    if(!available.length)answer="No connected calendars could be checked.";
    el("calendarResultStatus").textContent=[query.plan.label||scheduleView.labels[query.plan.period],
      "Checked: "+(available.map(r=>r.provider).join(", ")||"none")].join(" · ");
    const summary=el("calendarAnswer");
    if(summary){summary.textContent=answer||chosen.length+" matching events.";summary.hidden=false;}
    else if(answer)rows.append(row("Calendar answer",answer));
    const stamp=e=>Date.parse(e.start?.dateTime||e.start?.date+"T00:00:00");
    chosen.sort((a,b)=>stamp(a)-stamp(b));
    for(const e of chosen){
      let when=e.allDay||e.start?.date?"All day · "+(e.start?.date||new Date(stamp(e)).toLocaleDateString()):scheduleView.meetingTime(e.start?.dateTime,e.end?.dateTime);
      const item=typeof resultsWorkspace==="undefined"?row(e.title||"Busy",e.provider+" Calendar · "+when):
        resultsWorkspace.row(e.title||"Busy",when,e.provider+" Calendar");
      if(typeof resultsWorkspace!=="undefined"){
        const join=typeof safeCallLink==="function"?safeCallLink(e.joinUrl):"";
        resultsWorkspace.action(item,join?"Join meeting":e.provider==="Google"?"Open Google Calendar":"Open Outlook Calendar",
          join||(e.provider==="Google"?"https://calendar.google.com/":"https://outlook.live.com/calendar/"));
      }
      rows.append(item);
    }
    if(!chosen.length&&available.length&&!answer)rows.append(row("No matching meetings","No events found in the calendars checked."));
    if(more)rows.append(row("Partial results","A calendar returned more events. Try a shorter range."));
    for(const r of failed)rows.append(row(r.provider+" unavailable","Couldn’t read this calendar. Try again."));
    for(const r of missing){
      const button=document.createElement("button");button.type="button";button.textContent="Connect "+r.provider+" Calendar";
      button.onclick=()=>{
        close();
        if(r.provider==="Google"){
          if(!$("settings").open)$("settings").showModal();connections.open=true;connections.scrollIntoView({block:"start"});
        }else outlookView.open(query.plan,query.selection,query.conflicts);
      };
      actions.append(button);
    }
    if(failed.length){
      const retry=document.createElement("button");retry.type="button";retry.textContent="Retry calendars";retry.onclick=()=>open(query);actions.append(retry);
    }
  }
  function init(){
    el("calendarResultsClose").onclick=close;
    el("calendarResults").addEventListener("close",()=>{revision++;el("calendarRows").replaceChildren();});
  }
  return {open,close,init};
})();
