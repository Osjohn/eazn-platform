"use strict";
// Inbox IDs stay in this tab. Acknowledging an alert never marks email as read.
const messageNotifications=(()=>{
  const el=id=>document.getElementById(id);
  const providers=[["gmail","Gmail"],["outlook-inbox","Outlook"]];
  let owner="",generation=0,timer=null,busy=false,ticket=null,oauthUrl="",oauthPending=false;
  let states=new Map(),seen=new Map();
  const current=(id,g)=>owner===id&&activeId===id&&generation===g;
  async function request(service,action,extra={}){
    const response=await fetch(base+"/functions/v1/google-connection",{
      method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000),
      headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify({service,action,...extra})
    });
    if(!response.ok)throw Error("Inbox check unavailable.");
    return response.json();
  }
  function stop(){
    generation++;owner="";busy=false;clearInterval(timer);timer=null;
    states.clear();seen.clear();ticket=null;oauthUrl="";oauthPending=false;
    if(el("noticeDialog").open)el("noticeDialog").close();
    el("noticeBadge").hidden=true;el("noticeBell").setAttribute("aria-label","Message notifications");
    el("noticeRows").replaceChildren();el("noticeStatus").textContent="";
  }
  function unseen(service){
    const state=states.get(service),known=seen.get(service)||new Set();
    return (state?.ids||[]).filter(id=>!known.has(id));
  }
  function button(label,fn){
    const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;return b;
  }
  function render(){
    const rows=el("noticeRows");rows.replaceChildren();
    let count=0;
    for(const [service,name] of providers){
      const state=states.get(service)||{},fresh=unseen(service);count+=fresh.length;
      const row=document.createElement("section"),heading=document.createElement("strong"),detail=document.createElement("p");
      row.className="noticeRow";heading.textContent=name;row.append(heading,detail);
      if(state.kind==="ready"){
        detail.textContent=(state.ids.length+(state.more?"+":""))+" unread · "+fresh.length+" unseen in EazN";
        if(service==="gmail")row.append(button("Check Gmail",()=>{el("noticeDialog").close();openNotificationGmail(true)}));
        else {
          const a=document.createElement("a");a.href="https://outlook.live.com/mail/0/inbox/";
          a.target="_blank";a.rel="noopener noreferrer";a.textContent="Open Outlook inbox";row.append(a);
          row.append(button("Remove Outlook alerts",()=>removeOutlook()));
        }
      }else if(state.kind==="connect"){
        detail.textContent="Connect inbox access to receive alerts.";
        if(service==="gmail")row.append(button("Set up Gmail alerts",()=>{el("noticeDialog").close();openNotificationGmail(false)}));
        else row.append(button("Connect Outlook alerts",startOutlook));
      }else detail.textContent=state.kind==="unavailable"?"Inbox integration is unavailable.":state.kind==="error"?"Couldn’t check this inbox. Try again.":"Checking connection…";
      if(service==="outlook-inbox"&&oauthPending){
        if(oauthUrl){
          const a=document.createElement("a");a.href=oauthUrl;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Continue to Microsoft ↗";row.append(a);
        }
        row.append(button("Check connection",finishOutlook));
        row.append(button("Cancel connection",()=>{ticket=null;oauthUrl="";oauthPending=false;render()}));
      }
      rows.append(row);
    }
    const badge=el("noticeBadge");badge.hidden=!count;badge.textContent=count>99?"99+":String(count);
    el("noticeBell").setAttribute("aria-label","Message notifications"+(count?", "+count+" unseen":""));
    el("noticeSeen").disabled=!count;
  }
  async function check(){
    const id=owner,g=generation;
    if(!id||!current(id,g)||busy)return;
    busy=true;el("noticeRefresh").disabled=true;
    const tab=tabMail&&tabMail.owner===id&&tabMail.until>Date.now()?tabMail:null;
    await Promise.all(providers.map(async([service])=>{
      try{
        const action=service==="gmail"&&tab?"notify-reuse":"notify";
        const data=await request(service,action,action==="notify-reuse"?{pass:tab.pass}:{});
        if(!current(id,g))return;
        if(Array.isArray(data.ids)){
          states.set(service,{kind:"ready",ids:[...new Set(data.ids.filter(v=>typeof v==="string"))],more:!!data.more});
        }else states.set(service,{kind:data.unavailable?"unavailable":data.connectRequired||data.reconnect?"connect":"error"});
      }catch{if(current(id,g))states.set(service,{kind:"error"});}
    }));
    if(!current(id,g))return;
    busy=false;el("noticeRefresh").disabled=false;render();
  }
  async function startOutlook(){
    const id=owner,g=generation;if(!current(id,g))return;
    el("noticeStatus").textContent="Preparing read-only Outlook permission…";
    try{
      const data=await request("outlook-inbox","start");
      if(!current(id,g))return;
      const url=new URL(data.url);
      if(url.origin!=="https://login.microsoftonline.com"||!data.ticket)throw Error();
      ticket=data.ticket;oauthUrl=url.href;oauthPending=true;
      el("noticeStatus").textContent="Continue to Microsoft, approve read-only mail access, then check the connection.";
      render();
    }catch{if(current(id,g))el("noticeStatus").textContent="Couldn’t start Outlook connection.";}
  }
  async function finishOutlook(){
    const id=owner,g=generation;if(!ticket||!current(id,g))return;
    try{
      const data=await request("outlook-inbox","authorize",{ticket});
      if(!current(id,g))return;
      if(data.pending){el("noticeStatus").textContent="Finish Microsoft approval first.";return;}
      if(!data.saved)throw Error();
      ticket=null;oauthUrl="";oauthPending=false;
      el("noticeStatus").textContent="Outlook alerts connected.";await check();
    }catch{if(current(id,g))el("noticeStatus").textContent="Connection incomplete. Try connecting again.";}
  }
  async function removeOutlook(){
    const id=owner,g=generation;
    if(!window.confirm("Remove saved Outlook inbox access from EazN? Calendar access stays unchanged."))return;
    try{
      await request("outlook-inbox","forget");if(!current(id,g))return;
      seen.delete("outlook-inbox");states.set("outlook-inbox",{kind:"connect"});
      el("noticeStatus").textContent="Outlook alerts removed.";render();
    }catch{if(current(id,g))el("noticeStatus").textContent="Couldn’t remove Outlook access.";}
  }
  function start(){
    stop();owner=activeId;if(!owner)return;
    el("noticeBell").onclick=()=>{render();el("noticeDialog").showModal();check()};
    el("noticeClose").onclick=()=>el("noticeDialog").close();
    el("noticeRefresh").onclick=check;
    el("noticeSeen").onclick=()=>{
      for(const [service,state] of states){
        const known=seen.get(service)||new Set();
        for(const id of state.ids||[])known.add(id);
        seen.set(service,known);
      }
      el("noticeStatus").textContent="Notifications marked seen in EazN. Mailbox read status is unchanged.";render();
    };
    render();check();
    timer=setInterval(()=>{if(!document.hidden)check()},120000);
  }
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&owner)check()});
  return {start,stop};
})();
