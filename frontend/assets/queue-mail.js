"use strict";
const queueMail=(()=>{
  const id=/^[A-Za-z0-9_-]{1,128}$/,outlookId=/^[A-Za-z0-9_=+/-]{1,512}$/;
  function outlookLink(raw){
    if(typeof raw!=="string"||raw.length>2048||!/^https:\/\/[^/?#]+\//.test(raw)||/[\x00-\x20\\]/.test(raw))return "";
    try{
      const u=new URL(raw),host=u.hostname.toLowerCase();
      if(u.protocol!=="https:"||u.port||u.username||u.password||!["outlook.office.com","outlook.office365.com","outlook.live.com"].includes(host))return "";
      if(!/^\/(?:owa(?:\/|$)|mail(?:\/|$))/i.test(u.pathname))return "";
      for(const key of u.searchParams.keys())if(!/^(itemid|exvsurl|viewmodel|path|id|popoutv2|ispopout|version)$/i.test(key))return "";
      if(u.searchParams.has("path")&&!/^\/mail\//i.test(u.searchParams.get("path")))return "";
      return u.href;
    }catch{return "";}
  }
  const groups={reply:"Needs your reply",action:"Requested action"};
  const text=(v,max=200)=>String(v??"").replace(/\s+/g," ").trim().slice(0,max);
  function cards(inbox,intent,dismissed=new Set(),outlook=[]){
    const seen=new Set(),out=[];
    const sorted=[...(Array.isArray(inbox)?inbox:[])].sort((a,b)=>(Number(b?.date)||0)-(Number(a?.date)||0));
    for(const m of sorted){
      if(!id.test(m?.id||"")||!id.test(m?.messageId||"")||seen.has(m.id))continue;
      seen.add(m.id);
      if(m.replyState==="sent"||m.replyState==="awaiting")continue;
      const info=intent(m);
      const key="incoming:"+m.id+":"+m.messageId;
      if(!info||!["reply","action"].includes(info.kind)||dismissed.has(key))continue;
      out.push({key,provider:"Gmail",thread:m.id,title:text(m.title)||"No subject",kind:info.kind,reason:text(info.reason,220),sender:text(m.from,140)});
    }
    const outlookSeen=new Set();
    for(const m of [...(Array.isArray(outlook)?outlook:[])].sort((a,b)=>(Number(b?.date)||0)-(Number(a?.date)||0))){
      if(!outlookId.test(m?.id||"")||!outlookId.test(m?.messageId||"")||outlookSeen.has(m.id))continue;
      outlookSeen.add(m.id);
      const k="outlook:"+m.id+":"+m.messageId,info=intent(m);
      if(!info||!["reply","action"].includes(info.kind)||dismissed.has(k))continue;
      out.push({key:k,provider:"Outlook",link:outlookLink(m.webLink),title:text(m.title)||"No subject",kind:info.kind,reason:text(info.reason,220),sender:text(m.from,140)});
    }
    return out.sort((a,b)=>Object.keys(groups).indexOf(a.kind)-Object.keys(groups).indexOf(b.kind));
  }
  function mount({getOwner,getGrant,request,intent,openGmail,openOutlook,createTask}){
    const el=id=>document.getElementById(id),panel=el("queueMail"),list=el("queueMailList"),status=el("queueMailStatus"),connect=el("queueMailConnect");
    const outStatus=el("queueOutlookStatus"),outToggle=el("queueOutlookToggle"),outConnect=el("queueOutlookConnect");
    const dismissed=new Set();let run=0,rows=[],showOutlook=false;
    const node=(tag,value)=>{const n=document.createElement(tag);if(value)n.textContent=value;return n;};
    const button=(label,fn)=>{const n=node("button",label);n.type="button";n.onclick=fn;return n;};
    function draw(){
      list.replaceChildren();
      for(const [kind,title] of Object.entries(groups)){
        const items=rows.filter(x=>x.kind===kind&&!dismissed.has(x.key));
        if(!items.length)continue;
        const section=node("section");section.className="queueMailGroup";
        section.append(node("h4",title+" ("+items.length+")"));
        const ul=node("ul");
        for(const item of items){
          const li=node("li"),head=node("div");head.className="queueMailCardHead";
          const badge=node("span",item.provider);badge.className="queueMailProvider";
          head.append(node("strong",item.title),badge);li.append(head);
          if(item.sender)li.append(node("p",item.sender));
          li.append(node("p",item.reason));
          const actions=node("div");actions.className="taskRowActions";
          const link=node("a","Open in "+item.provider);
          link.href=item.provider==="Gmail"?"https://mail.google.com/mail/#all/"+item.thread:item.link||"https://outlook.office.com/mail/";
          link.target="_blank";link.rel="noopener noreferrer";
          actions.append(link,button("Create task",()=>createTask(item)),button("Dismiss",()=>{
            dismissed.add(item.key);draw();
          }));
          li.append(actions);ul.append(li);
        }
        section.append(ul);list.append(section);
      }
      if(rows.length&&!list.childElementCount)list.append(node("p","No remaining cards in this session."));
    }
    async function refresh(){
      const owner=getOwner(),rev=++run;
      if(!owner||panel.hidden)return;
      const alive=()=>rev===run&&owner===getOwner()&&!panel.hidden;
      rows=[];list.replaceChildren();connect.hidden=true;status.textContent="Checking Gmail…";
      outConnect.hidden=true;
      outToggle.textContent=showOutlook?"Hide Outlook actions":"Show Outlook actions";
      outToggle.setAttribute("aria-pressed",String(showOutlook));
      outStatus.textContent=showOutlook?"Checking Outlook…":"Show Outlook actions to check short inbox previews with your existing read-only permission.";
      const pass=getGrant();
      const options={filter:"recent",count:20,sender:"",summary:false};
      const outputs=await Promise.allSettled([
        request("gmail",pass?"reuse":"saved",{...(pass?{pass}:{}),options}),
        showOutlook?request("outlook-inbox","queue-preview"):Promise.resolve(null)
      ]);
      if(!alive())return;
      const [inbox,outlook]=outputs.map(r=>r.status==="fulfilled"?r.value:null);
      const connected=r=>r?.service==="gmail"&&Array.isArray(r.items);
      const needsAccess=r=>r?.reconnect||r?.connectRequired||r?.linkRequired;
      const iok=connected(inbox);
      const ook=outlook?.service==="outlook-inbox"&&Array.isArray(outlook.items);
      rows=cards(iok?inbox.items:[],intent,dismissed,ook?outlook.items:[]);
      draw();
      if(!iok){
        connect.hidden=!needsAccess(inbox);
        status.textContent=connect.hidden?"Couldn’t check Gmail. Use Refresh to try again.":"Connect Gmail read access to see Gmail actions.";
      }else{
        status.textContent=rows.some(x=>x.provider==="Gmail")?"Gmail checked: recent incoming messages.":"No action requests found in the recent Gmail messages checked.";
      }
      if(showOutlook){
        outConnect.hidden=!needsAccess(outlook);
        outStatus.textContent=ook?
          (rows.some(x=>x.provider==="Outlook")?"Outlook checked: recent inbox previews.":"No suggestions found in the Outlook previews checked."):
          outConnect.hidden?"Couldn’t check Outlook. Use Refresh to try again.":"Connect Outlook read access to see its email actions.";
      }
    }

    function hide(reset=false){
      run++;rows=[];list.replaceChildren();status.textContent="";connect.hidden=true;panel.hidden=true;
      if(reset){dismissed.clear();showOutlook=false;}
      outStatus.textContent="";outConnect.hidden=true;
    }
    function show(){panel.hidden=false;refresh();}
    connect.onclick=openGmail;
    outConnect.onclick=openOutlook;
    outToggle.onclick=()=>{if(getOwner()&&!panel.hidden){showOutlook=!showOutlook;refresh();}};
    return {show,refresh,hide};
  }
  return {cards,mount,outlookLink};
})();
