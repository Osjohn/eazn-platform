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
    if(url.href.length>8000)return invalid(body,'Shorten the text to fit the link.');
    el('previewSubject').textContent=title;
    el('previewTarget').textContent=target;
    el('previewBody').textContent=text;
    el('draftHint').textContent='Opening '+provider+' puts these details in the link and may save them in browser history. Check the selected account before you '+(email?'send.':'save.');
    el('handoff').textContent=google?(email?'Open in Gmail':'Open in Google Calendar'):'Open in Outlook';
    approvedURL=url.href;
    form.hidden=true;
    preview.hidden=false;
    el('editDraft').focus();
  };
  el('handoff').onclick=()=>{
    if(!approvedURL || !dialog.open || preview.hidden)return;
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
