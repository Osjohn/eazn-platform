(function(root){
  const make = (doc, name, value) => {
    const el=doc.createElement(name);
    if (value) el.textContent=value;
    return el;
  };
  function install({$,db,act,check,confirmRevoke=globalThis.confirm}) {
    const panel=$("workspaceAccess"), rows=$("workspaceAccessRows"), form=$("workspaceAccessForm"), status=$("workspaceAccessStatus");
    let epoch=0, owner=false;
    function clear(){owner=false;epoch++;panel.hidden=true;panel.inert=true;panel.open=false;rows.replaceChildren();form.reset();status.textContent="";}
    function render(entries){
      if(!Array.isArray(entries))throw Error("Unexpected access list response.");
      const doc=rows.ownerDocument;
      rows.replaceChildren(...entries.map(entry=>{
        const item=make(doc,"li"), label=make(doc,"span",entry.email+(entry.owner?" (owner)":entry.blocked?" (Blocked)":entry.company_admin?" (Company Admin)":entry.delegated?" (Company invitation)":""));
        item.append(label);
        if(!entry.owner){
          const btn=make(doc,"button",entry.blocked?"Unblock":"Revoke");
          btn.type="button";
          btn.onclick=act(async()=>{
            if(!owner)return;
            if(entry.blocked){await update("unblock",entry.email,"Block removed. Access still requires valid membership or approval.");return;}
            if(!confirmRevoke("Block "+entry.email+" from EazN, including their company access? Their data will be kept."))return;
            await update("revoke",entry.email,"EazN access blocked.");
          });
          const controls=make(doc,"div");controls.className="accessRowActions";
          const admin=make(doc,"button",entry.company_admin?"Remove company creation access":"Allow company creation");
          admin.type="button";
          admin.onclick=act(async()=>{
            if(!owner)return;
            await update(entry.company_admin?"company_off":"company_on",entry.email,
              entry.company_admin?"Company creation access removed. Existing workspaces are unchanged.":"This account can now create company workspaces.");
          });
          if(!entry.delegated&&!entry.blocked)controls.append(admin);
          controls.append(btn);item.append(controls);
        }
        return item;
      }));
    }
    async function update(action,email,message){
      if(!owner)return;
      const stamp=++epoch;
      status.textContent="Checking…";
      try{
        const data=await db("rpc/eazn_manage_workspace_access","POST",{p_action:action,p_email:email});
        if(stamp!==epoch || panel.hidden)return;
        render(data);status.textContent=message;
      }catch(e){if(stamp===epoch)status.textContent=e.message;}
    }
    panel.ontoggle=()=>{if(owner&&panel.open)update("list",null,"");};
    const block=$("workspaceBlockEmail");
    if(block)block.onclick=act(async()=>{
      const field=$("workspaceAccessEmail");
      if(!owner||!field.reportValidity())return;
      const address=field.value.trim();
      if(!confirmRevoke("Block "+address+" from EazN, including any current company access?"))return;
      await update("revoke",address,"EazN access blocked.");
    });
    form.onsubmit=act(async()=>{
      if(!owner)return;
      const submittedEmail=$("workspaceAccessEmail").value.trim();
      await update($("workspaceAccessCompany")?.checked?"approve_company":"approve",submittedEmail,"Approved. They can sign in or create an account with that address.");
      if(owner&&$("workspaceAccessEmail").value.trim()===submittedEmail)form.reset();
    });
    return {clear, manage:isOwner=>{if(isOwner!==true){clear();return;}owner=true;panel.inert=false;panel.hidden=false;}, verify:check};
  }
  async function verify({base,key,token,fetcher=globalThis.fetch}){
    const r=await fetcher(base+"/rest/v1/rpc/eazn_workspace_status",{
      method:"POST",headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:"{}",cache:"no-store",signal:AbortSignal.timeout(8000)
    });
    if(!r.ok)throw Error("Couldn’t verify workspace access. Please try again.");
    const status=await r.json();
    if(typeof status?.allowed!=="boolean")throw Error("Couldn’t verify workspace access. Please try again.");
    return status;
  }
  root.EazNWorkspaceAccess={install,verify};
})(globalThis);
