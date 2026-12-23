const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const email=/^[^\s<>,@]+@[^\s<>,@]+\.[^\s<>,@]+$/u;
export async function sendQueuedApprovalEmail(job,{key,send=fetch}={}){
 if(!key||!uuid.test(job?.id??"")||!uuid.test(job?.attempt_id??"")||!["requester","reviewer"].includes(job.role)
    ||typeof job.email!=="string"||job.email.length>254||!email.test(job.email))return "failed";
 try{
  const response=await send("https://api.resend.com/emails",{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(5000),
   headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"eazn-approval-invite/"+job.id},
   body:JSON.stringify({from:"EazN <noreply@eazn.com.ng>",to:[job.email],subject:"You’re invited to an EazN workspace",
     text:"You’ve been invited to join an approvals workspace on EazN as a "+job.role+
         ".\n\nOpen https://eazn.com.ng/ and sign in with the email that received this message. "+
         "Go to Approvals → Organization settings → Your invitations to review and accept. "+
         "If you weren’t expecting this, you can ignore it."})
  });
  if(response.status===429)return "rate_limited";
  if(response.status>=500||response.status===408||response.status===409)return "uncertain";
  if(!response.ok)return "failed";
  const receipt=await response.json();
  return typeof receipt.id==="string"&&receipt.id?"submitted":"uncertain";
 }catch{return "uncertain";}
}
