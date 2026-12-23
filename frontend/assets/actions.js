"use strict";
const actionT=s=>typeof eaznT==="function"?eaznT(s):s;
const actionLinks=(()=>{
  const grants=new Map();
  let generation=0;
  async function request(service,action,extra={}){
    const res=await fetch(base+'/functions/v1/google-connection',{
      method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(action==='execute'&&extra.options?.to?.includes(',')?120000:30000),
      headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({service,action,...extra})
    });
    const data=await res.json();
    if(!res.ok)throw Error(data.invalid?'Check the details.':'The provider could not complete this request.');
    return data;
  }
  function ensure(service,ui,ready,{existingOnly=false,onMissing}={}){
    const owner=activeId,epoch=generation,alive=()=>owner===activeId&&epoch===generation&&ui.alive();
    const provider=service.startsWith('google')?'Google':'Microsoft';
    const run=async()=>{
      if(!alive())return;
      const grant=grants.get(service);
      if(grant?.owner===owner&&grant.until>Date.now()){
        ui.link.hidden=true;ui.next.hidden=true;if(ui.keep)ui.keep.hidden=true;await ready(grant.pass);return;
      }
      if(service==='google-mail'){
        ui.status.textContent='Checking saved Gmail sending access…';
        const saved=await request(service,'saved');
        if(!alive())return;
        if(saved.pass&&saved.until>Date.now()){
          grants.set(service,{pass:saved.pass,until:saved.until,owner});
          ui.link.hidden=true;ui.next.hidden=true;if(ui.keep)ui.keep.hidden=true;
          await ready(saved.pass);return;
        }
      }
      if(existingOnly){onMissing?.();return;}
      ui.link.hidden=true;ui.next.hidden=false;ui.next.textContent=service==='google-mail'?'Enable Gmail sending':'Connect '+provider;
      if(ui.keep)ui.keep.hidden=service!=='google-mail';
      ui.status.textContent=service==='google-mail'?'Google requires permission to send Gmail. Choose whether to keep access below. Nothing has been sent.':'Approve '+provider+' access for this action. Nothing has been saved, sent or cancelled.';
      ui.next.onclick=async()=>{
        ui.next.disabled=true;
        try{
          const r=await request(service,'start',service==='google-mail'?{keep:!!ui.keep?.querySelector('input')?.checked}:{});
          if(!alive())return;
          if(r.linkRequired||r.unavailable){ui.status.textContent='Connect '+provider+' in Connected accounts first.';ui.next.hidden=true;return}
          const url=new URL(r.url),expected=provider==='Google'?'https://accounts.google.com':'https://login.microsoftonline.com';
          if(url.origin!==expected||!r.ticket)throw Error();
          ui.link.href=url.href;ui.link.textContent='Continue to '+provider;ui.link.hidden=false;
          ui.status.textContent='Approve the requested permissions, then return to this tab.';
          ui.next.textContent='Check connection';
          ui.next.onclick=async()=>{
            ui.next.disabled=true;
            try{
              const result=await request(service,'authorize',{ticket:r.ticket});
              if(!alive())return;
              if(result.pending){ui.status.textContent='Approval is not complete yet. Return after approving.';return}
              if(result.reconnect){ui.status.textContent='Google did not provide reusable access. Go back to editing and try again.';ui.next.hidden=true;return}
              if(!result.pass||!(result.until>Date.now()))throw Error();
              grants.set(service,{pass:result.pass,until:result.until,owner});
              ui.link.hidden=true;ui.link.removeAttribute('href');ui.next.hidden=true;if(ui.keep)ui.keep.hidden=true;
              await ready(result.pass);
            }catch(e){if(alive())ui.status.textContent=e.message||'Could not verify access.'}
            finally{ui.next.disabled=false}
          };
        }catch(e){if(alive())ui.status.textContent=e.message||'Could not connect.'}
        finally{ui.next.disabled=false}
      };
    };
    return run().catch(e=>{if(alive())ui.status.textContent=e.message||'Could not verify access.'});
  }
  return {request,ensure,clear:()=>{generation++;grants.clear()}};
})();
const directMail=(()=>{
  function parse(input){
    if(!/^(?:please )?(?:send|draft|compose|write|save)(?: me)? (?:an? |the |my )?(?:email|mail|message)\b/i.test(input.trim()))return null;
    const address=input.match(/\b[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i)?.[0]||'';
    const subject=input.match(/\bsubject\s*[:=]\s*([^\n]+?)(?=\s+body\s*[:=]|\n|$)/i)?.[1]?.trim()||'';
    const body=input.match(/\bbody\s*[:=]\s*([\s\S]+)$/i)?.[1]?.trim()||'';
    return {to:address,subject,body,provider:/\b(?:outlook|microsoft)\b/i.test(input)?'office':'google'};
  }
  return {parse};
})();
const mailActions=(()=>{
  const el=id=>document.getElementById(id);
  let revision=0;
  function reset(){
    revision++;el('mailActions').hidden=true;el('mailActionLink').hidden=true;
    el('mailActionLink').removeAttribute('href');el('mailActionNext').hidden=true;
    el('mailActionStatus').textContent='';el('mailKeepAccess').hidden=true;el('mailKeepGmail').checked=true;el('saveMailDraft').hidden=false;el('sendMailDirect').hidden=false;
  }
  function show(google,details,onReplySent,beforeSend,pdf=null){
    reset();
    const service=google?'google-mail':'outlook-mail',owner=activeId,view=el('draftReview');
    const privateCopies=details.to.includes(',');
    el('mailActions').hidden=false;
    function choose(mode){
      const rev=++revision,requestId=crypto.randomUUID(),alive=()=>rev===revision&&owner===activeId&&view.open;
      const ui={status:el('mailActionStatus'),link:el('mailActionLink'),next:el('mailActionNext'),keep:el('mailKeepAccess'),alive};
      el('saveMailDraft').hidden=true;el('sendMailDirect').hidden=true;
      const options={...details,mode,requestId,...(pdf?{attachment:pdf.meta}:{})};
      const finishInGmail=()=>{
        if(!alive())return;
        ui.next.hidden=true;if(ui.keep)ui.keep.hidden=true;
        ui.status.textContent='EazN can’t send this attachment with your current Gmail access. Nothing was uploaded. Open the original Gmail message and attach the PDF there.';
        if(/^[A-Za-z0-9_-]{1,128}$/.test(details.replyTo||'')){
          ui.link.href='https://mail.google.com/mail/#all/'+details.replyTo;
          ui.link.textContent='Open original in Gmail';ui.link.hidden=false;
        }
      };
      actionLinks.ensure(service,ui,async pass=>{
        if(!alive())return;
        const r=await actionLinks.request(service,'prepare',{pass,options});
        if(!alive())return;
        if(r.reconnect){actionLinks.clear();ui.status.textContent='Access expired. Go back to editing and try again.';return}
        if(pdf&&r.attachmentBound!==true){finishInGmail();return;}
        if(!r.proof||!r.email)throw Error('Could not prepare the email.');
        if(privateCopies&&r.privateCopies!==true){ui.status.textContent='Private delivery is unavailable. Nothing was sent or saved. Refresh EazN and try again.';return;}
        ui.status.textContent=actionT(mode==='send'?'Send from ':'Save draft in ')+r.email+actionT(' to ')+details.to+'.'+(pdf?' Attachment: '+pdf.meta.name+'.':'')+(privateCopies?' Each recipient will have a separate private '+(mode==='send'?'email.':'draft.'):'');
        ui.next.hidden=false;ui.next.textContent=actionT(mode==='send'?'Confirm & send':'Confirm & save draft');
        ui.next.onclick=async()=>{
          if(!alive())return;
          ui.next.disabled=true;
          try{
            if(mode==='send'&&beforeSend){
              ui.status.textContent='Rechecking the two proposed times…';
              try{if(!await beforeSend(r.email,alive)||!alive())return}
              catch(error){
                if(alive()){ui.next.hidden=true;ui.status.textContent=(error.message||'Availability could not be verified.')+' Nothing was sent.'}
                return;
              }
              ui.status.textContent='Sending the approved reply…';
            }
            if(privateCopies){el('editDraft').hidden=true;ui.status.textContent=mode==='send'?'Sending private copies… Please wait.':'Saving private drafts… Please wait.';}
            const result=await actionLinks.request(service,'execute',{pass,options:pdf?{...options,attachmentData:pdf.encode()}:options,ticket:r.proof,confirmed:true});
            if(!alive())return;
            ui.next.hidden=true;
            if(result.completed){
              if(result.completed==='sent')onReplySent?.(result);
              ui.status.textContent=privateCopies?(result.completed==='sent'?'Private emails sent to all '+details.to.split(',').length+' recipients.':details.to.split(',').length+' private drafts saved to your mailbox.'):result.completed==='sent'?(result.followUpScheduled?'Email sent. EazN will check for a reply in two days.':'Email sent.'):'Draft saved to your mailbox.';
              ui.next.hidden=false;ui.next.textContent='Done';ui.next.onclick=()=>view.close();
              el('editDraft').hidden=true;
            }
            else if(privateCopies&&Array.isArray(result.results)){
              const labels={sent:'Sent',saved:'Draft saved',failed:'Provider rejected (check drafts)',unconfirmed:'Unconfirmed (check mailbox)',not_attempted:'Not attempted'};
              ui.status.textContent='Some private copies could not be confirmed. Check Sent and Drafts before retrying. '+result.results.map(x=>x.address+': '+(labels[x.status]||'Unknown')).join(' · ');
            }else ui.status.textContent='Outcome unconfirmed. Check your mailbox before trying again.';
          }catch{if(alive()){ui.next.hidden=true;ui.status.textContent='Outcome unconfirmed. Check your mailbox before trying again.'}}
          finally{ui.next.disabled=false}
        };
      },{existingOnly:!!pdf,onMissing:finishInGmail});
    }
    el('saveMailDraft').onclick=()=>choose('draft');
    el('sendMailDirect').onclick=()=>choose('send');
  }
  return {show,reset};
})();
const cancelMeetings=(()=>{
  const el=id=>document.getElementById(id),dialog=el('cancelReview');
  let revision=0;
  const localDate=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  function route(input){
    const text=input.trim(),unquoted=text.replace(/"[^"]*"|“[^”]*”/g," ");
    if(!/^(?:please )?(?:cancel|delete|remove)\b/i.test(text)||!/\b(?:meeting|event|appointment|call|booking)s?\b/i.test(unquoted)||
       /\b(?:email|mail|draft|message)s?\b/i.test(unquoted))return false;
    const now=new Date(),day=new Date(now),days=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    const dates=[...unquoted.matchAll(/\b(today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday|\d{4}-\d{2}-\d{2})\b/gi)];
    const match=dates.length===1?dates[0]:null,when=match?.[1].toLowerCase();
    if(when==='tomorrow')day.setDate(day.getDate()+1);
    else if(days.includes(when))day.setDate(day.getDate()+(days.indexOf(when)-day.getDay()+7)%7);
    const date=when&&/^\d{4}-/.test(when)?when:localDate(day);
    const end=new Date(day);end.setDate(end.getDate()+6);
    const quoted=text.match(/["“]([^"”]+)["”]/)?.[1];
    const title=quoted||unquoted.replace(/^(?:please )?(?:cancel|delete|remove)\s+(?:(?:my|the|a|an)\s+)?/i,'')
      .replace(/\b(?:(?:on|for)\s+)?(?:today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday|\d{4}-\d{2}-\d{2})\b/ig,'')
      .replace(/\b(?:at\s+)?(?:\d{1,2}(?::[0-5]\d)?\s*(?:am|pm)|noon|midnight)\b/ig,'')
      .replace(/\b(?:(?:in|on|from)\s+)?(?:google calendar|google|outlook|calendar)\b/ig,'')
      .replace(/\b(?:meeting|event|appointment|call|booking)s?\b\s*(?:called|named|titled)?/ig,'')
      .replace(/[?.!]+$/,'').replace(/\s+/g,' ').trim();
    el('cancelProvider').value=/\boutlook\b/i.test(unquoted)?'office':'google';
    el('cancelTitle').value=title.slice(0,160);el('cancelFrom').value=date;
    el('cancelThrough').value=match?date:localDate(end);
    revision++;el('cancelRows').replaceChildren();el('cancelStatus').textContent='';
    el('cancelNext').hidden=true;el('cancelAuthLink').hidden=true;dialog.showModal();return true;
  }
  dialog.addEventListener('close',()=>{revision++;el('cancelAuthLink').removeAttribute('href')});
  el('cancelSearch').oninput=()=>{revision++;el('cancelRows').replaceChildren();el('cancelNext').hidden=true;el('cancelAuthLink').hidden=true};
  el('cancelSearch').onsubmit=e=>{
    e.preventDefault();
    const from=Date.parse(el('cancelFrom').value+'T00:00:00'),end=new Date(el('cancelThrough').value+'T00:00:00');
    end.setDate(end.getDate()+1);const to=+end,query=el('cancelTitle').value.trim();
    const status=el('cancelStatus'),rows=el('cancelRows'),rev=++revision,owner=activeId;
    const alive=()=>dialog.open&&rev===revision&&owner===activeId;
    rows.replaceChildren();
    if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from||to-from>8*86400000+3600000){status.textContent='Choose a range of up to eight days.';return}
    const service=el('cancelProvider').value==='google'?'google-create':'outlook-create';
    const ui={status,link:el('cancelAuthLink'),next:el('cancelNext'),alive};
    actionLinks.ensure(service,ui,async pass=>{
      status.textContent=actionT('Looking for meetings you organize…');
      const r=await actionLinks.request(service,'find-cancel',{pass,options:{from,to,query}});
      if(!alive())return;
      if(r.reconnect){actionLinks.clear();status.textContent='Access expired. Search again to reconnect.';return}
      const account=r.email?' · '+r.email:'';
      status.textContent=actionT(r.items?.length?(r.more?'More results exist. Narrow the date range.':'Select the meeting to review.'):'No matching meetings you organize were found.')+account;
      for(const item of r.items||[]){
        const button=document.createElement('button');button.type='button';
        const stamp=v=>new Date(v.length===10?v+'T00:00:00':/[Z+-]\d\d:?\d\d$|Z$/.test(v)?v:v+'Z').toLocaleString();
        button.textContent=item.title+' · '+stamp(item.start)+' – '+stamp(item.end);
        button.onclick=()=>{
          if(!alive())return;
          status.textContent=actionT('Cancel')+' '+button.textContent+account+'?'+(item.guestsIncomplete?actionT(' The provider will send cancellation notifications to all invited attendees; the complete guest count is unavailable.'):item.guests?' The provider will send cancellation notifications to all '+item.guests+' invited attendee(s).':actionT(' Any invited attendees will receive cancellation notifications.'));
          ui.next.hidden=false;ui.next.textContent=actionT('Confirm cancellation');
          ui.next.onclick=async()=>{
            if(!alive())return;
            ui.next.disabled=true;
            try{
              const result=await actionLinks.request(service,'cancel',{pass,ticket:item.proof,confirmed:true});
              if(!alive())return;
              ui.next.hidden=true;rows.replaceChildren();
              status.textContent=result.cancelled?(result.guests||result.guestsIncomplete?actionT('Meeting cancelled. Cancellation notifications requested for all attendees.'):actionT('Meeting cancelled.')):result.gone?'This meeting is no longer present.':
                result.review?'Meeting changed or review expired. Search again.':'Cancellation unconfirmed. Check your calendar.';
            }catch{if(alive()){ui.next.hidden=true;status.textContent='Cancellation unconfirmed. Check your calendar.'}}
            finally{ui.next.disabled=false}
          };
        };
        rows.append(button);
      }
    });
  };
  return {route};
})();
const discardDraft=(()=>{
  const el=id=>document.getElementById(id),dialog=el('discardReview');
  let revision=0;
  function route(input){
    if(!/^(?:please )?(?:cancel|delete|discard|remove)\b/i.test(input.trim())||
      !/\b(?:email|mail|message|draft)s?\b/i.test(input))return false;
    const title=input.match(/\b(?:titled|called|subject(?: is|:)?)\s+["“]?(.+?)["”]?[.!?]?$/i)?.[1]||'';
    el('discardProvider').value=/\b(?:outlook|microsoft)\b/i.test(input)?'office':'google';
    el('discardTitle').value=title.slice(0,160);
    revision++;el('discardRows').replaceChildren();el('discardStatus').textContent='';
    el('discardNext').hidden=true;el('discardAuthLink').hidden=true;dialog.showModal();return true;
  }
  dialog.addEventListener('close',()=>{revision++;el('discardAuthLink').removeAttribute('href')});
  el('discardSearch').oninput=()=>{revision++;el('discardRows').replaceChildren();el('discardNext').hidden=true;el('discardAuthLink').hidden=true};
  el('discardSearch').onsubmit=e=>{
    e.preventDefault();
    const service=el('discardProvider').value==='google'?'google-mail':'outlook-mail',rev=++revision,owner=activeId;
    const status=el('discardStatus'),rows=el('discardRows');
    const alive=()=>dialog.open&&rev===revision&&owner===activeId;
    const ui={status,link:el('discardAuthLink'),next:el('discardNext'),alive};
    rows.replaceChildren();
    actionLinks.ensure(service,ui,async pass=>{
      status.textContent='Checking the most recent 25 drafts…';
      const r=await actionLinks.request(service,'find-draft',{pass,options:{query:el('discardTitle').value.trim()}});
      if(!alive())return;
      if(r.reconnect){actionLinks.clear();status.textContent='Access expired. Search again to reconnect.';return}
      const account=r.email?' · '+r.email:'';
      status.textContent=(r.items?.length?'Select a draft to review.':'No matching recent drafts found.')+account+(r.more?' · Only the most recent 25 were checked.':'');
      for(const item of r.items||[]){
        const button=document.createElement('button');button.type='button';button.textContent=item.title+' · '+(item.to||'No recipient');
        button.onclick=()=>{
          if(!alive())return;
          status.textContent=(service==='google-mail'?'Permanently delete ':'Move to Deleted Items ' )+'“'+item.title+'”'+account+'?';
          ui.next.hidden=false;ui.next.textContent='Confirm discard';
          ui.next.onclick=async()=>{
            if(!alive())return;
            ui.next.disabled=true;
            try{
              const r=await actionLinks.request(service,'discard-draft',{pass,ticket:item.proof,confirmed:true});
              if(!alive())return;
              ui.next.hidden=true;rows.replaceChildren();
              status.textContent=r.discarded?'Draft discarded.':r.gone?'Draft no longer exists.':
                r.review?'Draft changed or review expired. Search again.':'Outcome unconfirmed. Check your mailbox.';
            }catch{if(alive()){ui.next.hidden=true;status.textContent='Outcome unconfirmed. Check your mailbox.'}}
            finally{ui.next.disabled=false}
          };
        };
        rows.append(button);
      }
    });
  };
  return {route};
})();

// Remove only the saved Gmail sending permission, leaving inbox access unchanged.
document.getElementById('forgetGmailSending').onclick=async()=>{
  if(!window.confirm('Remove saved Gmail sending access from EazN? Inbox access stays unchanged.'))return;
  const status=document.getElementById('gmailSendingStatus');
  try{
    await actionLinks.request('google-mail','forget');actionLinks.clear();
    status.textContent='Saved Gmail sending access removed.';
  }catch{status.textContent='Could not remove saved sending access. Try again.';}
};
