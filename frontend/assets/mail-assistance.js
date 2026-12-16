"use strict";
const mailAssistance = (() => {
  const address = value => {
    const email = (value?.match(/<([^<>]+)>\s*$/)?.[1] || value || "").trim();
    return /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email) ? email : "";
  };
  function classify(message) {
    const recipient = address(message.from);
    if (!recipient || /(?:^|[._-])(?:no[._-]?reply|do[._-]?not[._-]?reply|mailer[._-]?daemon)(?:[._-]|@)/i.test(recipient)) return null;
    const text = message.text || message.summary || "";
    const current = text.split(/(?:\bOn .{1,100} wrote:|\bOriginal Message\b|^>)/im)[0];
    const subject = message.title || "";
    if (/\b(?:verification code|password reset|order shipped|out of office|newsletter|automatic reply|unsubscribe)\b/i.test(subject)) return null;
    if (/\b(?:please (?:let me know|confirm|respond|reply|send|share|provide|advise)|(?:can|could|would) you\b|i(?:'d| would) like to know|let me know if|waiting for your (?:response|reply))\b/i.test(current) ||
        /\b(?:request for|question about|inquir[yi]es?)\b/i.test(subject) ||
        /\b(?:what|where|when|how|why|is there|do you|are you|have you)\b[^?]{0,160}\?/i.test(current)) {
      if (/\b(?:price|pricing|quotation|quote|cost)\b/i.test(subject+" "+current))
        return {recipient,reason:"Pricing inquiry",body:"Hi,\n\nThanks for asking about pricing. Could you share the scope and your target timeline so I can give you an accurate answer?\n\nBest,"};
      if (/\b(?:meeting|appointment|availability|schedule|time slot)\b/i.test(subject+" "+current))
        return {recipient,reason:"Scheduling inquiry",body:"Hi,\n\nThanks for reaching out about scheduling. Could you confirm your time zone and share a couple of times that suit you?\n\nBest,"};
      return {recipient,reason:"Question or request detected",body:"Hi,\n\nThanks for your message. I’ve received your question and will get back to you with an update.\n\nBest,"};
    }
    return null;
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
  function decorate(item, message) {
    const suggested=classify(message);
    const plan=suggested&&replyPlan(message,suggested.recipient);
    if(!plan)return;
    const label=document.createElement("p");
    label.className="replySuggestion";
    label.textContent="May need a reply · "+suggested.reason;
    const button=document.createElement("button");
    button.type="button";
    button.textContent="Review suggested reply";
    button.onclick=()=>openDraft("email",suggested.body,plan);
    item.append(label,button);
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
      button.textContent="Review follow-up";
      button.onclick=()=>openDraft("email","Hi,\n\nI’m following up on my previous email. Were you able to complete the steps we discussed? Please let me know if you have any questions or need more time.\n\nBest,",plan);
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
          const plan=entry.category==="reply"&&entry.draft&&replyPlan(item,address(item.from));
          if(plan){
            const review=document.createElement("button");
            review.type="button";review.textContent="Review Gemini draft";
            review.onclick=()=>openDraft("email",entry.draft,plan);
            row.append(review);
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
  return {classify,requestsAction,decorate,duePanel,geminiReview};

})();
