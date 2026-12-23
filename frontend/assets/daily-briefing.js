"use strict";
const dailyBriefing=(()=>{
  const cmd=/^(?:(?:please\s+)?(?:show|open|give|start)(?: me)?\s+)?(?:(?:my|the|today['’]s)\s+)?(?:daily|morning) briefing(?: today)?[?!.]*$/i;
  const requested=text=>cmd.test(String(text||"").trim());
  function day(d){
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  }
  const stamp=x=>Date.parse(x?.dateTime||(x?.date?x.date+"T00:00:00":""));
  const timed=(items,range)=>items.map(item=>({item,start:stamp(item?.start),end:stamp(item?.end)}))
    .filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.start<x.end&&x.start<range.to&&x.end>range.from)
    .sort((a,b)=>Math.max(a.start,range.from)-Math.max(b.start,range.from));
  const count=(v,noun)=>v+" "+noun+(v===1?"":"s");
  const replyLabels={waiting:"Awaiting reply",due:"Follow-up due"};
  const threadId=/^[A-Za-z0-9_-]{1,128}$/;
  function combineApprovals(personal,organization){
    const sources=[[personal,"Personal"],[organization,"Organization"]];
    let items=[],total=0,exact=true,partial=false;
    for(const [result,source] of sources){
      const data=result.status==="fulfilled"?result.value:null;
      if(!Array.isArray(data?.items)){partial=true;exact=false;continue;}
      items.push(...data.items.map(row=>({...row,source})));
      if(Number.isSafeInteger(data.total)&&data.total>=data.items.length)total+=data.total;
      else{total+=data.items.length;exact=false;}
    }
    if(sources.every(([r])=>r.status!=="fulfilled"||!Array.isArray(r.value?.items)))throw Error("Could not load approval queues");
    items.sort((a,b)=>String(a.review_due_date||"9999").localeCompare(String(b.review_due_date||"9999"))||
      String(a.updated_at||"").localeCompare(String(b.updated_at||"")));
    return {items,total:exact?total:null,partial};
  }
  function approvals(data,now=new Date()){
    if(!Array.isArray(data?.items))throw Error("Invalid approvals response");
    const rows=data.items.slice(0,6).map(r=>{
      if(typeof r?.item!=="string"||!["NGN","USD","GBP","EUR"].includes(r.currency)||!(Number(r.amount)>0)||!Number.isFinite(Number(r.amount)))throw Error("Invalid approval summary");
      const deadline=r.review_due_date?purchaseApprovals.reviewDueLabel(r.review_due_date,"pending",now):"";
      const priority=!deadline?"":r.review_due_date<day(now)?"overdue":r.review_due_date===day(now)?"today":"upcoming";
      return {title:r.item.slice(0,160),detail:[r.source,new Intl.NumberFormat(undefined,{style:"currency",currency:r.currency,currencyDisplay:"code"}).format(Number(r.amount))].filter(Boolean).join(" · "),deadline,priority};
    });
    const hasTotal=Number.isSafeInteger(data.total)&&data.total>=data.items.length;
    const total=hasTotal?data.total:data.items.length;
    const phrase=total===1?"purchase request needs your review":"purchase requests need your review";
    const summary=total?(hasTotal||total<7?total:"At least "+total)+" "+phrase+".":"No approvals are waiting on you.";
    if(data.partial)return {rows,summary:rows.length?"Showing available requests. One approval queue couldn’t be checked.":"One approval queue couldn’t be checked. Refresh to try again."};
    return {rows,summary:total>rows.length?summary+" Showing "+rows.length+".":summary};
  }
  function mount({request,readApprovals,getOwner,getGmailGrant,getRange,openApprovals,openGoogle,openOutlook,openGmail}){
    const el=id=>document.getElementById(id);
    const dialog=el("dailyBriefing"),asOf=el("briefingChecked"),dateLabel=el("briefingDate"),refresh=el("briefingRefresh");
    const cards=[["briefApprovals","Approvals waiting on you",openApprovals,"Open approvals"],["briefGoogle","Google Calendar",openGoogle,"Open Google Calendar"],
      ["briefOutlook","Outlook Calendar",openOutlook,"Open Outlook Calendar"],["briefGmail","Gmail follow-ups",openGmail,"Open Gmail"]];
    let revision=0;
    const node=(tag,text)=>{const a=document.createElement(tag);if(text)a.textContent=text;return a;};
    function card(index,status,items=[]){
      const [id,name,open,label]=cards[index],target=el(id),header=node("div");
      header.className="briefCardHeader";
      const title=node("h3",name),action=node("button",label);action.type="button";
      action.onclick=()=>{if(!getOwner())return;dialog.close();open();};
      header.append(title,action);target.replaceChildren(header,node("p",status));
      if(items.length){
        const list=node("ul");
        for(const i of items){const row=node("li"),s=node("strong",i.title),detail=node("small",i.detail);row.append(s,detail);
          if(i.deadline){const due=node("small",i.deadline);due.className="briefApprovalDeadline";due.dataset.priority=i.priority;row.append(due);}
          if(i.joinUrl)resultsWorkspace.joinCall(row,i.joinUrl,i.title);
          if(i.gmail){
            const link=node("a","Open thread");link.href="https://mail.google.com/mail/#all/"+i.gmail;link.target="_blank";link.rel="noopener noreferrer";row.append(link);
          }
          list.append(row);
        }
        target.append(list);
      }
    }
    async function run(){
      const owner=getOwner(),rev=++revision,now=new Date(),range=getRange(now);
      if(!owner||!dialog.open)return;
      const current=()=>rev===revision&&owner===getOwner()&&dialog.open;
      const clock=new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit"});
      dateLabel.textContent=new Intl.DateTimeFormat(undefined,{weekday:"long",month:"long",day:"numeric"}).format(now);
      asOf.textContent="Checking your sources…";refresh.disabled=true;
      for(let i=0;i<cards.length;i++)card(i,"Checking…");
      const attempt=async(i,load,draw)=>{
        try{const result=await load();if(current())draw(result);}
        catch{if(current())card(i,"Couldn’t check this source. Refresh to try again.");}
      };
      const calendar=(i,service)=>attempt(i,()=>request(service,"saved",{options:range}),data=>{
        if(data?.connectRequired||data?.reconnect||data?.linkRequired){
          card(i,"Not connected for this briefing. Open the calendar and keep read access connected.");return;
        }
        if(data?.unavailable){card(i,"This calendar connection is not available.");return;}
        if(data?.service!==service||!Array.isArray(data.items))throw Error();
        const results=timed(data.items,range);
        const rows=results.slice(0,6).map(({item,start,end})=>({title:String(item.title||"Untitled event").slice(0,200),
          detail:item.allDay||item.start?.date?"All day":clock.format(start)+" – "+clock.format(end),joinUrl:item.joinUrl}));
        const limited=data.more||results.length>rows.length;
        card(i,limited?(rows.length?"Showing "+count(rows.length,"event")+". Open the calendar for the full schedule.":"No events shown in this partial calendar response."):
          results.length?count(results.length,"event")+" today.":"No events today.",rows);
      });
      await Promise.all([
        attempt(0,()=>readApprovals(owner),data=>{
          const result=approvals(data,now);
          card(0,result.summary,result.rows);
        }),
        calendar(1,"calendar"),
        calendar(2,"outlook-calendar"),
        attempt(3,()=>{const grant=getGmailGrant();return request("gmail",grant?"briefing-reuse":"briefing",grant?{pass:grant}:{});},data=>{
          if(data?.connectRequired||data?.reconnect){card(3,"Connect Gmail read access to see tracked follow-ups.");return;}
          if(data?.service!=="gmail"||!Array.isArray(data.items))throw Error();
          const verified=data.items.filter(x=>x&&Object.hasOwn(replyLabels,x.state)&&threadId.test(x.thread||""));
          const list=verified.slice(0,6).map(x=>({title:String(x.title||"No subject").slice(0,200),detail:replyLabels[x.state],gmail:x.thread}));
          if(data.unverified||data.more||verified.length!==data.items.length){
            card(3,"Some tracked threads couldn’t be checked or aren’t shown.",list);return;
          }
          card(3,list.length?(verified.length>list.length?"Showing "+count(list.length,"tracked thread")+". Open Gmail for more.":count(list.length,"tracked thread")+" awaiting a reply."):"No tracked Gmail replies awaiting a response.",list);
        })
      ]);
      if(current()){asOf.textContent="Checked at "+clock.format(new Date())+" · Uses your device’s local time.";refresh.disabled=false;}
    }
    function open(){
      if(!getOwner())return;
      if(!dialog.open)dialog.showModal();
      run();
    }
    function clear(){
      revision++;refresh.disabled=false;
      if(dialog.open)dialog.close();
      for(const [id] of cards)el(id).replaceChildren();
      asOf.textContent="";dateLabel.textContent="";
    }
    dialog.addEventListener("close",()=>{if(!dialog.open)clear();});
    el("briefingClose").onclick=()=>dialog.close();
    refresh.onclick=()=>run();
    return {open,clear};
  }
  return {day,timed,requested,approvals,combineApprovals,mount};
})();
