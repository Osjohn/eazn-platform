"use strict";
// Unseen IDs stay in this tab. Clearing a badge never marks a provider's mail as read.
const messageNotifications=(()=>{
  const el=id=>document.getElementById(id);
  const providers=new Map([["gmail","Gmail"],["zoom","Zoom"],["outlook-inbox","Outlook"]]);
  const controls=Array.from(document.querySelectorAll("[data-notice]"));
  const dialog=el("noticeDialog");
  const states=new Map(), seen=new Map(), active=new Map(), details=new Map();
  let owner="",generation=0,timer=null,midnightTimer=null,selected="",ticket=null,oauthUrl="";
  const current=(id,g)=>owner===id&&activeId===id&&generation===g&&!!token;
  async function request(service,action,extra={}){
    const response=await fetch(base+"/functions/v1/google-connection",{
      method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000),
      headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify({service,action,...extra})
    });
    if(!response.ok)throw Error("Inbox check unavailable.");
    return response.json();
  }
  function gmailDay(){
    const today=new Date(),year=today.getFullYear(),month=today.getMonth(),day=today.getDate();
    return {from:new Date(year,month,day).getTime(),to:new Date(year,month,day+1).getTime()};
  }
  function fresh(service){
    const known=seen.get(service)||new Set();
    const state=states.get(service);
    if(service==="gmail"&&state?.dayStart!==gmailDay().from)return [];
    return (state?.ids||[]).filter(id=>!known.has(id));
  }
  function button(label,fn){
    const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;return b;
  }
  function link(label,url){
    const a=document.createElement("a");a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.textContent=label;return a;
  }
  function outlookLink(value){
    try{
      const u=new URL(value);
      if(u.protocol==="https:"&&!u.username&&!u.password&&["outlook.office.com","outlook.office365.com","outlook.live.com","outlook.cloud.microsoft"].includes(u.hostname))return u.href;
    }catch{}
    return "";
  }
  function render(){
    document.dispatchEvent?.(new Event("eazn-unread"));
    for(const control of controls){
      const service=control.dataset.notice,name=providers.get(service);
      const count=fresh(service).length,badge=control.querySelector(".providerBadge");
      badge.hidden=!count;badge.textContent=count>99?"99+":String(count);
      control.setAttribute("aria-label",name+" notifications"+(count?", "+count+" unseen":""));
    }
    if(!selected)return;
    const service=selected,name=providers.get(service),state=states.get(service)||{};
    const zoom=service==="zoom",gmail=service==="gmail",outlook=service==="outlook-inbox";
    el("noticeHeading").textContent=name+" notifications";
    el("noticeInfo").textContent=zoom?"Upcoming meetings you host in the next 24 hours, while Zoom is connected in this tab.":
      gmail?"Unread messages received today, in your device’s local time. EazN checks while this tab is open.":
      "Unread inbox alerts. EazN checks for them while this tab is open.";
    const rows=el("noticeRows");rows.replaceChildren();
    const row=document.createElement("section"),summary=document.createElement("p");
    row.className="noticeRow";row.append(summary);
    if(state.kind==="ready"){
      summary.textContent=fresh(service).length+" unseen in EazN"+(state.more?" · More may be available":"")+".";
      const listing=details.get(service);
      if(listing?.loading){
        const p=document.createElement("p");p.textContent="Loading "+name+" alerts…";row.append(p);
      }else if(listing?.error){
        const p=document.createElement("p");p.textContent="Couldn’t load alert details. Try Check now, or open "+name+".";row.append(p);
      }else if(listing?.items?.length){
        for(const item of listing.items){
          const entry=document.createElement("article"), title=document.createElement("strong"), meta=document.createElement("p");
          entry.className="noticeEntry";title.textContent=item.title||(zoom?"Zoom meeting":"(No subject)");
          const stamp=Number(item.date)>0?new Date(Number(item.date)).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"";
          meta.textContent=[item.from,stamp].filter(Boolean).join(" · ");
          entry.append(title,meta);
          if(outlook){const url=outlookLink(item.link);if(url)entry.append(link("Open email in Outlook",url));}
          row.append(entry);
        }
        if(listing.more){const p=document.createElement("p");p.textContent="Showing the first page of alerts.";row.append(p);}
      }else if(listing?.items){const p=document.createElement("p");p.textContent=zoom?"No upcoming meetings in the next 24 hours.":gmail?"No unread Gmail alerts from today.":"No unread email alerts.";row.append(p);}
      if(gmail)row.append(button("Open unread Gmail",()=>{dialog.close();openNotificationGmail(true)}));
      if(zoom)row.append(button("View Zoom meetings",()=>{dialog.close();zoomMeetings.openAlerts()}));
      if(outlook)row.append(link("Open Outlook inbox","https://outlook.live.com/mail/0/inbox/"),button("Remove Outlook alerts",removeOutlook));
    }else if(state.kind==="connect"){
      summary.textContent=zoom?"Connect Zoom in this tab to see upcoming meeting alerts.":"Connect this inbox to receive alerts.";
      if(gmail)row.append(button("Set up Gmail alerts",()=>{dialog.close();openNotificationGmail(false)}));
      if(zoom)row.append(button("Open Zoom connection",()=>{dialog.close();zoomMeetings.openAlerts()}));
      if(outlook&&!ticket)row.append(button("Connect Outlook alerts",startOutlook));
    }else summary.textContent=state.kind==="unavailable"?name+" integration is unavailable.":state.kind==="error"?"Couldn’t check "+name+". Try again.":"Checking "+name+"…";
    if(outlook&&ticket){
      if(oauthUrl)row.append(link("Continue to Microsoft",oauthUrl));
      row.append(button("Check connection",finishOutlook),button("Cancel connection",()=>{
        ticket=null;oauthUrl="";el("noticeStatus").textContent="";render();
      }));
    }
    rows.append(row);
    el("noticeRefresh").disabled=!!active.get(service);
    el("noticeSeen").disabled=!fresh(service).length;
  }
  async function read(service,wantDetails,day){
    if(service==="zoom")return zoomMeetings.notificationSnapshot(wantDetails);
    const tab=service==="gmail"&&tabMail?.owner===owner&&tabMail.until>Date.now()?tabMail:null;
    const options=day?{day,...(wantDetails?{details:true}:{})}:wantDetails?{details:true}:undefined;
    return request(service,tab?"notify-reuse":"notify",{...(tab?{pass:tab.pass}:{}),options});
  }
  function check(service,wantDetails=false){
    const id=owner,g=generation;
    if(!id||!providers.has(service)||!current(id,g))return Promise.resolve();
    const existing=active.get(service);
    if(existing)return wantDetails?existing.then(()=>{if(current(id,g)&&dialog.open&&selected===service)return check(service,true)}):existing;
    if(wantDetails)details.set(service,{loading:true});
    const day=service==="gmail"?gmailDay():null;
    let task;
    task=(async()=>{
      try{
        const data=await read(service,wantDetails,day);
        if(!current(id,g)||active.get(service)!==task)return;
        if(day&&day.from!==gmailDay().from)return;
        if(day&&(Array.isArray(data.ids)||Array.isArray(data.items))&&data.dayStart!==day.from)
          throw Error("Gmail day check unavailable.");
        if(Array.isArray(data.ids))states.set(service,{kind:"ready",ids:[...new Set(data.ids.filter(x=>typeof x==="string"))],more:!!data.more,dayStart:data.dayStart});
        else if(Array.isArray(data.items)&&wantDetails&&states.get(service)?.kind!=="ready")
          states.set(service,{kind:"ready",ids:data.items.map(x=>x?.id).filter(x=>typeof x==="string"),more:!!data.more});
        if(wantDetails&&dialog.open&&selected===service){
          if(Array.isArray(data.items))details.set(service,{items:data.items.slice(0,25),more:!!(data.detailsMore??data.more)});
          else{details.delete(service);if(Array.isArray(data.ids))details.set(service,{error:true});}
        }
        if(!Array.isArray(data.ids)&&!Array.isArray(data.items)){
          states.set(service,{kind:data.unavailable?"unavailable":data.connectRequired||data.reconnect?"connect":"error"});
          details.delete(service);if(data.connectRequired||data.reconnect)seen.delete(service);
        }
      }catch{
        if(current(id,g)&&active.get(service)===task){
          if(wantDetails&&states.get(service)?.kind==="ready"){if(dialog.open&&selected===service)details.set(service,{error:true});}
          else states.set(service,{kind:"error"});
        }
      }finally{
        if(current(id,g)&&active.get(service)===task){active.delete(service);render();}
      }
    })();
    active.set(service,task);render();
    return task;
  }
  async function startOutlook(){
    const id=owner,g=generation;if(!current(id,g))return;
    el("noticeStatus").textContent="Preparing read-only Outlook permission…";
    try{
      const data=await request("outlook-inbox","start");
      if(!current(id,g))return;
      const url=new URL(data.url);
      if(url.origin!=="https://login.microsoftonline.com"||!data.ticket)throw Error();
      ticket=data.ticket;oauthUrl=url.href;
      if(selected==="outlook-inbox")el("noticeStatus").textContent="Continue to Microsoft, approve read-only inbox access, then check the connection.";
      render();
    }catch{if(current(id,g)&&selected==="outlook-inbox")el("noticeStatus").textContent="Couldn’t start Outlook connection.";}
  }
  async function finishOutlook(){
    const id=owner,g=generation;if(!ticket||!current(id,g))return;
    try{
      const data=await request("outlook-inbox","authorize",{ticket});
      if(!current(id,g))return;
      if(data.pending){if(selected==="outlook-inbox")el("noticeStatus").textContent="Finish Microsoft approval first.";return;}
      if(!data.saved)throw Error();
      ticket=null;oauthUrl="";
      if(selected==="outlook-inbox")el("noticeStatus").textContent="Outlook alerts connected.";
      await check("outlook-inbox",selected==="outlook-inbox"&&dialog.open);
    }catch{if(current(id,g)&&selected==="outlook-inbox")el("noticeStatus").textContent="Connection incomplete. Try connecting again.";}
  }
  async function removeOutlook(){
    const id=owner,g=generation;
    if(!window.confirm("Remove saved Outlook inbox access from EazN? Calendar access stays unchanged."))return;
    try{
      await request("outlook-inbox","forget");if(!current(id,g))return;
      active.delete("outlook-inbox");seen.delete("outlook-inbox");details.delete("outlook-inbox");states.set("outlook-inbox",{kind:"connect"});
      if(selected==="outlook-inbox")el("noticeStatus").textContent="Outlook alerts removed.";render();
    }catch{if(current(id,g)&&selected==="outlook-inbox")el("noticeStatus").textContent="Couldn’t remove Outlook access.";}
  }
  function stop(){
    generation++;owner="";selected="";clearInterval(timer);timer=null;clearTimeout(midnightTimer);midnightTimer=null;
    states.clear();seen.clear();active.clear();details.clear();ticket=null;oauthUrl="";
    if(dialog.open)dialog.close();
    el("noticeRows").replaceChildren();el("noticeStatus").textContent="";render();
  }
  function checkAll(){for(const service of providers.keys())check(service);}
  function scheduleGmailReset(){
    clearTimeout(midnightTimer);
    midnightTimer=setTimeout(()=>{
      if(!owner)return;
      active.delete("gmail");states.delete("gmail");details.delete("gmail");seen.delete("gmail");
      render();
      if(!document.hidden)check("gmail",dialog.open&&selected==="gmail");
      scheduleGmailReset();
    },Math.max(1,gmailDay().to-Date.now()));
  }
  function start(){
    stop();owner=activeId;if(!owner)return;
    for(const control of controls)control.onclick=()=>{
      selected=control.dataset.notice;
      el("noticeStatus").textContent="";
      render();if(!dialog.open)dialog.showModal();check(selected,true);
    };
    el("noticeClose").onclick=()=>dialog.close();
    el("noticeRefresh").onclick=()=>check(selected,true);
    el("noticeSeen").onclick=()=>{
      const known=seen.get(selected)||new Set();
      for(const id of states.get(selected)?.ids||[])known.add(id);
      seen.set(selected,known);
      el("noticeStatus").textContent=providers.get(selected)+" alerts marked seen in EazN. Your inbox is unchanged.";
      render();
    };
    render();checkAll();scheduleGmailReset();
    timer=setInterval(()=>{if(!document.hidden)checkAll()},120000);
  }
  dialog.addEventListener("close",()=>{if(!dialog.open){details.clear();selected="";el("noticeRows").replaceChildren();el("noticeStatus").textContent="";}});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&owner)checkAll()});
  return {start,stop,currentService:()=>selected,quickUnread:()=>{
    const s=states.get("gmail");
    if(!owner||owner!==activeId||s?.kind!=="ready"||s.dayStart!==gmailDay().from)return null;
    return String(s.ids?.length||0)+(s.more?"+":"");
  },refreshZoom:()=>{active.delete("zoom");details.delete("zoom");check("zoom",dialog.open&&selected==="zoom");}};
})();
