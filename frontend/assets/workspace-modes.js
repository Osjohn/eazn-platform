"use strict";
const workspaceModes=(()=>{
  const tr=s=>typeof eaznT==="function"?eaznT(s):s;
  const choices=[
    ["book","video","Book a call","Choose a calendar, time and call link.","Calendar"],
    ["calendar","calendar-days","Check calendars","See today, tomorrow or your next meetings.","Calendar"],
    ["cancel","calendar-x","Cancel a meeting","Pick the exact meeting and review first.","Calendar"],
    ["inbox","mail","Check email","Open Gmail or Outlook, then review a reply.","Email"],
    ["summary","file-text","Summarize email","Find out what needs your attention.","Email"],
    ["compose","send","Send an email","Choose a recipient and write your email.","Email"],
    ["brief","layout-dashboard","Daily Briefing","See meetings, unread email and approvals.","Workspace"],
    ["queue","list-checks","My To-Do","Open your tasks or add one from a template.","Workspace"],
    ["approvals","shield-check","Approvals","Review your purchase requests.","Workspace"]
  ];
  const slots=["540","600","690","840","930","990"].map((v,i)=>[v,["9:00 AM","10:00 AM","11:30 AM","2:00 PM","3:30 PM","4:30 PM"][i]]);
  const calendars=[["both","Both calendars"],["google","Google Calendar"],["office","Outlook"]];
  const days=[["today","Today"],["tomorrow","Tomorrow"],["next 7 days","Upcoming"]];
  const mails=[["both","Both inboxes"],["gmail","Gmail"],["outlook","Outlook"]];
  const folders=[["recent","Inbox"],["unread","Unread"],["sent","Sent"]];
  const localISO=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  function bookingPlan(v,now=new Date()){
    const day=new Date(now);if(v.day==="tomorrow")day.setDate(day.getDate()+1);
    const date=["today","tomorrow"].includes(v.day)?localISO(day):v.day;
    if(!["google","office","zoom"].includes(v.provider)||!/^\d{4}-\d\d-\d\d$/.test(date)||
       !slots.some(([key])=>key===v.time)||!["15","30","60"].includes(v.duration)||!v.title)
      return {error:"Choose a calendar, date, start time and duration."};
    const [y,m,d]=date.split("-").map(Number),mins=Number(v.time);
    const start=new Date(y,m-1,d,Math.floor(mins/60),mins%60);
    if(localISO(start)!==date||start.getHours()*60+start.getMinutes()!==mins||+start<=+now)return {error:"Choose a valid start time in the future."};
    const conference=v.provider==="office"?"teams":v.provider==="zoom"?"zoom":"meet";
    if(v.conference&&v.conference!==conference)return {error:"Choose the call link supported by that calendar."};
    return {title:v.title,start:+start,end:+start+Number(v.duration)*60000,provider:v.provider,conference,
      hint:"Review these local times. No guests will be invited automatically."};
  }
  function mount({getOwner,storage,actions,renderIcons}){
    const el=id=>document.getElementById(id);
    const root=el("desk"), workspace=el("quickWorkspace"),grid=el("quickTiles"),
      picker=el("quickPicker"),form=el("quickPickerForm"),fields=el("quickPickerFields"), results=el("quickPickerResults"),
      status=el("quickPickerStatus"),feed=el("feed"),next=el("quickContinue"),back=el("quickBack");
    let owner="",mode="chat",opened="",savedScroll=null,generation=0,pendingRevision=0,lastPage=null;
    const valid=()=>owner&&owner===getOwner();
    const key=id=>"eazn-workspace-mode-v1:"+id;
    const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
    const button=(text,fn)=>{const b=node("button",tr(text));b.type="button";b.onclick=fn;return b};
    const icon=name=>{const i=node("i");i.dataset.lucide=name;i.setAttribute("aria-hidden","true");return i};
    const clock=stamp=>new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit"}).format(stamp);
    const clockDate=stamp=>new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short"}).format(stamp);
    function paintUnread(){
      const count=actions.unread?.();
      el("quickUnread").textContent=count==null?tr("Gmail unread today: —"):tr("Gmail unread today: ")+count;
    }
    function clearSnapshot(){
      el("quickNextMeeting").textContent=tr("Checking connected calendars…");el("quickNextTime").textContent="";
      el("quickUnread").textContent=tr("Gmail unread today: —");el("quickPending").textContent=tr("Approvals: —");
    }
    function snapshot(){
      const who=owner,rev=++pendingRevision,live=()=>valid()&&owner===who&&mode==="quick"&&rev===pendingRevision;
      clearSnapshot();paintUnread();
      el("quickAvatar").textContent=Array.from(String(actions.initial?.()||"E"))[0].toUpperCase();
      Promise.resolve(actions.snapshot?.()).then(data=>{
        if(!live())return;
        const n=data?.meeting;
        el("quickNextMeeting").textContent=n?.title||tr(data?.checked?"No more meetings today":"No connected calendar could be checked");
        el("quickNextTime").textContent=n?.start?clock(n.start):"";
        if(data?.approvals!=null)el("quickPending").textContent=tr("Approvals: ")+data.approvals;
      }).catch(()=>{if(live())el("quickNextMeeting").textContent=tr("Couldn’t check your calendars.");});
    }
    function modeTo(nextMode,{remember=true,focus=true}={}){
      if(!valid()||!["quick","chat"].includes(nextMode))return;
      const changed=mode!==nextMode;
      if(nextMode==="quick"&&mode==="chat")savedScroll={id:feed.dataset.id,at:feed.scrollTop};
      mode=nextMode;
      if(remember)try{storage.setItem(key(owner),mode)}catch{}
      root.dataset.mode=mode;workspace.hidden=mode!=="quick";
      el("switchQuick").setAttribute("aria-pressed",String(mode==="quick"));
      el("switchChat").setAttribute("aria-pressed",String(mode==="chat"));
      if(mode==="quick"&&changed)snapshot();
      if(mode==="chat"&&savedScroll){
        if(savedScroll.id===feed.dataset.id)feed.scrollTop=savedScroll.at;
        savedScroll=null;
      }
      if(focus)(mode==="quick"?el("quickHeading"):el("message")).focus({preventScroll:true});
    }
    function enter(id,restoredMode){
      if(!id||id!==getOwner())return;
      owner=id;let pref;
      try{pref=storage.getItem(key(id))}catch{}
      modeTo(restoredMode==="chat"||restoredMode==="quick"?restoredMode:pref==="chat"?"chat":"quick",{remember:false,focus:false});
    }
    function clear(){
      generation++;pendingRevision++;lastPage=null;owner="";mode="chat";opened="";savedScroll=null;root.dataset.mode="chat";workspace.hidden=true;
      if(picker.open)picker.close();fields.replaceChildren();results.replaceChildren();status.textContent="";clearSnapshot();
    }
    const option=(value,label)=>{const o=node("option",tr(label));o.value=value;return o};
    function field(label,name,values,initial){
      const l=node("label",tr(label));let control;
      if(values==="email"){
        control=node("input");control.type="email";control.maxLength=254;control.required=true;control.placeholder="name@example.com";
      }else{
        control=node("select");for(const v of values)control.append(option(...(Array.isArray(v)?v:[v,v])));
      }
      control.name=name;if(initial)control.value=initial;l.append(control);fields.append(l);return control;
    }
    function frame(id,step,hint="",label=""){
      const rev=++generation;
      opened=id;lastPage={id};picker.dataset.action=id;delete picker.dataset.reader;back.textContent=tr("Back");fields.replaceChildren();results.replaceChildren();status.textContent="";
      el("quickPickerTitle").textContent=tr(choices.find(x=>x[0]===id)[2]);
      el("quickPickerStep").textContent=tr(step);el("quickPickerHint").textContent=tr(hint);
      next.hidden=!label;next.textContent=tr(label);back.hidden=true;
      if(!picker.open)picker.showModal();
      form.scrollTop=0;picker.scrollTop=0;
      return rev;
    }
    function buttons(spec,selected,change,label){
      const group=node("div",undefined,"qaFilters");
      group.setAttribute("role","group");group.setAttribute("aria-label",tr(label));
      for(const [v,t] of spec){const b=button(t,()=>change(v));b.setAttribute("aria-pressed",String(v===selected));group.append(b);}
      return group;
    }
    function item(title,detail,...controls){
      const row=node("article",undefined,"qaResult"),info=node("div");
      info.append(node("strong",title),node("small",detail));row.append(info,...controls);return row;
    }
    function review(id,title,lines,onBack,onContinue){
      frame(id,"REVIEW BEFORE CONFIRMING");next.hidden=false;next.textContent=tr("Continue to confirmation");
      el("quickPickerTitle").textContent=tr(title);
      const card=node("div",undefined,"qaReview");card.append(...lines.map(line=>node("p",line)));results.append(card);
      back.hidden=false;back.onclick=onBack;
      const rev=generation;
      form.onsubmit=e=>{e.preventDefault();if(valid()&&picker.open&&rev===generation){picker.close();onContinue();}};
    }
    // Open the same editable event planner used by Chat. Initial times match
    // the old Quick Actions defaults but remain entirely editable.
    function book(v={}){
      if(!valid())return;
      const provider=v.provider==="office"?"office":"google";
      const standard=provider==="office"?"teams":"meet";
      const conference=["none","external",standard].includes(v.conference)?v.conference:standard;
      const start=new Date();start.setDate(start.getDate()+1);start.setHours(9,0,0,0);
      lastPage={id:"book",values:{provider,conference}};
      return actions.book?.({provider,conference,autoConference:conference===standard,quickBook:true,title:"",
        start:+start,end:+start+30*60000,hint:"Review these local times. No guests will be invited automatically."});
    }
    function agenda(provider="both",range="today",cancel=false){
      const id=cancel?"cancel":"calendar",rev=frame(id,cancel?"1 · SELECT A MEETING":"CALENDAR PREVIEW",
        cancel?"Select a calendar to find meetings you organize. Nothing is cancelled until you confirm.":"");
      lastPage={id,provider,range};
      const pSpec=cancel?calendars.slice(1):calendars;
      results.append(buttons(days,range,n=>agenda(provider,n,cancel),"Day"),
        buttons(pSpec,provider,p=>agenda(p,range,cancel),"Calendar"));
      if(cancel){
        next.hidden=false;next.textContent=tr("Find a meeting");form.onsubmit=e=>{e.preventDefault();if(valid()&&picker.open&&rev===generation){picker.close();actions.cancel(provider,range);}};
        return;
      }
      form.onsubmit=e=>e.preventDefault();
      if(!actions.listCalendar){next.hidden=false;next.textContent=tr("Show meetings");form.onsubmit=e=>{e.preventDefault();picker.close();actions.calendar(provider,range);};return;}
      const list=node("div");results.append(list);status.textContent=tr("Checking connected calendars…");
      actions.listCalendar(provider,range).then(data=>{
        if(!valid()||!picker.open||rev!==generation)return;
        status.textContent=tr(data.notice||(!data.items.length?"No matching meetings.":""));
        for(const event of data.items){
          const row=item(event.title,event.detail);
          actions.calendarLink?.(row,event);list.append(row);
        }
        for(const missing of data.missing)list.append(button("Connect "+missing+" Calendar",()=>{picker.close();actions.calendar(missing==="Google"?"google":"office",range);}));
      }).catch(()=>{if(valid()&&picker.open&&rev===generation)status.textContent=tr("Couldn’t check your calendars.");});
    }
    function summaryEmail(provider="both",folder="recent",initialPage=0,id="summary",restoreDetail=null){
      const sent=folder==="sent",reader=id==="inbox";
      const sources=provider==="both"?["gmail","outlook"]:[provider];
      const pager=inbox.createPager({sources,load:(source,cursor)=>actions.listMail(source,folder,true,{cursor,brief:!reader}),pageSize:5});
      function openEmail(entry,index){
        const rev=frame(id,"EMAIL DETAILS");
        const identity={messageId:entry.messageId||entry.id||"",provider:entry.provider};
        lastPage={id,provider,folder,index,detail:identity};
        el("quickPickerTitle").textContent=entry.title||tr("No subject");
        picker.dataset.reader="true";
        const live=()=>valid()&&picker.open&&rev===generation;
        form.onsubmit=e=>e.preventDefault();
        const toolbar=node("div",undefined,"qaReaderToolbar");
        toolbar.append(button("Back to emails",()=>showPage(index)));
        const meta=node("p",(sent?tr("To: ")+(entry.to||tr("Recipient unavailable")):tr("From: ")+(entry.from||tr("Sender unavailable")))+" · "+entry.provider+(entry.date?" · "+clockDate(Number(entry.date)):""),"qaReaderMeta");
        toolbar.append(meta);results.append(toolbar);
        const grid=node("div",undefined,"qaReaderGrid"),article=node("article",undefined,"qaReaderMessage"),side=node("aside",undefined,"qaReaderActions");
        side.setAttribute("aria-label",tr("Email actions"));
        article.append(node("h3",tr("Message")));
        const notice=node("p",tr("Loading full email…"),"qaReaderNotice"),body=node("pre",undefined,"qaReaderBody");
        notice.setAttribute("role","status");article.append(notice,body);
        side.append(node("h3",tr("Email actions")));
        const controls=node("div",undefined,"qaReaderControls");side.append(controls);
        actions.messageActions?.(controls,{...entry,sent},picker,true);
        if(!controls.children.length)controls.append(node("p",tr("No actions are available for this message.")));
        grid.append(article,side);results.append(grid);
        const retry=button("Retry loading email",()=>load());retry.hidden=true;article.append(retry);
        async function load(){
          if(!live())return;
          retry.hidden=true;notice.textContent=tr("Loading full email…");body.textContent="";
          if(!entry.bodyProof||!actions.loadMailBody){
            notice.textContent=tr("The full message is unavailable. Open the original email if needed.");
            return;
          }
          try{
            const data=await actions.loadMailBody(entry);
            if(!live())return;
            if(!data||typeof data.body!=="string")throw Error();
            body.textContent=data.body;
            notice.textContent=tr(data.bodyUnavailable||!data.body?"No readable text is available. Open the original email if needed.":data.bodyTruncated?"Some content could not be displayed. Open the original email to see the rest.":"");
          }catch{if(live()){notice.textContent=tr("Couldn’t load the full email.");retry.hidden=false;}}
        }
        back.hidden=false;back.textContent=tr("Back to emails");back.onclick=()=>showPage(index);
        return load();
      }
      async function showPage(index,detail=null){
        const rev=frame(id,sent?"SENT EMAILS":reader?"EMAIL PREVIEW":"EMAIL SUMMARIES",reader?"Choose an email to read its complete message.":"Five emails per page. Concise local summaries show key points, possible actions and stated deadlines. Open the original only when you need it.");
        lastPage={id,provider,folder,index};
        const alive=()=>valid()&&picker.open&&rev===generation;
        form.onsubmit=e=>e.preventDefault();
        results.append(buttons(mails,provider,p=>email(p,folder,id==="summary"),"Inbox provider"),buttons(folders,folder,f=>email(provider,f,id==="summary"),"Folder"));
        const list=node("div",undefined,reader?"qaEmailList":"qaSummaryList");results.append(list);
        status.textContent=tr(sent?"Checking sent email…":"Checking connected inboxes…");
        try{
          const data=await pager.page(index);
          if(!alive())return;
          status.textContent=tr(data.notice||(!data.items.length?(sent?"No sent emails found.":"Nothing in this view."):""));
          if(detail){
            const found=data.items.find(entry=>entry.provider===detail.provider&&(entry.messageId||entry.id)===detail.messageId&&detail.messageId);
            if(found)return openEmail(found,index);
            status.textContent=tr("That message has moved or is unavailable. Select it from the refreshed mailbox.");
          }
          for(const entry of data.items){
            if(reader){
              const meta=(sent?tr("To: ")+(entry.to||tr("Recipient unavailable")):(entry.from||""))+" · "+entry.provider+(entry.date?" · "+clockDate(Number(entry.date)):"")+(entry.unread?" · "+tr("Unread"):"");
              const row=item(entry.title,meta,button("Open email",()=>openEmail(entry,index)));
              if(!sent)actions.saveMailTask?.(row,entry);list.append(row);
              continue;
            }
            const card=node("article",undefined,"qaSummaryEntry");
            const meta=node("p",(sent?tr("To: ")+(entry.to||tr("Recipient unavailable")):(entry.from||""))+" · "+entry.provider+(entry.date?" · "+clockDate(Number(entry.date)):"")+(entry.unread?" · "+tr("Unread"):""));
            meta.className="mailReportMeta";
            card.append(node("strong",entry.title),meta);
            const brief=entry.brief;
            const block=node("div",undefined,"qaBrief");
            function section(label,content){
              const part=node("section",undefined,"qaBriefSection");
              part.append(node("h4",tr(label)));
              if(Array.isArray(content)){
                const bullet=node("ul");for(const value of content)bullet.append(node("li",value));part.append(bullet);
              }else part.append(node("p",content));
              block.append(part);
            }
            // Do not put the raw email or the provider preview in a summary card.
            // If the new server response is unavailable, show an explicit unavailable state.
            if(brief&&Array.isArray(brief.points)){
              const points=brief.points.filter(x=>typeof x==="string"&&x.trim()).slice(0,2).map(x=>x.slice(0,150));
              section("Key points",points.length?points:tr("No readable key points found."));
              section("Possible action",typeof brief.action==="string"&&brief.action.trim()?brief.action.slice(0,170):tr("None identified in available text."));
              section("Stated deadline",typeof brief.deadline==="string"&&brief.deadline.trim()?brief.deadline.slice(0,90):tr("No explicit deadline identified."));
              if(brief.partial)block.append(node("p",tr("Based on available text; open the original for the complete context."),"qaBriefNote"));
            }else{
              section("Key points",tr("Summary unavailable. Refresh EazN or view the full email."));
            }
            card.append(block);
            card.append(button("View full email",()=>openEmail(entry,index)));
            list.append(card);
          }
          for(const source of data.missing)list.append(button(source==="Gmail"?"Connect Gmail":"Connect Outlook",()=>{picker.close();actions.inbox(source==="Gmail"?"gmail":"outlook",folder,true);}));
          if(!sent&&provider!=="gmail")actions.mailLink?.(list,"Open Outlook inbox","https://outlook.live.com/mail/0/inbox/");
          results.append(inbox.pageControls(index,data.more,n=>{if(alive())showPage(n);}));
        }catch{if(alive()){
          status.textContent=tr("Couldn’t check your inboxes. Try again.");
          list.append(button("Retry",()=>showPage(index)));
          if(index>0)results.append(inbox.pageControls(index,false,n=>{if(alive())showPage(n);}));
        }}
      }
      if(initialPage>0){
        const rev=frame(id,sent?"SENT EMAILS":"EMAIL SUMMARIES",sent?"Refreshing your sent page…":"Refreshing your inbox page…");
        lastPage={id,provider,folder,index:initialPage};
        return (async()=>{
          let idx=0;
          try{
            for(;idx<initialPage;idx++){
              const data=await pager.page(idx);
              if(!valid()||!picker.open||generation!==rev)return;
              if(!data.more)break;
            }
          }catch{}
          if(valid()&&picker.open&&generation===rev)await showPage(idx,restoreDetail);
        })();
      }
      return showPage(0,restoreDetail);
    }
    function email(provider="both",folder="recent",summary=false){
      if(actions.listMail)return summaryEmail(provider,folder,0,summary?"summary":"inbox");
      const id=summary?"summary":"inbox",rev=frame(id,"EMAIL PREVIEW");
      lastPage={id,provider,folder};
      form.onsubmit=e=>e.preventDefault();
      results.append(buttons(mails,provider,p=>email(p,folder,summary),"Inbox provider"),
        buttons(folders,folder,f=>email(provider,f,summary),"Folder"));
      const list=node("div");results.append(list);
      status.textContent=tr("Email reading is unavailable. Try again later.");
    }
    // Use the existing full-screen draft editor directly. Opening it creates
    // no draft in the mailbox and sends nothing until the user reviews.
    function compose(v={}){
      if(!valid())return;
      const provider=v.provider==="office"?"office":"google";
      lastPage={id:"compose",values:{provider}};
      return actions.compose?.({provider,to:"",subject:"",body:""});
    }
    function currentPage(){
      if(!lastPage)return null;
      const v={...lastPage};
      return v;
    }
    function restorePage(v){
      if(!valid()||!v||!choices.some(c=>c[0]===v.id))return;
      const provider=calendars.some(c=>c[0]===v.provider)?v.provider:"both";
      const range=days.some(c=>c[0]===v.range)?v.range:"today";
      const mail=mails.some(c=>c[0]===v.provider)?v.provider:"both";
      const folder=folders.some(c=>c[0]===v.folder)?v.folder:"unread";
      if(v.id==="calendar")return agenda(provider,range);
      if(v.id==="cancel")return agenda(provider==="office"?"office":"google",range,true);
      if((v.id==="summary"||v.id==="inbox")&&actions.listMail)return summaryEmail(mail,folder,Number.isInteger(v.index)?Math.max(0,Math.min(v.index,50)):0,v.id,v.detail);
      if(v.id==="summary"||v.id==="inbox")return email(mail,folder,v.id==="summary");
      if(v.id==="book")return book(v.values||{});
      if(v.id==="compose")return compose({provider:v.values?.provider});
      return start(v.id);
    }
    function start(id){
      if(!valid())return;
      if(id==="home"){workspace.scrollTop=0;el("quickHeading").focus({preventScroll:true});return;}
      if(id==="book")return book();
      if(id==="calendar")return agenda();
      if(id==="cancel")return agenda("google","next 7 days",true);
      if(id==="inbox")return email();
      if(id==="summary")return email("both","unread",true);
      if(id==="compose")return compose();
      if(id==="queue"){
        frame("queue","MY TO-DO","Open your tasks or add one from a template.","Review new task");
        const template=field("Task template","template",["Review meeting notes","Follow up on a quote","Check tomorrow’s calendar"]);
        results.append(button("Open work queue",()=>{picker.close();actions.queue();}));
        form.onsubmit=e=>{e.preventDefault();if(valid()&&picker.open){const title=template.value;picker.close();actions.queue(title);}};
        return;
      }
      actions[id]?.();
    }
    picker.addEventListener("close",()=>{if(!picker.open){generation++;opened="";delete picker.dataset.action;delete picker.dataset.reader;fields.replaceChildren();results.replaceChildren();status.textContent="";}});
    el("quickPickerClose").onclick=()=>picker.close();
    el("switchQuick").onclick=()=>modeTo("quick");
    el("switchChat").onclick=el("quickToChat").onclick=()=>modeTo("chat");
    el("quickBrand").onclick=()=>start("home");
    el("quickProfile").onclick=()=>actions.profile?.();
    el("quickTheme").onclick=()=>{actions.theme?.();syncTheme();};
    function syncTheme(){el("quickTheme").textContent=tr(document.documentElement?.classList.contains("dark")?"Light mode":"Dark mode");}
    if(typeof MutationObserver==="function"&&document.documentElement)
      new MutationObserver(syncTheme).observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
    for(const pin of document.querySelectorAll?.("[data-quick-open]")||[])pin.onclick=()=>start(pin.dataset.quickOpen);
    function renderTiles(){grid.replaceChildren();
      for(const [id,glyph,title,description,category] of choices.filter(c=>c[4]!=="Workspace")){
        const b=node("button",undefined,"quickTile");b.type="button";b.setAttribute("aria-label",tr(title));
        const top=node("span",undefined,"quickTileTop"),badge=node("span",undefined,"quickGlyph");
        badge.append(icon(glyph));top.append(badge,node("span",tr(category),"quickCategory"));
        b.append(top,node("strong",tr(title)),node("small",tr(description)));b.onclick=()=>start(id);grid.append(b);
      }
      syncTheme();renderIcons();
    }
    document.addEventListener?.("eazn-language",()=>{renderTiles();if(valid()&&mode==="quick")snapshot();});
    document.addEventListener?.("eazn-unread",()=>{if(valid()&&mode==="quick")paintUnread();});
    renderTiles();
    return {enter,clear,currentPage,restorePage,showChat:()=>modeTo("chat",{remember:false,focus:false})};
  }
  return {mount,bookingPlan};
})();
