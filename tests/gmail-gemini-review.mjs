import assert from "node:assert/strict";
const env=new Map([["SUPABASE_URL","https://fixture.invalid"],["SUPABASE_SERVICE_ROLE_KEY","fixture"],
 ["EAZN_PAID_GEMINI_KEY","fixture"],["EAZN_GMAIL_GEMINI_MODEL","gemini-fixture"]]);
let handler, outgoing=[],quota=true;
globalThis.Deno={env:{get:name=>env.get(name)},serve:fn=>{handler=fn}};
globalThis.fetch=async (url,options)=>{
 if(url.endsWith("/auth/v1/user"))return Response.json({id:"fixture-user"});
 if(url.endsWith("/rpc/eazn_allow_gmail_ai_review"))return Response.json(quota);
 outgoing.push(JSON.parse(options.body));
 return Response.json({candidates:[{content:{parts:[{text:JSON.stringify([
  {index:0,category:"reply",reason:"Question",draft:"Thanks for your question."}
 ])}]}}]});
};
await import("../supabase/functions/gmail-gemini-review/index.js");
const post=async params=>handler(new Request("https://fixture.invalid",{method:"POST",
 headers:{origin:"https://eazn.com.ng",authorization:"Bearer fixture"},body:JSON.stringify(params)}));
const messages=[{subject:"Contact person@example.com",excerpt:"Could you confirm https://example.com? Ref 123455."}];
assert.equal((await post({action:"classify",consent:true,messages})).status,503);
env.set("EAZN_GMAIL_GEMINI_APPROVED","true");
assert.equal((await post({action:"classify",consent:false,messages})).status,400);
assert.equal(outgoing.length,0);
quota=false;
assert.equal((await post({action:"classify",consent:true,messages})).status,429);
quota=true;
const good=await post({action:"classify",consent:true,messages});
assert.equal((await good.json()).results[0].category,"reply");
const modelInput=outgoing[0].contents[0].parts[0].text;
assert.doesNotMatch(modelInput,/person@example|https:\/\/example|123455/);
assert.match(modelInput,/\[email\]/);
console.log("Gemini inbox gate, consent, quota, classification and redaction passed");
