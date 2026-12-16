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
  return {classify,requestsAction,decorate,duePanel};
})();
