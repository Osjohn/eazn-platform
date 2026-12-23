const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const address=/^[^\s<>,@]+@[^\s<>,@]+\.[^\s<>,@]+$/u;
const roles=["requester","reviewer"];
const validEmail=email=>typeof email==="string"&&email.length<=254&&address.test(email);
export function bulkInviteRequest(payload){
 if(Object.keys(payload).sort().join(",")!=="action,org,rows"||
    typeof payload.org!=="string"||!uuid.test(payload.org)||
    !Array.isArray(payload.rows)||payload.rows.length<1||payload.rows.length>100)return null;
 const rows=[];
 for(const row of payload.rows){
  if(!row||typeof row!=="object"||Object.keys(row).sort().join(",")!=="email,role"||
     typeof row.email!=="string"||!roles.includes(row.role))return null;
  const email=row.email.trim().toLowerCase();
  if(!validEmail(email))return null;
  rows.push({email,role:row.role});
 }
 return {org:payload.org,rows};
}
export async function notifyBulkInvites(delivery,{key,send=fetch}={}){
 const attempted=Array.isArray(delivery)?delivery.length:0;
 if(!attempted)return {submitted:0,unconfirmed:0,failed:0};
 if(!key||attempted>10||delivery.some(i=>!i.newly_created||!uuid.test(i.id??"")||!validEmail(i.email)||!roles.includes(i.role)))
  return {submitted:0,unconfirmed:0,failed:attempted};
 try{
  const response=await send("https://api.resend.com/emails/batch",{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(5500),
   headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"eazn-approval-batch/"+delivery[0].id},
   body:JSON.stringify(delivery.map(i=>({from:"EazN <noreply@eazn.com.ng>",to:[i.email],subject:"You’re invited to an EazN workspace",
     text:"You’ve been invited to join an approvals workspace on EazN as a "+i.role+
         ".\n\nOpen https://eazn.com.ng/ and sign in with the email that received this message. "+
         "Go to Approvals → Organization settings → Your invitations to review and accept. "+
         "If you weren’t expecting this, you can ignore it."
   })))
  });
  if(!response.ok){
   return response.status>=500?{submitted:0,unconfirmed:attempted,failed:0}:{submitted:0,unconfirmed:0,failed:attempted};
  }
  const data=await response.json();
  if(!Array.isArray(data.data)||data.data.length!==attempted||data.data.some(i=>typeof i?.id!=="string"||!i.id))
   return {submitted:0,unconfirmed:attempted,failed:0};
  return {submitted:attempted,unconfirmed:0,failed:0};
 }catch{return {submitted:0,unconfirmed:attempted,failed:0};}
}
