"use strict";
const webLookup=(()=>{
  const fixtureDay=/\b(?:today|tomorrow|yesterday|tonight|(?:next )?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|20\d{2}-\d{2}-\d{2})\b/i;
  const leagueName=/\b(?:english premier league|premier league|epl|uefa champions league|champions league|europa league|la liga|bundesliga|serie a|ligue 1|nba|wnba|nfl|world cup|afcon|f1|formula 1)\b/i;
  function fixtureFollowUp(raw,previous){
    const q=String(raw||"").trim().replace(/[?.!]$/,"").trim();
    if(!/^(?:(?:and|what about|how about)\s+)?(?:(?:the\s+)?(?:fixtures?|matches|games|schedule)\s+(?:for |on )?)?(?:today|tomorrow|yesterday|tonight|(?:next )?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|20\d{2}-\d{2}-\d{2})(?:\s+(?:in )?(?:WAT|Nigeria time|UK time))?$/i.test(q))return null;
    const when=q.match(fixtureDay)?.[0];const last=String(previous||"");
    const league=leagueName.exec(last)?.[0];
    if(league&&/\b(?:fixtures?|matches|games|schedule)\b/i.test(last)){
      const zone=/\b(?:WAT|Nigeria time)\b/i.test(q)?" in WAT":/\bUK time\b/i.test(q)?"":/\b(?:WAT|Nigeria time)\b/i.test(last)?" in WAT":"";
      return {query:league+" fixtures for "+when+zone};
    }
    return /\b(?:fixtures?|matches|games|schedule)\b/i.test(q)?{clarify:true}:null;
  }
  const office=/\b(?:governor|president|vice[- ]president|prime minister|premier|mayor|minister|chief executive|ceo|chair(?:man|woman|person)?)\b/i;
  const liveWords=/\b(?:currently|current|latest|newest|as of|today|tomorrow|tonight|right now|at (?:the moment|present|this time)|as things stand|now|this (?:week|month|year)|live|up.to.date|recent(?:ly)?|still)\b/i;
  const publicTopic=/\b(?:elections?|elected|governments?|sworn in|terms? in office|news|headlines|weather|forecast|temperature|rain|raining|exchange rates?|fx rates?|stocks?|stock markets?|equity markets?|share price|interest rates?|inflation|gold price|bitcoin|crypto(?:currency)?|sports?|scores?|standings|fixtures?|matches?|football|basketball|champions league|premier league|laws?|regulations?|visa rules?|public holidays?|subscriptions?|pricing|(?:flight|train) schedule|software versions?|model releases?)\b/i;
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
  function inlineQuery(raw, includeGeneral=false){
    const original=String(raw||"").trim();
    if(!original||original.length>240||!searchURL(original))return null;
    const text=query(original);
    // Do not send pasted context, identifiers, personal/workspace requests or multi-part messages.
    if(/[@:\r\n<>]|(?:https?:\/\/|www\.)|[?!.]\s+\S|\b(?:my|our|we|company|client|customer|invoice|supplier|staff|employee|workspace|eazn|gmail|outlook|slack|calendar|inbox|approvals?|work queue|meetings?|private|confidential|case number|reference number|tracking number|passport number|contact details|phone number|date of birth|home address|patient|medical record|payroll|social security|national identity)\b/i.test(text))return null;
    if(/\b(?:draft|rewrite|write|proofread|translate|summari[sz]e|remember|save|forget|send|forward|schedule a|book a|cancel a|buy|pay)\b/i.test(text))return null;
    if(explicitlyRequested(original))return text.length>=5?text:null;
    // Public schedule lookups also arrive as search phrases, not full sentences.
    if(/^(?:(?:the|show|list|give me|check)\s+)?(?:english premier league|premier league|epl|uefa champions league|champions league|europa league|la liga|bundesliga|serie a|ligue 1|nba|wnba|nfl|world cup|afcon|f1|formula 1)\s+(?:fixtures?|matches|games|schedule|scores?|results?|standings)\b/i.test(text)
       && liveWords.test(text))return text;

    if(leagueName.test(text)&&/\b(?:fixtures?|matches|games|schedule)\b/i.test(text)&&fixtureDay.test(text))return text;
    if(!mayNeedCurrentSource(text)){
      if(!includeGeneral) return null;
      // Only route fact-shaped questions, not personal or work instructions.
      if(/\b(?:i|me|mine|us|ours|yesterday's conversation|in this chat|previous answer|above|earlier)\b/i.test(text))return null;
      return /^(?:(?:can|could) you (?:tell me |check )?|please )?(?:who|what|which|when|where|why|how (?:many|much|long|does|do|is|are)|is|are|did|does|has|have|will|define|explain)\b/i.test(text)?text:null;
    }
    return /^(?:(?:can|could) you (?:tell me |check )?|please )?(?:what|who|which|when|where|how|is|are|did|does|has|have|will|any|latest|current|today|weather|forecast|scores?|news|stocks?|stock markets?)\b/i.test(text)?text:null;
  }
  function followUp(raw){
    const q=String(raw||"").trim().replace(/[?.!]+$/,"").toLowerCase().replace(/’/g,"'");
    if(/^(?:is that still current|is that still true|is that up to date|has that changed|check (?:that|it) again|recheck (?:that|it)|(?:can you )?(?:check|look up) (?:that|it) (?:again|now))$/.test(q))return "refresh";
    if(/^(?:what did you find (?:earlier|last time|before)|what was (?:the |your )?(?:web )?source(?: for that)?|where did you get that|show (?:me )?(?:the |your )?(?:previous|last|earlier) web (?:answer|reply|result)|when did you check that)$/.test(q))return "recall";
    return null;
  }
  return {explicitlyRequested,mayNeedCurrentSource,query,searchURL,inlineQuery,followUp,fixtureFollowUp};
})();
