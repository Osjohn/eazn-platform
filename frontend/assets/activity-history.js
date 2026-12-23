"use strict";
const activityHistory=(()=>{
  const el=id=>document.getElementById(id);
  const page=el('activityHistory'), desk=el('desk'), back=el('activityHistoryBack');
  const status=el('activityHistoryStatus');
  const list=el('activityHistoryList'),recovery=el('activityRecovery'),recover=el('activityRecover'),recoveryStatus=el('activityRecoveryStatus');
  let recovering=false;
  const translate=s=>typeof eaznT==='function'?eaznT(s):s;
  const labels={
    'mail-send':{completed:'Email sent',failed:'Email send failed',unconfirmed:'Email send not confirmed'},
    'meeting-book':{completed:'Meeting booked',failed:'Meeting booking failed',unconfirmed:'Meeting booking not confirmed'},
  };
  const providers={gmail:'Gmail','google-calendar':'Google Calendar',outlook:'Outlook',zoom:'Zoom'};
  let generation=0, trigger=null;
  function resultUrl(provider,value){
    if(typeof value!=='string'||value.length>2048)return '';
    try{
      const url=new URL(value);
      if(url.protocol!=='https:'||url.username||url.password||url.port)return '';
      if(provider==='gmail'&&url.hostname==='mail.google.com'&&url.pathname==='/mail/'&&
        !url.search&&/^#all\/[A-Za-z0-9_-]{1,128}$/.test(url.hash))return url.href;
      if(provider==='google-calendar'&&url.hostname==='calendar.google.com'&&
        ['/calendar/event','/calendar/u/0/r/eventedit'].includes(url.pathname)&&url.searchParams.has('eid')&&!url.hash)return url.href;
      if(provider==='outlook'&&['outlook.office.com','outlook.office365.com','outlook.live.com'].includes(url.hostname)&&
        ((url.pathname==='/owa/'&&url.searchParams.get('path')==='/calendar/item'&&url.searchParams.has('itemid'))||url.pathname.startsWith('/calendar/item/')))return url.href;
    }catch{}
    return '';
  }
  function render(records){
    list.replaceChildren();
    if(!Array.isArray(records))throw Error();
    recovery.hidden=!records.some(r=>r?.operation==='mail-send'&&r.status==='completed'&&(!r.provider||r.provider==='gmail')&&(!r.action_context||!r.recipient_addresses?.length));
    for(const record of records){
      if(!Object.hasOwn(labels,record?.operation)||!Object.hasOwn(labels[record.operation],record.status))continue;
      const title=labels[record.operation][record.status];
      const date=new Date(record.event_at||NaN);
      if(!Number.isFinite(+date))continue;
      const item=document.createElement('li');
      const details=document.createElement('div');
      const heading=document.createElement('strong');
      heading.textContent=translate(title);
      const time=document.createElement('time');
      time.dateTime=date.toISOString();
      time.textContent=date.toLocaleString(document.documentElement.lang||undefined,{dateStyle:'medium',timeStyle:'short'});
      if(Object.hasOwn(providers,record.provider)){
        const provider=document.createElement('span');
        provider.textContent=providers[record.provider]+' · ';
        details.append(heading,provider,time);
      }else details.append(heading,time);
      const metadata=document.createElement('dl');
      function addDetail(label,value){
        const term=document.createElement('dt'), definition=document.createElement('dd');
        term.textContent=translate(label);definition.textContent=value;metadata.append(term,definition);
      }
      addDetail('Performed by',record.actor_email||translate('Your account'));
      const mail=record.operation==='mail-send';
      addDetail(mail?'Email subject':'Meeting title',record.action_context||translate(mail?'Unavailable in this history record':'Not recorded'));
      if(mail){
        const addresses=Array.isArray(record.recipient_addresses)?record.recipient_addresses.filter(a=>typeof a==='string').slice(0,50):[];
        addDetail(record.status==='completed'?'Recipients':'Intended recipients',addresses.length?addresses.join(', '):translate('Unavailable in this history record'));
      }
      details.append(metadata);
      item.append(details);
      if(record.status==='unconfirmed'){
        const note=document.createElement('small');
        note.textContent=translate('Check the provider before trying again.');
        details.append(note);
      }
      const url=record.status==='completed'?resultUrl(record.provider,record.result_url):'';
      if(url){
        const link=document.createElement('a');
        link.href=url;link.target='_blank';link.rel='noopener noreferrer';
        link.textContent=translate('Open result');
        item.append(link);
      }
      list.append(item);
    }
    status.textContent=translate(list.childElementCount?'Showing your most recent recorded actions.':'No recorded actions yet.');
  }
  async function load(){
    const owner=activeId, rev=++generation;
    if(!owner||!token||page.hidden)return;
    list.replaceChildren();
    status.textContent=translate('Loading activity…');
    const stillOpen=()=>owner===activeId&&rev===generation&&!page.hidden;
    try{
      let data;
      const tail='&order=event_at.desc&limit=50';
      const fields='eazn_activity_history?select=operation,provider,status,event_at,result_url';
      try{data=await db(fields+',actor_email,action_context,recipient_addresses'+tail);}
      catch(error){
        if(!stillOpen()||error?.status!==400)throw error;
        try{data=await db(fields+',actor_email,action_context'+tail);}
        catch(previous){if(!stillOpen()||previous?.status!==400)throw previous;data=await db(fields+tail);}
      }
      if(stillOpen())render(data);
    }catch{if(stillOpen())status.textContent=translate('Activity history couldn’t load. Try Refresh.');}
  }
  function clear(){
    generation++;
    page.hidden=true;
    delete desk.dataset.page;
    list.replaceChildren();
    status.textContent='';
    trigger=null;recovery.hidden=true;recoveryStatus.textContent='';recovering=false;recover.disabled=false;
  }
  back.onclick=()=>{
    const previous=trigger;
    clear();
    previous?.focus();
  };
  el('activityHistoryRefresh').onclick=load;
  recover.onclick=async()=>{
    if(recovering||!activeId||!token||page.hidden)return;
    recovering=true;recover.disabled=true;const owner=activeId,rev=generation;
    const alive=()=>owner===activeId&&rev===generation&&!page.hidden;
    recoveryStatus.textContent=translate('Checking exact sent-message references in Gmail…');
    try{
      const pass=typeof tabMail!=='undefined'&&tabMail?.owner===owner&&tabMail.until>Date.now()?tabMail.pass:null;
      const r=await actionLinks.request('gmail',pass?'history-recover-reuse':'history-recover',pass?{pass}:{});
      if(!alive())return;
      if(r.reconnect||r.connectRequired){
        recoveryStatus.textContent=translate('Connect Gmail read access first, then come back and try again.');return;
      }
      if(!Number.isInteger(r.recovered))throw Error();
      await load();
      if(owner!==activeId||page.hidden||generation!==rev+1)return;
      recovery.hidden=false;
      recoveryStatus.textContent=r.recovered?('Restored details for '+r.recovered+' older email action(s).'+(r.more?' You can check again for more.':'')):translate('No additional exact sent-message references were available. Older mail can still be checked in Sent.');
    }catch{if(alive())recoveryStatus.textContent=translate('Could not recover older details. Try again later.');}
    finally{if(owner===activeId&&!page.hidden){recovering=false;recover.disabled=false;}}
  };
  function open(event){
    if(!activeId||!token||desk.hidden)return;
    trigger=event?.currentTarget||(desk.dataset.mode==='quick'?el('quickActivityHistoryOpen'):el('activityHistoryOpen'));
    closeMobile();
    desk.dataset.page='activity';
    page.hidden=false;
    el('activityHistoryHeading').focus();
    load();
  }
  for(const id of ['activityHistoryOpen','quickActivityHistoryOpen']){
    const control=el(id);
    if(control)control.onclick=open;
  }
  return {resultUrl,clear,isOpen:()=>!page.hidden};
})();
