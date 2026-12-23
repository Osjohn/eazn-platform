// Local extractive brief. No model, network, attachment or remote-link fetch.
// Preserve short source excerpts rather than inventing actions or deadlines.
const clip=(s,n)=>{
 s=String(s||'').trim().replace(/\s+/g,' ');
 if(s.length<=n)return s;
 const prefix=s.slice(0,n-1);const word=prefix.replace(/\s+\S*$/u,'');
 return (word.length>=n/2?word:prefix)+'…';
};
const greeting=/^(?:hi|hello|hey|dear|good (?:morning|afternoon|evening)|hola|bonjour)(?:\s+[\p{L} .'-]{1,45})?[,!]?$/iu;
const footer=/^(?:unsubscribe|manage (?:email )?preferences|view (?:this )?(?:email|message) in|privacy policy|all rights reserved|you (?:are receiving|received) this|this (?:email|message) (?:was|is) (?:sent|generated)|sent from my|confidentiality notice|copyright|©)/i;
const signoff=/^(?:best(?: regards)?|kind regards|regards|thanks|thank you|cheers|sincerely|cordially|saludos|cordialement)[,! .]*$/i;
const actionPattern=/(?:\b(?:please|kindly|could you|would you|can you|will you|we need you to|you need to|action required|required to|request that you|don't forget to|remember to|are you available|what time works|do you have|can we|could we)\b|^(?:confirm|review|approve|submit|reply|respond|send|complete|sign|register|pay|provide|update|schedule|check|attach|book|cancel|contact|let me know)\b)/i;
const day='(?:next\\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|tonight)';
const month='(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const time='(?:\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?m\\.?|p\\.?m\\.?)|\\d{1,2}:\\d{2}|noon|midnight|end of day|close of business|EOD|COB)';
const date='(?:'+day+'|'+month+'\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+'+month+'(?:\\s+\\d{4})?|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?|'+time+')';
const deadlinePattern=new RegExp('\\b(?:(?:due(?:\\s+date)?|deadline|expires?|expiration|closing date)\\s*(?:is|:|on|by|at)?\\s*|(?:by|before|no later than|until)\\s+)'+date+'(?:\\s+(?:at|by)\\s+'+time+')?|\\bwithin\\s+\\d+\\s+(?:business\\s+)?(?:hours?|days?|weeks?)\\b','i');
export function mailBrief(input,{partial=false}={}){
 const raw=String(input||'');
 let limited=raw.length>48000||partial;
 const body=raw.slice(0,48000).replace(/\r\n?/g,'\n').replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu,c=>c==='\n'?'\n':' ');
 const lines=body.split('\n');
 const useful=[];let foundContent=false;
 for(let line of lines){
  line=line.replace(/https?:\/\/\S+/gi,' ').trim();
  if(/^\s*>/.test(line))continue;
  if(/^(?:On .{0,180} wrote:|-----Original Message-----|From:|_{5,})/i.test(line)){if(foundContent)break;continue;}
  if(!line||greeting.test(line)||footer.test(line))continue;
  if(/^[-–—]{2,}$/.test(line)||signoff.test(line)){if(foundContent)break;continue;}
  foundContent=true;useful.push(line);
 }
 const segments=useful.flatMap(line=>line.split(/(?<=[.!?])\s+/u)).map(x=>x.trim().replace(/\s+/g,' ')).filter(x=>x.length>=3&&!greeting.test(x)&&!footer.test(x)&&!signoff.test(x));
 const unique=[...new Set(segments)];
 const actions=unique.filter(x=>actionPattern.test(x));
 const deadline=unique.map(x=>x.match(deadlinePattern)?.[0]).find(Boolean)||'';
 const actionable=actions[0]||'';
 const context=unique.filter(x=>x!==actionable&&!/^\s*(?:Re:|Fwd:|Fw:)/i.test(x));
 const points=[];
 for(const line of context){
  if(points.length===2)break;
  const short=clip(line,150);
  if(short&&!points.includes(short))points.push(short);
 }
 if(!points.length&&actionable)points.push(clip(actionable,150));
 return {points,action:clip(actionable,170),deadline:clip(deadline,90),partial:limited};
}
