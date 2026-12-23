(function(root){
  function install({$,db,act}){
    const panel=$('emailAgentOwner'),toggle=$('emailAgentToggle'),status=$('emailAgentStatus');
    let owner=false,epoch=0,enabled=null,busy=false;
    function clear(){
      owner=false;epoch++;enabled=null;busy=false;
      panel.hidden=panel.inert=true;panel.open=false;toggle.disabled=true;
      toggle.setAttribute('aria-checked','false');toggle.textContent='Off';status.textContent='';
    }
    function render(data){
      if(typeof data?.enabled!=='boolean'||data.liveEmailReady!==false)throw Error('Could not verify the agent setting.');
      enabled=data.enabled;
      toggle.setAttribute('aria-checked',String(enabled));
      toggle.textContent=enabled?'On':'Off';
      status.textContent=enabled?'On · awaiting production readiness. No real email is shared.':'Off · standard EazN drafting is active.';
    }
    async function sync(next=null){
      if(!owner||busy)return;
      const stamp=++epoch;
      busy=true;toggle.disabled=true;status.textContent=next===null?'Checking setting…':'Saving setting…';
      try{
        const data=await db('rpc/eazn_email_agent_control','POST',{p_enabled:next});
        if(owner&&stamp===epoch)render(data);
      }catch{if(owner&&stamp===epoch){
        enabled=null;toggle.setAttribute('aria-checked','false');toggle.textContent='Unavailable';
        status.textContent='Could not verify the setting. Standard drafting is unchanged. Close and reopen this panel to retry.';
      }}finally{if(owner&&stamp===epoch){
        busy=false;toggle.disabled=enabled===null;
      }}
    }
    toggle.onclick=act(async()=>{
      if(!owner||busy||enabled===null)return;
      await sync(!enabled);
    });
    panel.ontoggle=()=>{if(owner&&panel.open)sync()};
    clear();
    return {manage(isOwner){
      if(isOwner!==true){clear();return;}
      owner=true;panel.hidden=panel.inert=false;
      if(panel.open&&!busy)sync();
    },clear};
  }
  root.EazNEmailAgentControl={install};
})(globalThis);
