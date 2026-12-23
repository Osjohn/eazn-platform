import {sendQueuedApprovalEmail} from "./email.mjs";
const tokenShape=/^[0-9a-f]{64}$/;
Deno.serve(async req=>{
 if(req.method!=="POST")return Response.json({},405);
 const secret=req.headers.get("x-eazn-worker")||"";
 if(!tokenShape.test(secret))return Response.json({},401);
 const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
       mailKey=Deno.env.get("EAZN_INVITE_RESEND_KEY");
 if(!base||!key||!mailKey)return Response.json({},503);
 const rpc=(name:string,params:Record<string,unknown>)=>fetch(base+"/rest/v1/rpc/"+name,{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
   headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
   body:JSON.stringify({p_secret:secret,...params})
 });
 let completed=0;
 try{
  for(let n=0;n<4;n++){
   const claim=await rpc("eazn_claim_queued_approval_email",{});
   if(!claim.ok)return Response.json({},claim.status===403||claim.status===401?401:503);
   const job=await claim.json();
   if(!job)break;
   const result=await sendQueuedApprovalEmail(job,{key:mailKey});
   const finish=await rpc("eazn_finish_queued_approval_email",{p_invite:job.id,p_attempt:job.attempt_id,p_result:result});
   if(!finish.ok||await finish.json()!==true)return Response.json({completed},503);
   completed++;
   if(result==="rate_limited")break;
   if(n<3)await new Promise(resolve=>setTimeout(resolve,650));
  }
  return Response.json({completed});
 }catch{return Response.json({completed},503);}
});
