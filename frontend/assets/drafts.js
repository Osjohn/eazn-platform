const draftT=s=>typeof eaznT==="function"?eaznT(s):s;
// Parse pasted addresses locally and remove duplicates before the user reviews.
const parseMailRecipients=(value,single=false)=>{
  if(typeof value!=="string"||value.length>13000)return null;
  const addresses=value.split(/[,;\n\r]+/).map(x=>x.trim()).filter(Boolean);
  if(!addresses.length||addresses.length>50||single&&addresses.length!==1)return null;
  const seen=new Set(),unique=[];
  for(const address of addresses){
    if(address.length>254||address.split('@')[0].length>64||!/^[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+(?:\.[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+)*@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i.test(address))return null;
    const normalized=address.toLowerCase();if(!seen.has(normalized)){seen.add(normalized);unique.push(address);}
  }
  return unique;
};
function safeCallLink(value){
  try{
    const u=new URL(value),hosts=['zoom.us','zoom.com','zoomgov.com','teams.microsoft.com','teams.live.com','meet.google.com','webex.com'];
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.pathname!=='/'&&value.length<=2048&&
      hosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h))?u.href:'';
  }catch{return ''}
}
function meetingGuests(value){
  const unique=new Map();
  for(const address of value.split(/[,;\s]+/).filter(Boolean)){
    if(address.length>254||! /^[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+(?:\.[A-Z0-9!#$%&'*+\-/=?^_`{|}~]+)*@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i.test(address)||address.split('@')[0].length>64)return null;
    unique.set(address.toLowerCase(),address);
    if(unique.size>50)return null;
  }
  return [...unique.values()];
}
// Booking grants are session-bound. Optional refresh permission is stored encrypted on the server.
const calendarSave=(()=>{
  const el=id=>document.getElementById(id);
  const panel=el('calendarSave'),button=el('saveMeeting'),notice=el('saveNotice'),link=el('authorizeMeeting');
  const grants=new Map(),keepRow=el('keepBookingRow'),keep=el('keepBookingAccess');
  const forgetAccess=el('forgetBookingAccess'),accessNotice=el('bookingAccessNotice');
  let accessRevision=0;
  async function bookingAccess(action){
    const r=await fetch(base+'/functions/v1/google-connection',{
      method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
      headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({service:'google-create',action})
    });
    if(!r.ok)throw Error();
    return r.json();
  }
  async function refreshBookingAccess(){
    const owner=activeId,rev=++accessRevision;
    forgetAccess.hidden=true;
    if(!owner||!token)return;
    try{
      const result=await bookingAccess('status');
      if(rev===accessRevision&&owner===activeId&&el('connections').open)forgetAccess.hidden=result.saved!==true;
    }catch{}
  }
  forgetAccess.onclick=async()=>{
    if(!window.confirm('Remove saved booking permission? Your Calendar previews and existing events won’t change.'))return;
    const owner=activeId,rev=++accessRevision;
    forgetAccess.disabled=true;
    try{
      const result=await bookingAccess('forget');
      if(owner!==activeId||rev!==accessRevision)return;
      if(result.saved!==false)throw Error();
      grants.delete('google-create');forgetAccess.hidden=true;
      accessNotice.textContent='Saved booking access removed. Calendar previews are unchanged.';
    }catch{if(owner===activeId&&rev===accessRevision)accessNotice.textContent='Could not remove saved booking access. Try again.';}
    finally{forgetAccess.disabled=false;}
  };
  let current;
  function reset(){
    current=null;keepRow.hidden=true;keep.checked=false;el('saveDone').hidden=true;el('forgetSave').hidden=true;panel.hidden=true;link.hidden=true;link.removeAttribute('href');
    el('savedCall').hidden=true;el('savedCallLink').removeAttribute('href');
    el('savedEvent').hidden=true;el('savedEventLink').removeAttribute('href');
    el('handoff').hidden=false;el('editDraft').hidden=false;el('editDraft').disabled=false;
    notice.textContent='';button.hidden=false;button.disabled=false;
  }
  function show(google,details,onBooked){
    reset();
    const service=google?'google-create':'outlook-create',provider=google?'Google Calendar':'Outlook';
    const state=current={service,provider,owner:activeId,onBooked,details:{...details,requestId:crypto.randomUUID()}};
    panel.hidden=false;el('handoff').hidden=true;
    el('draftHint').textContent=details.guests?.length?'Review all guest addresses. Confirming will save the event and ask your calendar provider to send invitations.':details.conference==='meet'&&details.bookingProof?
      'Google Meet is requested after you confirm. No guests will be invited.':'Review the event before saving. No guests will be invited.';
    const grant=grants.get(service);
    if(grant&&grant.owner===activeId&&grant.until>Date.now())run(state,'prepare');
    else if(google)run(state,'saved');
    else connect(state);
  }
  function connect(state){
    grants.delete(state.service);
    state.action='start';
    keepRow.hidden=state.service!=='google-create';
    notice.textContent=state.service==='google-create'?
      'Saving a booking needs Google’s permission to change events. Keep access connected if you don’t want to approve again.':
      'To save here, allow '+state.provider+' calendar access for this tab.';
    button.textContent=draftT('Connect ')+state.provider;
    el('forgetSave').hidden=true;
  }
  function finishSaved(state,result){
    state.done=true;notice.textContent=draftT(result.alreadyBooked?'Event in ':'Saved to ')+state.provider+' · '+result.email;
    const join=safeCallLink(result.joinUrl);
    if(join){
      el('savedCallLink').href=join;
      el('savedCallLink').textContent=draftT(state.details.conference==='meet'?'Join Google Meet':'Join call');
      el('savedCall').hidden=false;
    }else if(result.linkFailed)notice.textContent+=' · Google couldn’t create the Meet link. Open the event to check.';
    else if(result.linkPending)notice.textContent+=' · Google is still preparing the call link. Open the event to check.';
    try{
      const url=new URL(result.eventUrl);
      if(url.origin==='https://calendar.google.com'&&!url.username&&!url.password){
        el('savedEventLink').href=url.href;el('savedEvent').hidden=false;
      }
    }catch{}
    el('draftHeading').textContent=draftT(result.alreadyBooked?'Event already saved':'Event saved');
    el('draftHint').textContent=draftT(state.details.guests?.length?'Calendar invitations requested for '+state.details.guests.length+' guest(s). Delivery is controlled by the calendar provider.':'No invitations were sent.');
    button.hidden=true;el('editDraft').hidden=true;el('forgetSave').hidden=true;
    el('saveDone').hidden=false;
    if(state.details.bookingProof&&result.created===true)try{state.onBooked?.(result)}catch{}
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
          pass:grant?.pass,keep:action==='start'&&state.service==='google-create'&&keep.checked,options:writing||action==='prepare'?state.details:undefined})
      });
      const result=await res.json();
      if(state!==current||state.owner!==activeId)return;
      if(result.invalid){notice.textContent='Check the title, time, guest emails and description (up to 4,000 characters).';button.hidden=true;return}
      if(!res.ok)throw Error();
      if(result.linkRequired||result.unavailable){
        notice.textContent=result.linkRequired?'First link Google in Connected accounts.':'Direct saving is not configured for '+state.provider+'.';
        button.hidden=true;el('handoff').hidden=!!state.details.bookingProof||!!state.details.guests?.length||['meet','teams'].includes(state.details.conference);
        if(state.details.guests?.length){el('draftHint').textContent='Calendar saving access is required to invite guests. No invitations were sent.';return}
        if(state.details.bookingProof){el('draftHint').textContent='No hold was placed. Calendar access is required to verify this time.';return}
        el('draftHint').textContent='Optional fallback opens a draft link containing the event details. Save it in the selected account.';
        return;
      }
      if(action==='saved'&&result.connectRequired){connect(state);return}
      if(result.reconnect){
        if(state.service==='google-create'&&grant?.saved&&action!=='saved'){
          grants.delete(state.service);
          if(!writing)return await run(state,'saved');
          state.action='saved';button.textContent='Review again';
          notice.textContent='Calendar access expired before saving. Review again before confirming.';return;
        }
        connect(state);notice.textContent='Reconnect to verify calendar access. Nothing was confirmed.';return;
      }
      if(result.bookingConflict||result.bookingUnavailable||result.bookingAlreadyUsed){
        notice.textContent=result.bookingConflict?'That time is no longer free. Nothing was booked. Offer the client new times from Gmail.':
          result.bookingAlreadyUsed?'This email thread already has a booking record. Check Google Calendar before creating another hold.':
          'EazN couldn’t verify this time. Nothing was booked. Reopen the original reply and try again.';
        button.hidden=true;el('handoff').hidden=true;return;
      }
      if(result.onlineUnavailable){
        notice.textContent='This Outlook calendar does not support Teams meeting creation. Choose no call link or paste an existing link.';
        button.hidden=true;return;
      }
      if(result.review){state.action='prepare';button.textContent='Review again';notice.textContent='Review expired. Check the details again.';return}
      if(action==='start'&&result.url&&result.ticket){
        const url=new URL(result.url);
        if(url.origin!==(state.service==='google-create'?'https://accounts.google.com':'https://login.microsoftonline.com'))throw Error();
        state.ticket=result.ticket;link.href=url.href;link.hidden=false;keepRow.hidden=true;
        link.textContent='Continue to '+state.provider+' ↗';
        notice.textContent=draftT('Allow calendar access, then return here. This step won’t save the event.');
        button.textContent=draftT('Check connection');state.action='authorize';return;
      }
      if(action==='authorize'||action==='saved'){
        if(result.pending){notice.textContent='Approval pending. Complete sign-in with the correct account or go back to restart.';return}
        if(!result.pass||!result.email||!(result.until>Date.now()))throw Error();
        grants.set(state.service,{pass:result.pass,until:result.until,owner:activeId,saved:result.saved===true});
        link.hidden=true;link.removeAttribute('href');state.ticket=null;
        state.action='prepare';return await run(state,'prepare');
      }
      if(action==='prepare'&&state.details.bookingProof&&result.alreadyBooked===true){
        finishSaved(state,result);return;
      }
      if(action==='prepare'&&result.proof&&result.email){
        state.email=result.email;state.proof=result.proof;state.action='create';
        notice.textContent=draftT(state.details.bookingProof?'Time checked. Hold in ':'Save to ')+state.provider+' · '+state.email;
        button.textContent=draftT(state.details.guests?.length?'Confirm & Invite':'Confirm & Save');el('forgetSave').hidden=false;return;
      }
      if(writing&&result.created===true&&result.email===state.email){
        finishSaved(state,result);return;
      }
      throw Error();
    }catch{
      if(state!==current)return;
      notice.textContent=writing?'Save unconfirmed. Check your calendar before retrying this same request.':'Could not verify access. Try again.';
      if(writing)button.textContent='Retry same save';
      if(action==='saved'){state.action='saved';button.textContent='Retry Calendar access';}
    }finally{
      if(state===current){
        button.disabled=false;el('editDraft').disabled=false;el('forgetSave').disabled=false;
      }
    }
  }
  button.onclick=()=>{if(current&&!button.disabled&&!current.done)run(current,current.action)};
  el('forgetSave').onclick=()=>{if(current)connect(current)};
  el('saveDone').onclick=()=>el('draftReview').close();
  return {show,reset,refreshBookingAccess,clear:()=>{accessRevision++;grants.clear();reset()}};
})();
// Review locally. No credentials, API writes or background requests.
const openDraft = (() => {
  const el = id => document.getElementById(id);
  const dialog = el('draftReview'), form = el('draftFields'), preview = el('draftPreview');
  const to = el('draftTo'), subject = el('draftSubject'), body = el('draftBody');
  const pdfInput=el("draftPdf"),pdfPanel=el("draftPdfPanel"),pdfStatus=el("draftPdfStatus"),pdfRemove=el("draftPdfRemove");
  let pdf=null,pdfRevision=0,pdfReading=false;
  const pdfLimit=2*1024*1024;
  function clearPdf(){
    pdfRevision++;pdf=null;pdfReading=false;pdfInput.value="";pdfStatus.textContent="";pdfRemove.hidden=true;
    el("previewAttachment").hidden=true;el("previewAttachment").textContent="";
  }
  async function readPdf(f){
    if(!f||!/\.pdf$/i.test(f.name)||f.size<5||f.size>pdfLimit)throw Error("Choose one PDF up to 2 MB.");
    const bytes=new Uint8Array(await f.arrayBuffer());
    if(String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw Error("This file is not a PDF.");
    const stem=f.name.slice(0,-4).normalize("NFKC").replace(/[^A-Za-z0-9 ._-]/g,"_").replace(/^[^A-Za-z0-9]+/,"").slice(0,85).trim();
    const name=(stem||"attachment")+".pdf";
    const hash=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
    return {meta:{name,size:bytes.length,hash},
      encode:()=>{let raw="";for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.slice(i,i+8192));return btoa(raw);}};
  }
  pdfInput.onchange=async()=>{
    const file=pdfInput.files?.[0];if(!file)return;
    clearPdf();
    const rev=pdfRevision,owner=activeId,alive=()=>rev===pdfRevision&&owner===activeId&&dialog.open;
    pdfReading=true;pdfStatus.textContent="Checking the PDF…";
    try{
      const data=await readPdf(file);
      if(alive()){
        pdf=data;pdfRemove.hidden=false;
        pdfStatus.textContent=data.meta.name+" selected. It has not been uploaded.";
      }
    }catch(e){if(alive())pdfStatus.textContent=e.message||"Couldn’t open the file.";}
    finally{if(alive())pdfReading=false;}
  };
  pdfRemove.onclick=clearPdf;

  const start = el('draftStart'), end = el('draftEnd');
  const dateOnly=el('draftDateOnly'),dateField=el('draftDate'),startTime=el('draftStartTime'),endTime=el('draftEndTime');
  function showDateOnly(date=''){
    const enabled=!!date;
    dateOnly.hidden=dateOnly.disabled=!enabled;
    el('draftStartLabel').hidden=start.disabled=enabled;
    el('draftEndLabel').hidden=end.disabled=enabled;
    dateField.value=date;startTime.value=endTime.value='';
  }

  const geminiPanel=el('draftGeminiControls'), toggleGemini=el('draftAutoGemini'), profileGemini=el('profileAutoGeminiDraft');
  const restore=el('restoreDraftBeforeGemini'), geminiStatus=el('draftGeminiStatus');
  let geminiDraft;
  const preferenceKey=owner=>'eazn:gemini-auto-draft:v1:'+owner;
  function enabled(owner){
    try{return !!owner&&localStorage.getItem(preferenceKey(owner))==='accepted';}
    catch{return false;}
  }
  function updateGeminiButtons(){
    const on=enabled(activeId);
    for(const control of [toggleGemini,profileGemini]){
      if(!control)continue;
      control.setAttribute('aria-pressed',String(on));
      control.textContent=on?'Turn off automatic Gemini drafts':'Draft Gmail replies with Gemini';
    }
  }
  function changeGeminiPreference({runCurrent=false,notice}){
    const owner=activeId, wasEnabled=enabled(owner);
    if(!owner||!token)return;
    if(!wasEnabled&&!window.confirm('Turn on automatic Gemini drafts in this browser? When you open an eligible Gmail reply, EazN will share a short email excerpt and the working draft with Google Gemini. This does not send email. You can turn it off in Profile & Memory.')){
      notice.textContent='Nothing was shared. Automatic drafting remains off.';return;
    }
    if(owner!==activeId||!token)return;
    try{
      if(wasEnabled)localStorage.removeItem(preferenceKey(owner));
      else localStorage.setItem(preferenceKey(owner),'accepted');
    }catch{notice.textContent='Could not save this setting in your browser.';return;}
    updateGeminiButtons();
    if(wasEnabled){
      geminiDraft?.request?.abort();
      if(geminiDraft)geminiDraft.request=null;
      notice.textContent='Automatic Gemini drafts are off.';
      return;
    }
    notice.textContent='Automatic drafting is on for this account in this browser.';
    if(runCurrent&&geminiDraft)runGemini(geminiDraft);
  }
  if(toggleGemini)toggleGemini.onclick=()=>changeGeminiPreference({runCurrent:true,notice:geminiStatus});
  if(profileGemini){
    profileGemini.onclick=()=>changeGeminiPreference({notice:el('profileAutoGeminiStatus')});
    el('settings').addEventListener('close',()=>{el('profileAutoGeminiStatus').textContent='';});
    new MutationObserver(()=>{if(el('settings').open)updateGeminiButtons();}).observe(el('settings'),{attributes:true,attributeFilter:['open']});
  }
  const currentGemini=state=>geminiDraft===state&&dialog.open&&!form.hidden&&state.owner===activeId&&!!token;
  function stopGemini(){
    geminiDraft?.request?.abort();geminiDraft=null;
    geminiPanel.hidden=true;restore.hidden=true;geminiStatus.textContent='';
  }
  function draftChanged(){
    body.dispatchEvent(new Event('input',{bubbles:true}));
  }
  async function runGemini(state){
    if(!state||!currentGemini(state)||!enabled(state.owner)||state.request)return;
    const original=body.value;
    const draft=original.trim().replace(/^Hi[^,\n]*,\s*/i,'').replace(/\n+Best,\s*$/i,'');
    if(!draft||draft.length>2500){geminiStatus.textContent='Use an existing draft of 2,500 characters or less.';return}
    const controller=new AbortController();
    state.request=controller;
    const session=token;
    const stillCurrent=()=>currentGemini(state)&&enabled(state.owner)&&token===session&&state.request===controller;
    geminiStatus.textContent='Checking Gemini availability…';
    async function request(action, extra={}){
      const response=await fetch(base+'/functions/v1/gmail-gemini-review',{
        method:'POST',cache:'no-store',redirect:'error',
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(action==='status'?10000:45000)]),
        headers:{apikey:key,Authorization:'Bearer '+session,'Content-Type':'application/json'},
        body:JSON.stringify({action,...extra})
      });
      if(response.status===429)throw Error('Daily Gemini limit reached.');
      if(response.status===422&&(await response.json()).keptOriginal)throw Error('Gemini’s version changed or dropped a useful next step.');
      if(!response.ok)throw Error('Gemini could not improve this draft.');
      return response.json();
    }
    try{
      const readiness=await request('status');
      if(!stillCurrent())return;
      if(!readiness.draftAvailable){geminiStatus.textContent='AI Email Agent is not available for live inboxes yet. Your existing draft is unchanged.';return}
      if(body.value!==original){geminiStatus.textContent='Your edits were kept. No draft was shared.';return}
      geminiStatus.textContent='Improving this draft…';
      const data=await request('improve_draft',{consent:true,excerpt:state.excerpt,draft});
      if(!stillCurrent())return;
      if(body.value!==original){geminiStatus.textContent='Your newer edits were kept.';return}
      if(typeof data.body!=='string'||!data.body.trim()||data.body.length>4000)throw Error('Gemini could not improve this draft.');
      state.original=original;
      const greeting=state.greeting?'Hi '+state.greeting+',':'Hi,';
      body.value=greeting+'\n\n'+data.body.trim()+'\n\nBest,';
      draftChanged();restore.hidden=false;geminiStatus.textContent='Gemini suggestion added. Review and edit it before sending.';
    }catch(error){if(stillCurrent())geminiStatus.textContent=error.message+' Your draft is unchanged.';}
    finally{if(geminiDraft===state&&state.request===controller)state.request=null;}
  }
  if(restore)restore.onclick=()=>{
    const state=geminiDraft;
    if(!state||!currentGemini(state)||typeof state.original!=='string')return;
    body.value=state.original;state.original=null;draftChanged();restore.hidden=true;geminiStatus.textContent='Previous draft restored.';
  };

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const stamp = date => date.toISOString().replace(/[-:]/g,'').replace(/\.000Z$/,'Z');
  const local = date => new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);

  let booking=null,autoConference=false;
  let email, approvedURL, replyTo="",replyProof="",followUpEdited=false,onReplySent;
  const conference=el('draftConference'),joinField=el('draftJoinUrl'),calendar=el('draftProvider');
  function updateConference(preferred=conference.value){
    const google=calendar.value==='google';
    conference.replaceChildren();
    const choices=booking?[['none','No call link'],['meet','Google Meet']]:
      [['none','No call link'],google?['meet','Google Meet']:['teams','Microsoft Teams'],['external','Existing Zoom or other call link']];
    for(const [value,label] of choices){
      const option=document.createElement('option');option.value=value;option.textContent=draftT(label);conference.append(option);
    }
    conference.value=choices.some(([value])=>value===preferred)?preferred:'none';
    const external=conference.value==='external';
    el('callLinkField').hidden=!external;el('zoomHelp').hidden=!external;
    joinField.disabled=!external;joinField.required=external;
  }
  const guestField=el('draftGuests'),quickZoom=el('quickZoomBooking');
  // The optional standalone Zoom flow remains reachable from this planner.
  // No Zoom call or calendar write occurs until the separate review/confirmation.
  quickZoom.onclick=()=>{
    if(!dialog.open||email||quickZoom.hidden)return;
    if(guestField.value.trim()){el('draftHint').textContent='For guest invitations, book through Google or Outlook Calendar. Remove guests to book directly in Zoom.';guestField.focus();return;}
    const a=+new Date(start.value),b=+new Date(end.value),minutes=(b-a)/60000;
    const plan={title:subject.value.trim().slice(0,160)};
    if(Number.isFinite(a)&&a>Date.now()&&Number.isInteger(minutes)&&minutes>=1&&minutes<=1440){
      plan.start=a;plan.end=b;
    }
    dialog.close();zoomMeetings.openBooking(plan);
  };
  calendar.onchange=()=>updateConference(autoConference?(calendar.value==='google'?'meet':'teams'):conference.value);
  conference.onchange=()=>{autoConference=false;updateConference();};
  const timeControls=el('replyTimeControls'), timeButton=el('suggestReplyTimes'), timeStatus=el('replyTimeStatus');
  const timeHelp='Checks your primary Google Calendar, weekdays 9:00–17:00 in your device time zone. Nothing is booked.';
  let timeRevision=0, suggested=null;
  async function fetchReplyAvailability(plan,alive){
    const status=await actionLinks.request('identity','status');
    if(!alive())return null;
    if(!status.connected||!status.calendarSaved||!status.email)
      throw Error('In Connected accounts, choose Keep Calendar connected, then return to the email and try again.');
    const result=await actionLinks.request('calendar','saved',{options:plan});
    if(!alive())return null;
    if(result.reconnect)throw Error('Calendar access expired. Reconnect it before checking times.');
    if(result.service!=='calendar'||result.calendarSaved!==true||!Array.isArray(result.items)||result.more!==false)
      throw Error('Calendar results are incomplete. No times can be verified.');
    const confirmed=await actionLinks.request('identity','status');
    if(!alive())return null;
    if(!confirmed.connected||!confirmed.calendarSaved||confirmed.email!==status.email)
      throw Error('The linked Google account changed. Reopen the email and check again.');
    const gaps=scheduleView.openings(result.items,plan,result.more);
    if(!gaps)throw Error('Calendar results are incomplete. No times can be verified.');
    return {gaps,email:status.email};
  }
  timeButton.onclick=async()=>{
    const rev=++timeRevision,owner=activeId,initial=body.value;
    const alive=()=>rev===timeRevision&&activeId===owner&&!!token&&dialog.open&&!form.hidden;
    timeButton.disabled=true;timeStatus.textContent='Checking your Google Calendar…';
    try{
      const plan=scheduleView.range('next');
      const current=await fetchReplyAvailability(plan,alive);
      if(!current||!alive())return;
      if(initial!==body.value)throw Error('The draft changed while checking. Click again to add the times.');
      const slots=replyTimes.choose(current.gaps);
      if(!slots)throw Error('I couldn’t verify two 30-minute openings next week. No times were added.');
      if(suggested&&!body.value.includes(suggested.block))
        throw Error('Remove any old times or discard and reopen this draft before adding new options.');
      const block=replyTimes.format(slots);
      if(geminiPanel)stopGemini();
      body.value=replyTimes.add(body.value,block,suggested?.block);
      suggested={plan,slots,block,email:current.email};
      body.dispatchEvent(new Event('input',{bubbles:true}));
      timeStatus.textContent='Two times added from '+current.email+'. EazN checks them again before sending. Nothing is booked.';
    }catch(error){if(alive())timeStatus.textContent=error.message||'Could not verify availability.'}
    finally{if(rev===timeRevision)timeButton.disabled=false}
  };
  function edit(){
    timeRevision++;timeButton.disabled=false;
    calendarSave.reset();
    mailActions.reset();
    el('editDraft').hidden=false;
    approvedURL = null;
    form.hidden = false;
    preview.hidden = true;
    for (const id of ['previewSubject','previewTarget','previewBody','previewGuests']) el(id).textContent='';
    el('previewGuests').hidden=true;
    el('draftHint').textContent = draftT('Edit the details here. Nothing is sent or scheduled.');
  }
  dialog.addEventListener('close',()=>{clearPdf();if(geminiPanel)stopGemini();replyTo='';replyProof='';booking=null;suggested=null;followUpEdited=false;onReplySent=null;form.reset();showDateOnly();for(const field of form.elements)field.setCustomValidity?.('');edit()});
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
    if(email && suggested && !text.includes(suggested.block))return invalid(body,'Keep the verified times as written, or discard and reopen the draft to start over.');
    if(replyTo && mailAssistance.hasUnanswered(text))return invalid(body,'Answer or remove the marked prompts before continuing.');
    const google=el('draftProvider').value==='google';
    if(pdfReading){pdfStatus.textContent='Wait for the PDF check to finish.';return;}
    if(pdf&&(!email||!replyTo||!google)){pdfStatus.textContent='PDF attachments are supported for Gmail replies only.';return;}
    const provider=google?'Google':'Microsoft';
    let url, target, eventStart, eventEnd, guests=[];
    let reviewedTo="";
    if(email){
      const recipients=parseMailRecipients(to.value,!!replyTo);
      if(!recipients)return invalid(to,replyTo?"Enter the original sender’s email address.":"Enter up to 50 valid email addresses, separated by commas, semicolons or new lines.");
      reviewedTo=recipients.join(", ");
      target=draftT('To')+': '+reviewedTo+(recipients.length>1?" · "+recipients.length+" recipients · individual private copies":"");
    }else{
      guests=booking?[]:meetingGuests(guestField.value);
      if(!guests)return invalid(guestField,'Enter up to 50 valid email addresses.');
      const split=!dateOnly.disabled;
      const a=split?scheduleView.localAt(dateField.value,startTime.value):booking?new Date(booking.start):new Date(start.value);
      const b=split?scheduleView.localAt(dateField.value,endTime.value):booking?new Date(booking.end):new Date(end.value);
      if(!Number.isFinite(+a)||(!split&&local(a)!==start.value))return invalid(split?startTime:start,'Choose a valid local time.');
      if(!Number.isFinite(+b)||(!split&&local(b)!==end.value)||b<=a)return invalid(split?endTime:end,'Choose a valid time after the start.');
      if(!booking&&+a<=Date.now())return invalid(split?startTime:start,'That start time has passed. Choose a future time.');
      eventStart=+a;eventEnd=+b;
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
    el('previewGuests').hidden=email||!guests.length;
    el('previewGuests').textContent=guests.length?'Guests ('+guests.length+'): '+guests.join(', '):'';
    el('previewAttachment').hidden=!pdf;
    el('previewAttachment').textContent=pdf?'Attachment: '+pdf.meta.name+' ('+Math.ceil(pdf.meta.size/1024)+' KB)':'';
    el('draftHint').textContent=draftT(email?'Review the recipient, message, and any attachment before saving or sending.':
      'Opening a calendar fallback puts these details in the link and may save them in browser history.');
    el('handoff').textContent=google?(email?'Open in Gmail':'Open in Google Calendar'):'Open in Outlook';
    approvedURL=email||booking||guests.length?null:url.href;
    form.hidden=true;
    preview.hidden=false;
    if(email){
      el('handoff').hidden=true;
      mailActions.show(google,{to:reviewedTo,subject:title,body:text,replyTo,replyProof,followUp:!!replyTo&&el('draftFollowUp').checked},onReplySent,suggested?async (from,alive)=>{
        const state=suggested;
        if(!state||from.toLowerCase()!==state.email.toLowerCase())throw Error('The sending account must match the calendar checked for these times.');
        const current=await fetchReplyAvailability(state.plan,alive);
        if(!current||!alive())return false;
        if(current.email!==state.email||!replyTimes.stillFree(state.slots,current.gaps))
          throw Error('Availability changed. Go back, refresh the two times and review the reply again.');
        return true;
      }:null,pdf);
    }else{
      const choice=conference.value,join=choice==='external'?safeCallLink(joinField.value):'';
      el('previewTarget').textContent+=' · '+draftT(({none:'No call link',meet:'Google Meet',teams:'Microsoft Teams',external:'Existing call link'})[choice]);
      if(join)el('previewBody').textContent=text+'\nJoin call: '+join;
      // Calendar compose links cannot generate a conference automatically.
      if(choice==='meet'||choice==='teams')approvedURL=null;
      calendarSave.show(google,{title,description:text,start:eventStart,
        end:eventEnd,conference:choice,joinUrl:join,guests,...(booking?{bookingProof:booking.proof}:{})},booking?.onBooked);
    }
    el('editDraft').focus();
  };
  el('handoff').onclick=()=>{
    if(el('handoff').hidden || !approvedURL || !dialog.open || preview.hidden)return;
    window.open(approvedURL,'_blank','noopener,noreferrer');
  };
  return (kind,text,plan)=>{
    clearPdf();
    email=kind==='email';
    quickZoom.hidden=email||plan?.quickBook!==true;
    autoConference=!email&&plan?.autoConference===true;
    booking=!email&&plan?.bookingProof?{proof:plan.bookingProof,start:plan.start,end:plan.end,onBooked:plan.onBooked}:null;
    if(geminiPanel){
      stopGemini();
      if(email&&plan?.replyTo&&plan.geminiExcerpt){
        geminiDraft={owner:activeId,excerpt:plan.geminiExcerpt,greeting:plan.geminiGreeting};
        geminiPanel.hidden=false;updateGeminiButtons();
      }
    }
    replyTo=email?plan?.replyTo||'':'';replyProof=replyTo?plan.replyProof:'';followUpEdited=false;onReplySent=replyTo?plan?.onSent:null;
    pdfPanel.hidden=!replyTo||plan?.provider!=='google';
    suggested=null;timeControls.hidden=!replyTo;timeStatus.textContent=timeHelp;
    edit();
    el('draftHeading').textContent=draftT(email?'Draft email':'Plan event');
    el('draftLabel').textContent=draftT(email?'Subject':'Event title');
    el('bodyLabel').textContent=draftT(email?'Message':'Description');
    el('mailFields').hidden=to.disabled=!email;
    el('draftRecipientsHelp').hidden=!email||!!replyTo;
    el('eventFields').hidden=el('eventFields').disabled=email;
    body.required=email;
    el('draftGuestField').hidden=email||!!booking;guestField.disabled=email||!!booking;guestField.value='';
    el('draftZone').textContent='Local time · '+zone;
    body.value=text;
    if(replyTo && mailAssistance.hasUnanswered(text))el('draftHint').textContent='EazN left prompts where it needs your input. Answer or remove them before continuing.';
    else if(replyTo && plan?.weekendStarter)el('draftHint').textContent='Suggested weekend answer. Change it if it doesn’t reflect how your weekend went.';
    else if(replyTo && plan?.reviewDetails)el('draftHint').textContent='Review the suggested next steps. Add only details you can confirm before sending.';
    el('draftFollowUpOption').hidden=!replyTo;
    el('draftFollowUp').checked=!!replyTo&&mailAssistance.requestsAction(text);
    for(const field of [to,subject])field.readOnly=!!replyTo;
    calendar.toggleAttribute('disabled',!!replyTo||!!booking);
    conference.disabled=false;
    start.readOnly=end.readOnly=!!booking;
    showDateOnly(!email&&!plan?.start?plan?.draftDate||'':'');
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
      const original=plan.hint||'';
      const hint=booking?original:original.replace('No guests will be invited automatically.','Optional guests are invited only after final confirmation.');
      el('draftHint').textContent=typeof eaznLocale==='object'?eaznLocale.bookingHint(hint):hint;
    }
    if(!plan&&!email){calendar.value='google';updateConference('none');joinField.value=''}
    dialog.showModal();
    (email?to:subject).focus();
    if(geminiDraft&&enabled(geminiDraft.owner))runGemini(geminiDraft);
  };
})();
