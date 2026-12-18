const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const context=vm.createContext({TextDecoder,atob});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../frontend/assets/mail-assistance.js'),'utf8'),context);
const api=vm.runInContext('mailAssistance',context);
assert.equal(api.classify({from:'Ada <ada@example.org>',title:'Pricing question',text:'Could you share your pricing?'})?.reason,'Pricing inquiry');
assert.equal(api.classify({from:'no-reply@example.org',title:'Account update',text:'Can you confirm?'}),null);
assert.equal(api.classify({from:'Ada <ada@example.org>',title:'FYI',text:'The files are in the folder.'}),null);
assert.equal(api.requestsAction('Thanks. Could you complete the form?'),true);
assert.equal(api.requestsAction('Thanks for sending the details.'),false);
console.log('Gmail inquiry suggestions and follow-up detection passed');

const review=api.classify({from:'Olusegun <olusegun@example.org>',title:'Review procurement orders',text:'Please review the procurement orders.'});
assert.match(review.body,/^Hi Olusegun,/);
assert.match(review.body,/procurement orders/);
assert.match(review.body,/review/i);
assert.match(api.classify({from:'"Ade, Amina" <amina@example.org>',title:'Inquiry',text:'Could you review the budget?'}).body,/^Hi Amina,[\s\S]*budget/);
assert.match(api.classify({from:'plain@example.org',title:'Review procurement orders',text:'Please review the orders.'}).body,/^Hi,/);
assert.match(api.classify({from:'=?UTF-8?B?T2x1c2VndW4=?= <o@example.org>',title:'Procurement orders',text:'Kindly review the orders.'}).body,/^Hi Olusegun,/);
assert.equal(api.classify({from:'evil@example.org',title:'Newsletter',text:'Please review this.'}),null);
console.log('Personalized names, topics, encoded headers and safe fallbacks passed');
const contextual=api.classify({from:'Olusegun <olu@example.org>',title:'eazn Follow Up Test 2',
 bodyContext:'Hi John,\nPlease review the procurement order for the office laptops.\nBest, Olusegun'});
assert.match(contextual.body,/procurement order for the office laptops/i);
assert.doesNotMatch(contextual.body,/eazn Follow Up Test 2/i);
const complaint=api.classify({from:'Ada <ada@example.org>',title:'Test 9',
 bodyContext:'My blender arrived damaged. My order number is 12345.'});
assert.equal(complaint.reason,'Customer complaint');
assert.match(complaint.body,/^Hi Ada,[\s\S]*sorry[\s\S]*blender/i);
assert.match(complaint.body,/replacement or refund options/i);
assert.doesNotMatch(complaint.body,/share your order number/i);
const noTopic=api.classify({from:'Ada <ada@example.org>',title:'eazn Follow Up Test 2',bodyContext:'Please confirm.'});
assert.doesNotMatch(noTopic.body,/Follow Up Test/);
assert.equal(api.classify({from:'Ada <ada@example.org>',title:'Policy',bodyContext:'Please review the complaint policy.'}).reason,'Review requested');
console.log('Body-based topics and empathetic complaint drafts passed');

