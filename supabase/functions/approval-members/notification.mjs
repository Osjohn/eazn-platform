const from = "EazN <noreply@eazn.com.ng>";
const subject = "You’re invited to an EazN workspace";
const url = "https://eazn.com.ng/";
const email = /^[^\s<>,@]+@[^\s<>,@]+\.[^\s<>,@]+$/u;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function notifySavedInvite(invite, {key, send=fetch}={}) {
 if (!invite?.newly_created || !uuid.test(invite.id ?? "") ||
     !["reviewer","requester"].includes(invite.role) ||
     typeof invite.email !== "string" || invite.email.length > 254 || !email.test(invite.email))
  return "not_sent";
 if (!key) return "not_configured";
 const body = {
  from, to:[invite.email], subject,
  text:"You’ve been invited to join an approvals workspace on EazN as a "+invite.role+
       ".\n\nOpen "+url+" and sign in with the email address that received this message. " +
       "Go to Approvals → Organization settings → Your invitations to review and accept. "+
       "If you weren’t expecting this, you can ignore it."
 };
 try {
  const r=await send("https://api.resend.com/emails",{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
   headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"eazn-approval-invite/"+invite.id},
   body:JSON.stringify(body)
  });
  if(!r.ok)return "not_sent";
  const data=await r.json();
  return typeof data.id==="string" && data.id ? "submitted" : "not_confirmed";
 }catch{return "not_confirmed";}
}
