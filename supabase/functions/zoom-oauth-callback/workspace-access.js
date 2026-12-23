export async function workspaceAllowed(base,key,user,fetcher=fetch){
  if(typeof user!=='string'||!(/^[0-9a-f-]{36}$/i.test(user))) return false;
  try{
    const response=await fetcher(base+'/rest/v1/rpc/eazn_workspace_allowed_for_service',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
      headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({p_user:user})
    });
    return response.ok&&(await response.json())===true;
  }catch{return false;}
}
