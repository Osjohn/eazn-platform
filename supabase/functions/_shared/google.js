const origin='https://eazn.com.ng';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const json=(data,status=200)=>Response.json(data,{status,headers});
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
const digest=async value=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
const valid=value=>typeof value==='string' && /^[\w-]{43}$/.test(value);
const links='eazn_google_links', requests='eazn_google_requests';
const outlookLinks='eazn_outlook_connections';
const http=(url,opts={})=>fetch(url,{...opts,redirect:'error',signal:AbortSignal.timeout(12000)});
const msBase='https://login.microsoftonline.com/common/oauth2/v2.0/';
const scopes={
 'google-create':'openid email https://www.googleapis.com/auth/calendar.events.owned',
 'outlook-create':'openid profile email User.Read Calendars.ReadWrite',
 gmail:'https://www.googleapis.com/auth/gmail.readonly',
 calendar:'https://www.googleapis.com/auth/calendar.events.owned.readonly'
};
const bytes=s=>new TextEncoder().encode(s);
// Microsoft Graph returns UTC dateTime values without a trailing offset.
async function outlookPreview(token,options={}){
 const now=Date.now(),{from=now,to=now+7*86400000}=options||{};
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to||
    from<now-366*86400000||to>now+366*86400000||to-from>8*86400000)throw Error('Invalid calendar range');
 const params=new URLSearchParams({startDateTime:new Date(from).toISOString(),endDateTime:new Date(to).toISOString(),
  '$top':'50','$orderby':'start/dateTime','$select':'subject,start,end,isAllDay,showAs,isCancelled'+(options.includeAttendees===true?',attendees':'')});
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
  title:e.subject||'Busy',start:stamp(e.start),end:stamp(e.end),free:e.showAs==='free',allDay:!!e.isAllDay,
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
async function preview(service,token,options={}){
 const get=async url=>{
  const res=await http(url,{headers:{Authorization:'Bearer '+token}});
  if(!res.ok)throw Object.assign(Error('Google read failed'),{status:res.status});
  return res.json();
 };
 if(service==='gmail'){
  const base='https://gmail.googleapis.com/gmail/v1/users/me/messages';
  const {filter='recent',count=5,sender='',after,before}=options;
  if(!['recent','unread','today','week','important','last'].includes(filter) ||
    !Number.isInteger(count)||count<1||count>25||typeof sender!=='string'||
    !/^[\p{L}\p{M}\d ._@+'’-]{0,100}$/u.test(sender))throw Error('Invalid inbox options');
  const params=new URLSearchParams({labelIds:'INBOX',maxResults:String(count)});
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
   items.push(...await Promise.all(ids.slice(i,i+5).map(async ({id})=>{
    const m=await get(base+'/'+encodeURIComponent(id)+'?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=snippet,internalDate,labelIds,payload(headers)');
    const header=name=>m.payload?.headers?.find(h=>h.name.toLowerCase()===name)?.value||'';
    return {title:header('subject')||'(No subject)',from:header('from'),text:(m.snippet||''),date:m.internalDate,unread:m.labelIds?.includes('UNREAD')||false};
   })));
  }
  return {items:items.sort((a,b)=>Number(b.date)-Number(a.date)),more:!!result.nextPageToken};
 }
 if(service!=='calendar')throw Error();
 const now=Date.now(), ranged=!!options?.period;
 const from=ranged?options.from:now,to=ranged?options.to:now+7*86400000;
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to||
    from<now-366*86400000||to>now+366*86400000||to-from>8*86400000)throw Error('Invalid calendar range');
 const limit=ranged?50:5;
 const params=new URLSearchParams({timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),
    singleEvents:'true',orderBy:'startTime',maxResults:String(limit),fields:'nextPageToken,summary,items(summary,start,end,transparency,status'+(options.includeAttendees===true?',attendeesOmitted,attendees(displayName,email)':'')+')'});
  if(options.includeAttendees===true)params.set('maxAttendees','50');
 const result=await get('https://www.googleapis.com/calendar/v3/calendars/primary/events?'+params);
 const items=(result.items||[]).filter(e=>e.status!=='cancelled').slice(0,limit)
   .map(e=>({title:e.summary||'Busy',start:e.start,end:e.end,free:e.transparency==='transparent',
    ...(options.includeAttendees===true?{attendees:(e.attendees||[]).slice(0,50).map(a=>[a.displayName,a.email].filter(Boolean).join(' ')),attendeesIncomplete:!!e.attendeesOmitted}:{})}));
  return {items,more:!!result.nextPageToken||items.some(e=>e.attendeesIncomplete)};
}

