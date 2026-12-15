// The tab holds only a session-bound sealed grant. OAuth completion cannot create events.
const calendarSave=(()=>{
  const el=id=>document.getElementById(id);
  const panel=el('calendarSave'),button=el('saveMeeting'),notice=el('saveNotice'),link=el('authorizeMeeting');
  const grants=new Map();
  let current;
  function reset(){
    current=null;el('saveDone').hidden=true;el('forgetSave').hidden=true;panel.hidden=true;link.hidden=true;link.removeAttribute('href');
    el('handoff').hidden=false;el('editDraft').hidden=false;el('editDraft').disabled=false;
    notice.textContent='';button.hidden=false;button.disabled=false;
  }
  function show(google,details){
    reset();
    const service=google?'google-create':'outlook-create',provider=google?'Google Calendar':'Outlook';
    const state=current={service,provider,owner:activeId,details:{...details,requestId:crypto.randomUUID()}};
    panel.hidden=false;el('handoff').hidden=true;
    el('draftHint').textContent='Review the event before saving. No guests will be invited.';
    const grant=grants.get(service);
    if(grant&&grant.owner===activeId&&grant.until>Date.now())run(state,'prepare');
    else connect(state);
  }
  function connect(state){
    grants.delete(state.service);
    state.action='start';
    notice.textContent='To save here, allow '+state.provider+' calendar access for this tab. You can remove access from this tab after connecting.';
    button.textContent='Connect '+state.provider;
    el('forgetSave').hidden=true;
  }
  async function run(state,action){
    if(state!==current||state.owner!==activeId||!activeId||!token)return;
    const writing=action==='create',grant=grants.get(state.service);
    button.disabled=true;el('editDraft').disabled=true;el('forgetSave').disabled=true;
    notice.textContent=writing?'Saving to '+state.provider+'…':'Checking calendar access…';
    try{
      const res=await fetch(base+'/functions/v1/google-connection',{
        method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000),
        headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({service:state.service,action,confirmed:writing,ticket:writing?state.proof:state.ticket,
          pass:grant?.pass,options:writing||action==='prepare'?state.details:undefined})
      });
      const result=await res.json();
      if(state!==current||state.owner!==activeId)return;
      if(result.invalid){notice.textContent='Check the title, time and description (up to 4,000 characters).';button.hidden=true;return}
      if(!res.ok)throw Error();
      if(result.linkRequired||result.unavailable){
        notice.textContent=result.linkRequired?'First link Google in Connected accounts.':'Direct saving is not configured for '+state.provider+'.';
        button.hidden=true;el('handoff').hidden=false;
        el('draftHint').textContent='Optional fallback opens a draft link containing the event details. Save it in the selected account.';
        return;
      }
      if(result.reconnect){connect(state);notice.textContent='Reconnect to verify calendar access. Nothing was confirmed.';return}
      if(result.review){state.action='prepare';button.textContent='Review again';notice.textContent='Review expired. Check the details again.';return}
      if(action==='start'&&result.url&&result.ticket){
        const url=new URL(result.url);
        if(url.origin!==(state.service==='google-create'?'https://accounts.google.com':'https://login.microsoftonline.com'))throw Error();
        state.ticket=result.ticket;link.href=url.href;link.hidden=false;
        link.textContent='Continue to '+state.provider+' ↗';
        notice.textContent='Allow calendar access, then return here. This step won’t save the event.';
        button.textContent='Check connection';state.action='authorize';return;
      }
      if(action==='authorize'){
        if(result.pending){notice.textContent='Approval pending. Complete sign-in with the correct account or go back to restart.';return}
        if(!result.pass||!result.email||!(result.until>Date.now()))throw Error();
        grants.set(state.service,{pass:result.pass,until:result.until,owner:activeId});
        link.hidden=true;link.removeAttribute('href');state.ticket=null;
        state.action='prepare';return await run(state,'prepare');
      }
      if(action==='prepare'&&result.proof&&result.email){
        state.email=result.email;state.proof=result.proof;state.action='create';
        notice.textContent='Save to '+state.provider+' · '+state.email;
        button.textContent='Confirm & Save';el('forgetSave').hidden=false;return;
      }
      if(writing&&result.created===true&&result.email===state.email){
        state.done=true;notice.textContent='Saved to '+state.provider+' · '+state.email;
        el('draftHeading').textContent='Event saved';el('draftHint').textContent='No invitations were sent.';
        button.hidden=true;el('editDraft').hidden=true;el('forgetSave').hidden=true;
        el('saveDone').hidden=false;return;
      }
      throw Error();
    }catch{
      if(state!==current)return;
      notice.textContent=writing?'Save unconfirmed. Check your calendar before retrying this same request.':'Could not verify access. Try again.';
      if(writing)button.textContent='Retry same save';
    }finally{
      if(state===current){
        button.disabled=false;el('editDraft').disabled=false;el('forgetSave').disabled=false;
      }
    }
  }
  button.onclick=()=>{if(current&&!button.disabled&&!current.done)run(current,current.action)};
  el('forgetSave').onclick=()=>{if(current)connect(current)};
  el('saveDone').onclick=()=>el('draftReview').close();
  return {show,reset,clear:()=>{grants.clear();reset()}};
})();
// Review locally. No credentials, API writes or background requests.
const openDraft = (() => {
  const el = id => document.getElementById(id);
  const dialog = el('draftReview'), form = el('draftFields'), preview = el('draftPreview');
  const to = el('draftTo'), subject = el('draftSubject'), body = el('draftBody');
  const start = el('draftStart'), end = el('draftEnd');
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const stamp = date => date.toISOString().replace(/[-:]/g,'').replace(/\.000Z$/,'Z');
  const local = date => new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);

  let email, approvedURL;
  function edit(){
    calendarSave.reset();
    approvedURL = null;
    form.hidden = false;
    preview.hidden = true;
    for (const id of ['previewSubject','previewTarget','previewBody']) el(id).textContent='';
    el('draftHint').textContent = 'Edit the details here. Nothing is sent or scheduled.';
  }
  dialog.addEventListener('close',()=>{form.reset();for(const field of form.elements)field.setCustomValidity?.('');edit()});
  el('editDraft').onclick = edit;
  form.oninput = e => e.target.setCustomValidity('');
  function invalid(field,message){
    field.setCustomValidity(message);
    field.reportValidity();
  }
  form.onsubmit = e => {
    e.preventDefault();
    const title=subject.value.trim(), text=body.value.trim();
    if(email && !text)return invalid(body,'Add a message.');
    const google=el('draftProvider').value==='google';
    const provider=google?'Google':'Microsoft';
    let url, target;
    if(email){
      url=new URL(google?'https://mail.google.com/mail/':'https://outlook.office.com/mail/deeplink/compose');
      url.search=new URLSearchParams(google?{view:'cm',fs:'1',to:to.value,su:title,body:text}:{to:to.value,subject:title,body:text});
      target='To: '+to.value;
    }else{
      const a=new Date(start.value), b=new Date(end.value);
      if(!Number.isFinite(+a)||local(a)!==start.value)return invalid(start,'Choose a valid local time.');
      if(!Number.isFinite(+b)||local(b)!==end.value||b<=a)return invalid(end,'Choose a valid time after the start.');
      url=new URL(google?'https://calendar.google.com/calendar/render':'https://outlook.office.com/calendar/0/deeplink/compose');
      url.search=new URLSearchParams(google?{action:'TEMPLATE',text:title,details:text,dates:stamp(a)+'/'+stamp(b)}:{subject:title,body:text,startdt:a.toISOString(),enddt:b.toISOString()});
      target=scheduleView.meetingTime(a,b)+' ('+zone+')';
    }
    if(email&&url.href.length>8000)return invalid(body,'Shorten the text to fit the link.');
    el('previewSubject').textContent=title;
    el('previewTarget').textContent=target;
    el('previewBody').textContent=text;
    el('draftHint').textContent='Opening '+provider+' puts these details in the link and may save them in browser history. Check the selected account before you '+(email?'send.':'save.');
    el('handoff').textContent=google?(email?'Open in Gmail':'Open in Google Calendar'):'Open in Outlook';
    approvedURL=url.href;
    form.hidden=true;
    preview.hidden=false;
    if(!email)calendarSave.show(google,{title,description:text,start:+new Date(start.value),end:+new Date(end.value)});
    el('editDraft').focus();
  };
  el('handoff').onclick=()=>{
    if(el('handoff').hidden || !approvedURL || !dialog.open || preview.hidden)return;
    window.open(approvedURL,'_blank','noopener,noreferrer');
  };
  return (kind,text,plan)=>{
    email=kind==='email';
    edit();
    el('draftHeading').textContent=email?'Draft email':'Plan event';
    el('draftLabel').textContent=email?'Subject':'Event title';
    el('bodyLabel').textContent=email?'Message':'Description';
    el('mailFields').hidden=to.disabled=!email;
    el('eventFields').hidden=el('eventFields').disabled=email;
    body.required=email;
    el('draftZone').textContent='Local time · '+zone;
    body.value=text;
    if(plan&&!email){
      subject.value=plan.title;
      if(plan.start){
        start.value=local(new Date(plan.start));
        end.value=local(new Date(plan.end));
      }
      el('draftHint').textContent=plan.hint;
    }
    dialog.showModal();
    (email?to:subject).focus();
  };
})();
