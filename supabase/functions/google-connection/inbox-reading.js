// Existing read-only provider grants only. Never fetch attachments or external URLs.
const MAX=250000;
export const gmailMessageId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
export const outlookMessageId=id=>typeof id==='string'&&/^[A-Za-z0-9_+=\/-]{1,1024}$/.test(id);
export function cursorValue(value){
 return typeof value==='string'&&value.length>0&&value.length<=4096&&!/[\u0000-\u001f\u007f]/.test(value);
}
export function textOnlyHtml(value){
 return String(value||'')
  .replace(/<!--(?:[\s\S]*?)-->/g,'')
  .replace(/<(script|style|head|iframe|object|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
  .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)\s*>|<br\s*\/?\s*>/gi,'\n')
  .replace(/<[^>]*>/g,' ')
  .replace(/&nbsp;|&#160;|&#xA0;/gi,' ')
  .replace(/&#(\d+);/g,(_,n)=>Number(n)<=0x10ffff?String.fromCodePoint(Number(n)):' ')
  .replace(/&#x([a-f\d]+);/gi,(_,n)=>parseInt(n,16)<=0x10ffff?String.fromCodePoint(parseInt(n,16)):' ')
  .replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
  .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&amp;/gi,'&');
}
function bounded(value,partial=false){
 const clean=String(value||'').replace(/\r\n?/g,'\n').replace(/\u0000/g,'').trim();
 return {body:clean.slice(0,MAX),bodyTruncated:partial||clean.length>MAX,bodyUnavailable:!clean};
}
export function gmailBody(payload){
 const plain=[],html=[];let partial=false,total=0,parts=0;
 function visit(part,depth=0){
  if(!part)return;
  if(depth>12||++parts>300){partial=true;return;}
  if(part.filename||/^attachment(?:;|$)/i.test(part.headers?.find(h=>h.name?.toLowerCase()==='content-disposition')?.value||''))return;
  const type=String(part.mimeType||'').toLowerCase(),body=part.body;
  if(type==='text/plain'||type==='text/html'){
   if(body?.attachmentId&&!body.data){partial=true;return;}
   if(typeof body?.data==='string'){
    if(total>=MAX){partial=true;return;}
    try{
     const raw=body.data;
     const cap=Math.ceil(MAX*4/3)+4;
     let encoded=raw.slice(0,cap).replace(/[-_]/g,c=>c==='-'?'+':'/');
     if(raw.length>cap){encoded=encoded.slice(0,Math.floor(encoded.length/4)*4);partial=true;}
     else encoded=encoded.padEnd(Math.ceil(encoded.length/4)*4,'=');
     const text=new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)));
     total+=text.length;
     (type==='text/plain'?plain:html).push(text);
    }catch{partial=true;}
   }
  }
  for(const child of Array.isArray(part.parts)?part.parts:[])visit(child,depth+1);
 }
 visit(payload);
 return bounded(plain.length?plain.join('\n'):html.length?textOnlyHtml(html.join('\n')):'',partial);
}
export function outlookBody(body){
 if(!body||typeof body.content!=='string')return bounded('');
 return bounded(String(body.contentType).toLowerCase()==='html'?textOnlyHtml(body.content):body.content);
}
const outlookBase=filter=>'https://graph.microsoft.com/v1.0/me/mailFolders/'+(filter==='sent'?'sentitems':'inbox')+'/messages';
export function outlookPreviewUrl(options={}){
 const filter=options.filter||'recent';
 if(!['recent','unread','today','week','last','important','sent'].includes(filter))throw Error('Invalid inbox filter');
 const sent=filter==='sent';
 const args=new URLSearchParams({$top:'5',$orderby:sent?'sentDateTime desc':'receivedDateTime desc',$select:sent?'id,conversationId,subject,from,toRecipients,bodyPreview,sentDateTime,webLink,isDraft':'id,conversationId,subject,from,bodyPreview,receivedDateTime,webLink,isRead,isDraft'});
 if(options.brief===true)args.set('$select',args.get('$select')+',body');
 const clauses=[];
 // Graph requires predicates for the order-by field before any other predicate.
 if(['today','week','last'].includes(filter)){
  const {after,before}=options;
  if(!Number.isSafeInteger(after)||!Number.isSafeInteger(before)||before<=after||before-after>8*86400||Math.abs(Date.now()/1000-after)>16*86400)throw Error('Invalid dates');
  clauses.push('receivedDateTime ge '+new Date(after*1000).toISOString(),'receivedDateTime lt '+new Date(before*1000).toISOString());
 }else if(filter==='unread'||filter==='important')clauses.push('receivedDateTime ge 1900-01-01T00:00:00Z');
 if(filter==='unread')clauses.push('isRead eq false');
 if(filter==='important')clauses.push("importance eq 'high'");
 if(clauses.length)args.set('$filter',clauses.join(' and '));
 const cursor=options.providerCursor;
 if(cursor){
  const next=outlookNext(cursor,filter);
  if(!next)throw Error('Invalid page cursor');
  return next;
 }
 return outlookBase(filter)+'?'+args;
}
export function outlookNext(value,filter="recent"){
 try{
  if(!cursorValue(value))return null;
  const u=new URL(value);
  if(u.origin!=='https://graph.microsoft.com'||u.pathname.toLowerCase()!==new URL(outlookBase(filter)).pathname.toLowerCase()||u.username||u.password||u.hash||!u.search)return null;
  return value;
 }catch{return null;}
}