const fixture={title:'Hangout',messageId:'fixture',replyProof:'fixture-proof',from:'Morgan <sender@example.org>'};
const hangout='Yo Jamie! The hangout was awesome!!! Thanks for getting everyone out of their shells! when can we do this again, let me know... I promise I will behave next time 😃! Best Dan Example';
const friendly=api.classify({...fixture,bodyContext:hangout});
assert.match(friendly.body,/^Hey Dan,[\s\S]*hangout[\s\S]*open up[\s\S]*What days work for you\?[\s\S]*hold you to that promise/i);
assert.equal(api.hasUnanswered(friendly.body),false);
assert.equal(friendly.recipient,'sender@example.org');
assert.doesNotMatch(friendly.body,/Morgan|Jamie|Example/);
const wrongName=api.classify({...fixture,bodyContext:'Could you confirm the delivery date?\n\nBest,\nDan Example\n\nOn Wed, Someone wrote:\n> Regards,\n> Jamie Sample'});
assert.match(wrongName.body,/^Hi Dan,[\s\S]*delivery timing/);
assert.equal(api.hasUnanswered(wrongName.body),false);
assert.equal(wrongName.reviewDetails,true);
assert.equal(api.hasUnanswered('Hi Dan,\n\nDelivery is set for Tuesday.'),false);
const multi=api.classify({...fixture,bodyContext:'Can you review the procurement order for the office laptops? What is the lead time and can you confirm the delivery address?\nRegards,\nAmaka'});
assert.match(multi.body,/Hi Amaka,[\s\S]*office laptops[\s\S]*expected turnaround[\s\S]*verify the delivery address/i);
const complaintExtra=api.classify({...fixture,bodyContext:'My blender arrived damaged. Can you issue a refund? How long does processing take? Order #NK123. Thanks, Ada'});
assert.match(complaintExtra.body,/Hi Ada,[\s\S]*sorry[\s\S]*replacement or refund options[\s\S]*expected turnaround/i);
assert.doesNotMatch(complaintExtra.body,/share your order number|refund has been approved/i);
let opened;
context.openDraft=(...args)=>{opened=args};
context.document={createElement:()=>({})};
const row={append(...children){this.children=children}};
api.decorate(row,{...fixture,bodyContext:hangout});
assert.equal(row.children[1].textContent,'Review suggested reply');
row.children[1].onclick();
assert.equal(opened[0],'email');
assert.equal(opened[1],friendly.body);
assert.equal(opened[2].to,'sender@example.org');
assert.equal(opened[2].replyProof,'fixture-proof');
api.decorate(row,{...fixture,bodyContext:'Hey John, I’m sharing the banana bread recipe.\nBest, Dan'});
assert.equal(row.children[1].textContent,'Draft a reply');
row.children[1].onclick();
assert.match(opened[1],/^Hey Dan,[\s\S]*banana bread recipe/);
console.log('Friendly, multi-question, quoted-signature and review entry points passed');

const weekend=api.classify({...fixture,title:"How was your weekend?",bodyContext:"Hi John,\n\nHow was your weekend?\n\nBest,\nSam"});
assert.equal(weekend.reason,"Friendly check-in");
assert.match(weekend.body,/^Hi Sam,\n\nMy weekend was awesome\. Thanks for checking in! How did yours go\?/);
assert.equal(api.hasUnanswered(weekend.body),false);
assert.equal(weekend.weekendStarter,true);
assert.doesNotMatch(weekend.body,/I had a|I spent|Change it if/i);
api.decorate(row,{...fixture,title:"How was your weekend?",bodyContext:"Hi John,\n\nHow was your weekend?\n\nBest,\nSam"});
row.children[1].onclick();
assert.equal(opened[2].weekendStarter,true);
const draftUi=fs.readFileSync(path.join(__dirname,"../frontend/assets/drafts.js"),"utf8");
assert.match(draftUi,/Suggested weekend answer/);
for(const checkIn of ["Hey John, how are you doing?","Hope all’s well. How did your week go?","Did you have a nice weekend?"]){
 const draft=api.classify({...fixture,bodyContext:checkIn});
 assert.ok(draft,checkIn);
 assert.equal(api.hasUnanswered(draft.body),false,checkIn);
}
const mixed=api.classify({...fixture,bodyContext:"How was your weekend? Could you confirm the delivery date?"});
assert.match(mixed.body,/good to hear from you/i);
assert.match(mixed.body,/check the delivery timing/);
assert.doesNotMatch(mixed.body,/Add your answer: How was your weekend|My weekend was awesome/);
const notSocial=api.classify({...fixture,bodyContext:"How was your weekend shift? Can you confirm the hours you worked?"});
assert.equal(api.hasUnanswered(notSocial.body),false);
assert.equal(notSocial.reviewDetails,true);
console.log("Friendly check-ins draft complete natural replies without inventing user facts or skipping substantive questions.");
const loss=api.classify({...fixture,title:"A family update",bodyContext:"Hi John,\nMy mum passed away yesterday. I wanted to let you know.\nBest,\nSam"});
assert.equal(loss.reason,"Condolence reply");
assert.match(loss.body,/^Hi Sam,[\s\S]*sorry for your loss/);
assert.equal(api.hasUnanswered(loss.body),false);
const support=api.classify({...fixture,title:"My condolences",bodyContext:"I’m sorry to hear about your loss.\nBest,\nSam"});
assert.match(support.body,/Thank you for your kind words/);
assert.doesNotMatch(support.body,/sorry for your loss/);
const accident=api.classify({...fixture,bodyContext:"I lost my dad's invoice. Can you resend the document?"});
assert.notEqual(accident.reason,"Condolence reply");
const damage=api.classify({...fixture,bodyContext:"My blender arrived damaged. Could you arrange a replacement?\nBest,\nAda"});
assert.match(damage.body,/sorry your blender arrived damaged[\s\S]*share your order number[\s\S]*replacement or refund options/i);
assert.doesNotMatch(damage.body,/approved|Add your answer/i);
console.log("Condolences cover bereavement and incoming sympathy; damaged-product drafts address the issue without promising a remedy.");

