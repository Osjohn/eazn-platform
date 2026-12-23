"use strict";
const purchaseApprovals=(()=>{
  const table="eazn_purchase_requests",teamTable="eazn_team_purchase_requests",uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  const states={pending:"Pending review",approved:"Approved",declined:"Declined",needs_info:"Needs information"};
  const decisions=["approved","declined","needs_info"],currencies=["NGN","USD","GBP","EUR"];
  const fields="id,requester_id,reviewer_id,item,amount,currency,reason,status,review_note,reviewed_at,version,updated_at";
  const teamFields=fields.replace("reviewer_id","organization_id,reviewed_by")+",review_due_date,supplier_quote_url,supplier_evidence_name";
  const trim=v=>String(v??"").trim();
  const evidenceLimit=2*1024*1024;
  const evidenceTypes={
    pdf:{type:"application/pdf",magic:"255044462d"},
    png:{type:"image/png",magic:"89504e470d0a1a0a"},
    jpg:{type:"image/jpeg",magic:"ffd8ff"},
    jpeg:{type:"image/jpeg",magic:"ffd8ff"}
  };
  function evidenceType(name){
    const ext=/\.([a-z]+)$/i.exec(name||"")?.[1]?.toLowerCase();
    return Object.hasOwn(evidenceTypes,ext)?evidenceTypes[ext]:null;
  }
  function evidenceName(raw){
    return trim(raw).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\:*?"<>|]/g,"_").slice(-140);
  }
  async function requestEvidence(file){
    const name=evidenceName(file?.name),kind=evidenceType(name);
    if(!file||!kind||file.size<8||file.size>evidenceLimit)
      return {error:"Choose one PDF, PNG or JPEG file up to 2 MB."};
    const bytes=new Uint8Array(await file.arrayBuffer()),alphabet="0123456789abcdef",chunks=[];
    if(bytes.length!==file.size)return {error:"The file couldn’t be read. Choose it again."};
    for(let start=0;start<bytes.length;start+=8192){
      let part="";
      for(let i=start;i<Math.min(start+8192,bytes.length);i++)part+=alphabet[bytes[i]>>4]+alphabet[bytes[i]&15];
      chunks.push(part);
    }
    if(!chunks[0]?.startsWith(kind.magic))return {error:"The file contents don’t match its type. Choose a valid PDF, PNG or JPEG."};
    return {supplier_evidence_name:name,supplier_evidence_data:"\\x"+chunks.join("")};
  }
  function downloadEvidenceData(name,data){
    const kind=evidenceType(name);
    if(!kind||typeof data!=="string"||data.length<18||data.length>2+2*evidenceLimit||data.length%2||
        !data.startsWith("\\x"+kind.magic)||!/^[a-f0-9]+$/.test(data.slice(2)))throw Error("Invalid evidence data.");
    const bytes=new Uint8Array((data.length-2)/2);
    for(let i=0;i<bytes.length;i++)bytes[i]=parseInt(data.slice(i*2+2,i*2+4),16);
    return bytes;
  }
  function dateValue(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||"")||value<"2000-01-01"||value>"2100-12-31")return null;
    const date=new Date(value+"T12:00:00Z");
    return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value?date:null;
  }
  function reviewDueLabel(value,status,now=new Date()){
    const date=dateValue(value);if(!date)return "";
    const today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
    const label=new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}).format(date);
    return status==="pending"?(value<today?"Overdue since ":value===today?"Due today · ":"Due ")+label:"Review deadline: "+label;
  }
  function requestExtras(form,parseLink){
    const due=trim(form.review_due_date),quote=trim(form.supplier_quote_url);
    if(due&&!dateValue(due))return {error:"Choose a valid review due date."};
    const link=quote?parseLink(quote):null;
    if(quote&&!link)return {error:"Use a Google Drive, OneDrive or SharePoint document link."};
    return {review_due_date:due||null,supplier_quote_url:link?.url||null};
  }
  function requestData(form){
    const item=trim(form.item),amount=trim(form.amount),reason=trim(form.reason),currency=form.currency;
    if(!item||item.length>160)return {error:"Enter an item name up to 160 characters."};
    if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(amount)||Number(amount)<=0)return {error:"Enter a positive amount with up to two decimal places."};
    if(!currencies.includes(currency))return {error:"Choose a currency."};
    if(!reason||reason.length>1000)return {error:"Enter a business reason up to 1,000 characters."};
    return {item,amount,currency,reason};
  }
  function decisionData(status,note){
    const review_note=trim(note);
    if(!decisions.includes(status)||review_note.length>1000||(!review_note&&status!=="approved"))return {error:"Add a note explaining what’s needed or why you’re declining (up to 1,000 characters)."};
    return {status,review_note};
  }
  function editable(view,status){
    return view==="assigned"&&status==="pending"?"review":view==="mine"&&status==="needs_info"?"revise":null;
  }
  function canShowReviewerCode(members,org){
    return org?members.some(m=>m.organization_id===org&&m.role==="reviewer"):
      !members.length||members.some(m=>m.role==="reviewer");
  }
  function mount({getOwner,db}){
    const el=id=>document.getElementById(id),panel=el("approvalPanel"),editor=el("approvalEditor"),form=el("approvalForm");
    const list=el("approvalItems"),status=el("approvalStatus"),formStatus=el("approvalFormStatus");
    const make=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
    let view="mine",queueStatus=null,epoch=0,seq=0,scopeSeq=0,active=null,saving=false,page=0,org="",members=[],memberLoaded=false;
    const still=(o,e)=>!!o&&getOwner()===o&&epoch===e;
    function evidenceSelection(){
      const file=el("approvalEvidenceFile").files?.[0];
      const name=file?.name||(!active?.removeEvidence&&active?.row?.supplier_evidence_name)||"";
      el("approvalEvidenceName").textContent=name?"Attached: "+name:"";
      el("approvalRemoveEvidence").hidden=!name;
    }
    function evidenceButton(r){
      if(!r.supplier_evidence_name||!uuid.test(r.id||""))return null;
      const text="Download attachment: "+r.supplier_evidence_name;
      const button=make("button",text);
      button.type="button";button.className="approvalEvidenceDownload";
      const o=getOwner(),e=epoch,team=org;
      const current=()=>still(o,e)&&panel.open&&team===org&&button.isConnected;
      button.onclick=async()=>{
        if(!current()||button.disabled)return;
        button.disabled=true;
        try{
          const rows=await db(teamTable+"?id=eq."+r.id+"&organization_id=eq."+team+"&select=supplier_evidence_name,supplier_evidence_data&limit=1");
          if(!current())return;
          const row=rows?.[0],name=evidenceName(row?.supplier_evidence_name);
          const bytes=downloadEvidenceData(name,row?.supplier_evidence_data);
          const url=URL.createObjectURL(new Blob([bytes],{type:"application/octet-stream"}));
          const download=make("a");download.href=url;download.download=name;
          document.body.append(download);download.click();download.remove();
          setTimeout(()=>URL.revokeObjectURL(url),30000);
          button.textContent=text;
        }catch{if(current())button.textContent="Couldn’t download. Try again: "+r.supplier_evidence_name;}
        finally{button.disabled=false;}
      };
      return button;
    }
    function appendRequestExtras(container,r){
      const label=reviewDueLabel(r.review_due_date,r.status);
      if(label){const note=make("span",label);note.className="approvalTime";container.append(note);}
      const quote=r.supplier_quote_url?workQueue.fileLink(r.supplier_quote_url):null;
      if(quote){
        if(label)container.append(make("span"," · "));
        const link=make("a","Open supplier quote or receipt");link.href=quote.url;link.target="_blank";link.rel="noopener noreferrer";
        container.append(link);
      }
      const attachment=evidenceButton(r);
      if(attachment){if(label||quote)container.append(make("br"));container.append(attachment);}
    }
    function render(rows){
      list.replaceChildren();
      for(const r of rows){
        if(!uuid.test(r.id||"")||!Object.hasOwn(states,r.status))continue;
        const row=make("li"),head=make("div");head.className="approvalHead";
        const badge=make("span",states[r.status]);badge.className="approvalBadge";badge.dataset.status=r.status;
        head.append(make("strong",r.item),badge);row.append(head);
        const cost=currencies.includes(r.currency)&&Number.isFinite(Number(r.amount))?
          new Intl.NumberFormat(undefined,{style:"currency",currency:r.currency,currencyDisplay:"code"}).format(Number(r.amount)):"";
        row.append(make("p",cost),make("p",r.reason));
        if(org){const details=make("p");appendRequestExtras(details,r);if(details.childNodes.length)row.append(details);}
        const participant=org?(["approved","declined"].includes(r.status)?r.reviewed_by:""):(view==="assigned"?r.requester_id:r.reviewer_id);
        if(uuid.test(participant||"")){
          const code=make("p",(org||view!=="assigned"?"Reviewer":"Requester")+" code: "+participant);
          code.className="approvalTime";row.append(code);
        }
        if(r.review_note)row.append(make("p","Reviewer note: "+r.review_note));
        if(r.reviewed_at&&Number.isFinite(Date.parse(r.reviewed_at))){
          const time=make("p","Reviewed "+new Date(r.reviewed_at).toLocaleString());time.className="approvalTime";row.append(time);
        }
        const action=editable(view,r.status);
        if(action&&(!org||action!=="review"||r.requester_id!==getOwner())){
          const b=make("button",action==="review"?"Review request":"Revise and resubmit");b.type="button";
          b.onclick=()=>openEditor(action,r);row.append(b);
        }
        list.append(row);
      }
    }
    const queueTiles=[["approvalQueuePending","pending"],["approvalQueueApproved","approved"],["approvalQueueDeclined","declined"],["approvalQueueAll",""]];
    function syncQueueTiles(){
      const visible=memberLoaded&&!!org&&view==="assigned"&&canShowReviewerCode(members,org);
      const onPage=visible&&queueStatus!==null;
      el("approvalQueueStatusTiles").hidden=!visible||onPage;
      panel.setAttribute("data-queue-page",String(onPage));
      panel.setAttribute("data-queue-overview",String(visible&&!onPage));
      el("approvalQueuePage").hidden=!onPage;
      el("approvalQueuePageTitle").textContent=onPage?({pending:"Pending approval",approved:"Approved",declined:"Declined"}[queueStatus]||"All organization requests"):"";
      el("approvalQueuePageOrg").textContent=onPage?(members.find(m=>m.organization_id===org)?.eazn_approval_organizations.name||""):"";
      if(memberLoaded&&!visible)queueStatus=null;
      return visible;
    }
    async function load(offset=0){
      const owner=getOwner(),e=epoch,n=++seq,selected=view;
      if(!uuid.test(owner||"")||!panel.open)return;
      list.replaceChildren();el("approvalNext").hidden=true;el("approvalBack").hidden=true;status.textContent="Loading requests…";
      try{
        const team=org;
        if(team&&selected==="assigned"&&!members.some(m=>m.organization_id===team&&m.role==="reviewer")){
          status.textContent="Only approved reviewers can open this queue.";return;
        }
        if(team&&selected==="assigned"&&queueStatus===null){status.textContent="Choose a status to open the requests.";return;}
        const filter=team&&selected==="assigned"?queueStatus:"";
        const where=team?"organization_id=eq."+team+(selected==="mine"?"&requester_id=eq."+owner:"&or=(status.eq.pending,reviewed_by.eq."+owner+")")
          :(selected==="mine"?"requester_id":"reviewer_id")+"=eq."+owner;
        const rows=await db((team?teamTable:table)+"?select="+(team?teamFields:fields)+"&"+where+(filter?"&status=eq."+filter:"")+"&order=updated_at.desc,id.asc&limit=21&offset="+offset);
        if(!still(owner,e)||seq!==n||!panel.open)return;
        if(!Array.isArray(rows))throw new Error();
        if(!rows.length&&offset>0){load(offset-20);return;}
        page=offset;render(rows.slice(0,20));
        status.textContent=rows.length?"":selected==="mine"?"You haven’t submitted any requests.":filter==="pending"?"No requests are pending approval.":filter==="approved"?"No approved requests are visible to you in this workspace.":filter==="declined"?"No declined requests are visible to you in this workspace.":"No requests have been assigned to you.";
        el("approvalNext").hidden=rows.length<=20;el("approvalBack").hidden=offset===0;
      }catch{if(still(owner,e)&&seq===n&&panel.open)status.textContent="Couldn’t load requests. Select Refresh to try again.";}
    }
    function displayReviewerCode(owner=""){
      const code=el("approvalCodeDetails"),visible=!!owner&&memberLoaded&&canShowReviewerCode(members,org);
      if(!visible)code.open=false;
      code.hidden=!visible;
      el("approvalCode").value=visible?owner:"";
      el("approvalCodeStatus").textContent="";
    }
    async function show(next="mine",forceRefresh=false,restoreOrg=null,restoreQueue=null){
      const owner=getOwner(),e=epoch;
      if(!uuid.test(owner||""))return;
      view=next==="assigned"?"assigned":"mine";
      const wasOpen=panel.open;
      if(!wasOpen){queueStatus=null;panel.showModal();}
      if(!memberLoaded||!wasOpen||forceRefresh){
        const n=++scopeSeq,previous=typeof restoreOrg==="string"?restoreOrg:memberLoaded?org:null;
        memberLoaded=false;seq++;list.replaceChildren();displayReviewerCode();syncQueueTiles();
        el("approvalAssigned").hidden=true;el("approvalAdd").disabled=true;
        status.textContent="Checking approval workspaces…";
        try{
          const result=await db("eazn_approval_members?select=organization_id,role,eazn_approval_organizations(name)&user_id=eq."+owner+"&order=organization_id&limit=50");
          if(!still(owner,e)||scopeSeq!==n||!panel.open)return;
          if(!Array.isArray(result))throw Error();
          members=result.filter(m=>uuid.test(m.organization_id||"")&&["reviewer","requester"].includes(m.role)&&m.eazn_approval_organizations?.name);
          const selector=el("approvalOrg");
          selector.replaceChildren();
          for(const m of members){const o=make("option",m.eazn_approval_organizations.name);o.value=m.organization_id;selector.append(o);}
          const personal=make("option","Personal (direct reviewer)");personal.value="";selector.append(personal);
          const priorOrg=org;
          org=previous===""||members.some(m=>m.organization_id===previous)?previous:members[0]?.organization_id||"";
          if(org!==priorOrg)queueStatus=null;
          selector.value=org;el("approvalOrgRow").hidden=!members.length;memberLoaded=true;
        }catch{
          if(!still(owner,e)||scopeSeq!==n||!panel.open)return;
          status.textContent="Couldn’t check approval workspaces. Select Refresh to try again.";return;
        }finally{if(still(owner,e)&&scopeSeq===n)el("approvalAdd").disabled=!memberLoaded;}
      }
      const canOpenAssigned=!org||canShowReviewerCode(members,org);
      if(!canOpenAssigned&&view==="assigned")view="mine";
      if(view==="assigned"&&org&&org===restoreOrg&&canOpenAssigned&&queueTiles.some(([,value])=>value===restoreQueue))queueStatus=restoreQueue;
      el("approvalMine").setAttribute("aria-pressed",String(view==="mine"));
      el("approvalAssigned").hidden=!canOpenAssigned;
      el("approvalAssigned").setAttribute("aria-pressed",String(view==="assigned"));
      el("approvalAssigned").textContent=org?"Organization queue":"Assigned to me";
      displayReviewerCode(owner);
      syncQueueTiles();
      load();
    }
    function openEditor(mode,row=null){
      const owner=getOwner();
      if(!uuid.test(owner||"")||editor.open||saving)return;
      if(mode!=="new"&&(!uuid.test(row?.id||"")||!Number.isSafeInteger(row.version)||editable(view,row.status)!==mode))return;
      active={owner,e:epoch,mode,org,row:row?{...row}:null,id:row?.id||crypto.randomUUID()};
      form.reset();formStatus.textContent="";evidenceSelection();
      el("approvalEditorTitle").textContent={new:"New purchase request",revise:"Revise purchase request",review:"Review purchase request"}[mode];
      el("approvalRequestFields").hidden=mode==="review";
      el("approvalDecisionFields").hidden=mode!=="review";
      el("approvalRoute").hidden=mode!=="new"||!!org;
      el("approvalTeamRoute").hidden=mode!=="new"||!org;
      el("approvalRequestExtras").hidden=mode==="review"||!org;
      const reviewExtras=el("approvalReviewExtras");reviewExtras.replaceChildren();reviewExtras.hidden=true;
      el("approvalTeamRoute").textContent=mode==="new"&&org
        ?"This goes to the approved reviewers in "+(members.find(m=>m.organization_id===org)?.eazn_approval_organizations.name||"your selected organization")+". No email is sent.":"";
      el("approvalAttestRow").hidden=mode!=="review"||!org;
      el("approvalDecisionCode").textContent=mode==="review"&&org?owner:"";
      el("approvalSave").textContent={new:"Submit request",revise:"Resubmit request",review:"Save decision"}[mode];
      if(row){
        el("approvalItem").value=row.item;el("approvalAmount").value=row.amount;el("approvalCurrency").value=row.currency;el("approvalReason").value=row.reason;
        if(org){el("approvalDueDate").value=row.review_due_date||"";el("approvalQuoteLink").value=row.supplier_quote_url||"";}
        if(mode==="review"){
          el("approvalReviewItem").textContent=row.item+" · "+row.currency+" "+row.amount;
          el("approvalReviewReason").textContent=row.reason;
          if(org){appendRequestExtras(reviewExtras,row);reviewExtras.hidden=!reviewExtras.childNodes.length;}
        }else el("approvalPreviousNote").textContent=row.review_note?"Reviewer asked: "+row.review_note:"";
      }
      el("approvalPreviousNote").hidden=mode!=="revise";
      editor.showModal();
      (mode==="review"?el("approvalDecision"):el("approvalItem")).focus();
    }
    form.onsubmit=async event=>{
      event.preventDefault();
      const a=active;
      if(!a||saving||!still(a.owner,a.e)||a.org!==org)return;
      const isNew=a.mode==="new";
      const data=a.mode==="review"?decisionData(el("approvalDecision").value,el("approvalNote").value):
        requestData({item:el("approvalItem").value,amount:el("approvalAmount").value,currency:el("approvalCurrency").value,reason:el("approvalReason").value});
      if(data.error){formStatus.textContent=data.error;return;}
      const extras=a.org&&a.mode!=="review"?requestExtras({review_due_date:el("approvalDueDate").value,supplier_quote_url:el("approvalQuoteLink").value},workQueue.fileLink):{};
      if(extras.error){formStatus.textContent=extras.error;return;}
      const extraColumns=a.org&&a.mode!=="review"?",review_due_date,supplier_quote_url":"";
      const file=a.org&&a.mode!=="review"?el("approvalEvidenceFile").files?.[0]:null;
      const reviewer=trim(el("approvalReviewer").value).toLowerCase();
      if(isNew&&!a.org&&(!uuid.test(reviewer)||reviewer===a.owner)){formStatus.textContent="Paste the reviewer code from another EazN account. You can’t review your own request.";return;}
      if(a.org&&a.mode==="review"&&!el("approvalAttest").checked){formStatus.textContent="Select your reviewer code before saving the decision.";return;}
      const ok=()=>still(a.owner,a.e)&&active===a&&editor.open&&a.org===org;
      saving=true;el("approvalSave").disabled=el("approvalCancel").disabled=el("approvalPickEvidence").disabled=el("approvalRemoveEvidence").disabled=true;formStatus.textContent="Saving…";
      const source=a.org?teamTable:table, target=a.org?"organization_id":"reviewer_id";
      const byId=source+"?id=eq."+a.id;
      try{
        let result;
        const evidence=file?await requestEvidence(file):a.org&&a.mode==="revise"&&a.removeEvidence?{supplier_evidence_name:null,supplier_evidence_data:null}:{};
        if(!ok())return;
        if(evidence.error){formStatus.textContent=evidence.error;return;}
        const evidenceColumns=Object.hasOwn(evidence,"supplier_evidence_name")?",supplier_evidence_name":"";
        const selectExtras=extraColumns+evidenceColumns;
        const extrasMatch=row=>(!extraColumns||(row.review_due_date===extras.review_due_date&&row.supplier_quote_url===extras.supplier_quote_url))
          &&(!evidenceColumns||row.supplier_evidence_name===evidence.supplier_evidence_name);
        if(isNew){
          const payload={id:a.id,[target]:a.org||reviewer,...data,...extras,...evidence};
          // Freeze submitted values until the response is verified; a network retry must match the first submission.
          if(a.submitted&&JSON.stringify(a.submitted)!==JSON.stringify(payload)){
            formStatus.textContent="The previous submission wasn’t verified. Retry it with the original details or check My requests.";
            return;
          }
          a.submitted=payload;
          result=await db(source+"?on_conflict=id&select=id,item,amount,currency,reason,"+target+selectExtras,"POST",payload,{Prefer:"resolution=ignore-duplicates,return=representation"});
          if(ok()&&Array.isArray(result)&&!result.length){
            result=await db(byId+"&select=id,item,amount,currency,reason,"+target+selectExtras+(evidenceColumns?",supplier_evidence_data":""));
            if(evidenceColumns&&result?.[0]?.supplier_evidence_data!==evidence.supplier_evidence_data)throw Error();
          }
          if(!ok())return;
          const saved=result?.[0];
          if(!saved||saved.id!==a.id||saved.item!==data.item||Number(saved.amount)!==Number(data.amount)||saved.currency!==data.currency||saved.reason!==data.reason||saved[target]!==(a.org||reviewer)||!extrasMatch(saved))throw Error();
        }else{
          const desired=a.mode==="revise"?{...data,...extras,...evidence,status:"pending"}:a.org?{...data,reviewed_by:a.owner}:data;
          result=await db(byId+"&version=eq."+a.row.version+"&select=id,status,version"+selectExtras,"PATCH",desired,{Prefer:"return=representation"});
          if(!ok())return;
          if(Array.isArray(result)&&result.length===0){formStatus.textContent="This request changed since you opened it. Close this window and refresh to see its latest status.";return;}
          if(result?.[0]?.id!==a.id||result[0].status!==desired.status||result[0].version!==a.row.version+1||!extrasMatch(result[0]))throw Error();
        }
        editor.close();await load();
        if(still(a.owner,a.e)&&panel.open)status.textContent=isNew?"Request submitted.":a.mode==="revise"?"Request resubmitted.":"Decision saved.";
      }catch(err){
        if(!ok())return;
        if(isNew&&err?.status===409){
          a.submitted=null;
          formStatus.textContent=a.org?"Couldn’t save to your organization queue. Check My requests before trying again.":"Couldn’t assign this reviewer. Check the code and try again.";
        }else formStatus.textContent="The save couldn’t be verified. Check the latest request status before starting again.";
      }finally{
        if(still(a.owner,a.e)){saving=false;el("approvalSave").disabled=el("approvalCancel").disabled=el("approvalPickEvidence").disabled=el("approvalRemoveEvidence").disabled=false;}
      }
    };
    el("approvalPickEvidence").onclick=()=>{if(active?.org&&!saving)el("approvalEvidenceFile").click();};
    el("approvalEvidenceFile").onchange=()=>{if(active){active.removeEvidence=false;evidenceSelection();}};
    el("approvalRemoveEvidence").onclick=()=>{
      if(!active||saving)return;
      el("approvalEvidenceFile").value="";active.removeEvidence=true;evidenceSelection();
    };
    editor.addEventListener("cancel",e=>{if(saving)e.preventDefault();});
    editor.addEventListener("close",()=>{if(!editor.open){active=null;form.reset();el("approvalReviewItem").textContent="";el("approvalReviewReason").textContent="";el("approvalReviewExtras").replaceChildren();el("approvalPreviousNote").textContent="";formStatus.textContent="";}});
    el("approvalClose").onclick=()=>panel.close();
    el("approvalMine").onclick=()=>show("mine");
    el("approvalAssigned").onclick=()=>show("assigned");
    el("approvalAdd").onclick=()=>openEditor("new");
    for(const [id,value] of queueTiles)el(id).onclick=()=>{
      if(saving||editor.open||!panel.open||!syncQueueTiles())return;
      queueStatus=value;syncQueueTiles();el("approvalQueuePageBack").focus();return load();
    };
    el("approvalQueuePageBack").onclick=()=>{
      if(!panel.open||queueStatus===null)return;
      const backId=queueTiles.find(([,value])=>value===queueStatus)?.[0];
      queueStatus=null;syncQueueTiles();if(backId)el(backId).focus();return load();
    };
    el("approvalOrg").onchange=()=>{if(saving||editor.open)return;queueStatus=null;org=members.some(m=>m.organization_id===el("approvalOrg").value)?el("approvalOrg").value:"";show("mine");};
    el("approvalRefresh").onclick=()=>show(view,true);
    el("approvalQueuePageRefresh").onclick=()=>show(view,true);
    el("approvalNext").onclick=()=>load(page+20);
    el("approvalBack").onclick=()=>load(Math.max(0,page-20));
    el("approvalCancel").onclick=()=>{if(!saving)editor.close();};
    el("approvalCopy").onclick=async()=>{
      const owner=getOwner(),e=epoch;if(!uuid.test(owner||"")||!panel.open||!memberLoaded||!canShowReviewerCode(members,org))return;
      try{await navigator.clipboard.writeText(owner);if(still(owner,e)&&panel.open)el("approvalCodeStatus").textContent="Reviewer code copied.";}
      catch{if(still(owner,e)&&panel.open){el("approvalCode").select();el("approvalCodeStatus").textContent="Copy the selected code to share it.";}}
    };
    function clear(){
      epoch++;seq++;active=null;saving=false;members=[];org="";memberLoaded=false;el("approvalOrgRow").hidden=true;
      if(editor.open)editor.close();if(panel.open)panel.close();
      form.reset();list.replaceChildren();status.textContent=formStatus.textContent="";
      displayReviewerCode();el("approvalAssigned").hidden=true;queueStatus=null;syncQueueTiles();
      el("approvalReviewItem").textContent=el("approvalReviewReason").textContent=el("approvalPreviousNote").textContent="";el("approvalReviewExtras").replaceChildren();
      el("approvalSave").disabled=el("approvalCancel").disabled=el("approvalPickEvidence").disabled=el("approvalRemoveEvidence").disabled=false;
    }
    return {show,clear,currentQueueStatus:()=>queueStatus};
  }
  return {requestData,decisionData,editable,canShowReviewerCode,requestExtras,reviewDueLabel,requestEvidence,downloadEvidenceData,mount};
})();
