import {notifySavedInvite} from "./notification.mjs";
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
  const stream=req.body?.getReader(),chunks:Uint8Array[]=[];
  if(!stream)return json({},400);
  let size=0;
  for(;;){const {value,done}=await stream.read();if(done)break;size+=value.length;if(size>4096){await stream.cancel();return json({},413)}chunks.push(value)}
  const payload=JSON.parse(await new Blob(chunks).text());
  if(!payload||typeof payload.action!=="string"||!Object.hasOwn(shapes,payload.action))
   return json({error:"Invalid action."},400);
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
  const response=await fetch(base+"/rest/v1/rpc/eazn_manage_approval_members",{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
   headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
   body:JSON.stringify({p_actor:actor,p_cmd:action==="invite_email"?"invite":action,p_data:data})
  });
  if(!response.ok)return json({error:"Could not complete the member action."},503);
  const result=await response.json();
  if(action!=="invite_email"||result?.ok!==true)return json(result);
  let notification="not_configured";
  const mailKey=Deno.env.get("EAZN_INVITE_RESEND_KEY");
  if(mailKey){
   try{
    const claim=await fetch(base+"/rest/v1/rpc/eazn_claim_approval_email",{
     method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
     headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
     body:JSON.stringify({p_actor:actor,p_org:data.org,p_recipient:data.email,p_role:data.role})
    });
    if(!claim.ok)notification="not_sent";
    else{
     const invitation=await claim.json();
     notification=invitation.status||await notifySavedInvite(invitation,{key:mailKey});
    }
   }catch{notification="not_confirmed"}
  }
  return json({ok:true,notification});
 }catch{return json({error:"Could not complete the member action."},503)}
});
