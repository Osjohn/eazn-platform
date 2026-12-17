"use strict";
const mailAssistance = (() => {
  const address = value => {
    const email = (value?.match(/<([^<>]+)>\s*$/)?.[1] || value || "").trim();
    return /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email) ? email : "";
  };
  function headerName(value) {
    if(typeof value!=="string")return "";
    let name=value.match(/^\s*(.*?)\s*<[^<>]+>\s*$/)?.[1]||"";
    name=name.replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi,(_,charset,encoding,data)=>{
      try {
        const raw=encoding.toLowerCase()==="b"?atob(data):data.replace(/_/g," ").replace(/=([a-f\d]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
        return new TextDecoder(charset).decode(Uint8Array.from(raw,c=>c.charCodeAt(0)));
      }catch{return "";}
    }).replace(/^["']|["']$/g,"").trim();
    if(name.includes(",")){
      const parts=name.split(",").map(v=>v.trim());
      if(parts.length===2&&parts.every(v=>v&&v.length<40))name=parts[1]+" "+parts[0];
    }
    if(!/^[\p{L}\p{M} .’'-]{1,70}$/u.test(name)||name.split(/\s+/).length>5)return "";
    return name.split(/\s+/)[0].replace(/\.$/,"");
  }
  // Use the current message body only. Subjects often contain test IDs or thread labels.
  function cleanPhrase(value) {
    let phrase=String(value||"").trim()
      .replace(/^(?:(?:of|the|my|our|your|this|these|a|an|new|attached)\s+)+/i,"")
      .split(/\s+(?:and|but|because|which|that|is|are|was|were|has|have|needs?|requires?|you|I|we|yesterday|today|tomorrow|for (?:your |a )?(?:review|approval|checking)|by|before|please)\b/i)[0]
      .replace(/[,:;.!?]+$/,"").trim();
    if(phrase.length>75||phrase.split(/\s+/).length>8||
       !/^[\p{L}\p{M}\d][\p{L}\p{M}\d '’&/-]*$/u.test(phrase)||
       /^(?:it|this|that|these|those|them|you|me|your message|the details|information|something|anything|best|regards|thanks|thank you)$/i.test(phrase))return "";
    return phrase[0].toLocaleLowerCase()+phrase.slice(1);
  }
  function topicOf(text) {
    const patterns=[
      /\b(?:review|check|approve|assess|verify|examine|look (?:at|over)|sign off on)\s+([^.!?,;\n]{2,90})/iu,
      /\b(?:regarding|concerning|about|an update on|follow(?:ing)? up on)\s+([^.!?,;\n]{2,90})/iu,
      /\b(?:send|share|provide|confirm|submit|complete)\s+([^.!?,;\n]{2,90})/iu,
      /\b(?:the|my|our|your)\s+([\p{L}\p{M}\d][\p{L}\p{M}\d '’/-]{2,60}?)\s+(?:is|are|was|were|has|needs?|requires?|arrived|stopped)\b/iu
    ];
    for(const pattern of patterns){
      const phrase=cleanPhrase(text.match(pattern)?.[1]);
      if(phrase)return phrase;
    }
    return cleanPhrase(text.match(/\b(?:procurement|purchase|sales|delivery|shipping|payment|account|budget|project|product|customer|invoice|contract|refund|replacement)\s+(?:orders?|requests?|plans?|reports?|details|issues?|status|invoices?|agreements?|forms?|payments?)\b/iu)?.[0]);
  }
  function productOf(text) {
    const patterns=[
      /\b(?:issue|problem|complaint|complain(?:ing)?|fault|disappointed|unhappy|dissatisfied)\s+(?:with|about|regarding)\s+([^.!?,;\n]{2,80})/iu,
      /\b(?:my|the|your|our)\s+([\p{L}\p{M}\d][\p{L}\p{M}\d '’/-]{1,55}?)\s+(?:is|was|arrived|came|stopped|keeps|doesn['’]t|does not|has been)\b/iu,
      /\b(?:received|bought|ordered|purchased)\s+([^.!?,;\n]{2,65})/iu
    ];
    for(const pattern of patterns){
      const phrase=cleanPhrase(text.match(pattern)?.[1]);
      if(phrase&&!/^(?:order|item|product|package|delivery|experience|it|this)$/i.test(phrase))return phrase;
    }
    return "";
  }
  function currentMessage(message) {
    const latest=String(message.bodyContext||message.text||message.summary||"")
      .replace(/\r\n?/g,"\n").replace(/[\u00a0\u202f]/g," ")
      .split(/(?:^\s*On [^\n]{1,300} wrote:\s*$|^\s*-{2,}\s*(?:Original Message|Forwarded message)\b|^\s*>)/im)[0].trim();
    // A recognized closing at the end of the current message is stronger than
    // the account's display name (including when someone emails themselves to test).
    const closing=latest.match(/(?:^|\n|[.!?…\p{Extended_Pictographic}]\s+)\s*(?:best(?: regards| wishes)?|kind regards|warm regards|regards|cheers|yours(?: sincerely| faithfully)?|sincerely|many thanks|thanks|take care)(?:[ \t]*[,!]\s*|\s+)([\p{L}\p{M}][\p{L}\p{M}.'’ -]{0,68})\s*$/iu);
    let signature="";
    if(closing){
      const parts=closing[1].trim().split(/\s+/);
      if(parts.length<=4&&parts.every(part=>/^[\p{Lu}\p{Lt}][\p{L}\p{M}.'’-]*$/u.test(part))&&
        !/^(?:Team|Support|Customer|Sales|Accounts|Finance|Human|Operations|The)\b/i.test(parts[0]))signature=parts[0].replace(/\.$/,"");
    }
    const body=signature?latest.slice(0,closing.index+(/^[.!?…\p{Extended_Pictographic}]/u.exec(closing[0])?.[0].length||0)).trim():latest;
    return {body,signature};
  }

  function questionsAndRequests(text) {
    // Capture both question-mark sentences and common requests without a '?'.
    // Keep the sender's wording as an editing prompt rather than inventing an answer.
    const clauses=text.replace(/\b(?:Mr|Mrs|Ms|Dr|Prof)\./gi,m=>m.slice(0,-1))
      .split(/(?<=[!?…]|\.(?!\.))\s+|\n+|;\s*|,\s*(?=(?:and )?(?:please|can you|could you|would you|let me know)\b)|\s+(?=and\s+(?:when|where|what|how|why|which|who|can you|could you|would you|please)\b)/i);
    const pending=[];
    for(const raw of clauses){
      const line=raw.trim().replace(/^\s*[-•]\s*/,"");
      const found=/(?:^|\b)(?:(?:please|kindly)\s+(?:let|send|share|confirm|check|review|approve|provide|submit|advise|tell|book|attach|include|explain)|(?:can|could|would|will) (?:you|we|i)\b|(?:let (?:me|us) know|tell me|i(?:'d|’d| would) like to know)\b|(?:when|where|what|how|why|which|who)\s+(?:can|could|will|would|should|is|are|do|does|did|have|has|time|much|many)\b)/i.exec(line);
      if(!found&&!line.includes("?"))continue;
      const ask=line.slice(found?.index??0).trim().replace(/\s+/g," ");
      if(!ask||/^let (?:me|us) know[.?!… ]*$/i.test(ask)&&pending.length)continue;
      if(!pending.includes(ask))pending.push(ask);
    }
    return pending;
  }

  const answerMarker = value => "⟦Add your answer: "+value.replace(/[⟦⟧]/g,"").slice(0,200)+"⟧";
  const hasUnanswered = value => String(value).includes("⟦Add your answer:");

  function makeDraft(message,{optional=false}={}) {
    const recipient=replyRecipient(message);
    if(!recipient)return null;
    const {body:current,signature}=currentMessage(message);
    if(!current)return null;
    const name=signature||headerName(message.from);
    const asks=questionsAndRequests(current);
    const casual=/^\s*(?:yo|hey|hiya|what['’]s up)\b/i.test(current);
    const socialEvent=/\b(hangout|get-together|catch-up|game night|dinner|lunch|party|coffee|brunch)\b/i.exec(current)?.[0].toLowerCase();
    const socialClue=/\b(?:great|fun|lit|awesome|lovely|again|thanks for|had a blast)\b/i.test(current);
    const topic=topicOf(current);
    const greeting=(casual?"Hey":"Hi")+(name?" "+name:"")+",";
    const build=(reason, paragraphs, covers=()=>false)=>{
      const unanswered=asks.filter(ask=>!covers(ask));
      return {recipient,name,reason,body:[greeting,...paragraphs,...unanswered.map(answerMarker),"Best,"].filter(Boolean).join("\n\n")};
    };
    const complaint=/\b(?:complain(?:ing)?|complaint (?:about|with)|(?:have|file|raise|make) (?:a |my |an )?complaint|disappointed|unhappy|dissatisfied|defective|faulty|broken|damaged|wrong (?:item|product|order)|not working|stopped working|does(?:n['’]t| not) work|poor quality|missing (?:item|product|parts?))\b/i.test(current);
    if(complaint){
      const product=productOf(current);
      const apology=product?"I’m sorry about the issue with your "+product+".":"I’m sorry about the experience you’ve described.";
      const hasOrder=/\b(?:order|receipt|reference)\s*(?:number|no\.?|#|:)\s*(?:is\s+)?[:#]?\s*[a-z0-9-]*\d[a-z0-9-]*\b/i.test(current);
      const damaged=/\b(?:defective|faulty|broken|damaged|wrong (?:item|product|order)|not working|stopped working)\b/i.test(current);
      const remedy=damaged||/\b(?:refund|replace(?:ment)?)\b/i.test(current);
      const next=hasOrder?(remedy?"I’ll check the available replacement or refund options and get back to you.":"I’ll review the details and check what we can do to resolve this."):
        "Could you share your order number so I can "+(remedy?"check the available replacement or refund options?":"review the details and see what we can do to resolve this?");
      return build("Customer complaint",[apology+" "+next],ask=>/^(?:can|could|would) you (?:issue|offer|arrange|send|give|provide|process) (?:me )?(?:a |my |the )?(?:refund|replacement)[?.! ]*$/i.test(ask)&&remedy);
    }
    if(socialEvent&&socialClue){
      const meetAgain=ask=>/^(?:when|what (?:time|day))\s+(?:can|could|should|will) we (?:do (?:this|it) again|(?:meet|hang out|get together|catch up)(?: again)?)[?.!… ]*(?:(?:let me know)[?.!… ]*)?$/i.test(ask);
      const paragraphs=["The "+socialEvent+" was fun!"];
      if(/\b(?:out of|from) (?:their|his|her) shells?\b/i.test(current))paragraphs[0]+=" Glad everyone got to open up a bit.";
      else if(/\bthanks for (?:coming|joining|hosting|inviting|organizing|organising)\b/i.test(current))paragraphs[0]+=" Thanks for making it such a good time.";
      if(asks.some(meetAgain)){
        paragraphs.push("Let’s do it again. What days work for you?"+(/\b(?:i promise|i(?:'ll|’ll| will) be)\b[^\n]{0,90}\b(?:gentle|behave|behaving|good this time)\b/i.test(current)?" And I’ll hold you to that promise 😄":""));
      }
      return build(asks.length?"Question or request detected":null,paragraphs,meetAgain);
    }
    if(!asks.length&&!optional)return null;
    if(/\b(?:price|pricing|quotation|quote|cost)\b/i.test(current))
      return build(asks.length?"Pricing inquiry":null,[topic?"Thanks for asking about "+topic+".":"Thanks for asking about pricing."]);
    if(/\b(?:availability|time slot|schedule (?:a|the|our)|arrange (?:a|the) meeting)\b/i.test(current))
      return build(asks.length?"Scheduling inquiry":null,["Thanks for reaching out"+(topic?" about "+topic:" about scheduling")+"."]);
    const review=/\b(?:review|check|approve|assess|look (?:at|over))\b/i.test(current);
    const procurement=review&&current.match(/\b(?:purchase|procurement) orders?\b/i)?.[0].toLowerCase();
    if(procurement){
      const subject=" the "+procurement+(/\boffice laptops?\b/i.test(current)?" for the office laptops":"");
      return build(asks.length?"Review requested":null,["Thanks for reaching out about"+subject+". I’ll review it and get back to you with an update."],
        ask=>/^(?:please\s+|(?:can|could|would) you\s+)review (?:it|(?:the |this )?(?:purchase|procurement) order(?: for (?:the )?office laptops?)?)[?.! ]*$/i.test(ask));
    }
    if(asks.length)return build(review?"Review requested":"Question or request detected",topic?["Thanks for reaching out about the "+topic+"."]:[]);
    const shared=cleanPhrase(current.match(/\b(?:sharing|sending|forwarding|i(?:’m|'m| am) (?:sending|sharing)|here(?:’s|'s| is)) (?:you )?([^.!?,;\n]{2,70})/iu)?.[1]);
    return build(null,shared?["Thanks for sharing the "+shared+"."]:[answerMarker("The sender’s main point needs a reply.")]);
  }

  function classify(message) {
    const draft=makeDraft(message);
    return draft?.reason?draft:null;
  }
  function replyRecipient(message) {
    const recipient=address(message.from);
    if(!recipient||/(?:^|[._-])(?:no[._-]?reply|do[._-]?not[._-]?reply|mailer[._-]?daemon)(?:[._-]|@)/i.test(recipient))return "";
    if(/\b(?:verification code|password reset|newsletter|automatic reply|out of office|unsubscribe)\b/i.test(message.title||""))return "";
    return recipient;
  }
  function requestsAction(body) {
    return /(?:^|[.!?\n]\s*|[,;]\s*)\s*(?:please\s+(?:confirm|send|submit|complete|review|share|upload|return|provide|check|let (?:me|us) know)|(?:can|could|would) you\s+(?:confirm|send|submit|complete|review|share|upload|return|provide|check|let (?:me|us) know)|let (?:me|us) know (?:once|when|if))/i.test(body);
  }
  function replyPlan(message, recipient) {
    const title=message.title||"";
    const subject=/^re:/i.test(title)?title:"Re: "+title;
    if (!recipient || !message.messageId || !message.replyProof || !title || subject.length>160) return null;
    return {provider:"google",to:recipient,subject,replyTo:message.messageId,replyProof:message.replyProof};
  }
  function recipientLabel(value) {
    return headerName(value)||address(value)||"the sender";
  }
  function decorate(item, message) {
    if(typeof bookingHandoff==="undefined")return replyActions(item,message);
    const actions=document.createElement("div");
    const redraw=()=>{
      actions.replaceChildren();
      if(bookingHandoff.handled(message)){
        const state=document.createElement("p");
        state.className="replySuggestion";state.setAttribute("role","status");
        state.textContent="Booking handled · Saved to Google Calendar";
        actions.append(state);
        if(message.replyState)replyActions(actions,message);
        return;
      }
      bookingHandoff.decorate(actions,message);
      replyActions(actions,message);
    };
    item.append(actions);
    if(!bookingHandoff.handled(message))bookingHandoff.onHandled(message,redraw);
    redraw();
  }
  function replyActions(item, message) {
    const draft=makeDraft(message,{optional:true});
    const suggested=draft?.reason;
    const excerpt=currentMessage(message).body.slice(0,1200);
    const plan=replyPlan(message,draft?.recipient);
    if(!plan&&!message.replyState)return;
    const label=document.createElement("p");
    label.className="replySuggestion";
    label.textContent=message.replyState==="awaiting"?"Awaiting reply from "+recipientLabel(message.replyRecipient||message.from):
      message.replyState==="sent"?"Reply sent":suggested?"May need a reply · "+suggested:"Optional reply";
    const button=document.createElement("button");
    button.type="button";
    button.textContent=message.replyState?"Reply reviewed and sent":suggested?"Review suggested reply":"Draft a reply";
    button.disabled=!!message.replyState;
    if(!message.replyState)button.onclick=()=>{
      button.textContent="Continue reviewing reply";
      plan.onSent=result=>{
        message.replyState=result.followUpScheduled?"awaiting":"sent";
        message.replyRecipient=message.from;
        button.textContent="Reply reviewed and sent";button.disabled=true;
        label.textContent=result.followUpScheduled?"Awaiting reply from "+recipientLabel(message.from):"Reply sent";
      };
      openDraft("email",draft.body,{...plan,geminiExcerpt:excerpt,geminiGreeting:draft.name});
    };
    item.append(label,button);
  }
  function awaitingPanel(messages) {
    if(!messages?.length)return null;
    const section=document.createElement("section"),heading=document.createElement("h3");
    section.className="mailFollowUps";heading.textContent="Awaiting replies";section.append(heading);
    for(const message of messages){
      const row=resultsWorkspace.row("Awaiting reply from "+recipientLabel(message.to),message.title,"Gmail");
      section.append(row);
    }
    return section;
  }
  function duePanel(followUps) {
    const section=document.createElement("section");
    section.className="mailFollowUps";
    const heading=document.createElement("h3");
    heading.textContent="Follow-ups due";
    section.append(heading);
    for(const message of followUps){
      const recipient=address(message.to),plan=replyPlan(message,recipient);
      if(!plan)continue;
      const row=resultsWorkspace.row(message.title,recipient,"Gmail");
      const button=document.createElement("button");
      button.type="button";
      const state=document.createElement("p");
      state.textContent="Awaiting reply from "+recipientLabel(message.to);
      button.textContent="Review follow-up";
      plan.onSent=result=>{
        button.textContent="Reply reviewed and sent";button.disabled=true;
        state.textContent=result.followUpScheduled?"Awaiting reply from "+recipientLabel(message.to):"Follow-up sent";
      };
      button.onclick=()=>openDraft("email","Hi"+(headerName(message.to)?" "+headerName(message.to):"")+",\n\nI’m following up on my previous email. Were you able to complete the steps we discussed? Please let me know if you have any questions or need more time.\n\nBest,",plan);
      row.append(state);
      row.append(button);section.append(row);
    }
    return section.childElementCount>1?section:null;
  }
  function geminiReview(items, container) {
    const panel=document.createElement("section");
    panel.className="mailFollowUps";
    const button=document.createElement("button"),notice=document.createElement("p");
    button.type="button";button.textContent="Analyze emails with Gemini";
    notice.setAttribute("role","status");
    panel.append(button,notice);
    container.append(panel);
    const mailboxOwner=activeId;
    const eligible=items.filter(item=>item.text||item.summary);
    let offset=0;
    const current=()=>panel.isConnected&&mailboxOwner===activeId;
    async function request(action,extra={}){
      const response=await fetch(base+"/functions/v1/gmail-gemini-review",{
        method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000),
        headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},
        body:JSON.stringify({action,...extra})
      });
      if(response.status===429)throw Error("You’ve reached the daily limit for Gemini inbox reviews.");
      if(!response.ok)throw Error("Gemini review is currently unavailable.");
      return response.json();
    }
    if(!eligible.length){panel.remove();return;}
    button.onclick=async()=>{
      if(!current())return;
      button.disabled=true;
      try{
        const readiness=await request("status");
        if(!current())return;
        if(!readiness.available){
          notice.textContent="Gemini inbox review is awaiting paid-model configuration. You can still use reply suggestions.";
          return;
        }
        const batch=eligible.slice(offset,offset+10);
        if(!batch.length)return;
        if(!window.confirm("Share the subjects and message excerpts of "+batch.length+" emails in this preview with Google Gemini for classification? EazN removes common identifiers and links before analysis. Replies still require your approval."))return;
        if(!current())return;
        notice.textContent="Reviewing "+batch.length+" emails…";
        const data=await request("classify",{consent:true,messages:batch.map(item=>({
          subject:(item.title||"").slice(0,200),excerpt:(item.text||item.summary||"").slice(0,1200)
        }))});
        if(!current())return;
        const labels={reply:"Needs a reply",action:"Needs action",informational:"Informational",review:"Needs review"};
        for(const entry of data.results||[]){
          const item=batch[entry.index];
          if(!item||!labels[entry.category])continue;
          const row=resultsWorkspace.row(item.title||"(No subject)",entry.reason,labels[entry.category]);
          const bookings=typeof bookingHandoff!=="undefined"?bookingHandoff:null;
          const plan=entry.category==="reply"&&entry.draft&&replyPlan(item,address(item.from));
          if(plan){
            const review=document.createElement("button");
            review.type="button";
            const state=document.createElement("p");
            const showState=()=>{
              review.textContent="Reply reviewed and sent";review.disabled=true;
              state.textContent=item.replyState==="awaiting"?"Awaiting reply from "+recipientLabel(item.replyRecipient||item.from):"Reply sent";
            };
            const showBooked=()=>{
              state.textContent="Booking handled · Saved to Google Calendar";
              review.hidden=true;review.disabled=true;review.onclick=null;
            };
            if(bookings?.handled(item)&&!item.replyState)showBooked();
            else if(item.replyState)showState();
            else{
              bookings?.onHandled(item,()=>{if(!item.replyState)showBooked()});
              review.textContent="Review Gemini draft";
              review.onclick=()=>{
                review.textContent="Continue reviewing reply";
                plan.onSent=result=>{
                  item.replyState=result.followUpScheduled?"awaiting":"sent";
                  item.replyRecipient=item.from;showState();
                };
                openDraft("email",entry.draft,plan);
              };
            }
            row.append(state,review);
          }
          panel.append(row);
        }
        offset+=batch.length;
        notice.textContent="Reviewed "+offset+" of "+eligible.length+" emails in this preview.";
        button.hidden=offset>=eligible.length;
        if(!button.hidden)button.textContent="Analyze next emails";
      }catch(error){if(current())notice.textContent=error.message;}
      finally{if(current())button.disabled=false;}
    };
  }
  return {classify,hasUnanswered,requestsAction,decorate,duePanel,awaitingPanel,geminiReview};

})();
