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
  return {names,parse,range,digest};
})();
