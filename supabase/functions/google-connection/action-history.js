export function activityLink(provider, value) {
  if(typeof value!=='string'||value.length>2048) return null;
  try{
    const u=new URL(value);
    if(u.protocol!=='https:'||u.username||u.password||u.port) return null;
    if(provider==='gmail'&&u.hostname==='mail.google.com'&&u.pathname==='/mail/'&&
      !u.search&&/^#all\/[A-Za-z0-9_-]{1,128}$/.test(u.hash)) return u.href;
    if(provider==='google-calendar'&&u.hostname==='calendar.google.com'&&
      ['/calendar/event','/calendar/u/0/r/eventedit'].includes(u.pathname)&&u.searchParams.has('eid')&&!u.hash) return u.href;
    if(provider==='outlook'&&['outlook.office.com','outlook.office365.com','outlook.live.com'].includes(u.hostname)&&
      ((u.pathname==='/owa/'&&u.searchParams.get('path')==='/calendar/item'&&u.searchParams.has('itemid'))||u.pathname.startsWith('/calendar/item/'))) return u.href;
    return null;
  }catch{return null}
}
export const activityStatus=response=>[400,401,403,404,422].includes(response.status)?'failed':'unconfirmed';
export function activityMetadata(actorEmail,context) {
 const clean=value=>typeof value==='string'?value.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/gu,' ').trim():'';
 const actor=clean(actorEmail);
 return {
  actor_email:actor&&Array.from(actor).length<=320?actor:null,
  action_context:Array.from(clean(context)).slice(0,160).join('')||null,
 };
}
export function makeHistory(base,key){
 return async function record(user,request,operation,provider,status,link,actorEmail,context,recipients){
  try{
   const query=new URLSearchParams({on_conflict:'user_id,operation,request_id'});
   const metadata=activityMetadata(actorEmail,context);
   if(operation==='mail-send'&&Array.isArray(recipients)&&recipients.length>=1&&recipients.length<=50&&recipients.every(x=>typeof x==='string'&&x.length<=254&&!/[\r\n]/.test(x)))metadata.recipient_addresses=recipients;
   const row={user_id:user,request_id:request,operation,provider,status,...metadata,
    result_url:status==='completed'?activityLink(provider,link):null};
   const body=JSON.stringify(row);
   const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'return=minimal,resolution=ignore-duplicates'};
   const endpoint=base+'/rest/v1/eazn_activity_history?';
   const added=await fetch(endpoint+query,{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(1800)});
   if(status==='completed'&&added.ok){
    // A subsequent verified provider success can improve an uncertain row, never the reverse.
    const match=new URLSearchParams({user_id:'eq.'+user,request_id:'eq.'+request,operation:'eq.'+operation,status:'neq.completed'});
    await fetch(endpoint+match,{method:'PATCH',headers:{...headers,Prefer:'return=minimal'},
      body:JSON.stringify({status,...metadata,result_url:row.result_url,event_at:new Date().toISOString()}),redirect:'error',signal:AbortSignal.timeout(1800)});
   }
  }catch{/* Never change provider outcome because history could not be stored. */}
 };
}
