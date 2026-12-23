"use strict";
const bookingHandoff=(()=>{
  const el=id=>document.getElementById(id);
  const dialog=el("bookingHandoffDialog"),choices=el("bookingChoices"),status=el("bookingStatus"),reply=el("bookingReply");
  let revision=0;
  const retention=30*86400000, volatile=new Map(), listeners=new WeakMap();
  function identity(message,owner){
    const id=message?.messageId, date=String(message?.date||"");
    return owner&&/^[0-9a-z_-]{1,128}$/i.test(owner)&&/^[0-9a-z_-]{1,128}$/i.test(id||"")&&/^\d{10,16}$/.test(date)?id+":"+date:"";
  }
  const keyFor=owner=>"eazn-booking-status-v1:"+owner;
  function receipts(owner){
    const merged=new Map();
    try{
      const raw=JSON.parse(localStorage.getItem(keyFor(owner))||"[]");
      if(Array.isArray(raw))for(const row of raw.slice(0,100)){
        if(Array.isArray(row)&&/^[0-9a-z_-]{1,128}:\d{10,16}$/i.test(row[0])&&Number.isSafeInteger(row[1])&&row[1]>Date.now()&&row[1]<=Date.now()+retention)merged.set(...row.slice(0,2));
      }
    }catch{}
    for(const [key,until] of volatile.get(owner)||[])if(until>Date.now())merged.set(key,until);
    return merged;
  }
  function handled(message){
    const key=identity(message,activeId);
    return !!key&&receipts(activeId).has(key);
  }
  function onHandled(message,callback){
    if(!listeners.has(message))listeners.set(message,[]);
    listeners.get(message).push(callback);
  }
  function record(message,owner,result){
    const key=identity(message,owner);
    if(!key||owner!==activeId||!token||result?.created!==true)return;
    const set=receipts(owner);
    set.set(key,Date.now()+retention);
    const newest=[...set].sort((a,b)=>b[1]-a[1]).slice(0,100);
    volatile.set(owner,new Map(newest));
    try{localStorage.setItem(keyFor(owner),JSON.stringify(newest));}catch{}
    for(const update of listeners.get(message)||[])try{update();}catch{}
  }
  const letter=(x)=>String(x?.bodyContext||x?.text||x?.summary||"").split(/(?:^\s*On [^\n]{1,300} wrote:\s*$|^\s*-{2,}\s*(?:Original Message|Forwarded message)\b|^\s*>)/im)[0];
  function decorate(item,message,{showAll=false}={}){
    if(handled(message)||!message?.replyProof||!showAll&&!letter(message).match(/\b(?:works?|perfect|fine|confirm(?:ed)?|available|option|slot|monday|tuesday|wednesday|thursday|friday|saturday|sunday|let['’]s do)\b/i))return;
    const b=document.createElement("button");
    b.type="button";b.textContent="Check for a booking reply";
    b.onclick=()=>open(message);
    item.append(b);
  }
  async function open(message){
    const owner=activeId,rev=++revision;
    const alive=()=>dialog.open&&rev===revision&&owner===activeId&&!!token;
    if(handled(message))return;
    choices.replaceChildren();reply.textContent="";reply.hidden=true;
    status.textContent="Checking this Gmail thread for the times you offered…";
    if(!dialog.open)dialog.showModal();
    try{
      const session=tabMail?.owner===owner&&tabMail.until>Date.now()?tabMail:null;
      const data=await actionLinks.request("gmail",session?"booking-offer-reuse":"booking-offer",
        {options:{replyProof:message.replyProof},...(session?{pass:session.pass}:{})});
      if(!alive())return;
      if(data.reconnect){status.textContent="Reconnect Gmail and reopen the email to check its booking reply.";return;}
      if(data.noBooking){status.textContent="No matching recent offer was found in this thread. Open the original email to check the details. Nothing was booked.";return;}
      if(!Array.isArray(data.slots)||data.slots.length!==2||!data.bookingProof){
        status.textContent="Couldn’t verify the offer. Refresh Gmail and try again. Nothing was booked.";return;
      }
      reply.textContent=typeof data.answer==="string"?data.answer:"";reply.hidden=!reply.textContent;
      const selected=Number.isInteger(data.choice)&&data.choice>=0&&data.choice<2?data.choice:null;
      status.textContent=selected===null?"EazN couldn’t identify one confirmed time. Only select a time if the latest reply clearly confirms it. Nothing was booked.":
        "The reply matches the time below. Review it before holding it on your Google Calendar. No invitation will be sent.";
      const indexes=selected===null?[0,1]:[selected];
      for(const i of indexes){
        const slot=data.slots[i];
        if(!Number.isSafeInteger(slot?.start)||slot.start<=Date.now()||slot.end-slot.start!==1800000)continue;
        const b=document.createElement("button");b.type="button";b.textContent="Review "+slot.label;
        b.onclick=()=>{
          if(!alive())return;
          dialog.close();
          openDraft("event","",{provider:"google",title:"Client call",start:slot.start,end:slot.end,conference:"meet",bookingProof:data.bookingProof,
             onBooked:result=>record(message,owner,result),
             hint:"EazN rechecks this time before saving. The Google Meet link is requested when you confirm, not during review. No invitation or email is sent."});
        };
        choices.append(b);
      }
      if(!choices.children.length)status.textContent="The offered times have already passed. Send new options if you still want to schedule the call.";
    }catch{if(alive())status.textContent="Couldn’t verify the booking reply. Refresh Gmail and try again. Nothing was booked.";}
  }
  function clear(){revision++;if(dialog.open)dialog.close();choices.replaceChildren();reply.textContent="";status.textContent="";}
  el("bookingClose").onclick=()=>dialog.close();
  dialog.addEventListener("close",()=>{if(!dialog.open)clear();});
  return {decorate,clear,handled,onHandled};
})();
