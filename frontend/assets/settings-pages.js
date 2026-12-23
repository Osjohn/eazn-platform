"use strict";
const settingsPages=(()=>{
  const dialog=document.getElementById("settings"),heading=document.getElementById("settingsHeading"),back=document.getElementById("settingsPageBack");
  const panels=new Map(Array.from(dialog.querySelectorAll("[data-settings-panel]"),p=>[p.id,p]));
  const buttons=new Map(Array.from(dialog.querySelectorAll("[data-settings-open]"),b=>[b.dataset.settingsOpen,b]));
  const ownerPages=["workspaceAccess","platformOnboardingAudit","emailAgentOwner"];
  const tr=s=>typeof eaznT==="function"?eaznT(s):s;
  const allowed=id=>id==="home"||(panels.has(id)&&!panels.get(id).hidden&&!panels.get(id).inert);
  function refreshTitle(){
    if(dialog.classList.contains("reading"))return;
    const page=dialog.dataset.settingsPage||"home";
    heading.textContent=page==="home"?tr("Settings"):(buttons.get(page)?.querySelector(".settingsTileTitle")?.textContent||tr("Settings"));
  }
  function show(request,{focus=true}={}){
    const id=allowed(request)?request:"home",previous=dialog.dataset.settingsPage;
    // Close previous details to stop their existing async handlers and clear
    // password inputs. Do not alter authorization or saved provider grants.
    for(const [key,panel] of panels){
      if(key!==id&&panel.tagName==="DETAILS")panel.open=false;
      panel.toggleAttribute("data-settings-active",key===id);
    }
    if(previous==="passwordSettings"&&id!==previous)document.getElementById("change").reset();
    dialog.dataset.settingsPage=id;
    back.hidden=id==="home";
    if(panels.get(id)?.tagName==="DETAILS")panels.get(id).open=true;
    refreshTitle();
    if(previous!==id){dialog.scrollTop=0;if(focus&&dialog.open)heading.focus({preventScroll:true});}
    return id;
  }
  function syncOwner(){
    const enabled=ownerPages.every(id=>allowed(id));
    document.getElementById("settingsOwnerTiles").hidden=!enabled;
    if(ownerPages.includes(dialog.dataset.settingsPage)&&!enabled)show("home",{focus:false});
  }
  for(const [id,b] of buttons)b.onclick=()=>show(id);
  back.onclick=()=>{const old=dialog.dataset.settingsPage;show("home");if(allowed(old))buttons.get(old)?.focus({preventScroll:true});};
  document.addEventListener("eazn-language",refreshTitle);
  syncOwner();
  return {show,syncOwner,current:()=>dialog.dataset.settingsPage||"home",refreshTitle};
})();
