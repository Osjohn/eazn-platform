"use strict";
const workQueue=(()=>{
  const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,gmailId=/^[A-Za-z0-9_-]{1,128}$/,outlookId=/^[A-Za-z0-9_+=/-]{1,1024}$/,bookmark=/^[A-Za-z0-9+/]+={0,2}$/;
  const fields="id,title,note,due_date,remind_on,done,source_type,source_ref,created_at,file_url,mail_bookmark";
  const clean=s=>String(s||"").replace(/\s+/g," ").trim();
  const validDate=s=>/^20\d\d-\d\d-\d\d$|^2100-\d\d-\d\d$/.test(s)&&
    Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
  function localDay(d=new Date()){
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  }
  function source(kind,id,proof){
    const sealed=typeof proof==="string"&&proof.length>=28&&proof.length<=4096&&bookmark.test(proof)?proof:null;
    if(kind==="outlook"&&typeof id==="string"&&outlookId.test(id)&&sealed)return {source_type:kind,source_ref:id,mail_bookmark:sealed};
    if(kind==="gmail"&&typeof id==="string"&&gmailId.test(id))return {source_type:kind,source_ref:id,...(sealed?{mail_bookmark:sealed}:{})};
    if(kind==="chat"&&typeof id==="string"&&uuid.test(id))return {source_type:kind,source_ref:id};
    return {source_type:"manual",source_ref:null};
  }
  function suggestion(text){
    const lines=String(text||"").slice(0,5000).split(/\r?\n/);
    const bullet=lines.map(l=>l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)$/)?.[1]||"")
      .map(l=>clean(l.replace(/^(?:\[[ xX]\]\s*)/,"").replace(/\*{1,2}/g,""))).filter(l=>l&&!/^(https?:\/\/|sources?:)/i.test(l));
    return (bullet[0]||"").slice(0,160);
  }
  function state(row,today=localDay()){
    if(row.done)return "Done";
    if(row.due_date&&row.due_date<today)return "Overdue";
    if(row.due_date===today)return "Due today";
    if(row.remind_on&&row.remind_on<=today)return "Reminder due";
    return "Open";
  }
  function fileLink(raw){
    const value=String(raw||"").trim();
    if(!value||value.length>2048||!/^[\x21-\x7e]+$/.test(value)||value.includes("\\"))return null;
    const authority=value.match(/^https:\/\/([a-z0-9.-]+)(?=[/?#])/i);
    if(!authority)return null;
    let u;
    try{u=new URL(value);}catch{return null;}
    const path=u.pathname,host=u.hostname;
    if(host!==authority[1].toLowerCase())return null;
    let provider;
    if(host==="drive.google.com"&&(/^\/(?:file\/d\/|drive\/(?:u\/\d+\/)?folders\/)[\w-]+(?:\/|$)/.test(path)||path==="/open"&&/^[\w-]+$/.test(u.searchParams.get("id")||"")))provider="Google Drive";
    if(host==="docs.google.com"&&/^\/(?:document|spreadsheets|presentation|forms|drawings)\/d\/(?:e\/)?[\w-]+(?:\/|$)/.test(path))provider="Google Drive";
    if(host==="1drv.ms"&&/^\/(?:[a-z]:\/)?[\w!-]+(?:\/[\w!-]+)*\/?$/i.test(path))provider="OneDrive";
    if(host==="onedrive.live.com"&&((path==="/"&&["id","resid","cid"].some(key=>u.searchParams.has(key)))||/^\/view\.aspx$/i.test(path)&&u.searchParams.has("resid")))provider="OneDrive";
    if(/^[a-z0-9-]+\.sharepoint\.com$/.test(host)&&/^\/(?:\:[a-z]:\/|sites\/|teams\/|personal\/).+/i.test(path))provider="Microsoft 365";
    return provider?{url:value,provider}:null;
  }
  function normalize(form){
    const title=clean(form.title),note=String(form.note||"").trim();
    const due_date=form.due_date||null,remind_on=form.remind_on||null;
    if(!title||title.length>160)return {error:"Enter a task title up to 160 characters."};
    if(note.length>1000)return {error:"Keep the note under 1,000 characters."};
    if((due_date&&!validDate(due_date))||(remind_on&&!validDate(remind_on)))return {error:"Choose a valid date between 2000 and 2100."};
    if(due_date&&remind_on&&remind_on>due_date)return {error:"Set the reminder on or before the due date."};
    const file_url=String(form.file_url||"").trim();
    const file=fileLink(file_url);
    if(file_url&&!file)return {error:"Paste a valid Google Drive, OneDrive, or SharePoint sharing link."};
    return {title,note,due_date,remind_on,file_url:file?.url||null};
  }
  function mount({getOwner,db,openChat,notify,loadMail=null,mailActions=null}){
    const el=id=>document.getElementById(id);
    const dialog=el("taskQueue"),editor=el("taskEditor"),form=el("taskForm"),list=el("taskItems"),status=el("taskListStatus");
    const detail=el("taskDetail"),detailContent=el("taskDetailContent"),detailStatus=el("taskDetailStatus");
    const pageSize=30;
    let detailId=null,detailRun=0;
    let epoch=0,listRun=0,edit=null,working=false,mutating=false,tab="open",offset=0,rows=[];
    const ownerStill=(o,e)=>!!o&&getOwner()===o&&epoch===e;
    const node=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
    const button=(label,fn)=>{const b=node("button",label);b.type="button";b.onclick=fn;return b;};
    const today=()=>localDay();
    const sourceLabel=r=>r.source_type==="gmail"?"Gmail email":r.source_type==="outlook"?"Outlook email":r.source_type==="chat"?"Chat task":"Task";
    function closeDetail(){
      detailRun++;detailId=null;detailContent.replaceChildren();detailStatus.textContent="";
      if(detail.open)detail.close();
    }
    async function openDetail(id){
      const owner=getOwner(),e=epoch,n=++detailRun;
      if(!owner||!uuid.test(id||""))return;
      detailId=id;
      const current=()=>ownerStill(owner,e)&&n===detailRun&&detail.open&&detailId===id;
      detailContent.replaceChildren();detailStatus.textContent="Loading task…";el("taskDetailTitle").textContent="Task details";
      if(!detail.open)detail.showModal();
      try{
        const data=await db("eazn_tasks?id=eq."+id+"&select="+fields);
        if(!current())return;
        if(!Array.isArray(data)||data.length!==1)throw Error();
        const r=data[0];el("taskDetailTitle").textContent=r.title;
        detailStatus.textContent="";
        const meta=node("p",sourceLabel(r)+" · "+state(r,today())+" · "+(r.due_date?"Due "+r.due_date:"No due date")+(r.remind_on?" · Reminder "+r.remind_on:""));
        meta.className="taskMeta";detailContent.append(meta);
        const controls=node("div");controls.className="taskRowActions";
        controls.append(button(r.done?"Reopen":"Mark done",()=>changeStatus(r)),button("Edit task",()=>openEditor({row:r})));
        const file=fileLink(r.file_url);
        if(file){const link=node("a","Open in "+file.provider);link.href=file.url;link.target="_blank";link.rel="noopener noreferrer";controls.append(link);}
        if(r.source_type==="chat"&&uuid.test(r.source_ref||""))controls.append(button("Open source chat",()=>{closeDetail();dialog.close();openChat(r.source_ref);}));
        detailContent.append(controls);
        if(r.note){const note=node("section");note.className="taskDetailNote";note.append(node("h3","Instructions / notes"),node("p",r.note));detailContent.append(note);}
        if(!["gmail","outlook"].includes(r.source_type))return;
        const grid=node("div");grid.className="qaReaderGrid";
        const article=node("article");article.className="qaReaderMessage";
        const side=node("aside");side.className="qaReaderActions";
        article.append(node("h3","Email message"));
        const body=node("pre");body.className="qaReaderBody";
        const notice=node("p","Loading full email…");notice.setAttribute("role","status");
        article.append(notice,body);side.append(node("h3","Email actions"));
        grid.append(article,side);detailContent.append(grid);
        if(!r.mail_bookmark||!loadMail){
          notice.textContent="This older email task has no saved message reference. Open the original mailbox to find the email.";
          if(r.source_type==="gmail"&&gmailId.test(r.source_ref||"")){const link=node("a","Open in Gmail");link.href="https://mail.google.com/mail/#all/"+r.source_ref;link.target="_blank";link.rel="noopener noreferrer";side.append(link);}
          return;
        }
        try{
          const data=await loadMail(r);
          if(!current())return;
          if(!data||typeof data.body!=="string"||!data.mail)throw Error();
          body.textContent=data.body;
          notice.textContent=data.bodyUnavailable?"No readable text is available.":data.bodyTruncated?"Some content could not be displayed. Open the original email for the rest.":"";
          const sender=node("p","From: "+(data.mail.from||"Unknown")+" · "+sourceLabel(r));sender.className="qaReaderMeta";article.prepend(sender);
          mailActions?.(side,{...data.mail,provider:r.source_type==="gmail"?"Gmail":"Outlook"});
        }catch{if(current()){notice.textContent="Cannot open this message. Connect the same mailbox you saved it from, then retry. The message may also have been deleted.";side.append(button("Retry",()=>openDetail(id)));}}
      }catch{if(current())detailStatus.textContent="Task unavailable. Go back and refresh My To-Do.";}
    }
    function refreshView(){
      list.replaceChildren();
      if(!rows.length)return;
      for(const r of rows){
        if(!uuid.test(r.id||""))continue;
        const li=node("li"),header=node("div");header.className="taskRowHead";
        const title=node("strong",r.title),label=node("span",state(r,today()));label.className="taskState";
        label.dataset.state=label.textContent.toLowerCase().replace(/ /g,"-");
        header.append(title,label);li.append(header);
        const parts=[r.due_date?"Due "+r.due_date:"No due date",r.remind_on&&!r.done?"In-app reminder "+r.remind_on:"",sourceLabel(r)].filter(Boolean);
        li.append(node("p", parts.join(" · ")));

        const actions=node("div");actions.className="taskRowActions";
        actions.append(button("Open task",()=>openDetail(r.id)),button(r.done?"Reopen":"Mark done",()=>changeStatus(r)));
        li.append(actions);list.append(li);
      }
    }
    async function load({append=false}={}){
      const owner=getOwner(),e=epoch,n=++listRun;
      const current=()=>ownerStill(owner,e)&&n===listRun&&dialog.open;
      if(!owner||!dialog.open)return;
      if(!append){offset=0;rows=[];list.replaceChildren();}
      el("taskMore").hidden=true;status.textContent="Loading tasks…";
      try{
        const done=tab==="done";
        const fileTab=tab==="files";
        const url="eazn_tasks?select="+fields+(fileTab?"&file_url=not.is.null":"&done=eq."+done)+"&order="+
          (done||fileTab?"created_at.desc,id.asc":"due_date.asc.nullslast,created_at.desc,id.asc")+"&limit="+(pageSize+1)+"&offset="+offset;
        const page=await db(url);
        if(!current())return;
        if(!Array.isArray(page))throw Error();
        const seen=new Set(rows.map(x=>x.id));rows=rows.concat(page.slice(0,pageSize).filter(r=>!seen.has(r.id)));
        offset+=Math.min(pageSize,page.length);
        refreshView();
        status.textContent=rows.length?"":fileTab?"No file links yet. Edit a task or create one to add a link.":done?"No completed tasks yet.":"No open tasks. Create one here or add an email from Check email.";
        el("taskMore").hidden=page.length<=pageSize;
      }catch{if(current())status.textContent="Couldn’t load your tasks. Select Refresh to try again.";}
    }
    function show(preferred="open"){
      if(!getOwner())return;
      tab=preferred==="done"||preferred==="files"?preferred:"open";
      el("tasksOpenTab").setAttribute("aria-pressed",String(tab==="open"));
      el("tasksDoneTab").setAttribute("aria-pressed",String(tab==="done"));
      el("tasksFilesTab").setAttribute("aria-pressed",String(tab==="files"));
      if(!dialog.open)dialog.showModal();
      load();
    }
    async function changeStatus(r){
      const owner=getOwner(),e=epoch;
      if(!owner||!uuid.test(r.id)||mutating)return;
      mutating=true;
      status.textContent="Updating task…";
      try{
        const changed=await db("eazn_tasks?id=eq."+r.id+"&select=id,done","PATCH",{done:!r.done},{Prefer:"return=representation"});
        if(!ownerStill(owner,e))return;
        if(changed?.length!==1)throw Error();
        if(detail.open)closeDetail();
        if(dialog.open)await load();
        if(ownerStill(owner,e))status.textContent=r.done?"Task reopened.":"Task marked done.";
      }catch{if(ownerStill(owner,e))status.textContent="Couldn’t verify the update. Refresh before trying again.";}
      finally{if(ownerStill(owner,e))mutating=false;}
    }
    function openEditor({row=null,kind="",ref="",title="",proof=""}={}){
      const owner=getOwner();
      if(!owner||editor.open)return;
      const origin=source(kind,ref,proof);
      if(proof&&(!origin.mail_bookmark||origin.source_type!==kind)){notify("This email reference is invalid. Refresh Check email and try again.");return;}
      edit={owner,e:epoch,id:row?.id||crypto.randomUUID(),existing:!!row,origin};
      form.reset();
      el("taskEditorTitle").textContent=row?"Edit task":"Review new task";
      el("taskName").value=row?.title||clean(title).slice(0,160);
      el("taskNote").value=row?.note||"";
      el("taskFileUrl").value=row?.file_url||"";
      el("taskDue").value=row?.due_date||"";
      el("taskRemind").value=row?.remind_on||"";
      el("taskEditorStatus").textContent="";
      el("taskSave").disabled=false;
      editor.showModal();
    }
    form.onsubmit=async event=>{
      event.preventDefault();
      const session=edit;
      if(working||!session||!ownerStill(session.owner,session.e))return;
      const data=normalize({title:el("taskName").value,note:el("taskNote").value,due_date:el("taskDue").value,remind_on:el("taskRemind").value,file_url:el("taskFileUrl").value});
      if(data.error){el("taskEditorStatus").textContent=data.error;return;}
      const current=()=>ownerStill(session.owner,session.e)&&session===edit&&editor.open;
      working=true;el("taskSave").disabled=true;el("taskCancel").disabled=true;
      el("taskEditorStatus").textContent="Saving…";
      try{
        const where="eazn_tasks?id=eq."+session.id+"&select=id";
        let result=session.existing?
          await db(where,"PATCH",data,{Prefer:"return=representation"}):
          await db("eazn_tasks?on_conflict=id&select=id","POST",{id:session.id,...data,...session.origin},{Prefer:"resolution=ignore-duplicates,return=representation"});
        if(!current())return;
        if(!session.existing&&Array.isArray(result)&&!result.length)result=await db(where);
        if(!current())return;
        if(result?.length!==1||result[0].id!==session.id)throw Error();
        editor.close();
        if(dialog.open)load();
        if(detail.open&&detailId)void openDetail(detailId);
        notify("Task saved. Find it in My To-Do.");
      }catch{if(current())el("taskEditorStatus").textContent="Save wasn’t verified. Retry here to use the same task instead of creating another.";}
      finally{if(ownerStill(session.owner,session.e)){working=false;el("taskSave").disabled=false;el("taskCancel").disabled=false;}}
    };
    editor.addEventListener("cancel",event=>{if(working)event.preventDefault();});
    editor.addEventListener("close",()=>{if(!editor.open){edit=null;form.reset();el("taskEditorStatus").textContent="";}});
    el("taskCancel").onclick=()=>{if(!working)editor.close();};
    el("taskQueueClose").onclick=()=>dialog.close();
    el("taskAdd").onclick=()=>openEditor();
    el("taskRefresh").onclick=()=>load();
    el("taskDetailClose").onclick=()=>closeDetail();
    detail.addEventListener("close",()=>{if(!detail.open){detailRun++;detailId=null;detailContent.replaceChildren();}});
    el("taskMore").onclick=()=>load({append:true});
    el("tasksOpenTab").onclick=()=>show("open");
    el("tasksDoneTab").onclick=()=>show("done");
    el("tasksFilesTab").onclick=()=>show("files");
    function clear(){
      closeDetail();epoch++;listRun++;edit=null;working=false;mutating=false;offset=0;rows=[];
      if(editor.open)editor.close();
      if(dialog.open)dialog.close();
      form.reset();list.replaceChildren();status.textContent="";
      el("taskEditorStatus").textContent="";el("taskSave").disabled=false;el("taskCancel").disabled=false;
    }
    return {show,openEditor,openDetail,detailId:()=>detailId,clear,clearMail:closeDetail};
  }
  return {localDay,source,suggestion,state,fileLink,normalize,mount};
})();
