"use strict";
const slackDms=(()=>{
  const el=id=>document.getElementById(id);
  const dialog=el("slackDmsDialog"),list=el("slackDmList"),messages=el("slackDmMessages");
  const status=el("slackDmStatus"),connection=el("slackDmConnection");
  const link=el("slackDmAuthorize"),edit=el("slackDmEdit"),body=el("slackDmBody");
  const review=el("slackDmReview"),preview=el("slackDmPreview"),send=el("slackDmSend");
  let generation=0,grant,ticket,selected,reviewTicket,cursor,sending=false;
  let confirmations=new Set(),availability=0;
  const marker="⟦Add your answer:";
  function button(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;return b;}
  function snapshot(){const id=activeId,revision=++generation;return ()=>dialog.open&&activeId===id&&generation===revision&&!!token;}
  async function request(action,extra={}){
    const response=await fetch(base+"/functions/v1/slack-connection",{
      method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000),
      headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify({action,...extra})
    });
    let data;
    try{data=await response.json()}catch{throw Error("Slack is not available in this build.")}
    if(response.status===429||data.retryAfter){
      const delay=Math.min(3600,Math.max(1,Number(data.retryAfter)||60));
      throw Error("Slack is limiting requests. Try again in "+delay+" seconds.");
    }
    if(!response.ok){
      if([401,403,404].includes(response.status))throw Error("Slack is unavailable or your access has expired. Reconnect in EazN before retrying.");
      throw Error("Slack could not complete this request.");
    }
    return data;
  }
  function resetDraft(){
    reviewTicket=null;review.hidden=edit.hidden=true;preview.textContent="";body.value="";send.disabled=false;
  }
  function clear(){
    generation++;availability++;el("slackDmsOpen").hidden=true;grant=ticket=selected=undefined;cursor=null;sending=false;confirmations.clear();resetDraft();
    if(dialog.open)dialog.close();
    connection.replaceChildren();messages.replaceChildren();list.replaceChildren();
    link.hidden=true;link.removeAttribute("href");status.textContent="";
  }
  function label(id){return /^[UW][A-Z0-9]{2,30}$/.test(id||"")?id:"Slack user";}
  function localDraft(message){
    const raw=String(message.text||"").trim(), question=raw.split(/\n|(?<=[.!?])\s+/).find(s=>s.includes("?")||/^\s*(?:can|could|would) you\b/i.test(s));
    return question?"Thanks for the message.\n\n"+marker+" "+question.replace(/[⟦⟧]/g,"").slice(0,220)+"⟧":
      "Thanks for the update.\n\n"+marker+" Add what you’d like to say back.⟧";
  }
  function refreshControls(){
    connection.replaceChildren();
    if(!grant){
      connection.append(button("Connect Slack",connect));
      return;
    }
    connection.append(button("Refresh direct messages",()=>showList(false)),button("Disconnect Slack",disconnect));
  }
  async function connect(){
    if(sending)return;
    const alive=snapshot();status.textContent="Preparing Slack authorization…";
    try{
      const data=await request("start");
      if(!alive())return;
      if(data.configured===false||!data.url||!data.ticket)throw Error("Slack pilot setup is not complete.");
      const url=new URL(data.url);
      if(url.origin!=="https://slack.com"||url.pathname!=="/oauth/v2/authorize")throw Error("Invalid Slack authorization link.");
      ticket=data.ticket;link.href=url.href;link.hidden=false;
      connection.replaceChildren(button("Check Slack connection",complete));
      status.textContent="Approve access in Slack, then return here and check the connection.";
    }catch(e){if(alive())status.textContent=e.message;}
  }
  async function complete(){
    const alive=snapshot();
    try{
      const data=await request("complete",{ticket});
      if(!alive())return;
      if(data.pending){status.textContent="Slack approval is not complete yet.";return;}
      if(!data.pass||!(data.until>Date.now()))throw Error("Slack access did not connect. Try again.");
      grant={...data,owner:activeId};link.hidden=true;link.removeAttribute("href");ticket=null;
      await showList(false);
    }catch(e){if(alive())status.textContent=e.message;}
  }
  async function disconnect(){
    if(sending||!window.confirm("Disconnect Slack from EazN? This does not disconnect your Gmail or Calendar."))return;
    const alive=snapshot(),pass=grant?.pass;
    try{
      const data=await request("disconnect",{pass});
      if(!alive())return;
      grant=ticket=selected=undefined;cursor=null;confirmations.clear();resetDraft();
      list.replaceChildren();messages.replaceChildren();refreshControls();
      status.textContent=data.disconnected===false?"Slack was cleared from this tab. Revoke the app in Slack if you want to remove its permission.":"Slack disconnected.";
    }catch(e){if(alive())status.textContent=e.message;}
  }
  async function showList(next){
    if(sending)return;
    resetDraft();messages.replaceChildren();selected=null;
    if(!next)list.replaceChildren();
    const alive=snapshot();
    if(!grant||grant.until<=Date.now()||grant.owner!==activeId){
      grant=undefined;refreshControls();status.textContent="Connect Slack to see your direct messages.";return;
    }
    status.textContent="Loading Slack DMs…";refreshControls();
    try{
      const data=await request("list",{pass:grant.pass,...(next&&cursor?{cursor}:{})});
      if(!alive())return;
      if(!Array.isArray(data.items))throw Error("Couldn’t load Slack messages. Reconnect if your access expired.");
      el("slackDmNext")?.remove();
      for(const dm of data.items){
        if(!/^D[A-Z0-9]{2,30}$/.test(dm.id||""))continue;
        const name=label(dm.user);
        list.append(button(name+(Number.isInteger(dm.unread)&&dm.unread>0?" · "+dm.unread+" unread":""),()=>openDm(dm)));
      }
      cursor=typeof data.nextCursor==="string"?data.nextCursor:"";
      if(cursor){const b=button("More DMs",()=>showList(true));b.id="slackDmNext";list.append(b);}
      status.textContent=list.children.length?"Choose a direct message. Nothing is sent until you confirm.":"No direct messages found.";
    }catch(e){if(alive())status.textContent=e.message;}
  }
  async function openDm(dm,threadTs){
    if(sending||!grant)return;
    const alive=snapshot();messages.replaceChildren();resetDraft();selected=null;
    status.textContent="Loading the selected Slack conversation…";
    try{
      const data=await request("history",{pass:grant.pass,channel:dm.id,...(threadTs?{threadTs}:{})});
      if(!alive())return;
      if(!Array.isArray(data.items))throw Error("The selected conversation is unavailable.");
      selected={dm,threadTs};
      for(const item of data.items){
        const entry=document.createElement("article"),who=document.createElement("strong"),text=document.createElement("p");
        who.textContent=item.user===grant.userId?"You":label(item.user);text.textContent=item.text||"(No text)";
        entry.append(who,text);entry.className="noticeEntry";
        if(item.user&&item.user!==grant.userId&&item.text){
          entry.append(button("Draft reply",()=>{
            if(sending)return;
            resetDraft();selected={dm,threadTs:threadTs||item.threadTs||undefined};body.value=localDraft(item);edit.hidden=false;body.focus();
          }));
        }
        if(!threadTs&&item.ts&&item.replyCount>0)entry.append(button("Open thread",()=>openDm(dm,item.ts)));
        messages.append(entry);
      }
      status.textContent=data.hasMore?"Showing the first page of messages.":"Conversation loaded. No messages were marked read.";
    }catch(e){if(alive())status.textContent=e.message;}
  }
  edit.onsubmit=async ev=>{
    ev.preventDefault();
    const text=body.value.trim(),target=selected;
    if(!text||!target||!grant||sending)return;
    if(text.includes(marker)){status.textContent="Fill in the draft prompt before reviewing.";return;}
    const alive=snapshot();status.textContent="Checking where this reply will go…";
    try{
      const data=await request("prepare",{pass:grant.pass,channel:target.dm.id,threadTs:target.threadTs,text});
      if(!alive())return;
      if(!data.ticket||body.value.trim()!==text)throw Error("Draft changed or couldn’t be reviewed. Review it again.");
      reviewTicket=data.ticket;
      preview.textContent="To "+label(data.recipient||target.dm.user)+(target.threadTs?" · Slack thread":" · Slack DM")+"\n\n"+text;
      edit.hidden=true;review.hidden=false;send.focus();status.textContent="Nothing has been sent.";
    }catch(e){if(alive())status.textContent=e.message;}
  };
  el("slackDmBack").onclick=()=>{generation++;reviewTicket=null;review.hidden=true;edit.hidden=false;body.focus();};
  send.onclick=async()=>{
    if(!grant||sending||!reviewTicket||confirmations.has(reviewTicket))return;
    const alive=snapshot(),ticket=reviewTicket;
    sending=true;confirmations.add(ticket);send.disabled=true;el("slackDmBack").disabled=true;
    status.textContent="Sending the approved Slack reply…";
    try{
      const data=await request("send",{pass:grant.pass,ticket,confirmed:true});
      if(alive()){resetDraft();status.textContent=data.sent?"Reply sent to Slack.":"Send not confirmed. Check the conversation before trying again.";}
    }catch{if(alive()){resetDraft();status.textContent="Send not confirmed. Check the conversation before trying again.";}}
    finally{sending=false;el("slackDmBack").disabled=false;}
  };
  async function open(){
    if(!activeId||!token||sending)return;
    if(el("settings").open)el("settings").close();
    dialog.showModal();const alive=snapshot();status.textContent="Checking Slack availability…";
    connection.replaceChildren();link.hidden=true;
    try{
      const data=await request("status",grant?{pass:grant.pass}:{});
      if(!alive())return;
      if(!data.configured){status.textContent="Slack is not enabled for this beta account.";return;}
      if(!data.connected)grant=undefined;
      refreshControls();
      if(grant)await showList(false);else status.textContent="Connect your Slack account. DMs are loaded only when you open them.";
    }catch(e){if(alive())status.textContent=e.message;}
  }
  dialog.addEventListener("close",()=>{if(!dialog.open){generation++;resetDraft();selected=null;list.replaceChildren();messages.replaceChildren();preview.textContent="";}});
  el("slackDmsOpen").onclick=open;
  el("slackDmClose").onclick=()=>{if(!sending)dialog.close();};
  dialog.addEventListener("cancel",e=>{if(sending)e.preventDefault();});
  async function checkAvailability(){
    const rev=++availability,owner=activeId;
    el("slackDmsOpen").hidden=true;
    if(!owner||!token)return;
    try{
      const data=await request("status");
      if(rev===availability&&owner===activeId&&token&&data.configured===true)
        el("slackDmsOpen").hidden=false;
    }catch{}
  }
  return {open,clear,checkAvailability};
})();
