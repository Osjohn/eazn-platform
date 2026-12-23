(function(root){
 const email=/^[^\s<>,@]+@[^\s<>,@]+\.[^\s<>,@]+$/u;
 function parse(value){
  const addresses=[],seen=new Set();let duplicates=0;
  const input=String(value??"");
  if(input.length>30000)return {error:"Paste no more than 100 email addresses."};
  for(const part of input.split(/[\s,;]+/u).filter(Boolean)){
   const normal=part.trim().toLowerCase();
   if(normal.length>254||!email.test(normal))return {error:"Check this address: "+part};
   if(seen.has(normal)){duplicates++;continue;}
   seen.add(normal);addresses.push(normal);
   if(addresses.length>100)return {error:"Paste up to 100 unique email addresses per batch."};
  }
  return addresses.length?{addresses,duplicates}:{error:"Enter at least one company email address."};
 }
 function mount({input,role,review,box,list,confirm,status,getScope,save,onSaved}){
  let revision=0,preview=null,pending=false;
  function reset(wipe=false){
   revision++;preview=null;pending=false;box.hidden=true;list.replaceChildren();
   confirm.disabled=false;status.textContent="";
   if(wipe){input.value="";role.value="requester";}
  }
  input.oninput=role.onchange=()=>{if(!pending)reset();};
  review.onclick=()=>{
   if(pending)return;
   reset();
   const scope=getScope();if(!scope)return;
   const result=parse(input.value);
   if(result.error){status.textContent=result.error;return;}
   const chosenRole=role.value;
   if(!["requester","reviewer"].includes(chosenRole))return;
   preview={scope,rows:result.addresses.map(email=>({email,role:chosenRole}))};
   status.textContent="Review "+preview.rows.length+" addresses for "+scope.name+
     (result.duplicates?" ("+result.duplicates+" duplicates ignored).":".");
   for(const row of preview.rows){
    const li=list.ownerDocument.createElement("li");
    li.textContent=row.email+" · "+(row.role==="reviewer"?"Reviewer":"Requester");list.append(li);
   }
   box.hidden=false;confirm.focus();
  };
  confirm.onclick=async()=>{
   if(!preview||pending||preview.scope.key!==getScope()?.key)return;
   const savedPreview=preview,stamp=revision;pending=true;confirm.disabled=true;review.disabled=true;
   input.disabled=role.disabled=true;
   const unlock=()=>{confirm.disabled=review.disabled=input.disabled=role.disabled=false;};
   status.textContent="Saving invitations…";
   try{
    const result=await save(savedPreview.scope.org,savedPreview.rows);
    if(stamp!==revision||getScope()?.key!==savedPreview.scope.key)return;
    if(result?.ok!==true)throw Error("Couldn’t verify the batch.");
    preview=null;box.hidden=true;list.replaceChildren();input.value="";
    status.textContent=result.saved+" saved in EazN. "+(result.queued||0)+" emails queued. "+
       ((result.existing||result.pending||result.self)?(result.existing||0)+" already members, "+(result.pending||0)+" already invited, "+(result.self||0)+" your own email skipped.":"");
    await onSaved?.();
   }catch(e){if(stamp===revision&&getScope()?.key===savedPreview.scope.key){status.textContent=e.message;preview=null;box.hidden=true;list.replaceChildren();}}
   finally{if(stamp===revision){pending=false;unlock();}}
  };
  return {busy:()=>pending,clear(){reset(true);confirm.disabled=review.disabled=input.disabled=role.disabled=false;}};
 }
 root.EazNBulkInvites={parse,mount};
})(globalThis);
