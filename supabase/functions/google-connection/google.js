import { mailBrief } from "./mail-brief.js";
import { gmailBody, outlookBody, gmailMessageId, outlookMessageId, cursorValue, outlookPreviewUrl, outlookNext } from "./inbox-reading.js";
import { workspaceAllowed } from "./workspace-access.js";
import { activityStatus, makeHistory, activityMetadata } from './action-history.js';
import { makeDraft } from "./built-in-draft.js";
import { getOffer, busyStatus } from "./booking-handoff.js";
// Decide whether a tracked, confirmed Gmail send is still eligible for a reminder.
// Unknown thread state is withheld for review.
export function followUpThreadState(messages,sentId,dueAt,now){
 const time=value=>typeof value==='string'&&/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))?Number(value):null;
 const due=typeof dueAt==='string'?Date.parse(dueAt):NaN;
 if(!Array.isArray(messages)||typeof sentId!=='string'||!sentId||
    !Number.isFinite(due)||!Number.isFinite(now))return 'review';
 const matches=messages.filter(m=>m?.id===sentId);
 if(matches.length!==1)return 'review';
 const sent=matches[0], sentTime=time(sent.internalDate);
 if(sentTime===null||sentTime>now||!Array.isArray(sent.labelIds)||!sent.labelIds.includes('SENT'))return 'review';
 for(const m of messages){
  if(!m||typeof m.id!=='string'||!m.id)return 'review';
  if(m.id===sentId)continue;
  if(!Array.isArray(m.labelIds))return 'review';
  if(m.labelIds.some(label=>['DRAFT','TRASH','SPAM'].includes(label)))continue;
  const messageTime=time(m.internalDate);
  if(messageTime===null||messageTime>now)return 'review';
  if(messageTime>=sentTime)return 'closed';
 }
 return now>=due?'due':'waiting';
}

