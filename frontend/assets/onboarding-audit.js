(function(root){
  const labels={workspace_created:"Workspace created",invited:"Invitation created",invitation_updated:"Invitation updated",
    invitation_cancelled:"Invitation cancelled",invitation_declined:"Invitation declined",member_joined:"Employee joined",
    role_changed:"Role changed",member_removed:"Employee removed"};
  const roleText=role=>({requester:"Requester",reviewer:"Reviewer"}[role]||"");
  function attach({panel,list,status,more,read,getScope}){
    let revision=0, loading=false,cursor=null;
    function clear(close=false){
      revision++;loading=false;cursor=null;list.replaceChildren();status.textContent="";
      more.hidden=true;more.disabled=false;if(close)panel.open=false;
    }
    async function load(append=false){
      if(!append)clear();
      const scope=getScope();
      if(loading||!panel.open||!scope||(append&&!cursor))return;
      const stamp=revision;loading=true;status.textContent="Loading history…";more.disabled=true;
      try{
        const rows=await read(scope.org,append?cursor:null);
        if(stamp!==revision||!panel.open||getScope()?.key!==scope.key)return;
        if(!Array.isArray(rows))throw Error("Unexpected history response.");
        const doc=list.ownerDocument;
        for(const row of rows){
          const item=doc.createElement("li"), title=doc.createElement("strong"), detail=doc.createElement("div"), time=doc.createElement("time");
          title.textContent=(labels[row.action]||"Onboarding update")+" · "+row.workspace_name;
          const roles=[roleText(row.previous_role),roleText(row.member_role)].filter(Boolean);
          detail.textContent=["By "+row.actor_email,row.member_email,roles.join(" → ")].filter(Boolean).join(" · ");
          const when=new Date(row.event_at);time.dateTime=row.event_at;
          time.textContent=when.toLocaleString(undefined,{year:"numeric",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit",timeZoneName:"short"});
          item.append(title,detail,time);list.append(item);
        }
        cursor=rows.length===50?rows.at(-1).id:null;more.hidden=!cursor;
        status.textContent=rows.length?"":append?"No older events.":"No onboarding events recorded yet.";
      }catch{if(stamp===revision&&panel.open&&getScope()?.key===scope.key)status.textContent="Couldn’t load onboarding history. Close and reopen to retry.";}
      finally{if(stamp===revision){loading=false;more.disabled=false;}}
    }
    panel.ontoggle=()=>{if(panel.open)load();else clear();};
    more.onclick=()=>load(true);
    return {clear,refresh:()=>panel.open?load():Promise.resolve()};
  }
  root.EazNOnboardingAudit={attach};
})(globalThis);
