const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const elements=new Map();
function element(id){
 if(!elements.has(id))elements.set(id,{value:'',hidden:false,open:false,addEventListener(){},removeAttribute(){},
 replaceChildren(){},showModal(){this.open=true}});
 return elements.get(id);
}
const context=vm.createContext({document:{getElementById:element},Date,Intl,URL,Map,Set});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../frontend/assets/actions.js'),'utf8'),context);
const parse=vm.runInContext('directMail.parse',context),cancel=vm.runInContext('cancelMeetings.route',context),
 discard=vm.runInContext('discardDraft.route',context);
const mail=parse('Send an email to test@example.org subject: Update body: Hello there');
assert.equal(mail.to,'test@example.org');assert.equal(mail.subject,'Update');assert.equal(mail.body,'Hello there');
assert.equal(parse('Show my latest emails'),null);
assert.ok(cancel('Cancel my Review meeting tomorrow'));assert.equal(element('cancelTitle').value,'Review');
assert.ok(discard('Delete draft titled Review'));assert.equal(element('discardTitle').value,'Review');
assert.equal(discard('Show my emails'),false);
console.log('Direct mail and cancellation routing passed');
