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