for(const [message,expected] of [
 ["Please upload the signed invoice and confirm once it’s uploaded.",/upload the signed invoice shortly and let you know once it’s done/i],
 ["Can you confirm the price for the office chairs?",/check the pricing/i],
 ["Could you send your availability next week?",/check my calendar/i],
 ["Can you share the order status?",/check the order status/i],
 ["Could you confirm what happened?",/give you a clear answer/i]
]){
 const suggested=api.classify({...fixture,bodyContext:message});
 assert.ok(suggested,message);
 assert.match(suggested.body,expected,message);
 assert.doesNotMatch(suggested.body,/Add your answer|main point needs|I’ve attached/i,message);
}
console.log("Generated drafts use concrete next steps instead of placeholders across business, inbox and social cases.");

const asDraft=bodyContext=>api.classify({...fixture,bodyContext});
const nora=asDraft("Hi, the blender arrived with a cracked jar. Can I return it for a refund, and do you need photos? Thanks, Nora.");
assert.match(nora.body,/^Hi Nora,[\s\S]*sorry[\s\S]*return and refund[\s\S]*photo/i);
assert.doesNotMatch(nora.body,/approved|processed|Add your answer/i);
const lee=asDraft("Please send the signed invoice and confirm when it will be available.");
assert.match(lee.body,/check whether the signed invoice is ready and confirm when I can send it/i);
assert.doesNotMatch(lee.body,/already|currently working|attached|today|tomorrow/i);
const three=asDraft("Can you confirm pricing for twelve laptops, lead time and whether setup is included? Thanks, Pat.");
assert.match(three.body,/check the pricing/i);
assert.match(three.body,/check the expected turnaround/i);
assert.match(three.body,/confirm whether setup is included/i);
assert.equal(three.reviewDetails,true);
assert.equal(asDraft("FYI, we received the documents. No reply needed."),null);
console.log("Held-out drafts address photos, returns, refunds, invoice uncertainty, and multi-part procurement.");

const riverside=asDraft("Hi John, Please upload the signed invoice for the Riverside office purchase and confirm once it's uploaded.");
assert.match(riverside.body,/upload the signed invoice for the Riverside office purchase shortly and let you know once it’s done\./);
assert.doesNotMatch(riverside.body,/about the once|send it|attached|already uploaded/i);
const genericClause=asDraft("Please confirm once the work is complete.");
assert.doesNotMatch(genericClause.body,/about the once/i);

assert.doesNotMatch(asDraft("Please upload the signed invoice if the finance team has approved it.").body,/shortly/i);

for (const [body,expected] of [
 ["Please review the quarterly operations report.",/I’ll review the quarterly operations report and follow up with my feedback/i],
 ["Could you share the meeting notes?",/I’ll share the meeting notes with you/i],
 ["Kindly update the onboarding checklist and let me know once it’s done.",/I’ll update the onboarding checklist and let you know once it’s done/i],
 ["Please submit the onboarding form.",/I’ll submit the onboarding form/i],
 ["Can you prepare the board presentation?",/I’ll prepare the board presentation/i],
 ["Please approve the purchase order.",/review the details before making a decision/i],
 ["Could you send a quote and confirm the delivery date?",/check the pricing[\s\S]*check the delivery timing/i],
 ["Please sign the vendor agreement.",/review the agreement/i],
 ["Please send the confidential client report.",/check what I’m able to share/i],
 ["Please send the report if we receive legal approval.",/look into what you’ve asked/i],
 ["Could you send our account password?",/look into the access issue/i],
]){
 const result=asDraft(body);
 assert.ok(result,body);
 assert.match(result.body,expected,body);
 assert.doesNotMatch(result.body,/I’ve attached|I’ve approved|I’ve sent|Add your answer/i,body);
}
