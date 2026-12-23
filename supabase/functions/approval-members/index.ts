import { workspaceAllowed } from "./workspace-access.js";
import {bulkInviteRequest} from "./bulk-invite.mjs";
const origin="https://eazn.com.ng";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type","Cache-Control":"no-store"};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const shapes:Record<string,string[]>={list:[],create:["id","name"],members:["org"],export:["month","org"],invite:["email","org","role"],invite_email:["email","org","role"],
 accept:["id"],decline:["id"],cancel_invite:["id","org"],role:["id","org","role"],remove:["id","org"]};
Deno.serve(async req=>{
 if(req.headers.get("Origin")!==origin)return json({},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return json({},405);
 try{
  const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!base||!key)return json({},503);
  const authorization=req.headers.get("Authorization")||"";
  if(!authorization.startsWith("Bearer ")||authorization.length>10000)return json({},401);
  const auth=await fetch(base+"/auth/v1/user",{redirect:"error",signal:AbortSignal.timeout(8000),headers:{Authorization:authorization,apikey:key}});
  if(!auth.ok)return json({},401);
  const actor=(await auth.json()).id;
  if(!uuid.test(actor||""))return json({},401);
  if(!await workspaceAllowed(base,key,actor))return json({error:"Workspace access is required."},403);
  const stream=req.body?.getReader(),chunks:Uint8Array[]=[];
  if(!stream)return json({},400);
  let size=0;
  for(;;){const {value,done}=await stream.read();if(done)break;size+=value.length;if(size>35000){await stream.cancel();return json({},413)}chunks.push(value)}
  const payload=JSON.parse(await new Blob(chunks).text());
  if(payload?.action==="invite_bulk"){
   const batch=bulkInviteRequest(payload);
   if(!batch)return json({error:"Enter 1–100 valid employee emails and roles."},400);
   const response=await fetch(base+"/rest/v1/rpc/eazn_save_invites_with_email",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(12000),
    headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
    body:JSON.stringify({p_actor:actor,p_org:batch.org,p_rows:batch.rows,p_bulk:true})
   });
   if(!response.ok)return json({error:"Could not confirm the batch. Refresh the member list before retrying."},503);
   const result=await response.json();
   if(result?.ok!==true)return json({error:result?.error||"Could not save the invitations."},400);
   return json(result);
  }
  if(!payload||typeof payload.action!=="string"||!Object.hasOwn(shapes,payload.action))
   return json({error:"Invalid action."},400);
  if(size>4096)return json({},413);
  const {action,...data}=payload;
  if(Object.keys(data).sort().join(",")!==shapes[action].join(",")||Object.values(data).some(v=>typeof v!=="string"||v.length>254)
     ||["id","org"].some(k=>Object.hasOwn(data,k)&&!uuid.test(data[k])))return json({error:"Invalid member details."},400);
  if(action==="export"){
   const response=await fetch(base+"/rest/v1/rpc/eazn_export_approval_month",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
    body:JSON.stringify({p_actor:actor,p_org:data.org,p_month:data.month})
   });
   if(!response.ok)return json({error:"Couldn’t export approval history."},503);
   return json(await response.json());
  }
  if(action==="accept"||action==="decline"){
   const response=await fetch(base+"/rest/v1/rpc/eazn_respond_to_workspace_invite",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{apikey:key,Authorization:authorization,"Content-Type":"application/json"},
    body:JSON.stringify({p_id:data.id,p_accept:action==="accept"})
   });
   if(!response.ok)return json({error:"Could not confirm the invitation response."},503);
   return json(await response.json());
  }
  if(action==="invite_email"){
   const response=await fetch(base+"/rest/v1/rpc/eazn_save_invites_with_email",{
     method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
     headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
     body:JSON.stringify({p_actor:actor,p_org:data.org,p_rows:[{email:data.email,role:data.role}],p_bulk:false})
   });
   if(!response.ok)return json({error:"Could not confirm the invite. Refresh Members before retrying."},503);
   return json(await response.json());
  }
  const response=await fetch(base+"/rest/v1/rpc/eazn_manage_approval_members",{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
   headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
   body:JSON.stringify({p_actor:actor,p_cmd:action,p_data:data})
  });
  if(!response.ok)return json({error:"Could not complete the member action."},503);
  const result=await response.json();
  if(action==="members"&&!result?.error){
   try{
    const states=await fetch(base+"/rest/v1/rpc/eazn_approval_email_status",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
      headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
      body:JSON.stringify({p_actor:actor,p_org:data.org})
    });
    if(states.ok)result.email_states=await states.json();
   }catch{}
  }
  return json(result);
 }catch{return json({error:"Could not complete the member action."},503)}
});