const origin='https://eazn.com.ng';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const json=(data,status=200)=>Response.json(data,{status,headers});
export function validMeetingGuests(values){
 if(!Array.isArray(values)||values.length>50)return null;
 const unique=new Set();
 for(const address of values){
  if(typeof address!=='string'||address.length>254||! /^[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+(?:\.[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+)*@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i.test(address)||address.split('@')[0].length>64||unique.has(address.toLowerCase()))return null;
  unique.add(address.toLowerCase());
 }
 return values;
}
export function safeCallUrl(value){
 try{
  const u=new URL(value),h=u.hostname.toLowerCase();
  const allowed=['zoom.us','zoom.com','zoomgov.com','teams.microsoft.com','teams.live.com','meet.google.com','webex.com'];
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname==='/'||value.length>2048||
     !allowed.some(d=>h===d||h.endsWith('.'+d)))return '';
  return u.href;
 }catch{return ''}
}
// Prefer structured provider data. Only accept recognized meeting paths from
// free-form fields, and don't guess if the invitation contains two different rooms.
export function calendarCallUrl(structured, fields=[]){
 for(const candidate of structured){
  const link=safeCallUrl(candidate);
  if(link)return link;
 }
 const found=new Set();
 for(const field of fields){
  if(typeof field!=='string')continue;
  for(const raw of field.slice(0,32000).matchAll(/https:\/\/[^\s<>"']+/gi)){
   const link=safeCallUrl(raw[0].replace(/&amp;/gi,'&').replace(/[.,;!)}\]]+$/,''));
   if(!link)continue;
   const {hostname:h,pathname:p}=new URL(link);
   const on=d=>h===d||h.endsWith('.'+d);
   if((h==='meet.google.com'&&/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/i.test(p))||
      (['zoom.us','zoom.com','zoomgov.com'].some(on)&&/^\/(?:j|my|s|w)\/[a-z0-9._-]+\/?$/i.test(p))||
      (['teams.microsoft.com','teams.live.com'].some(on)&&/^\/(?:l\/meetup-join|meet)\/[^/]+/i.test(p))||
      (on('webex.com')&&/^\/(?:meet|join)\/[^/]+/i.test(p)))found.add(link);
  }
 }
 return found.size===1?[...found][0]:'';
}
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
const digest=async value=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
const pdfLimit=2*1024*1024;
export function pdfMeta(a){
 return !!a&&typeof a.name==='string'&&/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,85}\.pdf$/i.test(a.name)&&
  Number.isSafeInteger(a.size)&&a.size>=5&&a.size<=pdfLimit&&typeof a.hash==='string'&&/^[A-Za-z0-9_-]{43}$/.test(a.hash);
}
export async function verifyPdf(a,data){
 if(!pdfMeta(a)||typeof data!=='string'||data.length!==Math.ceil(a.size/3)*4||!data.startsWith('JVBERi')||!(/^[A-Za-z0-9+/]+={0,2}$/.test(data)))return false;
 try{
  const raw=atob(data);
  if(raw.length!==a.size||!raw.startsWith('%PDF-')||btoa(raw)!==data)return false;
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  return encode(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))===a.hash;
 }catch{return false}
}
export function mailRecipients(value,single=false){
 if(typeof value!=='string'||value.length>13000||/[\r\n]/.test(value))return null;
 const addresses=value.split(',').map(x=>x.trim());
 if(!addresses.length||addresses.length>50||single&&addresses.length!==1)return null;
 const seen=new Set(),unique=[];
 for(const address of addresses){
  if(address.length>254||address.split('@')[0].length>64||!/^[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+(?:\.[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+)*@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i.test(address))return null;
  const normalized=address.toLowerCase();if(!seen.has(normalized)){seen.add(normalized);unique.push(address);}
 }
 return unique;
}
export function mimeBody(plain,attachment,data,boundary){
 const lines=encoded=>encoded.match(/.{1,76}/g).join('\r\n');
 const body='Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n'+lines(plain);
 if(!attachment)return body;
 return 'Content-Type: multipart/mixed; boundary="'+boundary+'"\r\n\r\n--'+boundary+'\r\n'+body+
  '\r\n--'+boundary+'\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="'+attachment.name+
  '"\r\nContent-Transfer-Encoding: base64\r\n\r\n'+lines(data)+'\r\n--'+boundary+'--\r\n';
}
const valid=value=>typeof value==='string' && /^[\w-]{43}$/.test(value);
const links='eazn_google_links', requests='eazn_google_requests';
const outlookLinks='eazn_outlook_connections',outlookMailLinks='eazn_outlook_mail_connections';
const http=(url,opts={})=>fetch(url,{...opts,redirect:'error',signal:AbortSignal.timeout(12000)});
const msBase='https://login.microsoftonline.com/common/oauth2/v2.0/';
const scopes={
 'google-create':'openid email https://www.googleapis.com/auth/calendar.events.owned',
 'outlook-create':'openid profile email User.Read Calendars.ReadWrite',
 'google-mail':'openid email https://www.googleapis.com/auth/gmail.compose',
 'outlook-mail':'openid profile email User.Read Mail.ReadWrite Mail.Send',
 gmail:'https://www.googleapis.com/auth/gmail.readonly',
 calendar:'https://www.googleapis.com/auth/calendar.events.owned.readonly'
};
const bytes=s=>new TextEncoder().encode(s);
function hasMicrosoftScope(scope,name){
 return typeof scope==='string'&&scope.split(' ').some(s=>s.replace(/^https:\/\/graph\.microsoft\.com\//i,'').toLowerCase()===name.toLowerCase());
}
function gmailNoticeDay(day,now=Date.now()){
 if(!day||!Number.isSafeInteger(day.from)||!Number.isSafeInteger(day.to)||
    day.from%1000!==0||day.to%1000!==0||day.to-day.from<22*3600000||
    day.to-day.from>26*3600000||day.from>now+120000||day.to<now-120000)
  throw Error('Invalid Gmail notification day');
 return day;
}
async function inboxNotice(provider,token,details=false,requestedDay){
 const day=provider==='gmail'&&requestedDay!==undefined?gmailNoticeDay(requestedDay):null;
 const headers={Authorization:'Bearer '+token};
 const gmail=provider==='gmail';
 const gbase='https://gmail.googleapis.com/gmail/v1/users/me/messages';
 const graph='https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages';
 const limit=day?100:details?10:25;
 const gmailParams=new URLSearchParams({labelIds:'INBOX',maxResults:String(limit),fields:'messages(id),nextPageToken'});
 gmailParams.append('labelIds','UNREAD');
 if(day)gmailParams.set('q','after:'+day.from/1000+' before:'+day.to/1000);
 const url=gmail?gbase+'?'+gmailParams:
  graph+'?'+new URLSearchParams({'$filter':'isRead eq false','$top':details?'10':'25','$select':details?'id,subject,from,receivedDateTime,webLink':'id'});
 const res=await http(url,{headers});
 if(!res.ok)throw Error('Inbox unavailable');
 const data=await res.json(),list=gmail?data.messages:data.value;
 if(!data||data.error||list!==undefined&&!Array.isArray(list)||!list&&!gmail)throw Error('Invalid inbox response');
 const entries=(list||[]).filter(x=>typeof x?.id==='string'&&x.id.length>0&&x.id.length<=512).slice(0,limit);
 const ids=entries.map(x=>x.id);
 const more=!!(data.nextPageToken||data['@odata.nextLink']);
 if(!details)return day?{ids,more,dayStart:day.from}:{ids,more};
 const clip=(x,n)=>typeof x==='string'?x.slice(0,n):'';
 const items=[];
 if(gmail){
  const meta=new URLSearchParams({format:'metadata',fields:'labelIds,payload(headers),internalDate'});
  meta.append('metadataHeaders','Subject');meta.append('metadataHeaders','From');
  const preview=entries.slice(0,10);
  for(let i=0;i<preview.length;i+=5){
   const group=await Promise.all(preview.slice(i,i+5).map(async ({id})=>{
    const found=await http(gbase+'/'+encodeURIComponent(id)+'?'+meta,{headers});
    if(found.status===404)return null;
    if(!found.ok)throw Error('Inbox details unavailable');
    const m=await found.json();
    if(!m.labelIds?.includes('INBOX')||!m.labelIds?.includes('UNREAD'))return null;
    const header=name=>m.payload?.headers?.find(h=>h.name?.toLowerCase()===name)?.value;
    const date=Number(m.internalDate)||0;
    if(day&&(date<day.from||date>=day.to))return null;
    return {id,title:clip(header('subject'),180),from:clip(header('from'),120),date};
   }));
   items.push(...group.filter(Boolean));
  }
 }else{
  for(const m of entries)items.push({id:m.id,title:clip(m.subject,180),from:clip(m.from?.emailAddress?.name||m.from?.emailAddress?.address,120),
    date:Date.parse(m.receivedDateTime)||0,link:clip(m.webLink,2500)});
 }
 return day?{ids,items,more,detailsMore:more||entries.length>10,dayStart:day.from}:{items,more};
}
// Microsoft Graph returns UTC dateTime values without a trailing offset.
async function outlookPreview(token,options={}){
 const now=Date.now(),{from=now,to=now+7*86400000}=options||{};
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to||
    from<now-366*86400000||to>now+366*86400000||to-from>8*86400000)throw Error('Invalid calendar range');
 const params=new URLSearchParams({startDateTime:new Date(from).toISOString(),endDateTime:new Date(to).toISOString(),
  '$top':'50','$orderby':'start/dateTime','$select':'subject,start,end,isAllDay,showAs,isCancelled,onlineMeeting,location,locations,body'+(options.includeAttendees===true?',attendees':'')});
 const res=await http('https://graph.microsoft.com/v1.0/me/calendarView?'+params,{
  headers:{Authorization:'Bearer '+token,Prefer:'outlook.timezone="UTC"'}});
 if(!res.ok)throw Object.assign(Error('Outlook read failed'),{status:res.status});
 const data=await res.json();
 if(!Array.isArray(data.value))throw Error('Incomplete calendar response');
 const stamp=p=>{
  if(!p?.dateTime || p.timeZone!=='UTC')throw Error('Invalid calendar time');
  const t=Date.parse(p.dateTime.replace(/Z$/,'')+'Z');
  if(!Number.isFinite(t))throw Error('Invalid calendar time');
  return {dateTime:new Date(t).toISOString()};
 };
 const items=data.value.filter(e=>!e.isCancelled).slice(0,50).map(e=>({
  title:e.subject||'Busy',start:stamp(e.start),end:stamp(e.end),free:e.showAs==='free',allDay:!!e.isAllDay,// Descriptions stay server-side; only the validated call URL is returned.
  joinUrl:calendarCallUrl([e.onlineMeeting?.joinUrl],[e.location?.displayName,...(Array.isArray(e.locations)?e.locations.map(l=>l?.displayName):[]),e.body?.content]),
  ...(options.includeAttendees===true?{attendees:(e.attendees||[]).slice(0,50).map(a=>[a.emailAddress?.name,a.emailAddress?.address].filter(Boolean).join(' ')),attendeesIncomplete:(e.attendees||[]).length>50}:{})
 }));
 return {items,more:!!data['@odata.nextLink']||items.some(e=>e.attendeesIncomplete)};
}
async function protect(secret,row,value,open=false){
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',bytes('eazn-preview-v1:'+secret)),'AES-GCM',false,['encrypt','decrypt']);
 const raw=open?Uint8Array.from(atob(value),c=>c.charCodeAt(0)):null;
 const iv=open?raw.slice(0,12):crypto.getRandomValues(new Uint8Array(12));
 const params={name:'AES-GCM',iv,additionalData:bytes(JSON.stringify([row.user_id,row.subject,row.ticket,row.purpose]))};
 if(open)return new TextDecoder().decode(await crypto.subtle.decrypt(params,key,raw.slice(12)));
 const data=await crypto.subtle.encrypt(params,key,bytes(value));
 return btoa(String.fromCharCode(...iv,...new Uint8Array(data)));
}
// Extract bounded message text without fetching attachments or following links.
export function mailBody(payload,snippet=''){
 const plain=[],html=[];
 function visit(part,depth=0){
  if(!part||depth>8||part.filename||part.body?.attachmentId)return;
  const type=(part.mimeType||'').toLowerCase();
  if((type==='text/plain'||type==='text/html')&&typeof part.body?.data==='string'){
   try{
    const encoded=part.body.data.slice(0,65536).replace(/-/g,'+').replace(/_/g,'/');
    const data=atob(encoded);
    const decoded=new TextDecoder().decode(Uint8Array.from(data,c=>c.charCodeAt(0)));
    (type==='text/plain'?plain:html).push(decoded);
   }catch{}
  }
  for(const child of (part.parts||[]).slice(0,40))visit(child,depth+1);
 }
 visit(payload);
 const stripHtml=s=>s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
  .replace(/<\/(?:p|div|li|tr|h[1-6])\s*>|<br\s*\/?\s*>/gi,'\n')
  .replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&')
  .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
  .replace(/&#(\d+);/g,(_,n)=>Number(n)<=0x10ffff?String.fromCodePoint(Number(n)):' ');
 let body=(plain.length?plain.join('\n'):html.length?stripHtml(html.join('\n')):snippet).slice(0,48000);
 body=body.split(/\n/).filter(line=>!/^\s*>/.test(line)).join('\n')
  .split(/\n(?:On .{0,180} wrote:|From:|-----Original Message-----)/i)[0]
  .replace(/https?:\/\/\S+/gi,' ').replace(/\r/g,'');
 return body.trim();
}
// Build a local, extractive summary.
export function summarizeMail(payload,snippet=''){
 const body=mailBody(payload,snippet);
 const lines=body.split(/\n+/).map(s=>s.trim()).filter(Boolean);
 const useful=lines.filter(s=>!(/^(?:hi|hello|hey|dear)(?:\s+[\p{L} .'-]{1,45})?[,!]?$/iu.test(s)) &&
  !/^(?:best(?: regards)?|kind regards|regards|thanks|thank you|cheers|unsubscribe|manage preferences)[,! .]*$/i.test(s) &&
  !/^(?:you (?:are receiving|received) this|this (?:email|message) (?:was|is) (?:sent|generated)|unsubscribe\b)/i.test(s));
 const sentences=useful.join(' ').replace(/\s+/g,' ').match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g)||[];
 const clean=sentences.map(s=>s.trim()).filter(s=>s.length>=18 && !/^(?:unsubscribe|privacy policy|all rights reserved|view (?:this )?(?:email|message) in)/i.test(s));
 if(!clean.length)return '';
 const action=clean.find(s=>/\b(?:please|deadline|due|confirm|approve|action required|respond|reply|expires)\b/i.test(s));
 const selected=[clean[0]];
 if(action&&action!==clean[0])selected.push(action);
 else if(clean[1])selected.push(clean[1]);
 const result=selected.join(' ');
 return result.length<=420?result:result.slice(0,417).replace(/\s+\S*$/,'')+'…';
}
async function preview(service,token,options={}){
 const get=async url=>{
  const res=await http(url,{headers:{Authorization:'Bearer '+token}});
  if(!res.ok)throw Object.assign(Error('Google read failed'),{status:res.status});
  return res.json();
 };
 if(service==='gmail'){
  const base='https://gmail.googleapis.com/gmail/v1/users/me/messages';
  const {filter='recent',count=5,sender='',after,before}=options;
  if(!['recent','unread','today','week','important','last','sent'].includes(filter) ||
    !Number.isInteger(count)||count<1||count>25||typeof sender!=='string'||
    !/^[\p{L}\p{M}\d ._@+'’-]{0,100}$/u.test(sender))throw Error('Invalid inbox options');
  const paged=options.paged===true&&options.summary===true;
  const sent=filter==='sent';
  if((paged&&count>5)||(sent&&(!paged||sender.trim())))throw Error('Invalid mail page options');
  const params=new URLSearchParams({labelIds:sent?'SENT':'INBOX',maxResults:String(count)});
  if(options.providerCursor!==undefined){if(!paged||!cursorValue(options.providerCursor))throw Error('Invalid page cursor');params.set('pageToken',options.providerCursor);}
  if(filter==='unread'||filter==='important')params.append('labelIds',filter.toUpperCase());
  const q=[];
  if(sender.trim())q.push('from:"'+sender.trim()+'"');
  if(['today','week','last'].includes(filter)){
   if(!Number.isSafeInteger(after)||!Number.isSafeInteger(before)||before<=after||
      before-after>8*86400||Math.abs(Date.now()/1000-after)>16*86400)throw Error('Invalid dates');
   q.push('after:'+(after-1),'before:'+before);
  }
  if(q.length)params.set('q',q.join(' '));
  // Keep resultSizeEstimate in the standard list response even when Gmail omits messages.
  const result=await get(base+'?'+params);
  if(!result || typeof result!=='object'||Array.isArray(result)||result.error||
     (result.messages!==undefined&&!Array.isArray(result.messages))||
     (!result.messages?.length && (result.nextPageToken||result.resultSizeEstimate>0)))throw Error('Incomplete inbox response');
  const ids=(result.messages||[]).slice(0,count);
  const items=[];
  for(let i=0;i<ids.length;i+=5){
   items.push(...await Promise.all(ids.slice(i,i+5).map(async ({id,threadId})=>{
    const summarize=options.summary===true;
    const brief=options.brief===true;
    const query='?format=full&fields=snippet,internalDate,labelIds,payload';
    const m=await get(base+'/'+encodeURIComponent(id)+query);
    const header=name=>m.payload?.headers?.find(h=>h.name.toLowerCase()===name)?.value||'';
    const parsed=brief?gmailBody(m.payload):null;
    const details=brief?mailBrief(parsed.body||m.snippet||'',{partial:parsed.bodyTruncated||parsed.bodyUnavailable}):null;
    if(sent){
     if(!m.labelIds?.includes('SENT')||m.labelIds?.includes('DRAFT'))return null;
     return {id:threadId||id,messageId:id,title:header('subject')||'(No subject)',from:header('from'),to:header('to').slice(0,1000),
      summary:summarizeMail(m.payload,m.snippet||'')||String(m.snippet||'').slice(0,420),...(details?{brief:details}:{}),date:m.internalDate,unread:false,sent:true};
    }
    return {id:threadId||id,messageId:id,replyMeta:{threadId,messageId:header('message-id'),references:header('references')},title:header('subject')||'(No subject)',from:header('from'),
     text:summarize?'':(m.snippet||''),bodyContext:mailBody(m.payload,m.snippet||'').slice(0,4000),
     ...(summarize?{summary:summarizeMail(m.payload,m.snippet||'')}:{}),...(details?{brief:details}:{}),
     date:m.internalDate,unread:m.labelIds?.includes('UNREAD')||false};
   })));
  }
  return {items:items.filter(Boolean).sort((a,b)=>Number(b.date)-Number(a.date)),more:!!result.nextPageToken,...(paged&&cursorValue(result.nextPageToken)?{providerCursor:result.nextPageToken}:{})};
 }
 if(service!=='calendar')throw Error();
 const now=Date.now(), ranged=!!options?.period;
 const from=ranged?options.from:now,to=ranged?options.to:now+7*86400000;
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to||
    from<now-366*86400000||to>now+366*86400000||to-from>8*86400000)throw Error('Invalid calendar range');
 const limit=ranged?50:5;
 const params=new URLSearchParams({timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),
    singleEvents:'true',orderBy:'startTime',maxResults:String(limit),fields:'nextPageToken,summary,items(summary,start,end,transparency,status,hangoutLink,location,description,conferenceData(entryPoints(entryPointType,uri))'+(options.includeAttendees===true?',attendeesOmitted,attendees(displayName,email)':'')+')'});
  if(options.includeAttendees===true)params.set('maxAttendees','50');
 const result=await get('https://www.googleapis.com/calendar/v3/calendars/primary/events?'+params);
 const items=(result.items||[]).filter(e=>e.status!=='cancelled').slice(0,limit)
   .map(e=>({title:e.summary||'Busy',start:e.start,end:e.end,free:e.transparency==='transparent',
    joinUrl:calendarCallUrl([e.hangoutLink,...(e.conferenceData?.entryPoints||[]).filter(p=>p.entryPointType==='video').map(p=>p.uri)],[e.location,e.description]),
    ...(options.includeAttendees===true?{attendees:(e.attendees||[]).slice(0,50).map(a=>[a.displayName,a.email].filter(Boolean).join(' ')),attendeesIncomplete:!!e.attendeesOmitted}:{})}));
  return {items,more:!!result.nextPageToken||items.some(e=>e.attendeesIncomplete)};
}

async function composeReviewAllowed(base,key,user,fetcher=fetch){
 if(typeof user!=='string'||!(/^[0-9a-f-]{36}$/i.test(user)))return false;
 try{
  const response=await fetcher(base+'/rest/v1/rpc/eazn_google_compose_review_allowed',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
   headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({p_user_id:user})});
  return response.ok&&(await response.json())===true;
 }catch{return false;}
}

export function createGoogle(env){
 const base=env('SUPABASE_URL'), key=env('SUPABASE_SERVICE_ROLE_KEY');
 const history=makeHistory(base,key);
 const client_id=env('GOOGLE_CLIENT_ID'), client_secret=env('GOOGLE_CLIENT_SECRET');
 const redirect_uri=base+'/functions/v1/google-oauth-callback';
 const msId=env('MICROSOFT_CLIENT_ID'),msSecret=env('MICROSOFT_CLIENT_SECRET'),msReady=!!(msId&&msSecret);
 const ready=!!(client_id?.endsWith('.apps.googleusercontent.com') && client_secret && key);
 async function db(table,query,method='GET',body){
   const res=await http(base+'/rest/v1/'+table+'?'+new URLSearchParams(query),{
    method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',
    Prefer:'return=representation'+([requests,outlookLinks,outlookMailLinks].includes(table) && method==='POST'?',resolution=merge-duplicates':'')},
    body:body?JSON.stringify(body):undefined});
   if(!res.ok)throw Error('Storage unavailable');
   return await res.json();
 }
 async function connection(req){
  if(req.headers.get('origin')!==origin)return json({},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return json({},405);
  try{
   const authorization=req.headers.get('authorization');
   if(!authorization?.startsWith('Bearer '))return json({},401);
   const auth=await http(base+'/auth/v1/user',{headers:{authorization,apikey:key}});
   if(!auth.ok)return json({},401);
   const {id,email:actorEmail}=await auth.json();
   if(!id)return json({},401);
   if(!await workspaceAllowed(base,key,id))return json({message:"This email is not approved for EazN."},403);
   // Only inspect claims after Auth has verified this exact bearer token.
   const session=async()=>{
    const payload=authorization.split('.')[1];
    if(payload){
      const claims=JSON.parse(atob(payload.replaceAll('-','+').replaceAll('_','/')));
      if(claims.sub===id && claims.session_id)return claims.session_id;
    }
    return digest(authorization);
   };
   const {action,ticket,service='identity',options,pass,reuse,keep,confirmed}=await req.json();
   if(!['identity','gmail','calendar','google-create','outlook-create','outlook-calendar','outlook-inbox','google-mail','outlook-mail'].includes(service))return json({},400);
   const mine={user_id:'eq.'+id};
   if(action==='disconnect'){
    await db(requests,mine,'DELETE');
    await db(links,mine,'DELETE');
    return json({connected:false,ready});
   }
   const [link]=await db(links,{...mine,select:'email,subject,linked_at,gmail_sealed,calendar_sealed,gmail_compose_sealed,calendar_write_sealed'});
   if(service==='outlook-inbox'){
    if(!msReady||!key||!client_secret)return json({unavailable:true});
    const secret=client_secret+'|'+key;
    const savedCtx=subject=>({user_id:id,subject,ticket:'v1',purpose:'outlook-inbox-saved-v1'});
    if(action==='status'){
     const [row]=await db(outlookMailLinks,{...mine,select:'subject'});
     return json({saved:!!row});
    }
    if(action==='forget'){
     await db(outlookMailLinks,mine,'DELETE');
     await db(requests,{...mine,purpose:'eq.'+service},'DELETE');
     return json({saved:false});
    }
    if(action==='start'){
     const state=random(),verifier=random(),proof=random();
     await db(requests,{expires_at:'lte.'+new Date().toISOString()},'DELETE');
     await db(requests,{},'POST',{user_id:id,state:await digest(state),verifier,ticket:await digest(proof),
      expires_at:new Date(Date.now()+600000).toISOString(),subject:null,email:null,purpose:service,sealed:null,keep_mail:true,keep_calendar:false});
     const args=new URLSearchParams({client_id:msId,redirect_uri,response_type:'code',
      scope:'openid profile email User.Read Mail.Read offline_access',prompt:'consent',state,
      code_challenge:await digest(verifier),code_challenge_method:'S256'});
     return json({url:msBase+'authorize?'+args,ticket:proof});
    }
    if(action==='authorize'&&valid(ticket)){
     const [row]=await db(requests,{...mine,purpose:'eq.'+service,ticket:'eq.'+await digest(ticket),
      subject:'not.is.null',expires_at:'gt.'+new Date().toISOString()},'DELETE');
     if(!row)return json({pending:true});
     const grant=JSON.parse(await protect(client_secret,row,row.sealed,true));
     if(!row.keep_mail||!grant.refresh||!grant.subject)return json({reconnect:true});
     await db(outlookMailLinks,{},'POST',{user_id:id,subject:grant.subject,email:grant.email,
      sealed_refresh:await protect(secret,savedCtx(grant.subject),grant.refresh)});
     return json({saved:true,email:grant.email});
    }
    if(['notify','queue-preview','summary-page','summary-body'].includes(action)){
     const [row]=await db(outlookMailLinks,{...mine,select:'subject,email,sealed_refresh'});
     if(!row)return json({connectRequired:true});
     let refresh;
     try{refresh=await protect(secret,savedCtx(row.subject),row.sealed_refresh,true)}
     catch{return json({connectRequired:true})}
     const response=await http(msBase+'token',{method:'POST',body:new URLSearchParams({
      client_id:msId,client_secret:msSecret,grant_type:'refresh_token',refresh_token:refresh,
      scope:'https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Read offline_access'})});
     const fresh=await response.json(),match={...mine,subject:'eq.'+row.subject,sealed_refresh:'eq.'+row.sealed_refresh};
     if(!response.ok){
      if(['invalid_grant','interaction_required'].includes(fresh.error)){
       await db(outlookMailLinks,match,'DELETE');return json({connectRequired:true});
      }
      return json({error:'temporary_failure'},503);
     }
     if(!fresh.access_token||!hasMicrosoftScope(fresh.scope,'Mail.Read'))return json({connectRequired:true});
     const profile=await http('https://graph.microsoft.com/v1.0/me?$select=id',{headers:{Authorization:'Bearer '+fresh.access_token}});
     if(!profile.ok)return json({error:'identity_check_failed'},503);
     if((await profile.json()).id!==row.subject)return json({connectRequired:true});
     if(fresh.refresh_token&&fresh.refresh_token!==refresh){
      const updated=await db(outlookMailLinks,match,'PATCH',{sealed_refresh:await protect(secret,savedCtx(row.subject),fresh.refresh_token)});
      if(!updated.length)return json({error:'connection_changed'},409);
     }
     const inboxCtx=purpose=>({user_id:id,subject:row.subject,ticket:'v1',purpose:'outlook-inbox-'+purpose});
     if(action==='summary-page'){
      try{
       const filter=options?.filter||'recent',sent=filter==='sent';
       const brief=options?.brief===true;
       const queryKey=JSON.stringify([filter,options?.after??null,options?.before??null,brief]);
       let providerCursor;
       if(options?.cursor!==undefined&&options.cursor!==null){
        if(typeof options.cursor!=='string'||options.cursor.length>16384)return json({error:'invalid_page'},400);
        const data=JSON.parse(await protect(secret,inboxCtx('page-v1'),options.cursor,true));
        if(data.until<=Date.now()||data.queryKey!==queryKey)return json({error:'invalid_page'},400);
        providerCursor=data.providerCursor;
       }
       const response=await http(outlookPreviewUrl({filter,after:options?.after,before:options?.before,providerCursor,brief}),{headers:{Authorization:'Bearer '+fresh.access_token,...(brief?{Prefer:'outlook.body-content-type="text"'}:{})}});
       if(response.status===401||response.status===403)return json({connectRequired:true});
       if(!response.ok)throw Error();
       const data=await response.json();
       if(!Array.isArray(data.value))throw Error();
       const items=[];
       for(const m of data.value.slice(0,5)){
        if(m?.isDraft||!outlookMessageId(m?.id))continue;
        const text=typeof m.bodyPreview==='string'?m.bodyPreview.slice(0,255):'';
        const parsed=brief?outlookBody(m.body):null;
        const details=brief?mailBrief(parsed.body||text,{partial:parsed.bodyTruncated||parsed.bodyUnavailable}):null;
        items.push({id:m.conversationId||m.id,messageId:m.id,title:typeof m.subject==='string'?m.subject.slice(0,200):'(No subject)',
         from:typeof m.from?.emailAddress?.address==='string'?m.from.emailAddress.address.slice(0,254):'',
         ...(sent?{to:(Array.isArray(m.toRecipients)?m.toRecipients:[]).slice(0,20).map(r=>typeof r?.emailAddress?.address==='string'?r.emailAddress.address.slice(0,254):'').filter(Boolean).join(', ').slice(0,1000),sent:true}:{}),
         summary:text,...(details?{brief:details}:{}),text,...(!sent?{bodyContext:text}:{}),date:Date.parse(sent?m.sentDateTime:m.receivedDateTime)||0,unread:!sent&&m.isRead===false,
         link:typeof m.webLink==='string'?m.webLink.slice(0,2048):'',
         bodyProof:await protect(secret,inboxCtx('body-v1'),JSON.stringify({id:m.id,until:Date.now()+3600000})),
         ...(!sent?{taskBookmark:await protect(secret,inboxCtx('todo-v1'),JSON.stringify({id:m.id}))}:{})});
       }
       const next=outlookNext(data['@odata.nextLink'],filter);
       return json({service,items,more:!!data['@odata.nextLink'],cursor:next?await protect(secret,inboxCtx('page-v1'),JSON.stringify({providerCursor:next,queryKey,until:Date.now()+3600000})):null});
      }catch{return json({error:'inbox_unavailable'},502)}
     }
     if(action==='summary-body'){
      try{
       if(options?.taskBookmark!==undefined){
        if(typeof options.taskBookmark!=='string'||options.taskBookmark.length>4096)return json({error:'invalid_message'},400);
        const proof=JSON.parse(await protect(secret,inboxCtx('todo-v1'),options.taskBookmark,true));
        if(!outlookMessageId(proof.id))return json({error:'invalid_message'},400);
        const response=await http('https://graph.microsoft.com/v1.0/me/messages/'+encodeURIComponent(proof.id)+'?$select=id,conversationId,subject,from,receivedDateTime,body,webLink,isDraft,bodyPreview',
         {headers:{Authorization:'Bearer '+fresh.access_token,Prefer:'outlook.body-content-type="text"'}});
        if(response.status===401||response.status===403)return json({connectRequired:true});
        if(!response.ok)throw Error();
        const m=await response.json();if(m.id!==proof.id||m.isDraft)throw Error();
        const parsed=outlookBody(m.body);
        return json({service,...parsed,mail:{id:m.conversationId||m.id,messageId:m.id,title:m.subject||'(No subject)',from:m.from?.emailAddress?.address||'',date:Date.parse(m.receivedDateTime)||0,link:m.webLink||'',bodyContext:parsed.body.slice(0,4000)}});
       }
       if(typeof options?.bodyProof!=='string'||options.bodyProof.length>16384)return json({error:'invalid_message'},400);
       const proof=JSON.parse(await protect(secret,inboxCtx('body-v1'),options.bodyProof,true));
       if(!outlookMessageId(proof.id)||proof.until<=Date.now())return json({error:'invalid_message'},400);
       const response=await http('https://graph.microsoft.com/v1.0/me/messages/'+encodeURIComponent(proof.id)+'?$select=id,body',
        {headers:{Authorization:'Bearer '+fresh.access_token,Prefer:'outlook.body-content-type="text"'}});
       if(response.status===401||response.status===403)return json({connectRequired:true});
       if(!response.ok)throw Error();
       const data=await response.json();
       if(data.id!==proof.id)throw Error();
       return json({service,...outlookBody(data.body)});
      }catch{return json({error:'body_unavailable'},502)}
     }
     if(action==='queue-preview'){
      const params=new URLSearchParams({
       $top:'20',$orderby:'receivedDateTime desc',$select:'id,conversationId,subject,from,bodyPreview,receivedDateTime,webLink,isDraft'
      });
      try{
       const mail=await http('https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?'+params,
        {headers:{Authorization:'Bearer '+fresh.access_token}});
       if(mail.status===401||mail.status===403)return json({connectRequired:true});
       if(!mail.ok)throw Error();
       const data=await mail.json();
       if(!Array.isArray(data.value))throw Error();
       const items=data.value.slice(0,20).filter(m=>m&&!m.isDraft).map(m=>({
         id:m.conversationId||m.id,messageId:m.id,title:typeof m.subject==='string'?m.subject.slice(0,200):'(No subject)',
         from:typeof m.from?.emailAddress?.address==='string'?m.from.emailAddress.address.slice(0,254):'',
         bodyContext:typeof m.bodyPreview==='string'?m.bodyPreview.slice(0,255):'',
         date:Date.parse(m.receivedDateTime)||0,webLink:typeof m.webLink==='string'?m.webLink.slice(0,2048):''
       }));
       return json({service,items,more:!!data['@odata.nextLink']});
      }catch{return json({error:'inbox_unavailable'},502)}
     }
     try{return json({service,...await inboxNotice('outlook',fresh.access_token,options?.details===true)})}
     catch{return json({error:'inbox_unavailable'},502)}
    }
    return json({},400);
   }
   if(service==='outlook-calendar'){
    if(!msReady||!key||!client_secret)return json({unavailable:true});
    const ctx={user_id:id,subject:'outlook',ticket:await session(),purpose:service};
    const secret=client_secret+'|'+key;
    const savedCtx=subject=>({user_id:id,subject,ticket:'v1',purpose:'outlook-saved-v1'});
    if(action==='status'){
     const [row]=await db(outlookLinks,{...mine,select:'subject'});
     return json({saved:!!row});
    }
    if(action==='forget'){
     await db(outlookLinks,mine,'DELETE');
     await db(requests,{...mine,purpose:'eq.'+service},'DELETE');
     return json({saved:false});
    }
    if(action==='saved'){
     const [row]=await db(outlookLinks,{...mine,select:'subject,email,sealed_refresh'});
     if(!row)return json({connectRequired:true});
     let refresh;
     try{refresh=await protect(secret,savedCtx(row.subject),row.sealed_refresh,true)}
     catch{return json({connectRequired:true})}
     const response=await http(msBase+'token',{method:'POST',body:new URLSearchParams({
      client_id:msId,client_secret:msSecret,grant_type:'refresh_token',refresh_token:refresh,
      scope:'https://graph.microsoft.com/User.Read https://graph.microsoft.com/Calendars.Read offline_access'
     })});
     const fresh=await response.json();
     const match={...mine,subject:'eq.'+row.subject,sealed_refresh:'eq.'+row.sealed_refresh};
     if(!response.ok){
      if(fresh.error==='invalid_grant'||fresh.error==='interaction_required'){
       await db(outlookLinks,match,'DELETE');return json({connectRequired:true});
      }
      return json({error:'temporary_failure'},503);
     }
     if(!fresh.access_token)return json({error:'temporary_failure'},503);
     const profile=await http('https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName',{
       headers:{Authorization:'Bearer '+fresh.access_token}});
     if(!profile.ok)return json({error:'identity_check_failed'},503);
     const info=await profile.json();
     if(info.id!==row.subject)return json({connectRequired:true});
     const sealed=await protect(secret,savedCtx(row.subject),fresh.refresh_token||refresh);
     const updated=await db(outlookLinks,match,'PATCH',{sealed_refresh:sealed});
     if(!updated.length)return json({error:'connection_changed'},409);
     try{return json({service,email:row.email,saved:true,...await outlookPreview(fresh.access_token,options)})}
     catch(err){return json({error:'preview_unavailable'},err.status===401||err.status===403?403:502)}
    }
    if(action==='start'){
     const state=random(),verifier=random(),proof=random();
     await db(requests,{expires_at:'lte.'+new Date().toISOString()},'DELETE');
     await db(requests,{},'POST',{user_id:id,state:await digest(state),verifier,ticket:await digest(proof),
       expires_at:new Date(Date.now()+600000).toISOString(),subject:null,email:null,purpose:service,sealed:null,keep_mail:false,keep_calendar:keep===true});
     const args=new URLSearchParams({client_id:msId,redirect_uri,response_type:'code',
       scope:'openid profile email User.Read Calendars.Read'+(keep===true?' offline_access':''),
       prompt:keep===true?'consent':'select_account',state,
       code_challenge:await digest(verifier),code_challenge_method:'S256'});
     return json({url:msBase+'authorize?'+args,ticket:proof});
    }
    let grant;
    if(action==='authorize'&&valid(ticket)){
     const [row]=await db(requests,{...mine,purpose:'eq.'+service,ticket:'eq.'+await digest(ticket),
       subject:'not.is.null',expires_at:'gt.'+new Date().toISOString()},'DELETE');
     if(!row)return json({pending:true});
     grant=JSON.parse(await protect(client_secret,row,row.sealed,true));
     if(row.keep_calendar&&(!grant.refresh||keep!==true))return json({reconnect:true});
     if(row.keep_calendar){
      const data=await outlookPreview(grant.token,options);
      await db(outlookLinks,{},'POST',{user_id:id,subject:grant.subject,email:grant.email,
        sealed_refresh:await protect(secret,savedCtx(grant.subject),grant.refresh)});
      return json({service,email:grant.email,saved:true,...data});
     }
    }else if(action==='reuse'&&typeof pass==='string'&&pass.length<32000){
     try{grant=JSON.parse(await protect(secret,ctx,pass,true))}catch{return json({reconnect:true})}
    }else return json({},400);
    if(!grant.token||!(grant.until>Date.now()))return json({reconnect:true});
    try{
     const data=await outlookPreview(grant.token,options);
     return json({service,email:grant.email,until:grant.until,
       pass:action==='authorize'?await protect(secret,ctx,JSON.stringify(grant)):undefined,...data});
    }catch(err){
     if(err.status===401||err.status===403)return json({reconnect:true});
     return json({error:'preview_unavailable'},502);
    }
   }
   if(['google-mail','outlook-mail'].includes(service)){
    const ms=service==='outlook-mail';
    if(!ms&&['start','authorize'].includes(action)&&!await composeReviewAllowed(base,key,id))return json({reviewPending:true,message:'New Gmail sending connections are limited during Google verification.'});
    if(!ready||ms&&!msReady)return json({unavailable:true});
    if(!ms&&!link)return json({linkRequired:true});
    const secret=client_secret+'|'+key,ctx={user_id:id,subject:ms?'outlook':link.subject,ticket:await session(),
      purpose:service+(ms?'':':'+link.linked_at)};
    const savedCtx=()=>({user_id:id,subject:link.subject,ticket:link.linked_at,purpose:'saved-google-mail-v1'});
    const savedMatch=()=>({...mine,subject:'eq.'+link.subject,linked_at:'eq.'+link.linked_at,
      gmail_compose_sealed:'eq.'+link.gmail_compose_sealed,select:'user_id'});
    if(!ms&&action==='status')return json({saved:!!link.gmail_compose_sealed});
    if(!ms&&action==='forget'){
     await db(links,{...mine,subject:'eq.'+link.subject,linked_at:'eq.'+link.linked_at},'PATCH',{gmail_compose_sealed:null});
     await db(requests,{...mine,purpose:'eq.'+service},'DELETE');
     return json({saved:false});
    }
    if(!ms&&action==='saved'){
     if(!link.gmail_compose_sealed)return json({connectRequired:true});
     let refresh;
     try{refresh=await protect(secret,savedCtx(),link.gmail_compose_sealed,true)}
     catch{return json({connectRequired:true})}
     const response=await http('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
      client_id,client_secret,grant_type:'refresh_token',refresh_token:refresh})});
     const fresh=await response.json();
     if(!response.ok){
      if(fresh.error==='invalid_grant'){
       await db(links,savedMatch(),'PATCH',{gmail_compose_sealed:null});
       return json({connectRequired:true});
      }
      return json({error:'temporary_failure'},503);
     }
     if(!fresh.access_token||!(fresh.expires_in>60)||!fresh.scope?.split(' ').includes('https://www.googleapis.com/auth/gmail.compose'))
      return json({connectRequired:true});
     const identity=await http('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+fresh.access_token}});
     if(!identity.ok)return json({error:'identity_check_failed'},503);
     const info=await identity.json();
     if(!info.email_verified||info.sub!==link.subject)return json({connectRequired:true});
     if(fresh.refresh_token&&fresh.refresh_token!==refresh){
      const sealed=await protect(secret,savedCtx(),fresh.refresh_token);
      const updated=await db(links,savedMatch(),'PATCH',{gmail_compose_sealed:sealed});
      if(!updated.length)return json({error:'connection_changed'},409);
     }
     const until=Date.now()+(Math.min(3600,fresh.expires_in)-30)*1000;
     const grant={subject:link.subject,email:link.email,token:fresh.access_token,until};
     return json({email:link.email,until,pass:await protect(secret,ctx,JSON.stringify(grant))});
    }
    if(action==='start'){
     const state=random(),verifier=random(),proof=random();
     await db(requests,{expires_at:'lte.'+new Date().toISOString()},'DELETE');
     await db(requests,{},'POST',{user_id:id,state:await digest(state),verifier,ticket:await digest(proof),
      expires_at:new Date(Date.now()+600000).toISOString(),subject:null,email:null,purpose:service,sealed:null,keep_mail:!ms&&keep===true,keep_calendar:false});
     const args=new URLSearchParams({client_id:ms?msId:client_id,redirect_uri,response_type:'code',scope:scopes[service],
      prompt:'select_account',state,code_challenge:await digest(verifier),code_challenge_method:'S256'});
     if(!ms){args.set('access_type',keep===true?'offline':'online');args.set('login_hint',link.email);if(keep===true)args.set('prompt','consent select_account')}
     return json({url:(ms?msBase+'authorize':'https://accounts.google.com/o/oauth2/v2/auth')+'?'+args,ticket:proof});
    }
    if(action==='authorize'&&valid(ticket)){
     const [row]=await db(requests,{...mine,purpose:'eq.'+service,ticket:'eq.'+await digest(ticket),
      subject:ms?'not.is.null':'eq.'+link.subject,expires_at:'gt.'+new Date().toISOString()},'DELETE');
     if(!row)return json({pending:true});
     const {refresh,...grant}=JSON.parse(await protect(client_secret,row,row.sealed,true));
     if(!ms&&row.keep_mail){
      if(!refresh)return json({reconnect:true});
      const updated=await db(links,{...mine,subject:'eq.'+link.subject,linked_at:'eq.'+link.linked_at,select:'user_id'},'PATCH',
       {gmail_compose_sealed:await protect(secret,savedCtx(),refresh)});
      if(!updated.length)return json({reconnect:true});
     }
     return json({email:grant.email,until:grant.until,pass:await protect(secret,ctx,JSON.stringify(grant))});
    }
    if(!['prepare','execute','find-draft','discard-draft'].includes(action)||typeof pass!=='string'||pass.length>32000)return json({},400);
    let grant;
    try{grant=JSON.parse(await protect(secret,ctx,pass,true))}catch{return json({reconnect:true})}
    if(!grant.token||!(grant.until>Date.now())||!ms&&grant.subject!==link.subject)return json({reconnect:true});
    if(action==='find-draft'||action==='discard-draft'){
     const binding={...ctx,purpose:service+':draft-review:'+await digest(pass)};
     const auth={Authorization:'Bearer '+grant.token};
     const root=ms?'https://graph.microsoft.com/v1.0/me/messages':'https://gmail.googleapis.com/gmail/v1/users/me/drafts';
     const snapshot=e=>{
      if(ms)return e.isDraft&&e.id&&e.changeKey?{id:e.id,version:e.changeKey,title:e.subject||'(No subject)',
       to:(e.toRecipients||[]).map(r=>r.emailAddress?.address||'').filter(Boolean).join(', ')}:null;
      const h=name=>e.message?.payload?.headers?.find(x=>x.name.toLowerCase()===name)?.value||'';
      return e.id&&e.message?.id?{id:e.id,version:e.message.id,title:h('subject')||'(No subject)',to:h('to')}:null;
     };
     if(action==='find-draft'){
      const query=options?.query||'';
      if(typeof query!=='string'||query.length>160)return json({invalid:true},400);
      const list=await http(ms?'https://graph.microsoft.com/v1.0/me/mailFolders/drafts/messages?$top=25&$select=id,changeKey,subject,toRecipients,isDraft':
       root+'?maxResults=25',{headers:auth});
      if(list.status===401||list.status===403)return json({reconnect:true});
      if(!list.ok)return json({error:'lookup_failed'},502);
      const data=await list.json(),entries=ms?(data.value||[]):[];
      if(!ms){
       const drafts=(data.drafts||[]).slice(0,25);
       for(let i=0;i<drafts.length;i+=5){
        const batch=await Promise.all(drafts.slice(i,i+5).map(async d=>{
         const res=await http(root+'/'+encodeURIComponent(d.id)+'?format=metadata&fields=id,message(id,payload(headers))',{headers:auth});
         if(!res.ok)throw Error('Draft lookup failed');
         return res.json();
        }));
        entries.push(...batch);
       }
      }
      const items=[];
      for(const e of entries){
       const s=snapshot(e);
       if(!s||!s.title.toLowerCase().includes(query.trim().toLowerCase()))continue;
       items.push({title:s.title,to:s.to,proof:await protect(secret,binding,JSON.stringify({...s,expires:Date.now()+300000}))});
      }
      return json({items,more:!!(data.nextPageToken||data['@odata.nextLink']),email:grant.email});
     }
     if(confirmed!==true||typeof ticket!=='string'||ticket.length>16000)return json({},400);
     let selected;
     try{selected=JSON.parse(await protect(secret,binding,ticket,true))}catch{return json({review:true})}
     if(!selected.id||!selected.version||selected.expires<=Date.now())return json({review:true});
     const url=root+'/'+encodeURIComponent(selected.id);
     const current=await http(url+(ms?'':'?format=metadata&fields=id,message(id,payload(headers))'),{headers:auth});
     if(current.status===404)return json({gone:true});
     if(!current.ok)return json({reconnect:true});
     const s=snapshot(await current.json());
     if(!s||JSON.stringify(s)!==JSON.stringify({id:selected.id,version:selected.version,title:selected.title,to:selected.to}))return json({review:true});
     try{
      const removed=await http(url,{method:'DELETE',headers:auth});
      if(removed.status===404)return json({gone:true});
      return removed.ok?json({discarded:true}):json({uncertain:true});
     }catch{return json({uncertain:true})}
    }
    const {to:recipientInput,subject,body,mode,requestId,replyTo='',replyProof='',followUp=false,attachment=null,attachmentData}=options||{};
    if(typeof followUp!=='boolean'||typeof replyTo!=='string'||replyTo&&!/^[a-zA-Z0-9_-]{1,128}$/.test(replyTo)||
      ms&&(replyTo||followUp)||followUp&&!replyTo||replyTo&&(typeof replyProof!=='string'||replyProof.length>16000))return json({invalid:true},400);
    const recipients=mailRecipients(recipientInput,!!replyTo);
    if(!recipients||
      typeof subject!=='string'||!subject.trim()||subject.length>160||/[\r\n]/.test(subject)||
      typeof body!=='string'||!body.trim()||body.length>20000||!['draft','send'].includes(mode)||
      typeof requestId!=='string'||!/^[a-f0-9-]{36}$/i.test(requestId))return json({invalid:true},400);
    if((attachment!==null&&(ms||!replyTo||!pdfMeta(attachment)))||
       (attachmentData!==undefined&&(!attachment||action!=='execute')))return json({invalid:true},400);
    const to=recipients.join(', ');
    const privateCopies=recipients.length>1;
    const details=[to,subject,body,mode,requestId,grant.subject,replyTo,replyProof,followUp];
    if(privateCopies)details.push('private-copies-v1');
    if(attachment)details.push([attachment.name,attachment.size,attachment.hash]);
    const hash=await digest(JSON.stringify(details));
    const binding={...ctx,purpose:service+':review:'+await digest(pass)};
    if(action==='prepare')return json({proof:await protect(secret,binding,JSON.stringify({hash,expires:Date.now()+600000})),email:grant.email,privateCopies,...(attachment?{attachmentBound:true}:{})});
    if(confirmed!==true||typeof ticket!=='string')return json({},400);
    try{
     const review=JSON.parse(await protect(secret,binding,ticket,true));
     if(review.expires<=Date.now()||review.hash!==hash)return json({review:true});
    }catch{return json({review:true})}
    if(attachment&&!await verifyPdf(attachment,attachmentData))return json({invalid:true},400);
    const recordMail=(status,url)=>mode==='send'?history(id,requestId,'mail-send',ms?'outlook':'gmail',status,url,actorEmail,subject,recipients):Promise.resolve();
    const ledger='eazn_action_receipts',match={...mine,request_id:'eq.'+requestId};
    try{await db(ledger,{},'POST',{user_id:id,request_id:requestId,operation:'mail-'+mode,request_hash:hash,status:'pending'})}
    catch{
     const [old]=await db(ledger,{...match,select:'request_hash,status'});
     return json(old?.request_hash===hash&&['saved','sent'].includes(old.status)?{completed:old.status,email:grant.email}:{uncertain:true});
    }
    const headers={Authorization:'Bearer '+grant.token,'Content-Type':'application/json'};
    // One reviewed batch, one receipt; each provider message has exactly one To.
    // Saving drafts also creates separate copies so manual sends stay private.
    if(privateCopies){
     const results=recipients.map(address=>({address,status:'not_attempted'}));
     const b64=s=>{const a=bytes(s);let out='';for(let i=0;i<a.length;i+=8192)out+=String.fromCharCode(...a.slice(i,i+8192));return btoa(out)};
     const words=[];let word='';
     for(const ch of subject){if(bytes(word+ch).length>42){words.push(word);word=''}word+=ch}
     if(word)words.push(word);
     const stopAt=Date.now()+60000;
     const copy=async item=>{
      item.status='unconfirmed';
      try{
       const raw=ms?null:b64('To: '+item.address+'\r\nSubject: '+words.map(w=>'=?UTF-8?B?'+b64(w)+'?=').join('\r\n ')+
         '\r\nMIME-Version: 1.0\r\n'+mimeBody(b64(body),null,undefined,'')).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
       const res=await http(ms?'https://graph.microsoft.com/v1.0/me/messages':'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
        {method:'POST',headers,body:JSON.stringify(ms?{subject,body:{contentType:'Text',content:body},toRecipients:[{emailAddress:{address:item.address}}]}:{message:{raw}})});
       if(!res.ok){item.status=activityStatus(res)==='failed'?'failed':'unconfirmed';return;}
       const created=(await res.json()).id;
       if(!created)return;
       if(mode==='send'){
        const sent=await http(ms?'https://graph.microsoft.com/v1.0/me/messages/'+encodeURIComponent(created)+'/send':'https://gmail.googleapis.com/gmail/v1/users/me/drafts/send',
         {method:'POST',headers,body:ms?undefined:JSON.stringify({id:created})});
        if(!sent.ok){item.status=activityStatus(sent)==='failed'?'failed':'unconfirmed';return;}
       }
       item.status=mode==='send'?'sent':'saved';
      }catch{/* Timeout can follow provider acceptance; never retry automatically. */}
     };
     const status=mode==='send'?'sent':'saved';
     // Bound concurrency and stop after a failure or time budget.
     for(let i=0;i<results.length&&Date.now()<stopAt&&grant.until>Date.now()+24000;i+=4){
      const batch=results.slice(i,i+4);
      await Promise.all(batch.map(copy));
      if(batch.some(item=>item.status!==status))break;
     }
     const all=results.every(item=>item.status===status);
     try{await db(ledger,match,'PATCH',{status:all?status:'uncertain'})}catch{}
     await recordMail(all?'completed':'unconfirmed');
     return json({...(all?{completed:status}:{uncertain:true}),privateCopies:true,results,email:grant.email});
    }
    let historyStatus='unconfirmed', historyUrl;
    try{
     let created, sentMessage,replyRecipient;
     if(ms){
      const res=await http('https://graph.microsoft.com/v1.0/me/messages',{method:'POST',headers,
       body:JSON.stringify({subject,body:{contentType:'Text',content:body},toRecipients:[{emailAddress:{address:to}}]})});
      if(!res.ok){historyStatus=activityStatus(res);throw Error();}
      created=(await res.json()).id;
     }else{
      const b64=s=>{const a=bytes(s);let out='';for(let i=0;i<a.length;i+=8192)out+=String.fromCharCode(...a.slice(i,i+8192));return btoa(out)};
      const words=[];let word='';
      for(const ch of subject){if(bytes(word+ch).length>42){words.push(word);word=''}word+=ch}
      if(word)words.push(word);
      let threading='',threadId;
      if(replyTo){
       const source=JSON.parse(await protect(secret,{user_id:id,subject:link.subject,ticket:link.linked_at,purpose:'reply-source'},replyProof,true));
       const {recipient,messageId,references}=source;
       replyRecipient=source.from||recipient;
       if(source.id!==replyTo||source.until<Date.now()||recipient.toLowerCase()!==to.toLowerCase()||
         !/^<[^<>\s]+>$/.test(messageId)||!source.threadId||
         subject.replace(/^Re:\s*/i,'')!==source.title.replace(/^Re:\s*/i,''))throw Error();
       threadId=source.threadId;
       const refs=(references.match(/<[^<>\s]+>/g)||[]).slice(-8);
       threading='In-Reply-To: '+messageId+'\r\nReferences: '+[...refs,messageId].join(' ')+'\r\n';
      }
      const raw=b64('To: '+to+'\r\nSubject: '+words.map(w=>'=?UTF-8?B?'+b64(w)+'?=').join('\r\n ')+
       '\r\n'+threading+'MIME-Version: 1.0\r\n'+
       mimeBody(b64(body),attachment,attachmentData,'eazn_'+random())).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
      const res=await http('https://gmail.googleapis.com/gmail/v1/users/me/drafts',{method:'POST',headers,body:JSON.stringify({message:{raw,...(threadId?{threadId}:{})}})});
      if(!res.ok){historyStatus=activityStatus(res);throw Error();}
      created=(await res.json()).id;
     }
     if(!created)throw Error();
     if(mode==='send'){
      const url=ms?'https://graph.microsoft.com/v1.0/me/messages/'+encodeURIComponent(created)+'/send':
       'https://gmail.googleapis.com/gmail/v1/users/me/drafts/send';
      const sent=await http(url,{method:'POST',headers,body:ms?undefined:JSON.stringify({id:created})});
      if(!sent.ok){historyStatus=activityStatus(sent);throw Error();}
      historyStatus='completed';
      if(!ms){
       sentMessage=await sent.json().catch(()=>null);
       const resultId=sentMessage?.threadId||sentMessage?.id;
       if(/^[A-Za-z0-9_-]{1,128}$/.test(resultId||''))historyUrl='https://mail.google.com/mail/#all/'+resultId;
      }
      await recordMail(historyStatus,historyUrl);
     }
     const status=mode==='send'?'sent':'saved';
     const tracking=followUp&&sentMessage?.id&&sentMessage.threadId?{follow_up_due:new Date(Date.now()+172800000).toISOString(),
      follow_up_thread:sentMessage.threadId,follow_up_message:sentMessage.id,follow_up_subject:grant.subject}:{};
     const reply=mode==='send'&&!ms&&replyTo?{reply_source:replyTo,reply_recipient:replyRecipient||to,reply_account:grant.subject}:{};
     await db(ledger,match,'PATCH',{status,...tracking,...reply});
     return json({completed:status,email:grant.email,followUpScheduled:!!tracking.follow_up_due});
    }catch{
     if(historyStatus!=='completed')await recordMail(historyStatus);
     try{await db(ledger,match,'PATCH',{status:'uncertain'})}catch{}
     return json({uncertain:true});
    }
   }
   if(service==='google-create'||service==='outlook-create'){
    const ms=service==='outlook-create';
    if(!ready||ms&&!msReady)return json({unavailable:true});
    if(!ms&&!link)return json({linkRequired:true});
    if(action==='start'){
     const state=random(),verifier=random(),proof=random();
     await db(requests,{expires_at:'lte.'+new Date().toISOString()},'DELETE');
     await db(requests,{},'POST',{user_id:id,state:await digest(state),verifier,ticket:await digest(proof),
       expires_at:new Date(Date.now()+600000).toISOString(),subject:null,email:null,purpose:service,sealed:null,keep_mail:false,keep_calendar:!ms&&keep===true});
     const args=new URLSearchParams({client_id:ms?msId:client_id,redirect_uri,response_type:'code',
       scope:scopes[service],prompt:'select_account',state,code_challenge:await digest(verifier),code_challenge_method:'S256'});
     if(!ms){
      args.set('access_type',keep===true?'offline':'online');args.set('login_hint',link.email);
      if(keep===true)args.set('prompt','consent');
     }
     return json({url:(ms?msBase+'authorize':'https://accounts.google.com/o/oauth2/v2/auth')+'?'+args,ticket:proof});
    }
    const secret=client_secret+'|'+key;
    const ctx={user_id:id,subject:ms?'outlook':link.subject,ticket:await session(),purpose:service+(ms?'':':'+link.linked_at)};
    const bound=()=>({...mine,subject:'eq.'+link.subject,linked_at:'eq.'+link.linked_at,select:'user_id'});
    const savedContext=()=>({user_id:id,subject:link.subject,ticket:link.linked_at,purpose:'saved-google-calendar-write-v1'});
    if(!ms&&action==='status')return json({saved:!!link.calendar_write_sealed});
    if(!ms&&action==='forget'){
     await db(requests,{...mine,purpose:'eq.google-create'},'DELETE');
     await db(links,bound(),'PATCH',{calendar_write_sealed:null});
     return json({saved:false});
    }
    if(!ms&&action==='saved'){
     let sealed=link.calendar_write_sealed, refresh;
     if(!sealed)return json({connectRequired:true});
     const match={...bound(),calendar_write_sealed:'eq.'+sealed};
     try{refresh=await protect(secret,savedContext(),sealed,true)}catch{return json({connectRequired:true})}
     const response=await http('https://oauth2.googleapis.com/token',{method:'POST',
      body:new URLSearchParams({client_id,client_secret,grant_type:'refresh_token',refresh_token:refresh})});
     const fresh=await response.json();
     if(!response.ok){
      if(fresh.error!=='invalid_grant')return json({error:'temporary_failure'},503);
      await db(links,match,'PATCH',{calendar_write_sealed:null});
      return json({connectRequired:true});
     }
     if(!fresh.access_token||!(fresh.expires_in>60)||!fresh.scope?.split(' ').includes('https://www.googleapis.com/auth/calendar.events.owned'))
      return json({connectRequired:true});
     const identity=await http('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+fresh.access_token}});
     if(!identity.ok)return json({error:'identity_check_failed'},503);
     const info=await identity.json();
     if(!info.email_verified||info.sub!==link.subject)return json({connectRequired:true});
     if(fresh.refresh_token&&fresh.refresh_token!==refresh){
      sealed=await protect(secret,savedContext(),fresh.refresh_token);
      if(!(await db(links,match,'PATCH',{calendar_write_sealed:sealed})).length)return json({connectRequired:true});
     }
     const until=Date.now()+(Math.min(3600,fresh.expires_in)-30)*1000;
     const grant={subject:link.subject,email:link.email,token:fresh.access_token,until,savedBinding:await digest(sealed)};
     return json({email:grant.email,until,saved:true,pass:await protect(secret,ctx,JSON.stringify(grant))});
    }
    if(action==='authorize'&&valid(ticket)){
     const [row]=await db(requests,{...mine,purpose:'eq.'+service,ticket:'eq.'+await digest(ticket),subject:ms?'not.is.null':'eq.'+link.subject,
       expires_at:'gt.'+new Date().toISOString()},'DELETE');
     if(!row)return json({pending:true});
     const {refresh,...grant}=JSON.parse(await protect(client_secret,row,row.sealed,true));
     if(!ms&&row.keep_calendar){
      if(!refresh)return json({reconnect:true});
      const sealed=await protect(secret,savedContext(),refresh);
      if(!(await db(links,bound(),'PATCH',{calendar_write_sealed:sealed})).length)return json({reconnect:true});
      grant.savedBinding=await digest(sealed);
     }
     return json({email:grant.email,until:grant.until,saved:!!grant.savedBinding,pass:await protect(secret,ctx,JSON.stringify(grant))});
    }
    if(!['prepare','create','find-cancel','cancel'].includes(action)||typeof pass!=='string'||pass.length>32000)return json({},400);
    let grant;
    try{grant=JSON.parse(await protect(secret,ctx,pass,true))}catch{return json({reconnect:true})}
    if(!(grant.until>Date.now())||!grant.token||(!ms&&grant.subject!==link.subject))return json({reconnect:true});
    if(!ms&&grant.savedBinding&&(!link.calendar_write_sealed||grant.savedBinding!==await digest(link.calendar_write_sealed)))
     return json({reconnect:true});
    if(action==='find-cancel'||action==='cancel'){
     const binding={...ctx,purpose:ctx.purpose+':cancel:'+await digest(pass)};
     const endpoint=ms?'https://graph.microsoft.com/v1.0/me/events':
       'https://www.googleapis.com/calendar/v3/calendars/primary/events';
     const auth={Authorization:'Bearer '+grant.token,...(ms?{Prefer:'outlook.timezone="UTC"'}:{})};
     const snapshot=e=>{
      const start=e.start?.dateTime||e.start?.date,end=e.end?.dateTime||e.end?.date;
      if(!e.id||!start||!end||e.status==='cancelled'||e.isCancelled||
        (ms?e.isOrganizer!==true:e.organizer?.self!==true))return null;
      return {id:e.id,version:ms?(e['@odata.etag']||e.changeKey):e.etag,title:(ms?e.subject:e.summary)||'(Untitled meeting)',
       start,end,guests:(e.attendees||[]).filter(a=>ms||!a.self&&!a.organizer).length,guestsIncomplete:!!e.attendeesOmitted};
     };
     if(action==='find-cancel'){
      const {from,to,query=''}=options||{},now=Date.now();
      if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to||to-from>8*86400000||
       from<now-366*86400000||to>now+366*86400000||typeof query!=='string'||query.length>160)return json({invalid:true},400);
      const params=ms?new URLSearchParams({startDateTime:new Date(from).toISOString(),endDateTime:new Date(to).toISOString(),
       '$top':'50','$select':'id,changeKey,subject,start,end,isOrganizer,isCancelled,attendees'}):
       new URLSearchParams({timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),singleEvents:'true',maxResults:'50',
        fields:'nextPageToken,items(id,etag,summary,start,end,organizer,attendees(self,organizer),attendeesOmitted,status)'});
      const res=await http((ms?'https://graph.microsoft.com/v1.0/me/calendarView':endpoint)+'?'+params,{headers:auth});
      if(res.status===401||res.status===403)return json({reconnect:true});
      if(!res.ok)return json({error:'lookup_failed'},502);
      const data=await res.json(),items=[];
      for(const e of (ms?data.value:data.items)||[]){
       const snap=snapshot(e);
       if(!snap?.version||!snap.title.toLowerCase().includes(query.trim().toLowerCase()))continue;
       const proof=await protect(secret,binding,JSON.stringify({...snap,expires:Date.now()+300000}));
       items.push({title:snap.title,start:snap.start,end:snap.end,guests:snap.guests,guestsIncomplete:snap.guestsIncomplete,proof});
      }
      return json({items,more:!!(data.nextPageToken||data['@odata.nextLink']),email:grant.email});
     }
     if(confirmed!==true||typeof ticket!=='string'||ticket.length>16000)return json({},400);
     let selected;
     try{selected=JSON.parse(await protect(secret,binding,ticket,true))}catch{return json({review:true})}
     if(!selected.id||!selected.version||selected.expires<=Date.now())return json({review:true});
     const url=endpoint+'/'+encodeURIComponent(selected.id);
     const current=await http(url,{headers:auth});
     if(current.status===404)return json({gone:true});
     if(!current.ok)return json({reconnect:true});
     const snap=snapshot(await current.json());
     if(!snap||JSON.stringify(snap)!==JSON.stringify({id:selected.id,version:selected.version,title:selected.title,
      start:selected.start,end:selected.end,guests:selected.guests,guestsIncomplete:selected.guestsIncomplete}))return json({review:true});
     try{
      const conditional=/^(?:W\/)?"/.test(selected.version)?{'If-Match':selected.version}:{};
      const removed=await http(url+(ms?'':'?sendUpdates=all'),{method:'DELETE',headers:{...auth,...conditional}});
      if(removed.status===404)return json({gone:true});
      if(removed.status===412)return json({review:true});
      if(!removed.ok)return json({uncertain:true});
      return json({cancelled:true,email:grant.email,guests:snap.guests,guestsIncomplete:snap.guestsIncomplete});
     }catch{return json({uncertain:true})}
    }
    const {title,description,start,end,requestId,conference='none',joinUrl='',bookingProof='',guests:rawGuests=[]}=options||{};
    const guests=validMeetingGuests(rawGuests);
    if(!guests||bookingProof&&guests.length)return json({invalid:true},400);
    if(typeof title!=='string'||!title.trim()||title.length>160||typeof description!=='string'||description.length>4000||
      !Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>8640000000000000||
      typeof requestId!=='string'||!(/^[a-f0-9-]{36}$/i.test(requestId))||
      !['none','meet','teams','external'].includes(conference)||conference==='meet'&&ms||conference==='teams'&&!ms||
      (conference==='external'?!safeCallUrl(joinUrl):!!joinUrl))return json({invalid:true},400);
    let booking=null;
    if(bookingProof){
     if(ms||typeof bookingProof!=='string'||bookingProof.length>4000||!['none','meet'].includes(conference))return json({invalid:true},400);
     try {
      const bookingContext={user_id:id,subject:link.subject,ticket:link.linked_at,purpose:'gmail-booking-v1'};
      booking=JSON.parse(await protect(secret,bookingContext,bookingProof,true));
      if(booking.until<=Date.now()||!Array.isArray(booking.slots)||!booking.slots.some(x=>x.start===start&&x.end===end)||
       !/^[A-Za-z0-9_-]{1,128}$/.test(booking.threadId||'')||start<=Date.now()||end-start!==1800000)return json({bookingUnavailable:true});
     }catch{return json({bookingUnavailable:true})}
    }
    const details={title,description,start,end,requestId,conference,joinUrl,...(guests.length?{guests}:{}),...(booking?{bookingProof}:{})};
    const binding={...ctx,purpose:ctx.purpose+':review:'+await digest(pass)};
    const time=t=>new Date(t).toISOString();
    const endpoint=ms?'https://graph.microsoft.com/v1.0/me/events':'https://www.googleapis.com/calendar/v3/calendars/primary/events';
    const authHeaders={Authorization:'Bearer '+grant.token,'Content-Type':'application/json'};
    const hash=await crypto.subtle.digest('SHA-256',bytes(JSON.stringify([id,grant.subject,booking?'gmail-booking:'+booking.threadId:requestId])));
    const eid=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    const verifiedEvent=event=>event?.id===eid&&event.status!=='cancelled'&&Date.parse(event.start?.dateTime)===start&&Date.parse(event.end?.dateTime)===end;
    const meetData=requestId=>({conferenceData:{createRequest:{requestId,conferenceSolutionKey:{type:'hangoutsMeet'}}}});
    function bookedResult(event,alreadyBooked){
     const joinUrl=conference==='meet'?safeCallUrl(event.conferenceData?.entryPoints?.find(p=>p.entryPointType==='video')?.uri||event.hangoutLink):'';
     const code=event.conferenceData?.createRequest?.status?.statusCode;
     let eventUrl;
     try{
      const u=new URL(event.htmlLink);
      if(u.protocol==='https:'&&u.hostname==='calendar.google.com'&&!u.username&&!u.password&&!u.port)eventUrl=u.href;
     }catch{}
     return {created:true,alreadyBooked,email:grant.email,joinUrl:joinUrl||undefined,eventUrl,
      linkFailed:conference==='meet'&&code==='failure',linkPending:conference==='meet'&&code!=='failure'&&!joinUrl};
    }
    const alreadyHeld=async()=>{
     try{
      const response=await http(endpoint+'/'+eid,{headers:authHeaders});
      if(response.status===404)return null;
      if(response.status===401||response.status===403)return {reconnect:true};
      if(!response.ok)return {bookingUnavailable:true};
      const event=await response.json();
      if(!verifiedEvent(event))return {bookingAlreadyUsed:true};
      if(conference==='meet'&&!event.conferenceData&&!event.hangoutLink){
       if(typeof event.etag!=='string'||!event.etag||event.attendees?.length||event.attendeesOmitted||event.organizer?.self!==true)
        return {bookingUnavailable:true};
       return {addMeet:true,etag:event.etag};
      }
      return bookedResult(event,true);
     }catch{return {bookingUnavailable:true}}
    };
    const checkBooking=async()=>{
     const params=new URLSearchParams({timeMin:time(start),timeMax:time(end),singleEvents:'true',
       showDeleted:'false',maxResults:'50',fields:'nextPageToken,items(status,transparency)'});
     try {
      const result=await http(endpoint+'?'+params,{headers:authHeaders});
      if(result.status===401||result.status===403)return {reconnect:true};
      if(!result.ok)return {bookingUnavailable:true};
      const state=busyStatus(await result.json());
      return state==='free'?null:state==='busy'?{bookingConflict:true}:{bookingUnavailable:true};
     }catch{return {bookingUnavailable:true}}
    };
    if(action==='prepare'){
     if(booking){
      const prior=await alreadyHeld();
      if(prior&&!prior.addMeet)return json(prior);
      if(!prior?.addMeet){const gate=await checkBooking();if(gate)return json(gate);}
     }
     const proof=await protect(secret,binding,JSON.stringify({hash:await digest(JSON.stringify(details)),expires:Date.now()+600000}));
     return json({proof,email:grant.email});
    }
    if(confirmed!==true||typeof ticket!=='string'||ticket.length>1024)return json({},400);
    try{
     const review=JSON.parse(await protect(secret,binding,ticket,true));
     if(review.expires<=Date.now()||review.hash!==await digest(JSON.stringify(details)))return json({review:true});
    }catch{return json({review:true})}
    const recordBooking=(status,url)=>history(id,requestId,'meeting-book',ms?'outlook':'google-calendar',status,url,actorEmail,title);
    const reportBooked=async result=>{
     if(result.created)await recordBooking('completed',result.eventUrl);
     return json(result);
    };
    const utc=t=>({dateTime:time(t).slice(0,-1),timeZone:'UTC'});
    const content=description+(conference==='external'?'\n\nJoin call: '+safeCallUrl(joinUrl):'');
    const data=ms?{subject:title,body:{contentType:'text',content},start:utc(start),end:utc(end),transactionId:eid,
       ...(guests.length?{attendees:guests.map(address=>({emailAddress:{address},type:'required'}))}:{}),
       ...(conference==='teams'?{isOnlineMeeting:true,onlineMeetingProvider:'teamsForBusiness'}:{})}:
      {id:eid,summary:title,description:content,start:{dateTime:time(start)},end:{dateTime:time(end)},
       ...(guests.length?{attendees:guests.map(email=>({email}))}:{}),
       ...(conference==='meet'?meetData(eid):{})};
    const insertUrl=endpoint+(ms?'':'?'+new URLSearchParams({sendUpdates:guests.length?'all':'none',...(conference==='meet'?{conferenceDataVersion:'1'}:{})}));
    try{
     if(booking){
      // A retry cannot create a second event for the same Gmail thread.
      const prior=await alreadyHeld();
      if(prior?.addMeet){
       const updated=await http(endpoint+'/'+eid+'?conferenceDataVersion=1&sendUpdates=none',
        {method:'PATCH',headers:{...authHeaders,'If-Match':prior.etag},body:JSON.stringify(meetData('meet-'+eid))});
       if(updated.status===412)return json({review:true});
       if(!updated.ok){await recordBooking(activityStatus(updated));return json({uncertain:true});}
       const event=await updated.json();
       if(!verifiedEvent(event)){await recordBooking('unconfirmed');return json({uncertain:true});}
       return await reportBooked(bookedResult(event,true));
      }
      if(prior)return await reportBooked(prior);
      const gate=await checkBooking();
      if(gate)return json(gate);
     }
     if(conference==='teams'){
      const calendar=await http('https://graph.microsoft.com/v1.0/me/calendar?$select=allowedOnlineMeetingProviders',{headers:authHeaders});
      if(!calendar.ok){await recordBooking('failed');return json({onlineUnavailable:true});}
      const supported=await calendar.json();
      if(!supported.allowedOnlineMeetingProviders?.includes('teamsForBusiness')){await recordBooking('failed');return json({onlineUnavailable:true});}
     }
     let res=await http(insertUrl,{method:'POST',headers:authHeaders,body:JSON.stringify(data)});
     if(res.status===401||res.status===403){await recordBooking('failed');return json({reconnect:true});}
     if(!ms&&res.status===409){
      if(booking){const prior=await alreadyHeld();if(prior?.created)return await reportBooked(prior);await recordBooking('unconfirmed');return json(prior&&!prior.addMeet?prior:{uncertain:true});}
      res=await http(endpoint+'/'+eid,{headers:authHeaders});
     }
     if(!res.ok){await recordBooking(activityStatus(res));return json({uncertain:true});}
     const saved=await res.json();
     if(!saved.id||!ms&&(saved.id!==eid||saved.status==='cancelled'||saved.summary!==title||Date.parse(saved.start?.dateTime)!==start||Date.parse(saved.end?.dateTime)!==end)){await recordBooking('unconfirmed');return json({uncertain:true});}
     if(booking)return await reportBooked(bookedResult(saved,false));
     if(guests.length){
      const actual=new Set((saved.attendees||[]).map(a=>(ms?a.emailAddress?.address:a.email)?.toLowerCase()));
      if(saved.attendeesOmitted||guests.some(address=>!actual.has(address.toLowerCase()))){await recordBooking('unconfirmed');return json({uncertain:true});}
     }
     await recordBooking('completed',ms?saved.webLink:saved.htmlLink);
     const link=conference==='external'?safeCallUrl(joinUrl):conference==='teams'?safeCallUrl(saved.onlineMeeting?.joinUrl):
       conference==='meet'?safeCallUrl(saved.conferenceData?.entryPoints?.find(p=>p.entryPointType==='video')?.uri||saved.hangoutLink):'';
     const failed=conference==='meet'&&saved.conferenceData?.createRequest?.status?.statusCode==='failure';
     return json({created:true,email:grant.email,joinUrl:link||undefined,linkFailed:failed,
       linkPending:!failed&&['meet','teams'].includes(conference)&&!link});
    }catch{await recordBooking('unconfirmed');return json({uncertain:true})}
   }
   if(service!=='identity'){
    if(!link||!ready)return ['notify','briefing','briefing-reuse','history-recover','history-recover-reuse'].includes(action)?json({connectRequired:true}):json({},403);
    const context=async()=>({user_id:id,subject:link.subject,ticket:await session(),purpose:'gmail-tab:'+link.linked_at});
    async function inspectBooking(grant){
     if(service!=='gmail'||!grant.token||!(grant.until>Date.now()))return json({reconnect:true});
     const opaque=options?.replyProof;
     if(typeof opaque!=='string'||opaque.length>16000)return json({noBooking:true});
     try{
      const proofContext={user_id:id,subject:link.subject,ticket:link.linked_at,purpose:'reply-source'};
      const proof=JSON.parse(await protect(client_secret+'|'+key,proofContext,opaque,true));
      if(proof.until<=Date.now())return json({noBooking:true});
      const get=async url=>{
       const response=await http(url,{headers:{Authorization:'Bearer '+grant.token}});
       if(!response.ok)throw Object.assign(Error('Gmail thread read failed'),{status:response.status});
       return response.json();
      };
      const result=await getOffer({get,proof,readBody:mailBody,account:link.email});
      if(!result)return json({noBooking:true});
      const {threadId,slots,choice,answer}=result;
      const bookingContext={...proofContext,purpose:'gmail-booking-v1'};
      const bookingProof=await protect(client_secret+'|'+key,bookingContext,JSON.stringify({threadId,slots,until:Date.now()+600000}));
      return json({slots,choice,answer,bookingProof});
     }catch(err){
      if(err.status===401||err.status===403)return json({reconnect:true});
      return json({bookingUnavailable:true});
     }
    }
    async function briefingFollowups(grant){
     if(!grant.token||!(grant.until>Date.now()))return json({reconnect:true});
     const receipts=await db('eazn_action_receipts',{...mine,status:'eq.sent',follow_up_subject:'eq.'+link.subject,
      follow_up_due:'not.is.null',select:'follow_up_thread,follow_up_message,follow_up_due',order:'follow_up_due.asc,created_at.desc',limit:'13'});
     const items=[],seen=new Set(),idPattern=/^[a-zA-Z0-9_-]{1,128}$/;
     let more=receipts.length>12,unverified=0;
     for(let i=0;i<Math.min(receipts.length,12);i+=6){
      const group=receipts.slice(i,Math.min(i+6,12));
      const results=await Promise.all(group.map(async row=>{
       if(typeof row.follow_up_thread!=='string'||!idPattern.test(row.follow_up_thread)||
          typeof row.follow_up_message!=='string'||!idPattern.test(row.follow_up_message))return {unverified:true};
       try{
        const endpoint='https://gmail.googleapis.com/gmail/v1/users/me/threads/'+encodeURIComponent(row.follow_up_thread);
        const params=new URLSearchParams({format:'metadata',metadataHeaders:'Subject',fields:'messages(id,labelIds,internalDate,payload(headers))'});
        const response=await http(endpoint+'?'+params,{headers:{Authorization:'Bearer '+grant.token}});
        if(response.status===401||response.status===403)return {reconnect:true};
        if(!response.ok)return {unverified:true};
        const {messages}=await response.json();
        const state=followUpThreadState(messages,row.follow_up_message,row.follow_up_due,Date.now());
        if(state==='closed')return null;
        if(state!=='waiting'&&state!=='due')return {unverified:true};
        const sent=messages.find(m=>m.id===row.follow_up_message);
        const title=(sent?.payload?.headers||[]).find(x=>x.name?.toLowerCase()==='subject')?.value;
        return {thread:row.follow_up_thread,title:typeof title==='string'?title.slice(0,200):'(No subject)',state,due:row.follow_up_due};
       }catch{return {unverified:true}}
      }));
      for(const x of results){
       if(x?.reconnect)return json({reconnect:true});
       if(x?.unverified)unverified++;
       else if(x&&!seen.has(x.thread)){items.push(x);seen.add(x.thread);}
      }
     }
     return json({service:'gmail',items,more,unverified});
    }
    // Older logs did not store metadata. Recover only the exact outbound message
    // saved in a confirmed receipt for this user and the currently linked mailbox.
    // No subject/time matching, thread guesses, bodies, or arbitrary client IDs.
    async function recoverHistory(grant){
     if(service!=='gmail'||!grant.token||!(grant.until>Date.now()))return json({reconnect:true});
     const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
     const old=await db('eazn_activity_history',{...mine,operation:'eq.mail-send',status:'eq.completed',
      or:'(action_context.is.null,recipient_addresses.is.null)',select:'request_id,provider,action_context,recipient_addresses',
      order:'event_at.desc',limit:'50'});
     const candidates=old.filter(r=>uuid.test(r.request_id)&&(!r.provider||r.provider==='gmail'));
     if(!candidates.length)return json({recovered:0,eligible:0});
     const receipts=await db('eazn_action_receipts',{...mine,status:'eq.sent',follow_up_subject:'eq.'+link.subject,
      request_id:'in.('+candidates.map(r=>r.request_id).join(',')+')',follow_up_message:'not.is.null',
      select:'request_id,follow_up_message,follow_up_thread',limit:'50'});
     const eligible=receipts.filter(r=>gmailMessageId(r.follow_up_message)&&candidates.some(x=>x.request_id===r.request_id));
     let recovered=0;
     for(let i=0;i<Math.min(eligible.length,10);i+=4){
      const results=await Promise.all(eligible.slice(i,Math.min(i+4,10)).map(async r=>{
       try{
        const params=new URLSearchParams({format:'metadata',fields:'id,threadId,labelIds,payload(headers)'});
        params.append('metadataHeaders','Subject');params.append('metadataHeaders','To');
        const response=await http('https://gmail.googleapis.com/gmail/v1/users/me/messages/'+encodeURIComponent(r.follow_up_message)+'?'+params,{headers:{Authorization:'Bearer '+grant.token}});
        if(response.status===401||response.status===403)return 'reconnect';
        if(!response.ok)return false;
        const m=await response.json();
        if(m.id!==r.follow_up_message||!m.labelIds?.includes('SENT')||(r.follow_up_thread&&m.threadId!==r.follow_up_thread))return false;
        const saved=candidates.find(x=>x.request_id===r.request_id);
        const header=name=>m.payload?.headers?.find(h=>h.name?.toLowerCase()===name)?.value;
        const match={...mine,request_id:'eq.'+r.request_id,operation:'eq.mail-send',status:'eq.completed'};
        const patch={};
        const subject=header('subject'),to=header('to');
        if(saved.action_context==null&&typeof subject==='string'&&subject.trim()){
         const context=activityMetadata(null,subject).action_context;
         if(context){patch.action_context=context;match.action_context='is.null';}
        }
        if(saved.recipient_addresses==null&&typeof to==='string'){
         const list=mailRecipients(to.replace(/\r\n[ \t]+/g,' '));
         if(list){patch.recipient_addresses=list;match.recipient_addresses='is.null';}
        }
        if(!Object.keys(patch).length)return false;
        if(saved.provider==null){patch.provider='gmail';match.provider='is.null';}
        return (await db('eazn_activity_history',match,'PATCH',patch)).length>0;
       }catch{return false}
      }));
      recovered+=results.filter(x=>x===true).length;
      if(results.includes('reconnect'))return json({reconnect:true,recovered,eligible:eligible.length});
     }
     return json({recovered,eligible:eligible.length,more:eligible.length>10});
    }
    async function readMail(grant,issue,saved=false){
     if(!grant.token || !Number.isFinite(grant.until)||grant.until<=Date.now())return json({reconnect:true});
     try{
      const inboxCtx=purpose=>({user_id:id,subject:link.subject,ticket:link.linked_at,purpose:'gmail-inbox-'+purpose});
      const todoCtx={user_id:id,subject:link.subject,ticket:'v1',purpose:'gmail-inbox-todo-v1'};
      if(options?.taskBookmark!==undefined){
       if(typeof options.taskBookmark!=='string'||options.taskBookmark.length>4096)return json({error:'invalid_message'},400);
       const proof=JSON.parse(await protect(client_secret+'|'+key,todoCtx,options.taskBookmark,true));
       if(!gmailMessageId(proof.id))return json({error:'invalid_message'},400);
       const response=await http('https://gmail.googleapis.com/gmail/v1/users/me/messages/'+encodeURIComponent(proof.id)+'?format=full&fields=id,threadId,internalDate,labelIds,payload,snippet',{headers:{Authorization:'Bearer '+grant.token}});
       if(response.status===401||response.status===403)return json({reconnect:true});
       if(!response.ok)throw Error();
       const m=await response.json();if(m.id!==proof.id||m.labelIds?.includes('DRAFT'))throw Error();
       const header=name=>m.payload?.headers?.find(h=>h.name?.toLowerCase()===name)?.value||'';
       const parsed=gmailBody(m.payload),mail={id:m.threadId||m.id,messageId:m.id,title:header('subject')||'(No subject)',from:header('from'),date:m.internalDate,bodyContext:parsed.body.slice(0,4000),sent:m.labelIds?.includes('SENT')===true};
       const recipient=mail.from.match(/<([^<>]+)>\s*$/)?.[1]||mail.from.trim();
       if(!mail.sent&&recipient&&header('message-id')&&m.threadId){
        mail.replyProof=await protect(client_secret+'|'+key,{user_id:id,subject:link.subject,ticket:link.linked_at,purpose:'reply-source'},JSON.stringify({id:m.id,title:mail.title,recipient,from:mail.from.slice(0,300),threadId:m.threadId,messageId:header('message-id'),references:header('references').slice(-3000),until:Date.now()+3600000}));
        const draft=makeDraft(mail,{optional:true});if(draft)mail.builtInDraft={version:4,...draft};
        const receipts=await db('eazn_action_receipts',{...mine,status:'eq.sent',reply_account:'eq.'+link.subject,reply_source:'eq.'+m.id,select:'reply_recipient,follow_up_due',order:'created_at.desc',limit:'1'});
        if(receipts?.length){mail.replyState=receipts[0].follow_up_due?'awaiting':'sent';mail.replyRecipient=receipts[0].reply_recipient;}
       }
       return json({service:'gmail',...parsed,mail});
      }
      if(options?.bodyProof!==undefined){
       if(typeof options.bodyProof!=='string'||options.bodyProof.length>16384)return json({error:'invalid_message'},400);
       let proof;
       try{proof=JSON.parse(await protect(client_secret+'|'+key,inboxCtx('body-v1'),options.bodyProof,true));}catch{return json({error:'invalid_message'},400)}
       if(!gmailMessageId(proof.id)||proof.until<=Date.now())return json({error:'invalid_message'},400);
       const response=await http('https://gmail.googleapis.com/gmail/v1/users/me/messages/'+encodeURIComponent(proof.id)+'?format=full&fields=id,payload',
        {headers:{Authorization:'Bearer '+grant.token}});
       if(response.status===401||response.status===403)return json({reconnect:true});
       if(!response.ok)throw Error();
       const message=await response.json();
       if(message.id!==proof.id)throw Error();
       return json({service:'gmail',...gmailBody(message.payload)});
      }
      const previewOptions={...(options||{})};
      delete previewOptions.providerCursor;
      const paged=previewOptions.paged===true&&previewOptions.summary===true;
      const queryKey=JSON.stringify([previewOptions.filter||'recent',previewOptions.sender||'',previewOptions.count??5,previewOptions.after??null,previewOptions.before??null,previewOptions.brief===true]);
      if(previewOptions.cursor!==undefined&&previewOptions.cursor!==null){
       if(!paged||typeof previewOptions.cursor!=='string'||previewOptions.cursor.length>16384)return json({error:'invalid_page'},400);
       let proof;
       try{proof=JSON.parse(await protect(client_secret+'|'+key,inboxCtx('page-v1'),previewOptions.cursor,true));}catch{return json({error:'invalid_page'},400)}
       if(proof.until<=Date.now()||proof.queryKey!==queryKey||!cursorValue(proof.providerCursor))return json({error:'invalid_page'},400);
       previewOptions.providerCursor=proof.providerCursor;
      }
      const data=await preview('gmail',grant.token,previewOptions);
      if(paged){
       data.cursor=data.providerCursor?await protect(client_secret+'|'+key,inboxCtx('page-v1'),JSON.stringify({providerCursor:data.providerCursor,queryKey,until:Date.now()+3600000})):null;
       delete data.providerCursor;
       for(const item of data.items)if(gmailMessageId(item.messageId))
        item.bodyProof=await protect(client_secret+'|'+key,inboxCtx('body-v1'),JSON.stringify({id:item.messageId,until:Date.now()+3600000}));
      }
      if(previewOptions.filter==='sent'){
       // Sent view is read-only. No inbox response proofs, draft generation, or follow-up writes.
       if(issue){data.pass=await protect(client_secret,await context(),JSON.stringify(grant));data.until=grant.until;}
       return json({service:'gmail',saved,...data});
      }
      const proofContext={user_id:id,subject:link.subject,ticket:link.linked_at,purpose:'reply-source'};
      const proofFor=async (item,meta,recipient)=>{
       recipient=recipient?.match(/<([^<>]+)>\s*$/)?.[1]||recipient?.trim();
       if(!recipient||!meta?.messageId||!meta.threadId)return;
       item.replyProof=await protect(client_secret+'|'+key,proofContext,JSON.stringify({
        id:item.messageId,title:item.title,recipient,from:typeof item.from==='string'?item.from.slice(0,300):recipient,threadId:meta.threadId,messageId:meta.messageId,
        references:(meta.references||'').slice(-3000),until:Date.now()+3600000}));
      };
      for(const item of data.items){
       const {replyMeta}=item;
       if(gmailMessageId(item.messageId))item.taskBookmark=await protect(client_secret+'|'+key,todoCtx,JSON.stringify({id:item.messageId}));
       delete item.replyMeta;
       await proofFor(item,replyMeta,item.from);
       if(item.replyProof){
        const draft=makeDraft(item,{optional:true});
        if(draft)item.builtInDraft={version:4,...draft};
       }
      }
      try{
       const ids=data.items.map(x=>x.messageId).filter(x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x));
       if(ids.length){
        const receipts=await db('eazn_action_receipts',{...mine,status:'eq.sent',reply_account:'eq.'+link.subject,
         reply_source:'in.('+ids.join(',')+')',select:'reply_source,reply_recipient,follow_up_due,follow_up_thread,follow_up_message,request_id',
         order:'created_at.desc'});
        const seen=new Set();
        for(const row of receipts){
         if(seen.has(row.reply_source))continue;
         seen.add(row.reply_source);
         const item=data.items.find(x=>x.messageId===row.reply_source);
         if(!item)continue;
         let awaiting=!!row.follow_up_due;
         if(awaiting&&row.follow_up_thread&&row.follow_up_message){
          try{
           const response=await http('https://gmail.googleapis.com/gmail/v1/users/me/threads/'+encodeURIComponent(row.follow_up_thread)+
            '?format=metadata&fields=messages(id,labelIds,internalDate)',{headers:{Authorization:'Bearer '+grant.token}});
           if(response.ok){
            const {messages}=await response.json();
            if(followUpThreadState(messages,row.follow_up_message,row.follow_up_due,Date.now())==='closed'){
             awaiting=false;
             await db('eazn_action_receipts',{...mine,request_id:'eq.'+row.request_id},'PATCH',{follow_up_due:null});
            }
           }
          }catch{}
         }
         item.replyState=awaiting?'awaiting':'sent';
         item.replyRecipient=row.reply_recipient;
        }
        // Older tracked replies have a thread ID but no original message ID.
        const threads=[...new Set(data.items.filter(x=>!x.replyState).map(x=>x.id))]
          .filter(x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x));
        if(threads.length){
         const old=await db('eazn_action_receipts',{...mine,status:'eq.sent',follow_up_subject:'eq.'+link.subject,
          reply_source:'is.null',follow_up_thread:'in.('+threads.join(',')+')',
          select:'request_id,follow_up_thread,follow_up_message,follow_up_due',limit:'25'});
         for(const row of old){
          try{
           const response=await http('https://gmail.googleapis.com/gmail/v1/users/me/threads/'+encodeURIComponent(row.follow_up_thread)+
            '?format=metadata&metadataHeaders=To&metadataHeaders=From&fields=messages(id,labelIds,internalDate,payload(headers))',
            {headers:{Authorization:'Bearer '+grant.token}});
           if(!response.ok)continue;
           const {messages}=await response.json(),sent=messages?.find(m=>m.id===row.follow_up_message);
           if(!sent?.labelIds?.includes('SENT'))continue;
           const h=(m,n)=>m.payload?.headers?.find(x=>x.name.toLowerCase()===n)?.value||'';
           const addr=v=>(v.match(/<([^<>]+)>\s*$/)?.[1]||v).trim().toLowerCase();
           const recipient=addr(h(sent,'to')),before=Number(sent.internalDate);
           if(!recipient||!Number.isFinite(before))continue;
           const previous=messages.filter(m=>m.labelIds?.includes('INBOX')&&Number(m.internalDate)<before&&addr(h(m,'from'))===recipient)
            .sort((a,b)=>Number(b.internalDate)-Number(a.internalDate))[0];
           const item=data.items.find(x=>x.messageId===previous?.id&&addr(x.from||'')===recipient&&!x.replyState);
           if(!item)continue;
           const closed=row.follow_up_due&&followUpThreadState(messages,row.follow_up_message,row.follow_up_due,Date.now())==='closed';
           item.replyState=row.follow_up_due&&!closed?'awaiting':'sent';item.replyRecipient=item.from;
           if(closed)await db('eazn_action_receipts',{...mine,request_id:'eq.'+row.request_id},'PATCH',{follow_up_due:null});
          }catch{}
         }
        }
       }
      }catch{}
      try{
       const due=await db('eazn_action_receipts',{...mine,status:'eq.sent',follow_up_subject:'eq.'+link.subject,
        follow_up_due:'not.is.null',select:'request_id,follow_up_thread,follow_up_message,follow_up_due',
        order:'follow_up_due.asc',limit:'10'});
       const headers={Authorization:'Bearer '+grant.token};
       const tracked=(await Promise.all(due.map(async row=>{
        try{
         const response=await http('https://gmail.googleapis.com/gmail/v1/users/me/threads/'+encodeURIComponent(row.follow_up_thread)+
          '?format=metadata&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Message-ID&metadataHeaders=References&fields=messages(id,labelIds,internalDate,payload(headers))',{headers});
         if(!response.ok)return null;
         const {messages}=await response.json();
         const state=followUpThreadState(messages,row.follow_up_message,row.follow_up_due,Date.now());
         if(state==='closed'){
          await db('eazn_action_receipts',{...mine,request_id:'eq.'+row.request_id},'PATCH',{follow_up_due:null});
          return null;
         }
         if(state!=='due'&&state!=='waiting')return null;
         const sent=messages.find(m=>m.id===row.follow_up_message);
         const h=name=>sent.payload?.headers?.find(x=>x.name.toLowerCase()===name)?.value||'';
         const item={messageId:sent.id,id:row.follow_up_thread,title:h('subject'),to:h('to'),due:row.follow_up_due};
         await proofFor(item,{threadId:row.follow_up_thread,messageId:h('message-id'),references:h('references')},item.to);
         return {state,item};
        }catch{return null}
       }))).filter(Boolean);
       data.followUps=tracked.filter(x=>x.state==='due').map(x=>x.item);
       data.awaitingReplies=tracked.filter(x=>x.state==='waiting').map(x=>x.item);
      }catch{}
      if(issue){
       data.pass=await protect(client_secret,await context(),JSON.stringify(grant));
       data.until=grant.until;
      }
      return json({service:'gmail',saved,...data});
     }catch(err){
      if(err.status===401||err.status===403)return json({reconnect:true});
      return json({error:'preview_unavailable'},502);
     }
    }
    const column=service==='calendar'?'calendar_sealed':'gmail_sealed';
    const savedContext={user_id:id,subject:link.subject,purpose:'saved-'+service+'-v1',ticket:link.linked_at};
    const sealKey=client_secret+'|'+key;
    const setSaved=async value=>{
     const match={...mine,subject:'eq.'+link.subject,linked_at:'eq.'+link.linked_at,select:'user_id'};
     const updated=await db(links,match,'PATCH',{[column]:value?await protect(sealKey,savedContext,value):null});
     if(!updated.length)throw Error('Link changed');
    };
    if(action==='forget'){
     await db(requests,{...mine,purpose:'eq.'+service},'DELETE');
     await setSaved(null);
     return json({connected:true,email:link.email,saved:service!=='gmail'&&!!link.gmail_sealed,calendarSaved:service!=='calendar'&&!!link.calendar_sealed});
    }
    if(action==='saved'||service==='gmail'&&['notify','booking-offer','briefing','history-recover'].includes(action)){
     if(!link[column])return action==='notify'?json({connectRequired:true}):json({reconnect:true});
     let refresh;
     try{refresh=await protect(sealKey,savedContext,link[column],true)}
     catch{return json({reconnect:true})}
     const refreshed=await http('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
       client_id,client_secret,grant_type:'refresh_token',refresh_token:refresh
     })});
     const grant=await refreshed.json();
     if(!refreshed.ok){
      if(grant.error==='invalid_grant'){
       await setSaved(null);
       return json({reconnect:true});
      }
      return json({error:'temporary_failure'},503);
     }
     if(!grant.access_token||!grant.scope?.split(' ').includes(scopes[service]))return json({reconnect:true});
     const identity=await http('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+grant.access_token}});
     if(!identity.ok)return json({error:'identity_check_failed'},503);
     const verified=await identity.json();
     if(!verified.email_verified||verified.sub!==link.subject)return json({reconnect:true});
     if(service==='calendar'){
      const data=await preview(service,grant.access_token,options);
      return json({service,...data,calendarSaved:true});
     }
     if(action==='history-recover')return await recoverHistory({token:grant.access_token,until:Date.now()+Number(grant.expires_in)*1000});
     if(action==='briefing')return await briefingFollowups({token:grant.access_token,until:Date.now()+Number(grant.expires_in)*1000});
     if(action==='booking-offer')return await inspectBooking({token:grant.access_token,until:Date.now()+Number(grant.expires_in)*1000});
     if(action==='notify'){
      try{return json({service,...await inboxNotice('gmail',grant.access_token,options?.details===true,options?.day)})}
      catch{return json({error:'inbox_unavailable'},502)}
     }
     return await readMail({token:grant.access_token,until:Date.now()+Number(grant.expires_in)*1000},false);
    }
    if(['reuse','notify-reuse','booking-offer-reuse','briefing-reuse','history-recover-reuse'].includes(action) && service==='gmail'){
     if(typeof pass!=='string'||pass.length>16384)return json({},400);
     let grant;
     try{grant=JSON.parse(await protect(client_secret,await context(),pass,true))}
     catch{return json({reconnect:true})}
     if(action==='booking-offer-reuse')return await inspectBooking(grant);
     if(action==='history-recover-reuse')return await recoverHistory(grant);
     if(action==='briefing-reuse')return await briefingFollowups(grant);
     if(action==='notify-reuse'){
      if(!grant.token||!(grant.until>Date.now()))return json({reconnect:true});
      try{return json({service,...await inboxNotice('gmail',grant.token,options?.details===true,options?.day)})}
      catch{return json({error:'inbox_unavailable'},502)}
     }
     return await readMail(grant,false);
    }
    if(action==='read' && valid(ticket)){
     const [row]=await db(requests,{...mine,ticket:'eq.'+await digest(ticket),purpose:'eq.'+service,
       expires_at:'gt.'+new Date().toISOString(),subject:'eq.'+link.subject},'DELETE');
     if(!row)return json({pending:true});
     const token=await protect(client_secret,row,row.sealed,true);
     if(service==='calendar' && row.keep_calendar){
      const grant=JSON.parse(token);
      if(!grant.refresh||!grant.token||keep!==true||grant.until<=Date.now())return json({reconnect:true});
      await setSaved(grant.refresh);
      return json({service,...await preview(service,grant.token,options),calendarSaved:true});
     }
     if(service==='gmail' && token.startsWith('{')){
      const {refresh,...grant}=JSON.parse(token);
      if(row.keep_mail && keep===true && refresh){
       await setSaved(refresh);
       return await readMail(grant,false,true);
      }
      return await readMail(grant,reuse===true);
     }
     const data=await preview(service,token,options);
     return json({service,...data});
    }
    if(action!=='start')return json({},400);
   }else if(link)return json({connected:true,email:link.email,saved:!!link.gmail_sealed,calendarSaved:!!link.calendar_sealed});
   if(action==='status')return json({connected:false,ready});
   if(!ready)return json({},503);
   if(action==='start'){
    const persistent=service!=='identity' && keep===true;
    const state=random(), verifier=random(), proof=random();
    await db(requests,{expires_at:'lte.'+new Date().toISOString()},'DELETE');
    await db(requests,{},'POST',{user_id:id,state:await digest(state),verifier,ticket:await digest(proof),
      expires_at:new Date(Date.now()+600000).toISOString(),subject:null,email:null,purpose:service,sealed:null,keep_mail:persistent&&service==="gmail",keep_calendar:persistent&&service==="calendar"});
    const args=new URLSearchParams({client_id,redirect_uri,response_type:'code',scope:service==='identity'?'openid email':'openid email '+scopes[service],prompt:persistent?'consent select_account':'select_account',access_type:persistent?'offline':'online',
       state,code_challenge:await digest(verifier),code_challenge_method:'S256'});
    return json({url:'https://accounts.google.com/o/oauth2/v2/auth?'+args,ticket:proof});
   }
   if(!valid(ticket)||!['review','confirm'].includes(action))return json({},400);
   const [row]=await db(requests,{...mine,purpose:'eq.identity',ticket:'eq.'+await digest(ticket),expires_at:'gt.'+new Date().toISOString(),
      subject:'not.is.null',select:'subject,email'},action==='confirm'?'DELETE':'GET');
   if(!row)return json({pending:true});
   if(action==='review')return json({review:row.email});
   await db(links,{},'POST',{user_id:id,subject:row.subject,email:row.email});
   return json({connected:true,email:row.email});
  }catch{return json({error:'connection_failed'},400)}
 }
 async function callback(req){
  let message='Google verified. Return to the original EazN tab and click Check connection.';
  const finish=ok=>new Response(ok?message:'Connection incomplete. Return to EazN and try again.',{headers:{...headers,'Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff'},status:ok?200:400});
  try{
   const args=new URL(req.url).searchParams, state=args.get('state'),code=args.get('code');
   if(!ready||req.method!=='GET'||!valid(state)||!code||args.has('error'))return finish(false);
   const filter={state:'eq.'+await digest(state),expires_at:'gt.'+new Date().toISOString(),subject:'is.null'};
   const [row]=await db(requests,{...filter,select:'verifier,purpose,user_id,ticket,keep_mail,keep_calendar'});
   if(!row){
    // A browser may revisit the redirect after the authorization code was used.
    const [complete]=await db(requests,{state:filter.state,expires_at:filter.expires_at,
     purpose:'eq.outlook-calendar',subject:'not.is.null',sealed:'not.is.null',select:'purpose'});
    if(complete){message='Outlook read access verified. Return to EazN and check the connection.';return finish(true)}
    return finish(false);
   }
   if(['google-create','outlook-create','outlook-calendar','outlook-inbox','google-mail','outlook-mail'].includes(row.purpose)){
    const ms=row.purpose.startsWith('outlook-');
    if(row.purpose==='google-mail'&&!await composeReviewAllowed(base,key,row.user_id))return finish(false);
    if(ms&&!msReady)return finish(false);
    const token=await http(ms?msBase+'token':'https://oauth2.googleapis.com/token',{method:'POST',
     body:new URLSearchParams({client_id:ms?msId:client_id,client_secret:ms?msSecret:client_secret,code,redirect_uri,code_verifier:row.verifier,grant_type:'authorization_code'})});
    if(!token.ok)return finish(false);
    const {access_token,scope,expires_in,refresh_token}=await token.json();
    const required=row.purpose==='outlook-inbox'?['Mail.Read']:row.purpose==='outlook-calendar'?['Calendars.Read']:row.purpose==='outlook-mail'?['Mail.ReadWrite','Mail.Send']:
      row.purpose==='google-mail'?['https://www.googleapis.com/auth/gmail.compose']:
      [ms?'Calendars.ReadWrite':'https://www.googleapis.com/auth/calendar.events.owned'];
    if(!access_token||!(expires_in>60)||!required.every(s=>ms?hasMicrosoftScope(scope,s):scope?.split(' ').includes(s)))return finish(false);
    if((['google-create','outlook-calendar'].includes(row.purpose)&&row.keep_calendar||['google-mail','outlook-inbox'].includes(row.purpose)&&row.keep_mail)&&!refresh_token)return finish(false);
    const profile=await http(ms?'https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName':'https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+access_token}});
    if(!profile.ok)return finish(false);
    const info=await profile.json();
    const subject=ms?info.id:info.sub,email=ms?(info.mail||info.userPrincipalName):info.email;
    if(!subject||!email)return finish(false);
    if(!ms){
     const [linked]=await db(links,{user_id:'eq.'+row.user_id,select:'subject'});
     if(!info.email_verified||linked?.subject!==subject)return finish(false);
    }
    const until=Date.now()+(Math.min(3600,expires_in)-30)*1000;
    const sealed=await protect(client_secret,{...row,subject},JSON.stringify({subject,email,token:access_token,until,
      refresh:['google-create','outlook-calendar'].includes(row.purpose)&&row.keep_calendar||['google-mail','outlook-inbox'].includes(row.purpose)&&row.keep_mail?refresh_token:undefined}));
    filter.expires_at='gt.'+new Date().toISOString();
    const patch={subject,email,verifier:'',sealed,expires_at:new Date(Math.min(until,Date.now()+600000)).toISOString()};
    if(row.purpose==='outlook-calendar'){
     // Verify the stored row independently of the PATCH response representation.
     try{await db(requests,filter,'PATCH',patch)}catch{}
     const [saved]=await db(requests,{state:filter.state,subject:'eq.'+subject,
      expires_at:'gt.'+new Date().toISOString(),sealed:'not.is.null',select:'purpose'});
     message='Outlook read access verified. Return to EazN and check the connection.';
     return finish(saved?.purpose==='outlook-calendar');
    }
    const saved=await db(requests,filter,'PATCH',patch);
    message=row.purpose==='outlook-inbox'?'Outlook inbox permission verified. Return to EazN and check the connection.':row.purpose.endsWith('-mail')?'Mail access verified. Return to EazN to review and confirm. Nothing has been sent.':
      row.purpose==='outlook-calendar'?'Outlook read access verified. Return to EazN and check the connection.':
      'Calendar access verified. Return to EazN to review and confirm. Nothing has been scheduled.';
    return finish(saved.length===1);
   }

   const token=await http('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
    client_id,client_secret,code,redirect_uri,code_verifier:row.verifier,grant_type:'authorization_code'})});
   if(!token.ok)return finish(false);
   const {access_token,scope,expires_in,refresh_token}=await token.json();
   if(!access_token)return finish(false);
   const info=await http('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+access_token}});
   if(!info.ok)return finish(false);
   const {sub,email,email_verified}=await info.json();
   if(!sub||!email||email_verified!==true)return finish(false);
   const patch={subject:sub,email,verifier:''};
   if(row.purpose!=='identity'){
    if(!scope?.split(' ').includes(scopes[row.purpose])||!(expires_in>30))return finish(false);
    const [link]=await db(links,{user_id:'eq.'+row.user_id,select:'subject'});
    if(!link||link.subject!==sub)return finish(false);
    // The pending request remains single-use. A Gmail grant lasts at most one hour.
    const persist=row.purpose==='calendar'?row.keep_calendar:row.keep_mail;
    if(persist && !refresh_token)return finish(false);
    const payload=(row.purpose==='gmail'||persist)?JSON.stringify({token:access_token,refresh:persist?refresh_token:undefined,until:Date.now()+(Math.min(3600,expires_in)-30)*1000}):access_token;
    patch.sealed=await protect(client_secret,{...row,subject:sub},payload);
    patch.expires_at=new Date(Date.now()+Math.min(600,expires_in-30)*1000).toISOString();
    message='Permission verified. Return to the original EazN tab and click Show preview.';
   }
   filter.expires_at='gt.'+new Date().toISOString();
   const saved=await db(requests,filter,'PATCH',patch);
   return finish(saved.length===1);
  }catch{return finish(false)}
 }
 return {connection,callback};
}
