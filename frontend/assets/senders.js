"use strict";
const inbox = (() => {
  const names={recent:"Recent",unread:"Unread",today:"Today",week:"This week",important:"Important",last:"Last week"};
  function parse(input){
    const s=input.trim().replace(/^(?:hey eazn[, ]+|eazn[, ]+)/i,"")
      .replace(/^(?:(?:can|could|would|will) you )?(?:please )?(?:pull up|bring up|look up|let me see|tell me about)\b/i,"show")
      .replace(/^(?:i(?:'d| would) like to see|i (?:want|need) to see)\b/i,"show")
      .replace(/^do i have (?:any )?/i,"show ").replace(/^[*“"]+|[*”"]+$/g,"").replace(/[?!.]+$/,"").replace(/\s+/g," ");
    if(!/^(?:(?:can|could|would) you )?(?:please )?(?:show|list|find|search|summari[sz]e|give|display|fetch|get|check|read|what(?:'s| are))\b/i.test(s))return null;
    const mail=/\b(?:e-?mails?|gmail|inbox|mails?)\b/i.test(s);
    const messageSender=/\bmessages? (?:from|sent by|with .+ as (?:the )?sender)\b/i.test(s);
    if(!mail && (!messageSender || /\b(?:direct|DMs?|chats?|on linkedin|via linkedin|whatsapp|telegram|sms)\b/i.test(s)))return null;
    const senderMatch=s.match(/\b(?:(?:from|sent by)\s+|sender:\s*)(.+)$/i);
    const head=senderMatch?s.slice(0,senderMatch.index):s;
    if(/\b(?:draft|compose|write|rewrite|template|example|how to)\b/i.test(head))return null;
    const labels=[/\bunread\b/i.test(s),/\bimportant\b/i.test(s)];
    const period=/\blast week\b/i.test(s)?"last":/\bthis week\b/i.test(s)?"week":/\btoday\b/i.test(s)?"today":"";
    const filter=period||(labels[0]?"unread":labels[1]?"important":"recent");
    const summary=/\bsummari[sz]e\b|\bsummary\b/i.test(s);
    const named=s.match(/\bwith (.+?) as (?:the )?sender\b/i)?.[1];
    const before=s.match(/\b(linked(?:i|l)n)(?:'s|’s)? (?:e-?mails?|mails?)\b/i)?.[1];
    const raw=named||senderMatch?.[1]||before||"";
    const from=raw.replace(/\s+(?:(?:received|sent|during|in|from)\s+)*(?:last week|this week|today)$/i,"")
      .trim().replace(/^["“]|["”]$/g,"");
    const sender=/^(?:today|last week|this week)$/i.test(from)?"":/^linked(?:i|l)n$/i.test(from)?"LinkedIn":from;
    const digits=head.match(/\b(\d+)\b/);
    const count=digits?Number(digits[1]):summary||sender?25:5;
    if(labels.filter(Boolean).length+Number(!!period)>1 || /\b(yesterday|tomorrow|month|year|older|before|after|sent items|spam|trash|attachments?|subject|containing)\b/i.test(s) ||
       /\bfrom$/i.test(s) || (sender&&!/^[\p{L}\p{M}\d ._@+'’-]{1,100}$/u.test(sender)))
      return {error:"Try one inbox filter and an optional sender, e.g. Find emails from David last week."};
    if(count<1||count>25)return {error:"Choose between 1 and 25 emails per preview."};
    return {filter,summary,sender,count};
  }
  function range(filter,now=new Date()){
    if(!["today","week","last"].includes(filter))return {};
    const start=new Date(now);
    start.setHours(0,0,0,0);
    if(filter!=="today")start.setDate(start.getDate()-(start.getDay()+6)%7-(filter==="last"?7:0));
    const end=new Date(start);
    end.setDate(end.getDate()+(filter==="today"?1:7));
    return {after:start.getTime()/1000,before:end.getTime()/1000};
  }
  function digest(items){
    const senders=new Set(items.map(m=>m.from).filter(Boolean));
    const unread=items.filter(m=>m.unread).length;
    const actionPattern=/\b(?:please|deadline|due|action required|confirm|respond|reply|approve|payment required|expires)\b/i;
    const actions=items.flatMap(m=>{
      const sentences=(m.text||"").replace(/\s+/g," ").split(/(?<=[.!?])\s+/);
      const request=sentences.find(line=>actionPattern.test(line));
      return request||actionPattern.test(m.title)?[(m.from||m.title)+" — "+(request||m.title)]:[];
    });
    const topics=items.map(m=>m.title.replace(/^(?:(?:re|fw|fwd):\s*)+/i,"")).filter(Boolean);
    const grouped=new Map();
    for(const t of topics)grouped.set(t,(grouped.get(t)||0)+1);
    const top=[...grouped].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([t,n])=>t+(n>1?" ("+n+")":"")).join(" · ");
    return [items.length+(items.length===1?" message":" messages")+" from "+senders.size+(senders.size===1?" sender":" senders")+" · "+unread+" unread",
      "Main subjects — "+top,
      actions.length?"Possible follow-ups — "+actions.join("\n"):"No obvious requests in these snippets."].join("\n");
  }
  // A shared, tab-only pager keeps provider buffers separate; it never stores
  // full message bodies or guesses a continuation token.
  function createPager({sources,load,pageSize=5}){
    const pages=[];
    let states=sources.map(source=>({source,buffer:[],cursor:null,started:false,done:false}));
    const notices=new Set(),missing=new Set();
    let pending=null;
    async function nextPage(){
      const items=[];
      const fill=async state=>{
        if(state.buffer.length||state.done)return;
        let emptyPages=0;
        while(!state.buffer.length&&!state.done&&emptyPages<3){
          const data=await load(state.source,state.started?state.cursor:null);
          if(!data||!Array.isArray(data.items))throw Error("Could not read this inbox.");
          for(const notice of [data.notice])if(notice)notices.add(notice);
          for(const source of data.missing||[])missing.add(source);
          state.started=true;state.buffer=data.items.slice();
          const cursor=typeof data.cursor==="string"&&data.cursor?data.cursor:null;
          if(data.more&&!cursor)notices.add("Some additional messages could not be loaded.");
          if(cursor&&cursor===state.cursor){notices.add("The inbox returned the same continuation. Reopen to refresh.");state.done=true;state.cursor=null;}
          else {state.cursor=cursor;state.done=!cursor;}
          emptyPages++;
        }
        if(!state.buffer.length&&!state.done){state.done=true;notices.add("Some additional messages could not be loaded.");}
      };
      // Use a transaction-like copy so failed requests never discard buffered messages.
      const working=states.map(s=>({...s,buffer:s.buffer.slice()}));
      while(items.length<pageSize){
        await Promise.all(working.map(fill));
        const available=working.filter(s=>s.buffer.length).sort((a,b)=>Number(b.buffer[0].date||0)-Number(a.buffer[0].date||0));
        if(!available.length)break;
        items.push(available[0].buffer.shift());
      }
      states=working;
      return {items,notice:[...notices].join(" "),missing:[...missing],more:states.some(s=>s.buffer.length||!s.done)};
    }
    async function page(index){
      if(!Number.isInteger(index)||index<0||index>pages.length)throw Error("Invalid page.");
      if(index<pages.length)return pages[index];
      if(pending)return pending;
      pending=nextPage().then(result=>{pages.push(result);return result;}).finally(()=>pending=null);
      return pending;
    }
    return {page};
  }
  function pageControls(page,more,onPage){
    const nav=document.createElement("nav");
    nav.className="mailPagination";nav.setAttribute("aria-label","Email pages");
    const previous=document.createElement("button"),next=document.createElement("button"),label=document.createElement("span");
    previous.type=next.type="button";previous.textContent="Previous";next.textContent="Next";
    previous.disabled=page===0;next.disabled=!more;
    previous.onclick=()=>onPage(page-1);next.onclick=()=>onPage(page+1);
    label.textContent="Page "+(page+1);label.setAttribute("aria-live","polite");
    nav.append(previous,label,next);
    return nav;
  }
  function attachBody(entry,item,{load,valid}){
    // Body is explicitly requested and displayed as plain text; no HTML or remote assets execute.
    const button=document.createElement("button"),panel=document.createElement("section"),notice=document.createElement("p"),body=document.createElement("pre");
    button.type="button";button.className="mailBodyToggle";button.textContent="View full email";button.setAttribute("aria-expanded","false");
    panel.className="mailBodyPanel";panel.hidden=true;notice.className="mailBodyNotice";body.className="mailFullBody";body.hidden=true;panel.append(notice,body);
    let loaded=false,busy=false;
    const alive=()=>valid()&&panel.isConnected!==false;
    button.onclick=async()=>{
      if(!alive()||busy)return;
      if(!panel.hidden){panel.hidden=true;button.textContent="View full email";button.setAttribute("aria-expanded","false");return;}
      panel.hidden=false;button.textContent="Hide full email";button.setAttribute("aria-expanded","true");
      if(loaded)return;
      if(!item.bodyProof||!load){notice.textContent="Full text is unavailable in this preview. Open the original email to read it.";return;}
      busy=true;button.disabled=true;notice.textContent="Loading full email…";
      try{
        const data=await load(item);
        if(!alive())return;
        if(!data||typeof data.body!=="string")throw Error("Full email unavailable.");
        body.textContent=data.body;body.hidden=!data.body;
        notice.textContent=data.bodyUnavailable||!data.body?"No readable text body is available. Open the original email to read it.":data.bodyTruncated?"Some message content could not be displayed here. Open the original email to see the rest.":"";
        loaded=true;
      }catch{if(alive())notice.textContent="Couldn’t load the full email. Hide and reopen to retry, or open the original email.";}
      finally{if(alive()){busy=false;button.disabled=false;}}
    };
    entry.append(button,panel);
    return {button,panel};
  }
  return {names,parse,range,digest,createPager,pageControls,attachBody};
})();