export function createGoogle(env){
 const base=env('SUPABASE_URL'), key=env('SUPABASE_SERVICE_ROLE_KEY');
 const client_id=env('GOOGLE_CLIENT_ID'), client_secret=env('GOOGLE_CLIENT_SECRET');
 const redirect_uri=base+'/functions/v1/google-oauth-callback';
 const msId=env('MICROSOFT_CLIENT_ID'),msSecret=env('MICROSOFT_CLIENT_SECRET'),msReady=!!(msId&&msSecret);
 const ready=!!(client_id?.endsWith('.apps.googleusercontent.com') && client_secret && key);
 async function db(table,query,method='GET',body){
   const res=await http(base+'/rest/v1/'+table+'?'+new URLSearchParams(query),{
    method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',
    Prefer:'return=representation'+([requests,outlookLinks].includes(table) && method==='POST'?',resolution=merge-duplicates':'')},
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
   const {id}=await auth.json();
   if(!id)return json({},401);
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
   if(!['identity','gmail','calendar','google-create','outlook-create','outlook-calendar'].includes(service))return json({},400);
   const mine={user_id:'eq.'+id};
   if(action==='disconnect'){
    await db(requests,mine,'DELETE');
    await db(links,mine,'DELETE');
    return json({connected:false,ready});
   }
   const [link]=await db(links,{...mine,select:'email,subject,linked_at,gmail_sealed,calendar_sealed'});
   if(service==='outlook-calendar'){
    if(!msReady||!key||!client_secret)return json({unavailable:true});
    const ctx={user_id:id,subject:'outlook',ticket:await session(),purpose:service};
    const secret=client_secret+'|'+key;
    const savedCtx=subject=>({user_id:id,subject,ticket:'v1',purpose:'outlook-saved-v1'});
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
   if(service==='google-create'||service==='outlook-create'){
    const ms=service==='outlook-create';
    if(!ready||ms&&!msReady)return json({unavailable:true});
    if(!ms&&!link)return json({linkRequired:true});
    if(action==='start'){
     const state=random(),verifier=random(),proof=random();
     await db(requests,{expires_at:'lte.'+new Date().toISOString()},'DELETE');
     await db(requests,{},'POST',{user_id:id,state:await digest(state),verifier,ticket:await digest(proof),
       expires_at:new Date(Date.now()+600000).toISOString(),subject:null,email:null,purpose:service,sealed:null,keep_mail:false,keep_calendar:false});
     const args=new URLSearchParams({client_id:ms?msId:client_id,redirect_uri,response_type:'code',
       scope:scopes[service],prompt:'select_account',state,code_challenge:await digest(verifier),code_challenge_method:'S256'});
     if(!ms){args.set('access_type','online');args.set('login_hint',link.email)}
     return json({url:(ms?msBase+'authorize':'https://accounts.google.com/o/oauth2/v2/auth')+'?'+args,ticket:proof});
    }
    const secret=client_secret+'|'+key;
    const ctx={user_id:id,subject:ms?'outlook':link.subject,ticket:await session(),purpose:service+(ms?'':':'+link.linked_at)};
    if(action==='authorize'&&valid(ticket)){
     const [row]=await db(requests,{...mine,purpose:'eq.'+service,ticket:'eq.'+await digest(ticket),subject:ms?'not.is.null':'eq.'+link.subject,
       expires_at:'gt.'+new Date().toISOString()},'DELETE');
     if(!row)return json({pending:true});
     const grant=await protect(client_secret,row,row.sealed,true);
     const {email,until}=JSON.parse(grant);
     return json({email,until,pass:await protect(secret,ctx,grant)});
    }
    if(!['prepare','create'].includes(action)||typeof pass!=='string'||pass.length>32000)return json({},400);
    let grant;
    try{grant=JSON.parse(await protect(secret,ctx,pass,true))}catch{return json({reconnect:true})}
    if(!(grant.until>Date.now())||!grant.token||(!ms&&grant.subject!==link.subject))return json({reconnect:true});
    const {title,description,start,end,requestId}=options||{};
    if(typeof title!=='string'||!title.trim()||title.length>160||typeof description!=='string'||description.length>4000||
      !Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>8640000000000000||
      typeof requestId!=='string'||!(/^[a-f0-9-]{36}$/i.test(requestId)))return json({invalid:true},400);
    const details={title,description,start,end,requestId};
    const binding={...ctx,purpose:ctx.purpose+':review:'+await digest(pass)};
    if(action==='prepare'){
     const proof=await protect(secret,binding,JSON.stringify({hash:await digest(JSON.stringify(details)),expires:Date.now()+600000}));
     return json({proof,email:grant.email});
    }
    if(confirmed!==true||typeof ticket!=='string'||ticket.length>1024)return json({},400);
    try{
     const review=JSON.parse(await protect(secret,binding,ticket,true));
     if(review.expires<=Date.now()||review.hash!==await digest(JSON.stringify(details)))return json({review:true});
    }catch{return json({review:true})}
    const hash=await crypto.subtle.digest('SHA-256',bytes(JSON.stringify([id,grant.subject,requestId])));
    const eid=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    const time=t=>new Date(t).toISOString();
    const utc=t=>({dateTime:time(t).slice(0,-1),timeZone:'UTC'});
    const data=ms?{subject:title,body:{contentType:'text',content:description},start:utc(start),end:utc(end),transactionId:eid}:
      {id:eid,summary:title,description,start:{dateTime:time(start)},end:{dateTime:time(end)}};
    const endpoint=ms?'https://graph.microsoft.com/v1.0/me/events':'https://www.googleapis.com/calendar/v3/calendars/primary/events';
    const authHeaders={Authorization:'Bearer '+grant.token,'Content-Type':'application/json'};
    try{
     let res=await http(endpoint,{method:'POST',headers:authHeaders,body:JSON.stringify(data)});
     if(res.status===401||res.status===403)return json({reconnect:true});
     if(!ms&&res.status===409)res=await http(endpoint+'/'+eid,{headers:authHeaders});
     if(!res.ok)return json({uncertain:true});
     const saved=await res.json();
     if(!saved.id||!ms&&(saved.id!==eid||saved.status==='cancelled'||saved.summary!==title||Date.parse(saved.start?.dateTime)!==start||Date.parse(saved.end?.dateTime)!==end))return json({uncertain:true});
     return json({created:true,email:grant.email});
    }catch{return json({uncertain:true})}
   }
   if(service!=='identity'){
    if(!link||!ready)return json({},403);
    const context=async()=>({user_id:id,subject:link.subject,ticket:await session(),purpose:'gmail-tab:'+link.linked_at});
    async function readMail(grant,issue,saved=false){
     if(!grant.token || !Number.isFinite(grant.until)||grant.until<=Date.now())return json({reconnect:true});
     try{
      const data=await preview('gmail',grant.token,options);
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
    if(action==='saved'){
     if(!link[column])return json({reconnect:true});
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
     return await readMail({token:grant.access_token,until:Date.now()+Number(grant.expires_in)*1000},false);
    }
    if(action==='reuse' && service==='gmail'){
     if(typeof pass!=='string'||pass.length>16384)return json({},400);
     let grant;
     try{grant=JSON.parse(await protect(client_secret,await context(),pass,true))}
     catch{return json({reconnect:true})}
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
   if(row.purpose==='google-create'||row.purpose==='outlook-create'||row.purpose==='outlook-calendar'){
    const ms=row.purpose.startsWith('outlook-');
    if(ms&&!msReady)return finish(false);
    const token=await http(ms?msBase+'token':'https://oauth2.googleapis.com/token',{method:'POST',
     body:new URLSearchParams({client_id:ms?msId:client_id,client_secret:ms?msSecret:client_secret,code,redirect_uri,code_verifier:row.verifier,grant_type:'authorization_code'})});
    if(!token.ok)return finish(false);
    const {access_token,scope,expires_in,refresh_token}=await token.json();
    const required=row.purpose==='outlook-calendar'?'Calendars.Read':ms?'Calendars.ReadWrite':'https://www.googleapis.com/auth/calendar.events.owned';
    if(!access_token||!(expires_in>60)||!scope?.split(' ').includes(required))return finish(false);
    if(row.purpose==='outlook-calendar'&&row.keep_calendar&&!refresh_token)return finish(false);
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
      refresh:row.purpose==='outlook-calendar'&&row.keep_calendar?refresh_token:undefined}));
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
    message=row.purpose==='outlook-calendar'?'Outlook read access verified. Return to EazN and check the connection.':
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
