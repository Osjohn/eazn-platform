"use strict";
const webLookup=(()=>{
  const office=/\b(?:governor|president|vice[- ]president|prime minister|premier|mayor|minister|chief executive|ceo|chair(?:man|woman|person)?)\b/i;
  const liveWords=/\b(?:currently|current|latest|newest|as of|today|tonight|right now|this (?:week|month|year)|live|up.to.date|recent(?:ly)?|still)\b/i;
  const publicTopic=/\b(?:elections?|elected|governments?|sworn in|terms? in office|news|headlines|weather|forecast|temperature|exchange rates?|fx rates?|stocks?|share price|interest rates?|inflation|gold price|bitcoin|crypto(?:currency)?|sports?|scores?|standings|fixtures?|matches?|football|basketball|champions league|premier league|laws?|regulations?|visa rules?|public holidays?|subscriptions?|pricing|(?:flight|train) schedule|software versions?|model releases?)\b/i;
  const privateContent=/(?:\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:password|passcode|secret key|api key|private key|account number|routing number|access token|bearer token|otp|credit card|debit card|bank details|confidential)\b|\b(?:\+?\d[ ().-]*){10,}\b|[\r\n]{2,})/i;
  const command=/^(?:search (?:the )?(?:web|internet|online|google)(?:\b|:)|(?:look up|check) (?:online|on (?:the )?(?:web|internet)|on google)\b)/i;
  function explicitlyRequested(raw){
    const q=String(raw||"").trim();
    return q.length<=240&&!privateContent.test(q)&&command.test(q);
  }
  function mayNeedCurrentSource(raw){
    const q=String(raw||"").trim();
    if(!q||q.length>600||privateContent.test(q))return false;
    if(command.test(q))return false;
    if(/^(?:draft|rewrite|write|summarize|summarise|translate|format|proofread|create|remember|save|forget|explain the concept of)\b/i.test(q))return false;
    if(/\b(?:my|our)\s+(?:upcoming|recent|latest|current|next)?\s*(?:messages?|emails?|inbox|calendar|meetings?|appointments?|account|order|flights?|tasks?|saved|favorite)\b/i.test(q))return false;
    if(/\b(?:as of|in|during|back in)\s+(?:the\s+)?(?:19|20)\d{2}\b/i.test(q)&&!liveWords.test(q.replace(/\bas of\s+(?:19|20)\d{2}\b/i,"")))return false;
    if(office.test(q)&&/\b(?:who\s+(?:is|are)|still|reelected|re-elected|second[- ]term|first[- ]term|\b(?:in|started|begun|resumed|sworn in for)\b.{0,25}\b(?:his|her|their|the|a)?\s*(?:first|second|third)\s+term)\b/i.test(q))return true;
    if(/\b(?:what|how much|price of|value of)\b.*\b(?:exchange rate|(?:dollars?|usd|gbp|euros?|eur) (?:in|to) (?:naira|ngn)|(?:naira|ngn) (?:in|to) (?:usd|dollars?|euros?|eur))\b/i.test(q))return true;
    if(/^(?:how much|what does|what is)\b.*\b(?:cost|costs?|price|subscription|monthly|pricing)\b/i.test(q))return true;
    return liveWords.test(q)&&(office.test(q)||publicTopic.test(q));
  }
  function query(raw){
    return String(raw||"").trim().replace(/^(?:search (?:the )?(?:web|internet|online|google)(?: for)?\s*:?|(?:look up|check) (?:online|on (?:the )?(?:web|internet)|on google)\s*:?)\s*/i,"").slice(0,240).trim();
  }
  function searchURL(raw){
    const original=String(raw||"").trim();if(!original||original.length>240||privateContent.test(original))return null;
    const q=query(original);if(!q)return null;
    const url=new URL("https://www.google.com/search");url.searchParams.set("q",q);return url.href;
  }
  return {explicitlyRequested,mayNeedCurrentSource,query,searchURL};
})();
