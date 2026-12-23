"use strict";
const zoomMeetings = (() => {
  const get = id => document.getElementById(id);
  const dialog = get('zoomDialog'), form = get('zoomForm'), next = get('zoomNext');
  const status = get('zoomStatus'), rows = get('zoomRows'), authorize = get('zoomAuthorize');
  let grant, revision = 0;
  const local = date => new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const reset = () => {
    revision++;
    authorize.hidden = true;
    authorize.removeAttribute('href');
    next.hidden = true;
    next.disabled = false;
    status.textContent = '';
    rows.replaceChildren();
  };
  async function call(action, data = {}) {
    const response = await fetch(base+'/functions/v1/zoom-oauth-callback',{
      method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000),
      headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({action,...data})
    });
    if (!response.ok) throw Error('Zoom could not complete this request.');
    return response.json();
  }
  function button(label, action, alive) {
    next.textContent = label;
    next.hidden = false;
    next.onclick = async () => {
      if (!alive()) return;
      next.disabled = true;
      try { await action(); }
      catch (error) { if (alive()) status.textContent = error.message; }
      finally { if (alive()) next.disabled = false; }
    };
  }
  async function useZoom(work) {
    reset();
    const owner = activeId, version = revision;
    const alive = () => dialog.open && owner === activeId && version === revision;
    if (!owner) return;
    async function run() {
      if (alive()) await work(grant.pass, alive);
    }
    if (grant?.owner === owner && grant.until > Date.now()) {
      try { await run(); }
      catch (error) { if (alive()) status.textContent = error.message; }
      return;
    }
    status.textContent = 'Connect Zoom to continue.';
    button('Connect Zoom', async () => {
      const result = await call('start');
      if (!alive()) return;
      const url = new URL(result.url);
      if (url.origin !== 'https://zoom.us' || url.pathname !== '/oauth/authorize' || !result.ticket) throw Error('Invalid Zoom authorization link.');
      authorize.href = url.href;
      authorize.hidden = false;
      status.textContent = 'Approve access in Zoom, then return and check the connection.';
      button('Check connection', async () => {
        const connection = await call('authorize',{ticket:result.ticket});
        if (!alive()) return;
        if (connection.pending) { status.textContent = 'Waiting for Zoom approval. Complete it and check again.'; return; }
        if (!connection.pass || !(connection.until > Date.now())) throw Error('Zoom access expired. Start again.');
        grant = {...connection,owner};
        resultsWorkspace.status("zoom","connected");
        messageNotifications.refreshZoom();
        authorize.hidden = next.hidden = true;
        authorize.removeAttribute('href');
        await run();
      },alive);
    },alive);
  }
  function append(title, link) {
    const row = resultsWorkspace.row(title,"","Zoom");
    resultsWorkspace.action(row,"Join Zoom",link?safeCallLink(link):"");
    rows.append(row);
  }
  function list(query) {
    form.hidden = true;
    useZoom(async (pass, alive) => {
      if(alive())status.textContent = 'Loading upcoming Zoom meetings…';
      const result = await call('list',{pass});
      if (!alive()) return;
      if (result.reconnect) { grant = undefined; resultsWorkspace.status("zoom","attention"); status.textContent = 'Zoom access expired. Select Upcoming meetings to reconnect.'; return; }
      if (query) {
        if (query.selection.person) {status.textContent='Zoom meeting previews support title filtering. Try “Show Zoom meetings called Project Review.”';return;}
        const items=result.items.map(m=>({...m,start:{dateTime:m.start},
          end:{dateTime:new Date(Date.parse(m.start)+Number(m.minutes||30)*60000).toISOString()}}));
        const selection={...query.selection,conflicts:query.conflicts};
        const selected=scheduleView.select(items,selection,query.plan,result.more);
        for(const meeting of selected.items) append(meeting.title+' · '+scheduleView.meetingTime(
          new Date(meeting.start.dateTime),new Date(meeting.end.dateTime)),meeting.joinUrl);
        status.textContent=selected.answer;
        return;
      }
      for(const meeting of result.items) append(meeting.title+' · '+new Date(meeting.start).toLocaleString(),meeting.joinUrl);
      status.textContent = result.items.length ? (result.more ? 'Showing the first page of upcoming meetings.' : 'Upcoming meetings you host.') : 'No upcoming Zoom meetings found.';
    });
  }
  const dateOnly=get('zoomDateOnly'),dateField=get('zoomDate'),clock=get('zoomStartTime'),fullStart=get('zoomStart');
  function startFields(date=''){
    dateOnly.hidden=dateOnly.disabled=!date;
    get('zoomStartLabel').hidden=fullStart.disabled=!!date;
    dateField.value=date;clock.value='';
  }
  form.addEventListener('input',reset);
  form.addEventListener('submit',event => {
    event.preventDefault();
    const details = {title:get('zoomTitle').value.trim(),start:dateOnly.disabled?+new Date(fullStart.value):+scheduleView.localAt(dateField.value,clock.value),
      minutes:Number(get('zoomMinutes').value),requestId:crypto.randomUUID()};
    if (!details.title || !(details.start>Date.now())) { reset(); status.textContent='Enter a title and a future start time.'; return; }
    useZoom(async (pass, alive) => {
      const result = await call('prepare',{pass,options:details});
      if (!alive()) return;
      if (result.reconnect) { grant=undefined; status.textContent='Zoom access expired. Review again to reconnect.'; return; }
      if (!result.proof) throw Error('Zoom could not prepare this meeting.');
      status.textContent = 'Create “'+details.title+'” in Zoom on '+new Date(details.start).toLocaleString()+' for '+details.minutes+' minutes?';
      button(typeof eaznT==='function'?eaznT('Confirm & create Zoom meeting'):'Confirm & create Zoom meeting',async () => {
        next.hidden = true;
        status.textContent = 'Creating the Zoom meeting…';
        try {
          const saved = await call('create',{pass,options:details,ticket:result.proof,confirmed:true});
          if (!alive()) return;
          if (saved.created) {
            status.textContent = 'Zoom meeting created.';
            append(details.title,saved.joinUrl);
            messageNotifications.refreshZoom();
          } else {
            status.textContent = saved.review ? 'Review expired. Review the meeting again.' :
              'Creation could not be confirmed. Check Upcoming meetings before creating another.';
          }
        } catch {
          if (alive()) status.textContent = 'Creation could not be confirmed. Check Upcoming meetings before creating another.';
        }
      },alive);
    });
  });
  function open(plan) {
    reset();
    form.reset();
    startFields(plan?.start?'':plan?.draftDate||'');
    form.hidden = !plan;
    if (plan) {
      get('zoomTitle').value=plan.title;
      if (plan.start) {
        get('zoomStart').value=local(new Date(plan.start));
        get('zoomMinutes').value=Math.round((plan.end-plan.start)/60000);
        if(plan.past)status.textContent='The requested start time has passed. Choose a future time before continuing.';
      }
    }
    if (!dialog.open) dialog.showModal();
  }
  get('zoomOpen').onclick=()=>open();
  get('zoomList').onclick=()=>list();
  get('zoomNew').onclick=()=>{reset();form.reset();startFields();form.hidden=false;get('zoomTitle').focus();};
  get('zoomDisconnect').onclick=()=>{grant=undefined;resultsWorkspace.status("zoom","available");reset();messageNotifications.refreshZoom();status.textContent='Zoom access cleared from this tab.';};
  dialog.addEventListener('close',reset);
  return {
    openAlerts(){open();list();},
    openBooking(plan){open(plan);},
    async notificationSnapshot(details=false){
      const current=grant,owner=activeId;
      if(!current||current.owner!==owner||current.until<=Date.now())return {connectRequired:true};
      const data=await call('list',{pass:current.pass});
      if(owner!==activeId||grant!==current)return {connectRequired:true};
      if(data.reconnect){grant=undefined;resultsWorkspace.status("zoom","attention");return {connectRequired:true};}
      if(!Array.isArray(data.items))throw Error('Zoom meetings unavailable.');
      const now=Date.now();
      const items=data.items.flatMap(item=>{
        const date=Date.parse(item.start),title=typeof item.title==='string'?item.title.slice(0,180):'';
        if(!(date>=now&&date<=now+86400000))return [];
        return [{id:String(item.id||title)+':'+date,title,date}];
      }).sort((a,b)=>a.date-b.date);
      return {ids:items.map(x=>x.id),items:details?items:undefined,more:!!data.more};
    },
    clear(){grant=undefined;resultsWorkspace.status("zoom","available");reset();},
    route(prompt){
      if (!/\bzoom\b/i.test(prompt)) return false;
      const plan=scheduleView.eventDraft(prompt);
      if (plan?.conference==='zoom' && !/https?:\/\/|\b(?:google calendar|outlook)\b/i.test(prompt)) {open(plan);return true;}
      if (/\b(?:google calendar|outlook)\b/i.test(prompt) || /\b(?:cancel|delete|reschedule|invite|email|send)\b/i.test(prompt)) return false;
      let queryText=prompt.replace(/\bzoom(?:'s)?\b/ig,' ').replace(/\s+/g,' ').trim();
      if(!/\b(?:meetings?|calls?|events?|appointments?|schedule|calendar|agenda|video|sessions?|bookings?)\b/i.test(queryText) &&
         /\b(?:what|show|list|check|fetch|pull up|do i have)\b/i.test(queryText))
        queryText=queryText.replace(/[?.!]+$/,'')+' meetings';
      const query=calendarQuery.parse(queryText);
      if(!query)return false;
      open();
      if(query.error){status.textContent=query.error;return true;}
      if(query.plan.to<=Date.now()){status.textContent='This Zoom connection shows upcoming meetings you host. Try today or a future date.';return true;}
      const unbounded=/\bupcoming\b/i.test(queryText) && query.plan.period==='upcoming' &&
        !query.selection.order&&!query.selection.clock&&!query.selection.part&&!query.selection.count&&
        !query.selection.name&&!query.selection.person&&!query.selection.yesNo&&!query.conflicts;
      list(unbounded?undefined:query);return true;
      return false;
    }
  };
})();
