"use strict";
const teamWork=(()=>{
 const labels={assigned:"Assigned",in_progress:"In progress",waiting:"Waiting",review:"Ready for review",completed:"Completed",cancelled:"Cancelled",revoked:"Access revoked"};
 const idPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
 function day(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
 function status(row,today=day()){
  if(["completed","cancelled","revoked"].includes(row.status))return labels[row.status];
  if(row.due_date<today)return labels[row.status]+" · Overdue";
  if(row.due_date===today)return labels[row.status]+" · Due today";
  if(row.status==="waiting"&&row.next_check&&row.next_check<=today)return "Waiting · Follow-up due";
  return labels[row.status]||"Unknown";
 }
 function actions(row){
  if(row.can_manage){
   if(row.status==="review")return ["approve","return","reassign","cancel"];
   if(row.status==="waiting")return ["clarify_approve","clarify_deny","reassign","cancel"];
   if(["assigned","in_progress","waiting"].includes(row.status))return ["reassign","cancel"];
   if(row.status==="revoked")return ["reassign"];
   return [];
  }
  if(row.can_work&&["assigned","in_progress","waiting"].includes(row.status))
   return [...(row.status==="in_progress"?[]:["start"]),"wait","submit"];
  return [];
 }
 function mount({getOwner,request}){
  const el=id=>document.getElementById(id),pane=el("teamWorkPanel"),select=el("teamWorkspace"),list=el("teamWorkList"),indicator=el("teamWorkStatus"),form=el("teamWorkForm"),assignee=el("teamAssignee");
  let owner=null,epoch=0,run=0,busy=false,workspaces=[],members=[],offset=0,more=false,pendingId=null,showForm=false;
  const labelsFor=canAssign=>canAssign?"Assign Task":"Assigned Task";
  function applyNav(canAssign){for(const id of ["teamWorkOpen","quickTeamWorkOpen","teamWorkFromQueue"]){const b=el(id);if(!b)continue;const icon=b.querySelector("svg,i");b.replaceChildren();if(icon)b.append(icon);b.append(document.createTextNode(labelsFor(canAssign)));}}
  async function refreshLabels(){const u=getOwner();if(!u)return;try{const r=await requestAction("workspaces");if(u===getOwner())applyNav((r.workspaces||[]).some(w=>w.can_assign));}catch{if(u===getOwner())applyNav(false);}}
  const alive=(stamp=epoch)=>pane.open&&owner&&owner===getOwner()&&stamp===epoch;
  const create=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const button=(text,fn)=>{const n=create("button",text);n.type="button";n.onclick=fn;return n;};
  const opt=(id,text)=>{const n=create("option",text);n.value=id;return n;};
  const current=()=>workspaces.find(w=>w.id===select.value);
  const setMessage=t=>{indicator.textContent=t;};
  const requestAction=async(action,data={})=>{const r=await request(action,data);if(!r||r.error)throw Error(r?.error||"Could not load Team Work Queue.");return r;};
  function resetCreate(){
   form.reset();pendingId=null;showForm=false;form.hidden=true;
  }
  function sync(){
   el("teamWorkTitle").textContent=labelsFor(!!current()?.can_assign);
   select.disabled=busy||!workspaces.length;
   el("teamRefresh").disabled=busy;
   el("teamCreate").hidden=!current()?.can_assign;
   el("teamCreate").disabled=busy||!members.length;
   el("teamPrev").disabled=busy||offset===0;
   el("teamNext").disabled=busy||!more;
   for(const n of form.querySelectorAll("input,textarea,button,select"))n.disabled=busy;
  }
  function clear(){
   epoch++;run++;owner=null;busy=false;workspaces=[];members=[];offset=0;more=false;resetCreate();select.replaceChildren();assignee.replaceChildren();list.replaceChildren();setMessage("");
   if(pane.open)pane.close();
  }
  function populateAssignees(target,skip=null){
   target.replaceChildren(opt("","Choose a team member"));
   members.filter(m=>m.id!==skip&&idPattern.test(m.id)).forEach(m=>target.append(opt(m.id,m.name&&m.name!==m.email?m.name+" · "+m.email:m.email)));
  }
  const displayDate=s=>s||"Not set";
  async function loadTasks({keepNotice=false}={}){
   if(!alive())return;
   const stamp=epoch,sequence=++run,org=current()?.id;
   list.replaceChildren();members=[];more=false;sync();
   if(!org){setMessage("No active organization workspace. Join or create one in Approvals → Organization settings.");return;}
   if(!keepNotice)setMessage("Loading team tasks…");
   try{
    const result=await requestAction("list",{org,offset});
    if(!alive(stamp)||sequence!==run||current()?.id!==org)return;
    if(!Array.isArray(result.tasks)||!Array.isArray(result.members))throw Error("Unexpected response.");
    members=result.members;more=result.tasks.length>50;populateAssignees(assignee);
    if(!keepNotice)setMessage(result.tasks.length?"":"No assigned or delegated tasks in this workspace yet.");
    if(!result.tasks.length&&offset>0){offset=Math.max(0,offset-50);return loadTasks();}
    for(const row of result.tasks.slice(0,50)){if(idPattern.test(row.id))render(row,org,stamp);}
    el("teamPage").textContent="Page "+(Math.floor(offset/50)+1);sync();
    if(current()?.can_assign&&!members.length&&!result.tasks.length)setMessage("Invite an employee in Organization settings to begin delegation.");
   }catch(e){if(alive(stamp)&&sequence===run){setMessage(e.message||"Unable to load team tasks. Refresh to try again.");list.replaceChildren();sync();}}
  }
  async function show(preferred){
   clear();owner=getOwner();if(!owner)return;
   pane.showModal();const stamp=epoch;
   busy=true;setMessage("Loading organizations…");sync();
   try{
    const result=await requestAction("workspaces");
    if(!alive(stamp))return;
    workspaces=(result.workspaces||[]).filter(w=>idPattern.test(w.id));
    applyNav(workspaces.some(w=>w.can_assign));
    for(const w of workspaces)select.append(opt(w.id,w.name));
    if(workspaces.some(w=>w.id===preferred))select.value=preferred;
    busy=false;sync();await loadTasks();
   }catch(e){if(alive(stamp)){busy=false;setMessage(e.message||"Could not load organizations.");sync();}}
  }
  async function mutate(action,data,success,stamp=epoch){
   if(!alive(stamp)||busy)return false;
   busy=true;sync();setMessage("Saving…");
   try{
    await requestAction(action,data);
    if(!alive(stamp))return false;
    resetCreate();setMessage(success);await loadTasks({keepNotice:true});return true;
   }catch(e){if(alive(stamp)){setMessage(e.message||"Task update failed. Refresh to check current status.");}return false;}
   finally{if(alive(stamp)){busy=false;sync();}}
  }
  function render(row,org,stamp){
   const card=create("article");card.className="teamTask";
   const top=create("div");top.className="teamTaskTop";
   const heading=create("h3",row.title),badge=create("span",status(row));badge.className="teamBadge";badge.dataset.late=badge.textContent.includes("Overdue")?"yes":"no";top.append(heading,badge);card.append(top);
   const role=row.can_manage?"Assigned to: "+(row.assignee_email||"No active assignee"):"Assigned by: "+(row.assigned_by||"Workspace administrator");
   card.append(create("small",role+" · Due "+displayDate(row.due_date)+(row.next_check?" · Next check "+row.next_check:"")));
   const instructions=create("p",row.instructions);instructions.className="teamText";card.append(instructions);
   let waitingSection=null;
   if(row.result){const section=create("div");section.className="teamResult";section.append(create("strong",row.status==="waiting"?"Waiting for":"Work submitted"),create("p",row.result));card.append(section);if(row.status==="waiting")waitingSection=section;}
   function renderClarification(reply){
    if(!reply||!["approved","denied"].includes(reply.decision))return null;
    const section=create("div");section.className="teamResult teamClarification";section.dataset.decision=reply.decision;
    section.append(create("strong",reply.decision==="approved"?"Manager response · Approved":"Manager response · Denied"),create("p","Question: "+reply.question),create("p",reply.note),create("small",new Date(reply.responded_at).toLocaleString()));
    return section;
   }
   const clarification=renderClarification(row.clarification);if(clarification)card.append(clarification);
   if(row.review_note){const section=create("div");section.className="teamResult";section.append(create("strong","Reviewer feedback"),create("p",row.review_note));card.append(section);}
   if(row.status==="completed")card.append(create("small","Work approved. No email or meeting has been sent or booked by Team Work Queue."));
   const bar=create("div");bar.className="teamButtons";
   const editor=create("section");editor.className="teamInline";editor.hidden=true;
   const base={org,id:row.id,revision:row.revision};
   const menu={clarify_approve:"Approve request",clarify_deny:"Deny request",start:"Start work",wait:"Waiting / follow-up",submit:"Submit for review",approve:"Approve work",return:"Request changes",reassign:"Reassign",cancel:"Cancel task"};
   const done={clarify_approve:"Request approved. Your instructions are available to the employee.",clarify_deny:"Request denied. Your instructions are available to the employee.",start:"Task started.",wait:"Follow-up date saved.",submit:"Work submitted to the assigning administrator.",approve:"Work accepted. No external action was taken.",return:"Task returned with feedback.",reassign:"Task reassigned. Prior assignee access removed.",cancel:"Task cancelled. Assignee access removed."};
   function actionEditor(action){
    if(!alive(stamp)||busy)return;
    editor.replaceChildren();editor.hidden=false;
    editor.append(create("h4",menu[action]));
    const responding=action==="clarify_approve"||action==="clarify_deny";
    if(responding)editor.append(create("p","Question: "+row.result));
    const confirmation=create("p",responding?"Your reply will be visible to the assigned employee. The task returns to In progress without approving the completed work or taking any external action.":action==="approve"?"Approve the work only. This does not send email or book meetings.":action==="cancel"?"Cancel this task and remove the assignee’s access.":action==="reassign"?"The previous assignee loses access; their submitted text is cleared for the new assignment.":"Review and save your update.");
    editor.append(confirmation);
    let note=null,check=null,target=null;
    if(responding||["wait","submit","return"].includes(action)){
      const label=create("label",responding?"Your instructions to the employee":action==="wait"?"What are you waiting for?":action==="return"?"Changes needed":"Proposed reply, meeting plan or work result");
      note=create("textarea");note.required=true;note.maxLength=responding?3000:action==="return"?1000:5000;note.rows=4;
      if(action==="submit"&&row.result&&row.status!=="waiting")note.value=row.result;
      label.append(note);editor.append(label);
    }
    if(action==="wait"){const label=create("label","Next-check date");check=create("input");check.type="date";check.required=true;check.value=row.next_check||day();label.append(check);editor.append(label);}
    if(action==="reassign"){const label=create("label","New assignee");target=create("select");populateAssignees(target,row.assignee_id);label.append(target);editor.append(label);}
    const controls=create("div");controls.className="teamButtons";
    controls.append(button("Confirm "+menu[action].toLowerCase(),()=>{
     if(note&&!note.value.trim()){setMessage("Enter the requested details.");note.focus();return;}
     if(check&&!check.value){setMessage("Select a next-check date.");check.focus();return;}
     if(target&&!target.value){setMessage("Choose another team member.");target.focus();return;}
     void mutate(action,{...base,...(note?{note:note.value.trim()}:{}),...(check?{next_check:check.value}:{}),...(target?{assignee:target.value}:{})},done[action],stamp);
    }),button("Back",()=>{editor.hidden=true;editor.replaceChildren();}));
    editor.append(controls);
    if(responding){editor.scrollIntoView({block:"nearest"});note.focus();}
   }
   for(const action of actions(row)){
    const control=button(menu[action],()=>actionEditor(action));
    if(action.startsWith("clarify_")&&waitingSection){
     let replies=waitingSection.querySelector(".teamReplyButtons");if(!replies){replies=create("div");replies.className="teamButtons teamReplyButtons";waitingSection.append(replies);}
     control.dataset.decision=action==="clarify_approve"?"approved":"denied";replies.append(control);
    }else bar.append(control);
   }
   if(row.can_manage)bar.append(button("History",async()=>{
    if(!alive(stamp)||busy)return;editor.hidden=false;editor.replaceChildren(create("p","Loading history…"));
    try{const result=await requestAction("history",{org,id:row.id});if(!alive(stamp)||!editor.isConnected)return;editor.replaceChildren(create("h4","Last 100 activity events"));
     for(const event of result.events||[]){
      const eventLabel=event.action==="clarify_approve"?"approved the request":event.action==="clarify_deny"?"denied the request":event.action.replace(/_/g," ");
      editor.append(create("p",(event.actor||"Team member")+" · "+eventLabel+" · "+new Date(event.occurred_at).toLocaleString()));
      const response=renderClarification(event.clarification);if(response)editor.append(response);
     }
     editor.append(button("Close history",()=>{editor.hidden=true;editor.replaceChildren();}));
    }catch(e){if(alive(stamp)&&editor.isConnected)editor.replaceChildren(create("p",e.message));}
   }));
   card.append(bar,editor);list.append(card);
  }
  select.onchange=()=>{if(busy)return;resetCreate();offset=0;void loadTasks();};
  el("teamRefresh").onclick=()=>{if(busy)return;const preferred=select.value;resetCreate();void show(preferred);};
  el("teamPrev").onclick=()=>{if(busy||offset===0)return;offset-=50;resetCreate();void loadTasks();};
  el("teamNext").onclick=()=>{if(busy||!more)return;offset+=50;resetCreate();void loadTasks();};
  el("teamCreate").onclick=()=>{if(busy||!current()?.can_assign||!members.length)return;resetCreate();showForm=true;form.hidden=false;el("teamTitle").focus();};
  el("teamCreateCancel").onclick=()=>{if(!busy)resetCreate();};
  form.onsubmit=e=>{
   e.preventDefault();if(!alive()||busy||!showForm||!current()?.can_assign||!form.reportValidity())return;
   if(!members.some(m=>m.id===assignee.value))return setMessage("Choose an active member.");
   if(!el("teamTitle").value.trim()||!el("teamInstructions").value.trim())return setMessage("Enter a title and instructions.");
   pendingId=pendingId||crypto.randomUUID();
   void mutate("create",{org:current().id,id:pendingId,assignee:assignee.value,title:el("teamTitle").value.trim(),instructions:el("teamInstructions").value.trim(),due:el("teamDue").value},"Task assigned. Your teammate can see only their assigned work.");
  };
  el("teamWorkClose").onclick=()=>clear();
  pane.addEventListener("cancel",e=>{e.preventDefault();clear();});
  pane.addEventListener("close",()=>{if(owner&&!pane.open)clear();});
  return {show,clear,refreshLabels,resetLabels:()=>applyNav(false)};
 }
 return {mount,status,actions};
})();
if(typeof module!=="undefined")module.exports=teamWork;
