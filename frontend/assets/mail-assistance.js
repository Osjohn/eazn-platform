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
      .split(/\s+(?:and|but|because|unless|if|which|that|is|are|was|were|has|have|needs?|requires?|you|I|we|yesterday|today|tomorrow|for (?:your |a )?(?:review|approval|checking)|by|before|please)\b/i)[0]
      .replace(/[,:;.!?]+$/,"").trim();
    if(/^(?:once|when|whenever|whether|what|which|who|where|why|how|that|if|after|before|while|until)\b/i.test(phrase)||phrase.length>75||phrase.split(/\s+/).length>8||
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
      .split(/(?<=[!?…]|\.(?!\.))\s+|\n+|;\s*|,\s*(?=(?:and )?(?:please|can you|could you|would you|let me know)\b)|\s+(?=and\s+(?:when|where|what|how|why|which|who|can you|could you|would you|please|confirm(?!\s+(?:once|after)\b)|(?:send|share|review|check|update|prepare|forward|submit|attach|provide)(?=\s+(?:the|a|an|your|our|my|this|these|those)))\b)/i);
    const pending=[];
    for(const raw of clauses){
      const line=raw.trim().replace(/^\s*[-•]\s*/,"").replace(/^and\s+(?=(?:confirm|let me know|please|can you|could you|would you)\b)/i,"").replace(/^and\s+(?=(?:send|share|review|check|update|prepare|forward|submit|attach|provide)\b)/i,"Please ");
      const found=/^confirm\s+|(?:^|\b)(?:(?:please|kindly)\s+(?:let|send|share|confirm|check|review|approve|provide|submit|advise|tell|book|attach|include|explain|upload|sign|return|complete|pay|reschedule|reply|respond|update|forward|prepare|collect|gather|acknowledge|cancel|move|arrange|clarify|investigate|correct)|(?:can|could|would|will) (?:you|we|i)\b|(?:let (?:me|us) know|tell me|i(?:'d|’d| would) like to know)\b|(?:when|where|what|how|why|which|who)\s+(?:can|could|will|would|should|is|are|do|does|did|have|has|time|much|many)\b)/i.exec(line);
      if(!found&&!line.includes("?"))continue;
      const ask=line.slice(found?.index??0).trim().replace(/\s+/g," ")
        .replace(/^would you mind\s+(sending|sharing|reviewing|checking|updating|preparing|forwarding|submitting|attaching|providing)\b/i,(_,v)=>"Could you "+({sending:"send",sharing:"share",reviewing:"review",checking:"check",updating:"update",preparing:"prepare",forwarding:"forward",submitting:"submit",attaching:"attach",providing:"provide"}[v.toLowerCase()]));
      if(!ask||/^let (?:me|us) know[.?!… ]*$/i.test(ask)&&pending.length)continue;
      if(!pending.includes(ask))pending.push(ask);
    }
    return pending;
  }

  const hasUnanswered = value => String(value).includes("⟦Add your answer:");

  function socialCheckIn(ask) {
    const line=ask.trim()
      .replace(/^(?:hi|hey|hello|yo)(?:\s+[\p{L}\p{M}'’-]+){0,2}[,!]\s*/iu,"")
      .replace(/[?.!…\s]+$/,"");
    if(/^(?:how (?:was|is) your (?:weekend|week|day)(?: (?:going|so far))?|how did your (?:weekend|week|day) go|did you have a (?:good|nice|great|relaxing) (?:weekend|week|day)|(?:what did you (?:do|get up to)|what were you up to) (?:this|over the|over your) (?:weekend|week))$/i.test(line))return "period";
    if(/^(?:how (?:are you(?: doing)?|have you been|are things(?: with you)?|is it going|are you getting on)|what['’]s new with you)$/i.test(line))return "general";
    return null;
  }
  // Offer a direct next step only for clear, routine requests. This never executes it.
  function routineReply(ask, current) {
    const match=/^(?:(?:please|kindly)\s+|(?:can|could|would) you\s+(?:(?:please|kindly)\s+)?)(review|check|send|share|forward|attach|upload|submit|update|complete|prepare|gather|collect)\s+([^.!?;\n]{2,110})/iu.exec(ask);
    if(!match||/\b(?:if|unless|subject to|only after|only once|provided that|before|by|deadline)\b/i.test(ask)||
       /\b(?:pending|subject to|wait for|if|unless)\b.{0,55}\b(?:approval|permission|authoriz|legal|consent|cleared)\w*\b/i.test(current))return "";
    const [verb,raw]=match.slice(1);
    if(/\b(?:password|passcode|otp|secret|credential|sensitive|confidential|privileged|salary|payroll|passport|personal|medical|customer data|bank|refund|payment|payment method|transfer|wire|sign off|approve|sign the|pricing|price|quote|cost|deadline)\b/i.test(raw))return "";
    const lower=verb.toLowerCase();
    const item=cleanPhrase(raw.replace(/\s+once\b.*$/i,""));
    if(!item||/\b(?:invoice|receipt)\b/i.test(item))return "";
    if(!/\b(?:documents?|files?|reports?|decks?|presentations?|slides?|briefs?|meeting notes?|agendas?|summaries|summary|checklists?|spreadsheets?|drafts?|forms?|templates?|plans?|proposals?|contracts?|agreements?|records?|requests?|orders?)\b/i.test(item))return "";
    const ref="the "+item;
    if(lower==="review"||lower==="check")return "I’ll review "+ref+" and follow up with my feedback.";
    if(/\b(?:contracts?|agreements?|records?|customer|client list|personnel|tax|legal|budget)\b/i.test(item))return "";
    const tail=/\b(?:confirm|let (?:me|us) know|notify me)\b.{0,35}\b(?:when|once|after)\b/i.test(ask)
      ?" and let you know once it’s done.":".";
    if(["send","share","forward","attach"].includes(lower))return "I’ll share "+ref+" with you"+tail;
    return "I’ll "+lower+" "+ref+tail;
  }
  function replyNextSteps(asks,current=""){
    const steps=new Set();
    const uploadingInvoice=asks.some(ask=>/\b(?:upload|submit)\b.{0,100}\binvoice\b/i.test(ask));
    const confirmUpload=asks.some(ask=>/\b(?:confirm|let (?:me|us) know)\b.{0,55}\b(?:once|after|when)\b.{0,40}\bupload(?:ed| is complete)?\b/i.test(ask));
    for(const ask of asks){
      let matched=false;
      const add=(pattern,step)=>{if(pattern.test(ask)){steps.add(step);matched=true;}};
      // Never treat the sender's proposed meeting time or requested completion as a confirmed fact.
      if(/\b(?:reschedule|move|push back|bring forward|change the (?:time|date))\b/i.test(ask)&&/\b(?:meeting|call|appointment|session|interview)\b/i.test(ask)){
        const proposed=ask.match(/\b(?:to|on)\s+((?:next\s+)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|today)(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)?)(?=[\s.,!?;]|$)/i)?.[1];
        steps.add(proposed?"I’ll check whether "+proposed+" works for rescheduling and confirm before we change the meeting.":"I’ll check my calendar and confirm a suitable new time before we reschedule.");
        continue;
      }
      if(/\bcancel\b/i.test(ask)&&/\b(?:meeting|call|appointment|session|interview)\b/i.test(ask)){
        steps.add("Thanks for the heads-up. I’ll check the meeting details and confirm the cancellation before making any changes.");
        continue;
      }
      if(/\b(?:confirm|acknowledge)\s+(?:that you (?:have )?received (?:this |the )?(?:email|message)|receipt of (?:this |the )?(?:email|message)|receipt[.!? ]*$)/i.test(ask)){
        steps.add("Thanks for your message. I’ve received it.");
        continue;
      }
      if(/\b(?:confirm|check|verify|advise|let (?:me|us) know)\b/i.test(ask)&&/\b(?:whether|if)\b.{0,80}\b(?:complete|completed|finished|ready|done|received|submitted)\b/i.test(ask)){
        steps.add("I’ll verify the current status before confirming whether everything is ready.");
        matched=true;
      }
      const timed=ask.match(/^(?:(?:please|kindly)\s+|(?:can|could|would) you\s+(?:please\s+)?)(send|share|forward|review|check|update|prepare|submit|provide|complete)\s+([^!?;,\n]{1,90}?)\s+((?:by|before)\s+(?:(?:next\s+)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|tomorrow|today|end of day)(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?)(?=[.!?,;\s]|$)/i);
      if(timed&&!/\b(?:if|unless|approval|permission|authoriz|confidential|sensitive|password|passcode|secret|bank|salary|payroll|legal|refund|payment|invoice|medical|customer data)\b/i.test(ask)){
        const item=cleanPhrase(timed[2]);
        if(item&&/\b(?:documents?|files?|reports?|decks?|presentations?|slides?|briefs?|meeting notes?|agendas?|summaries|summary|checklists?|spreadsheets?|drafts?|forms?|templates?|plans?|proposals?)\b/i.test(item)){
          const verb=/^(?:send|share|forward|provide)$/i.test(timed[1])?"share":timed[1].toLowerCase();
          steps.add("I’ll check whether I can "+verb+" the "+item+" "+timed[3]+" and confirm the timing.");
          continue;
        }
      }
      if(/\b(?:deadline|due date|by (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|today|end of day)|before (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|today))\b/i.test(ask)){
        steps.add("I’ll check whether the requested deadline is achievable and confirm the timing.");
      }
      if(/\b(?:password|passcode|otp|verification code|secret key|api key|login credentials)\b/i.test(ask)){
        steps.add("I’ll look into the access issue, but I can’t share passwords or verification codes by email.");
        continue;
      }

      if(uploadingInvoice&&/^\s*(?:please\s+|and\s+)?(?:confirm|let (?:me|us) know)\b.{0,30}\b(?:once|after|when)\b.{0,32}\buploaded[.?! ]*$/i.test(ask))continue;
      if(uploadingInvoice&&/\b(?:upload|submit)\b.{0,100}\binvoice\b/i.test(ask)){
        const name=ask.match(/\b(?:signed )?invoice\s+for\s+((?:the\s+)?[\p{L}\p{M}\d][\p{L}\p{M}\d'’ -]{0,65}?)(?=\s+(?:and\b|once\b|when\b|by\b|before\b|to\b)|[.?!,;]|$)/iu)?.[1]?.trim();
        const doc=/\bsigned invoice\b/i.test(ask)?"the signed invoice":"the invoice";
        const direct=/^(?:please|kindly)\s+upload\b|^(?:can|could|would) you\s+(?:please\s+)?upload\b/i.test(ask)
          &&!/\b(?:if|unless|only when|subject to|before|by)\b/i.test(ask);
        const item=doc+(name?" for "+name:"");
        steps.add(direct
          ?"Thanks for reaching out about the invoice upload. I’ll upload "+item+" shortly"+(confirmUpload?" and let you know once it’s done.":".")
          :"I’ll check whether "+item+" is ready to upload."+(confirmUpload?" I’ll confirm once it’s uploaded.":""));
        matched=true;
      }
      if(!matched&&/\b(?:signed invoice|invoice|receipt)\b/i.test(ask)){
        const doc=/\bsigned invoice\b/i.test(ask)?"signed invoice":/\binvoice\b/i.test(ask)?"invoice":"receipt";
        const action=/\b(?:send|share|forward|attach|provide)\b/i.test(ask)?" and confirm when I can send it":" and get back to you";
        steps.add("I’ll check whether the "+doc+" is ready"+action+".");
        matched=true;
      }
      if(!matched&&/\b(?:send|share|forward|attach|upload|submit)\b/i.test(ask)&&/\b(?:confidential|sensitive|privileged)\b/i.test(ask)){
        steps.add("I’ll check what I’m able to share before getting back to you.");
        continue;
      }
      if(!matched){
        const step=routineReply(ask,current);
        if(step){steps.add(step);matched=true;}
      }
      if(!matched)add(/\b(?:contract|agreement)\b/i,"I’ll review the agreement and follow up with any questions or changes.");
      if(!matched)add(/\b(?:attach|upload|signed copy|document|file|paperwork)\b/i,"I’ll check the document and follow up with the correct version.");
      add(/\b(?:lead time|turnaround|how long.{0,25}processing)\b/i,"I’ll check the expected turnaround and confirm it once I have the details.");
      add(/\b(?:delivery|shipping) (?:address|location)\b/i,"I’ll verify the delivery address before confirming it.");
      add(/\b(?:delivery|shipping|estimated arrival) (?:date|time|timing|window)|\bwhen\b.{0,35}\b(?:arrive|ship|deliver)/i,"I’ll check the delivery timing and let you know what I can confirm.");
      add(/\b(?:set[ -]?up|installation|configuration)\b.{0,28}\b(?:includ|cover|cost)|\b(?:includ|cover)\w*\b.{0,28}\b(?:set[ -]?up|installation|configuration)\b/i,"I’ll also confirm whether setup is included.");
      add(/\b(?:price|pricing|quote|quotation|fees?|cost)\b/i,"I’ll check the pricing and get back to you with the confirmed figures.");
      add(/\b(?:availability|(?:free|available) times?|time slots?|when are you (?:free|available)|what days? work|what time|can we meet|schedule (?:a|the|our) meeting)\b/i,"I’ll check my calendar and send you a couple of options.");
      add(/\b(?:order status|tracking number|shipment status|where is.{0,18}(?:order|package))\b/i,"I’ll check the order status and share an update once I have it.");
      add(/\b(?:returns?|refunds?)\b/i,"I’ll check whether a return or refund is available and let you know the next step.");
      add(/\breplacements?\b/i,"I’ll check the available replacement options.");
      add(/\b(?:permission|access|log ?in|sign ?in|account)\b/i,"I’ll look into the access issue and let you know what I find.");
      add(/\b(?:approve|sign off|sign-off)\b/i,"I’ll review the details before making a decision and get back to you.");
      add(/\b(?:payment|balance|billing)\b/i,"I’ll check the payment details before confirming anything.");
      if(!matched){
        const subject=topicOf(ask);
        steps.add(subject&&!/\b(?:if|unless|approval|permission|authoriz)\b/i.test(ask)&&!/\b(?:password|secret|credential|bank|personal|confidential|sensitive|salary|medical|approval|permission)\b/i.test(subject)
          ?"I’ll check the details of the "+subject+" and follow up with a clear answer."
          :"I’ll look into what you’ve asked and get back to you when I can give you a clear answer.");
      }
    }
    return Array.from(steps);
  }
  function makeDraft(message,{optional=false}={}) {
    const recipient=replyRecipient(message);
    if(!recipient)return null;
    const {body:current,signature}=currentMessage(message);
    if(!current)return null;
    const name=signature||headerName(message.from);
    const asks=questionsAndRequests(current).slice(0,12);
    const casual=/^\s*(?:yo|hey|hiya|what['’]s up)\b/i.test(current);
    const socialEvent=/\b(hangout|get-together|catch-up|game night|dinner|lunch|party|coffee|brunch)\b/i.exec(current)?.[0].toLowerCase();
    const socialClue=/\b(?:great|fun|lit|awesome|lovely|again|thanks for|had a blast)\b/i.test(current);
    const topic=topicOf(current);
    const greeting=(casual?"Hey":"Hi")+(name?" "+name:"")+",";
    const checkIns=asks.map(socialCheckIn).filter(Boolean);
    const build=(reason, paragraphs, covers=()=>false)=>{
      const unanswered=asks.filter(ask=>!covers(ask)&&!socialCheckIn(ask));
      const weekendStarter=reason==="Friendly check-in"&&asks.length>0&&asks.every(a=>socialCheckIn(a)==="period"&&/\bweekend\b/i.test(a));
      const social=weekendStarter?"My weekend was awesome. Thanks for checking in! How did yours go?":checkIns.length?
        (asks.length===checkIns.length?(checkIns.includes("period")?"Thanks for checking in! How did yours go?":"It’s good to hear from you! How have you been?"):"Thanks for checking in. It’s good to hear from you."):"";
      return {recipient,name,reason,weekendStarter,reviewDetails:unanswered.length>0,body:[greeting,social,...paragraphs,...replyNextSteps(unanswered,current),"Best,"].filter(Boolean).join("\n\n")};
    };
    if(asks.length && asks.length===checkIns.length)return build("Friendly check-in",[]);
    const sympathyForRecipient=/\b(?:sorry (?:to hear (?:about|of)|for) (?:your loss|the loss of your)|(?:my|our|sincere|deepest) condolences (?:to you|on your loss)|sorry to hear (?:that )?you lost your)\b/i.test(current);
    const bereavement=/\b(?:my|our)\s+(?:(?:dear|beloved)\s+)?(?:mother|mom|mum|father|dad|parent|grandmother|grandfather|grandparent|grandma|grandpa|wife|husband|partner|spouse|brother|sister|sibling|son|daughter|child|uncle|aunt|cousin|friend|colleague)\s+(?:has |just |recently )?(?:died|passed away)\b|\b(?:i|we)\s+(?:have |just |recently )?(?:lost|am grieving the loss of|are grieving the loss of)\s+(?:my|our)\s+(?:(?:dear|beloved)\s+)?(?:mother|mom|mum|father|dad|parent|grandmother|grandfather|grandparent|grandma|grandpa|wife|husband|partner|spouse|brother|sister|sibling|son|daughter|child|uncle|aunt|cousin)(?=\s*(?:[.!?,\n]|$)|\s+(?:on|this|last|yesterday|today|recently|ago|unexpectedly|suddenly)\b)|\b(?:i|we)[’']?m?\s*(?:wanted to let you know|sorry to share) (?:that )?[^.!?\n]{1,75}\s+passed away\b/i.test(current);
    if(sympathyForRecipient&&!bereavement)
      return build("Respond to condolences",["Thank you for your kind words. I really appreciate you thinking of me."]);
    if(bereavement)
      return build("Condolence reply",["I’m so sorry for your loss. Thank you for letting me know. I’m thinking of you and your family."]);
    const complaint=/\b(?:complain(?:ing)?|complaint (?:about|with)|(?:have|file|raise|make) (?:a |my |an )?complaint|disappointed|unhappy|dissatisfied|defective|faulty|broken|damaged|cracked|wrong (?:item|product|order)|not working|stopped working|does(?:n['’]t| not) work|poor quality|missing (?:item|product|parts?))\b/i.test(current);
    if(complaint){
      const product=productOf(current);
      const hasOrder=/\b(?:order|receipt|reference)\s*(?:number|no\.?|#|:)\s*(?:is\s+)?[:#]?\s*[a-z0-9-]*\d[a-z0-9-]*\b/i.test(current);
      const damaged=/\b(?:defective|faulty|broken|damaged|cracked|wrong (?:item|product|order)|not working|stopped working)\b/i.test(current);
      const apology=product&&/\barrived damaged\b/i.test(current)?"I’m sorry your "+product+" arrived damaged. That’s not the condition you should have received it in.":
        product?"I’m sorry about the issue with your "+product+".":"I’m sorry about the experience you’ve described.";
      const remedy=damaged||/\b(?:refund|replace(?:ment)?)\b/i.test(current);
      const next=hasOrder?(remedy?"I’ll check the available replacement or refund options and get back to you.":"I’ll review the details and check what we can do to resolve this."):
        "Could you share your order number so I can "+(remedy?"check the available replacement or refund options?":"review the details and see what we can do to resolve this?");
      const damagedPhoto=damaged&&/\b(?:photos?|pictures?|images?)\b/i.test(current);
      const photoProvided=/\b(?:i(?:['’]ve| have)|we(?:['’]ve| have))\s+(?:already\s+)?(?:attached|included|sent|uploaded)\b.{0,65}\b(?:photos?|pictures?|images?)\b|\b(?:photos?|pictures?|images?)\b.{0,30}\b(?:are attached|attached below|already sent)\b/i.test(current);
      const returnAsk=/\breturns?\b/i.test(current);
      const resolved=returnAsk?next.replace("replacement or refund","return and refund"):next;
      const extra=damagedPhoto?(photoProvided?" Thank you for sending the photos.":" Could you also send a photo of the damage?"):"";
      return build("Customer complaint",[apology+" "+resolved+extra],ask=>{
        const remaining=ask.replace(/\b(?:can|could|would|will) (?:you|i|we)\b/gi,"");
        if(/\b(?:address|delivery|date|cost|setup|time|when|where|how (?:much|long)|tracking|status)\b/i.test(remaining))return false;
        return (remedy&&/\b(?:returns?|refunds?|replacements?)\b/i.test(ask))||(damagedPhoto&&/\b(?:photos?|pictures?|images?)\b/i.test(ask));
      });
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
    if(!asks.length&&/\b(?:thank you|thanks)\b.{0,70}\b(?:your help|your support|your time|your assistance|helping|quick response|prompt response)\b/i.test(current))
      return build(null,["You’re very welcome. I’m glad I could help."]);
    if(/\b(?:sorry|apolog(?:ize|ise|y))\b.{0,65}\b(?:delay|late reply|late response|taking so long)\b/i.test(current))
      return build(asks.length?"Follow-up":null,["Thanks for getting back to me. I appreciate the update."]);
    if(/\b(?:congratulations|congrats|well done)\b/i.test(current)&&!asks.length)
      return build(null,["Thank you so much for your kind words. I really appreciate them."]);

    if(/\b(?:price|pricing|quotation|quote|cost)\b/i.test(current))
      return build(asks.length?"Pricing inquiry":null,["Thanks for asking about pricing."]);
    if(/\b(?:availability|time slot|schedule (?:a|the|our)|arrange (?:a|the) meeting)\b/i.test(current))
      return build(asks.length?"Scheduling inquiry":null,["Thanks for reaching out"+(topic?" about "+topic:" about scheduling")+"."]);
    const review=/\b(?:review|check|approve|assess|look (?:at|over))\b/i.test(current);
    const procurement=review&&current.match(/\b(?:purchase|procurement) orders?\b/i)?.[0].toLowerCase();
    if(procurement){
      const subject=" the "+procurement+(/\boffice laptops?\b/i.test(current)?" for the office laptops":"");
      return build(asks.length?"Review requested":null,["Thanks for reaching out about"+subject+". I’ll review it and get back to you with an update."],
        ask=>/^(?:please\s+|(?:can|could|would) you\s+)review (?:it|(?:the |this )?(?:purchase|procurement) order(?: for (?:the )?office laptops?)?)[?.! ]*$/i.test(ask));
    }
    if(asks.length)return build(review?"Review requested":"Question or request detected",topic&&!asks.some(ask=>routineReply(ask,current))&&!/\b(?:upload|submit)\b.{0,100}\binvoice\b|\b(?:confirm|acknowledge)\s+(?:receipt|that you (?:have )?received)\b|\b(?:by|before)\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|today)\b/i.test(current)?["Thanks for reaching out about the "+topic+"."]:[]);
    const shared=cleanPhrase(current.match(/\b(?:sharing|sending|forwarding|i(?:’m|'m| am) (?:sending|sharing)|here(?:’s|'s| is)) (?:you )?([^.!?,;\n]{2,70})/iu)?.[1]);
    return build(null,shared?["Thanks for sharing the "+shared+"."]:[casual?"Good to hear from you. Thanks for sending this over.":"Thanks for getting in touch. I appreciate the update."]);
  }

  function queueIntent(message) {
    if(!replyRecipient(message))return null;
    const body=currentMessage(message).body
      .split(/\n\s*(?:unsubscribe|manage (?:your )?(?:preferences|subscription)|view (?:this|in) (?:email|browser))\b/i)[0];
    if(!body||/\b(?:no (?:further )?action (?:is |is needed |is required )?(?:needed|required)|you (?:do not|don't) need to take (?:any )?action)\b/i.test(body))return null;
    const noReply=/\b(?:no (?:reply|response) (?:is )?(?:needed|required|necessary)|no need to (?:reply|respond)|(?:do not|don't) reply)\b/i.test(body);
    const clauses=body.split(/(?<=[.!?])\s+|\n+|;\s*/).map(raw=>raw.trim().replace(/^(?:[-•]\s*|(?:hi|hello|hey|dear)\s+[^,]{1,32},\s*|(?:action required|next step)\s*:\s*)/i,""));
    const verbs="accept|acknowledge|approve|arrange|attach|book|call|check|choose|complete|confirm|contact|fill|fix|forward|help|pay|pick|prepare|provide|reschedule|return|review|send|share|sign|submit|update|upload|verify";
    const action=new RegExp("^(?:(?:please|kindly)\\s+|(?:can|could|would|will)\\s+you\\s+(?:(?:please|kindly)\\s+)?|(?:would you mind)\\s+|you\\s+(?:need to|must|are required to)\\s+)("+verbs+")\\b\\s+[^?!.]","i");
    const reply=/^(?:(?:please|kindly)\s+(?:reply|respond|let (?:me|us) know|tell me)\b|(?:can|could|would|will)\s+you\s+(?:(?:please|kindly)\s+)?(?:reply|respond|let (?:me|us) know|tell me)\b|let (?:me|us) know\s+(?:whether|when|which|what|how|if\s+(?:you can|you are available|that works|this works))\b)/i;
    const directed=/^(?:(?:what|when|where|which|who|how(?: much| many| long)?)\s+(?:is|are|was|were|do|does|did|can|could|will|would|should|have|has)\s+(?:you|your|we|our|i|this|that|the\s+(?:(?:current|revised|final|latest|estimated)\s+)?(?:price|cost|fee|rate|quote|amount|total|deadline|due date|meeting|appointment|address|location|status|delivery|file|document|invoice|order))\b|(?:are|were|can|could|will|would|have|has|do|does|did)\s+(?:you|this|that)\s+(?:able|available|free|interested|ok|okay|have|want|need|received|prefer|work|suit|got|get|agree|accept|have time)\b)/i;
    const boilerplate=/\b(?:if you (?:have (?:any )?(?:questions|concerns)|need (?:any )?(?:help|assistance)|would like (?:more information|to learn more))|(?:questions|concerns)\?\s*$|(?:did you know|can you believe|are you ready|do you want to learn)|(?:enter to win|shop now|limited.time offer|view in browser|manage your subscription))\b/i;
    let answer=null;
    for(const line of clauses){
      if(!line||boilerplate.test(line))continue;
      const match=action.exec(line);
      const why=()=>({reason:"Sender asks: "+line.slice(0,215)});
      if(match&&!/\b(?:review (?:our|these) (?:latest|new) (?:offers|deals)|check out|confirm (?:your )?subscription)\b/i.test(line)){
        if(match[1].toLowerCase()!=="confirm"||!/\b(?:whether|if|when|which|what|how)\b/i.test(line))return {kind:"action",...why()};
        if(!noReply)answer??={kind:"reply",...why()};
      }
      if(!noReply&&(reply.test(line)||(/\?$/.test(line)&&directed.test(line))))answer??={kind:"reply",...why()};
    }
    return answer;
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
  function decorate(item, message, {reader=false}={}) {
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
      if(reader){replyActions(actions,message);bookingHandoff.decorate(actions,message,{showAll:true});}
      else {bookingHandoff.decorate(actions,message);replyActions(actions,message);}
    };
    item.append(actions);
    if(!bookingHandoff.handled(message))bookingHandoff.onHandled(message,redraw);
    redraw();
  }
  function replyActions(item, message) {
    const shared=message.builtInDraft;
    const draft=shared?.version===4&&shared.recipient===replyRecipient(message)&&typeof shared.body==="string"&&shared.body.length<=6000
      ? shared : makeDraft(message,{optional:true});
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
      openDraft("email",draft.body,{...plan,geminiExcerpt:excerpt,geminiGreeting:draft.name,weekendStarter:draft.weekendStarter,reviewDetails:draft.reviewDetails});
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
  function outlookDraft(message){
    const recipient=replyRecipient(message),title=String(message.title||"");
    const subject=/^re:/i.test(title)?title:"Re: "+title;
    if(!recipient||!title||subject.length>160)return null;
    const suggestion=makeDraft(message,{optional:true});
    return {provider:"office",to:recipient,subject,body:suggestion?.body||""};
  }
  return {classify,queueIntent,replyNextSteps,hasUnanswered,requestsAction,decorate,duePanel,awaitingPanel,geminiReview,outlookDraft};

})();
