function safeCallLink(value){
  try{
    const u=new URL(value),hosts=['zoom.us','zoom.com','zoomgov.com','teams.microsoft.com','teams.live.com','meet.google.com','webex.com'];
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.pathname!=='/'&&value.length<=2048&&
      hosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h))?u.href:'';
  }catch{return ''}
}
// The tab holds only a session-bound sealed grant. OAuth completion cannot create events.
const calendarSave=(()=>{
  const el=id=>document.getElementById(id);
  const panel=el('calendarSave'),button=el('saveMeeting'),notice=el('saveNotice'),link=el('authorizeMeeting');
  const grants=new Map();
  let current;
  function reset(){
    current=null;el('saveDone').hidden=true;el('forgetSave').hidden=true;panel.hidden=true;link.hidden=true;link.removeAttribute('href');
    el('savedCall').hidden=true;el('savedCallLink').removeAttribute('href');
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
        button.hidden=true;el('handoff').hidden=['meet','teams'].includes(state.details.conference);
        el('draftHint').textContent='Optional fallback opens a draft link containing the event details. Save it in the selected account.';
        return;
      }
      if(result.reconnect){connect(state);notice.textContent='Reconnect to verify calendar access. Nothing was confirmed.';return}
      if(result.onlineUnavailable){
        notice.textContent='This Outlook calendar does not support Teams meeting creation. Choose no call link or paste an existing link.';
        button.hidden=true;return;
      }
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
        const join=safeCallLink(result.joinUrl);
        if(join){el('savedCallLink').href=join;el('savedCall').hidden=false}
        else if(result.linkFailed)notice.textContent+=' · The event was saved, but Google could not create a Meet link. Add one in Calendar.';
        else if(result.linkPending)notice.textContent+=' · The calendar may take a moment to generate the call link. Check the saved event.';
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

  let email, approvedURL, replyTo="",replyProof="",followUpEdited=false,onReplySent;
  const conference=el('draftConference'),joinField=el('draftJoinUrl'),calendar=el('draftProvider');
  function updateConference(preferred=conference.value){
    const google=calendar.value==='google';
    conference.replaceChildren();
    for(const [value,label] of [['none','No call link'],google?['meet','Google Meet']:['teams','Microsoft Teams'],['external','Existing Zoom or other call link']]){
      const option=document.createElement('option');option.value=value;option.textContent=label;conference.append(option);
    }
    conference.value=['none',google?'meet':'teams','external'].includes(preferred)?preferred:'none';
    const external=conference.value==='external';
    el('callLinkField').hidden=!external;el('zoomHelp').hidden=!external;
    joinField.disabled=!external;joinField.required=external;
  }
  calendar.onchange=()=>updateConference();
  conference.onchange=()=>updateConference();
  function edit(){
    calendarSave.reset();
    mailActions.reset();
    el('editDraft').hidden=false;
    approvedURL = null;
    form.hidden = false;
    preview.hidden = true;
    for (const id of ['previewSubject','previewTarget','previewBody']) el(id).textContent='';
    el('draftHint').textContent = 'Edit the details here. Nothing is sent or scheduled.';
  }
  dialog.addEventListener('close',()=>{replyTo='';replyProof='';followUpEdited=false;onReplySent=null;form.reset();for(const field of form.elements)field.setCustomValidity?.('');edit()});
  el('editDraft').onclick = edit;
  form.oninput = e => {
    e.target.setCustomValidity?.('');
    if(e.target===el('draftFollowUp'))followUpEdited=true;
    if(replyTo&&e.target===body&&!followUpEdited)el('draftFollowUp').checked=mailAssistance.requestsAction(body.value);
  };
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
      target='To: '+to.value;
    }else{
      const a=new Date(start.value), b=new Date(end.value);
      if(!Number.isFinite(+a)||local(a)!==start.value)return invalid(start,'Choose a valid local time.');
      if(!Number.isFinite(+b)||local(b)!==end.value||b<=a)return invalid(end,'Choose a valid time after the start.');
      url=new URL(google?'https://calendar.google.com/calendar/render':'https://outlook.office.com/calendar/0/deeplink/compose');
      const join=conference.value==='external'?safeCallLink(joinField.value):'';
      if(conference.value==='external'&&!join)return invalid(joinField,'Use a valid HTTPS Zoom, Teams, Google Meet or Webex join link.');
      const content=text+(join?'\n\nJoin call: '+join:'');
      url.search=new URLSearchParams(google?{action:'TEMPLATE',text:title,details:content,dates:stamp(a)+'/'+stamp(b)}:{subject:title,body:content,startdt:a.toISOString(),enddt:b.toISOString()});
      target=scheduleView.meetingTime(a,b)+' ('+zone+')';
    }
    el('previewSubject').textContent=title;
    el('previewTarget').textContent=target;
    el('previewBody').textContent=text;
    el('draftHint').textContent=email?'Review the recipient, subject and message before saving or sending.':
      'Opening a calendar fallback puts these details in the link and may save them in browser history.';
    el('handoff').textContent=google?(email?'Open in Gmail':'Open in Google Calendar'):'Open in Outlook';
    approvedURL=email?null:url.href;
    form.hidden=true;
    preview.hidden=false;
    if(email){
      el('handoff').hidden=true;
      mailActions.show(google,{to:to.value.trim(),subject:title,body:text,replyTo,replyProof,followUp:!!replyTo&&el('draftFollowUp').checked},onReplySent);
    }else{
      const choice=conference.value,join=choice==='external'?safeCallLink(joinField.value):'';
      el('previewTarget').textContent+=' · '+({none:'No call link',meet:'Google Meet',teams:'Microsoft Teams',external:'Existing call link'})[choice];
      if(join)el('previewBody').textContent=text+'\nJoin call: '+join;
      // Calendar compose links cannot generate a conference automatically.
      if(choice==='meet'||choice==='teams')approvedURL=null;
      calendarSave.show(google,{title,description:text,start:+new Date(start.value),end:+new Date(end.value),conference:choice,joinUrl:join});
    }
    el('editDraft').focus();
  };
  el('handoff').onclick=()=>{
    if(el('handoff').hidden || !approvedURL || !dialog.open || preview.hidden)return;
    window.open(approvedURL,'_blank','noopener,noreferrer');
  };
  return (kind,text,plan)=>{
    email=kind==='email';
    replyTo=email?plan?.replyTo||'':'';replyProof=replyTo?plan.replyProof:'';followUpEdited=false;onReplySent=replyTo?plan?.onSent:null;
    edit();
    el('draftHeading').textContent=email?'Draft email':'Plan event';
    el('draftLabel').textContent=email?'Subject':'Event title';
    el('bodyLabel').textContent=email?'Message':'Description';
    el('mailFields').hidden=to.disabled=!email;
    el('eventFields').hidden=el('eventFields').disabled=email;
    body.required=email;
    el('draftZone').textContent='Local time · '+zone;
    body.value=text;
    el('draftFollowUpOption').hidden=!replyTo;
    el('draftFollowUp').checked=!!replyTo&&mailAssistance.requestsAction(text);
    for(const field of [to,subject])field.readOnly=!!replyTo;
    calendar.toggleAttribute('disabled',!!replyTo);
    if(plan&&email){
      calendar.value=plan.provider||'google';
      to.value=plan.to||'';subject.value=plan.subject||'';
    }
    if(plan&&!email){
      calendar.value=plan.provider||'google';
      updateConference(plan.conference==='zoom'?'external':plan.conference||'none');
      joinField.value='';
      subject.value=plan.title;
      if(plan.start){
        start.value=local(new Date(plan.start));
        end.value=local(new Date(plan.end));
      }
      el('draftHint').textContent=plan.hint;
    }
    if(!plan&&!email){calendar.value='google';updateConference('none');joinField.value=''}
    dialog.showModal();
    (email?to:subject).focus();
  };
})();
