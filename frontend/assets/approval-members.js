"use strict";
const approvalMembers=(()=>{
 function mount({getOwner,request,afterChange,readAudit,onBack}){
  const el=id=>document.getElementById(id),pane=el("approvalMembersPanel"),status=el("approvalMembersStatus");
  const area=el("approvalMemberList"),invites=el("approvalInviteList"),select=el("approvalAdminWorkspace");
  let epoch=0,owner="",saving=false,exporting=false,workspaces=[],createId="",createName="",canCreate=false,page="home",ready=false;
  const alive=(stamp=epoch)=>pane.open&&owner===getOwner()&&stamp===epoch;
  const history=readAudit&&globalThis.EazNOnboardingAudit.attach({
   panel:el("companyOnboardingAudit"),list:el("companyAuditList"),status:el("companyAuditStatus"),more:el("companyAuditMore"),
   read:readAudit,getScope:()=>alive()&&workspaces.some(w=>w.id===select.value)?{org:select.value,key:owner+":"+select.value}:null
  });
  const bulk=globalThis.EazNBulkInvites?.mount({
   input:el("approvalBulkEmails"),role:el("approvalBulkRole"),review:el("approvalBulkReview"),
   box:el("approvalBulkConfirmation"),list:el("approvalBulkList"),confirm:el("approvalBulkConfirm"),status:el("approvalBulkStatus"),
   getScope:()=>{const current=workspaces.find(w=>w.id===select.value);return alive()&&current?{org:current.id,name:current.name,key:owner+":"+current.id}:null;},
   save:(org,rows)=>call("invite_bulk",{org,rows}),
   onSaved:()=>listMembers().catch(()=>{if(alive())status.textContent="Invitations saved. Reopen Organization settings to reload Members.";})
  });
  const pageTitles={home:"Organization settings",create:"Create workspace",invitations:"Your invitations",members:"Members",invite:"Invite member",bulk:"Invite multiple members",history:"Workspace History",export:"Monthly approval history"};
  const adminPages=new Set(["members","invite","bulk","history","export"]);
  const canManage=()=>alive()&&ready&&workspaces.some(w=>w.id===select.value);
  const allowed=id=>id==="home"||(alive()&&ready&&(id==="invitations"||id==="create"&&canCreate||adminPages.has(id)&&canManage()));
  function showPage(next,{force=false,focus=true}={}){
   if(!force&&(saving||exporting||bulk?.busy?.())){status.textContent="Please wait for the current action to finish.";return page;}
   const target=allowed(next)?next:"home",previous=page;
   if(previous==="bulk"&&target!=="bulk")bulk?.clear();
   page=target;
   if(!pane.dataset)pane.dataset={};
   pane.dataset.orgPage=page;
   pane.dataset.orgAdminPage=adminPages.has(page)?"true":"false";
   el("approvalMembersTitle").textContent=pageTitles[page];
   el("approvalOrgPageBack").hidden=page==="home";
   el("orgTileCreate").hidden=!canCreate;
   el("orgTileInvitations").disabled=!ready;
   // Existing details toggle handlers load scoped audit rows; no action runs just by opening a page.
   el("companyOnboardingAudit").open=page==="history";
   el("approvalBulkPane").open=page==="bulk";
   if(previous!==page&&focus){pane.scrollTop=0;el("approvalMembersTitle").focus?.({preventScroll:true});}
   return page;
  }
  for(const id of Object.keys(pageTitles).filter(x=>x!=="home")){
   el("orgTile"+id[0].toUpperCase()+id.slice(1)).onclick=()=>showPage(id);
  }
  el("approvalOrgPageBack").onclick=()=>{const previous=page;if(showPage("home")==="home"&&previous!=="home")el("orgTile"+previous[0].toUpperCase()+previous.slice(1)).focus?.({preventScroll:true});};
  const make=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;return n;};
  const button=(label,fn)=>{const b=make("button",label);b.type="button";b.onclick=fn;return b;};
  const roleText=r=>r==="reviewer"?"Reviewer":"Requester";
  async function call(action,extras={}){
   const result=await request({action,...extras});
   if(!result||result.error)throw Error(result?.error||"Couldn’t load organization members.");
   return result;
  }
  function options(field,items){
   field.replaceChildren(...items.map(([value,text])=>{const o=make("option",text);o.value=value;return o;}));
  }
  async function change(action,data,success){
   if(!alive()||saving)return;
   const stamp=epoch;saving=true;status.textContent="Saving…";
   try{
    const answer=await call(action,data);
    if(!alive(stamp))return;
    if(answer.ok!==true)throw Error("Couldn’t verify the change.");
    if(action==="create"){createId="";createName="";el("approvalNewOrgName").value="";}
    if(action==="invite_email")el("approvalInviteEmail").value="";
    if(["create","accept","remove","role"].includes(action))afterChange?.();
    await refresh();
    if(alive(stamp))status.textContent=action!=="invite_email"?success:({
      queued:"Invitation saved. The email is queued.",
      already_pending:"Invitation updated. No duplicate email was queued.",
      submitted:"Invitation saved and submitted for email delivery.",
      already_attempted:"Invitation saved. No duplicate email was sent.",
      rate_limited:"Invitation saved in EazN. The email limit has been reached.",
      not_confirmed:"Invitation saved in EazN. Email delivery could not be confirmed."
    }[answer.notification]||"Invitation saved in EazN. No email was sent.");
   }catch(e){if(alive(stamp))status.textContent=e.message;}
   finally{if(alive(stamp))saving=false;}
  }
  async function listMembers(){
   const stamp=epoch,org=select.value;
   history?.clear();
   area.replaceChildren();el("approvalAdminSettings").hidden=!org||!workspaces.some(x=>x.id===org);
   showPage(page,{force:true,focus:false});
   if(!org||el("approvalAdminSettings").hidden)return;
   const data=await call("members",{org});
   if(!alive(stamp)||select.value!==org)return;
   history?.refresh();
   for(const member of data.members||[]){
    const row=make("li");row.append(make("p",member.email+" · "+(member.admin?"Admin / Reviewer":roleText(member.role))));
    if(!member.admin){
     const role=make("select");role.setAttribute("aria-label","Role for "+member.email);
     options(role,[["requester","Requester"],["reviewer","Reviewer"]]);role.value=member.role;
     row.append(role,button("Save role",()=>change("role",{org,id:member.user_id,role:role.value},"Member role updated.")),
      button("Remove member",()=>{if(window.confirm("Remove "+member.email+" from this approval workspace?"))change("remove",{org,id:member.user_id},"Member removed.");}));
    }
    area.append(row);
   }
   for(const invite of data.invites||[]){
    const row=make("li");
    const mailStatus={queued:"Email queued",processing:"Email sending",submitted:"Email submitted to provider",
     failed:"Email failed",not_confirmed:"Email not confirmed",cancelled:"Email not sent"}[data.email_states?.[invite.id]];
    row.append(make("p",invite.email+" · "+roleText(invite.role)+" · Awaiting acceptance"+(mailStatus?" · "+mailStatus:"")),
      button("Cancel invitation",()=>change("cancel_invite",{org,id:invite.id},"Invitation cancelled.")));
    area.append(row);
   }
  }
  async function refresh(preferred){
   const stamp=epoch,selected=typeof preferred==="string"?preferred:select.value;
   const data=await call("list");if(!alive(stamp))return;
   ready=true;canCreate=data.can_create_workspace===true;
   el("approvalCreateWorkspaceSection").hidden=!canCreate;
   workspaces=data.workspaces||[];
   options(select,workspaces.map(w=>[w.id,w.name]));
   if(workspaces.some(w=>w.id===selected))select.value=selected;
   invites.replaceChildren();
   for(const invite of data.invites||[]){
    const row=make("li");row.append(make("p",invite.name+" · "+roleText(invite.role)),
     button("Accept",()=>change("accept",{id:invite.id},"Invitation accepted. Your workspace is available in Approvals.")),
     button("Decline",()=>change("decline",{id:invite.id},"Invitation declined.")));
    invites.append(row);
   }
   if(!invites.children.length) invites.append(make("li","No pending invitations."));
   await listMembers();
  }
  function clear(){
   epoch++;ready=false;bulk?.clear();el("approvalBulkPane").open=false;history?.clear(true);saving=false;exporting=false;owner="";
   el("approvalHistoryDownload").disabled=false;workspaces=[];createId="";createName="";canCreate=false;
   el("approvalCreateWorkspaceSection").hidden=true;
   if(pane.open)pane.close();
   invites.replaceChildren();area.replaceChildren();select.replaceChildren();
   el("approvalAdminSettings").hidden=true;status.textContent="";
   el("approvalNewOrgName").value=el("approvalInviteEmail").value="";
   el("approvalInviteRole").value="requester";showPage("home",{force:true,focus:false});
  }
  async function open(preferred,restorePage){
   clear();owner=getOwner();if(!owner)return;
   pane.showModal();const stamp=epoch;status.textContent="Loading organization settings…";
   try{await refresh(preferred);if(alive(stamp)){showPage(restorePage||"home",{force:true,focus:false});status.textContent="";}}
   catch(e){if(alive(stamp))status.textContent=e.message;}
  }
  el("approvalHistoryMonth").value=new Date().toISOString().slice(0,7);
  el("approvalHistoryDownload").onclick=async()=>{
   if(!alive()||exporting)return;
   const org=select.value,month=el("approvalHistoryMonth").value,stamp=epoch;
   if(!org||!workspaces.some(w=>w.id===org))return;
   if(!approvalHistory.validMonth(month)){status.textContent="Choose a valid report month (YYYY-MM).";return;}
   exporting=true;el("approvalHistoryDownload").disabled=true;status.textContent="Preparing approval history…";
   try{
    const answer=await call("export",{org,month});
    if(!alive(stamp)||select.value!==org)return;
    approvalHistory.download(answer.rows,month);
    status.textContent=answer.rows.length?"Approval history downloaded.":"No approvals for that month. Downloaded a CSV with column headers only.";
   }catch(e){if(alive(stamp))status.textContent=e.message;}
   finally{if(alive(stamp)){exporting=false;el("approvalHistoryDownload").disabled=false;}}
  };
  const backToApprovals=()=>{clear();onBack?.();};
  el("approvalMembersClose").onclick=backToApprovals;
  pane.addEventListener("cancel",e=>{e.preventDefault();backToApprovals();});
  el("approvalNewOrg").onclick=()=>{
   if(!alive()||!canCreate)return;
   const name=el("approvalNewOrgName").value.trim();
   if(!name||name.length>100){status.textContent="Enter a workspace name.";return;}
   if(name!==createName||!createId){createId=crypto.randomUUID();createName=name;}
   change("create",{id:createId,name},"Workspace created. You are its admin and a reviewer.");
  };
  el("approvalInvite").onclick=()=>{
   const email=el("approvalInviteEmail").value.trim(),role=el("approvalInviteRole").value,org=select.value;
   if(!canManage()||!org||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){status.textContent="Enter your teammate’s EazN sign-in email.";return;}
   change("invite_email",{org,email,role},"");
  };
  select.onchange=()=>{bulk?.clear();listMembers().catch(e=>{if(alive())status.textContent=e.message;});};
  return {open,clear,currentPage:()=>page};
 }
 return {mount};
})();
