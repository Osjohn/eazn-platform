const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const root=path.join(__dirname,".."),context=vm.createContext({TextDecoder,atob,URL});
for(const f of ["mail-assistance.js","queue-mail.js"])vm.runInContext(fs.readFileSync(path.join(root,"frontend","assets",f),"utf8"),context);
const [m,q]=vm.runInContext("[mailAssistance,queueMail]",context);
const mail=(id,body,extra={})=>({id,messageId:id+"-msg",title:"Quote "+id,from:"Ada <ada@example.org>",bodyContext:body,date:3,...extra});
const data=[mail("act","Hi John. Please upload the signed invoice by Friday."),mail("reply","What is your current price?"),mail("fyi","Sharing this for your records."),mail("reply","Older email: Please send the order.",{date:1,messageId:"old"}),mail("sent","Can you send the quote?",{replyState:"sent"}),mail("old","Thanks.\nOn Tuesday, Ada wrote:\n> Please upload the invoice."),mail("bot","Can you reply?",{from:"no-reply@example.org"})];
const got=q.cards(data,m.queueIntent);
assert.deepEqual(Array.from(got,x=>[x.thread,x.kind]),[["reply","reply"],["act","action"]]);
assert.match(got[1].reason,/signed invoice/);
assert.equal(got[1].due,undefined);
assert.ok(!q.cards(data,m.queueIntent,new Set([got[1].key])).some(x=>x.thread==="act"));
const queueSource=fs.readFileSync(path.join(root,"frontend/assets/queue-mail.js"),"utf8");
assert.doesNotMatch(queueSource,/briefing-reuse|Follow up now|Waiting on someone else/);
const briefingSource=fs.readFileSync(path.join(root,"frontend/assets/daily-briefing.js"),"utf8");
assert.match(briefingSource,/Gmail follow-ups/);
assert.match(briefingSource,/briefing-reuse/);
const html=fs.readFileSync(path.join(root,"frontend/index.html"),"utf8");
assert.doesNotMatch(html,/id="queueMail"/);
assert.match(html,/taskWorkspace/);
const ui=fs.readFileSync(path.join(root,"frontend/assets/work-queue.js"),"utf8");
assert.doesNotMatch(ui,/queueMail\.mount/);
console.log("Email queue: tested sorting, latest message only, genuine request vs FYI, no invented deadlines, and dismissal.");
for(const body of [
 "Your account was updated. What's next? We'll contact you shortly.",
 "Did you know our new service is out? What is the perk? It's cheaper.",
 "Just FYI. Please let us know if you have questions.",
 "What happened this week? The team shipped three updates.",
 "Please review the notes. No action is required.",
 "Please find the quote attached.",
 "Thanks for sharing the files and let me know if you need any help.",
 "Following up with our update. Can you believe it's already December?"
]) assert.equal(m.queueIntent(mail("notice",body)),null,body);
for(const body of [
 "Please upload the signed invoice.",
 "Hi John, could you please check the quote?",
 "You must submit the signed form before Friday.",
 "Kindly approve the revised amount. No reply is required."
]) assert.equal(m.queueIntent(mail("work",body))?.kind,"action",body);
for(const body of [
 "What is your current price?",
 "When can we meet?",
 "Are you available Tuesday?",
 "Please confirm whether Tuesday works.",
 "Let me know which time works for you."
]) assert.equal(m.queueIntent(mail("work",body))?.kind,"reply",body);
console.log("Strict filter: ignored FYIs, rhetorical questions, and support boilerplate; kept directed requests and questions.");
const goodUrl="https://outlook.live.com/mail/0/inbox/id/AQMk";
const mx=mail("act","Please upload the Outlook invoice.",{messageId:"abc+123/==",webLink:goodUrl});
const mix=q.cards(data,m.queueIntent,new Set(),[mx,mail("fyi","For your records."),mail("act","Older Outlook request.",{messageId:"old",date:1})]);
assert.deepEqual(Array.from(mix.filter(x=>x.kind==="action"),x=>x.provider),["Gmail","Outlook"]);
assert.equal(mix.find(x=>x.provider==="Outlook").link,goodUrl);
const hide=mix.find(x=>x.provider==="Outlook").key;
assert.deepEqual(Array.from(q.cards(data,m.queueIntent,new Set([hide]),[mx]).filter(x=>x.kind==="action"),x=>x.provider),["Gmail"]);
for(const url of ["https://outlook.live.com.evil.test/mail/0/inbox","https://outlook.live.com@evil.test/mail/","javascript:alert(1)","https://outlook.live.com/owa/?redirect=https://other.example","https://outlook.live.com/owa/?path=https://other.example"]) assert.equal(q.outlookLink(url),"");
assert.equal(q.outlookLink("https://outlook.office365.com/owa/?ItemID=abc&exvsurl=1"),"https://outlook.office365.com/owa/?ItemID=abc&exvsurl=1");
console.log("Combined email queue: source badges, provider-scoped deduplication, opt-in controls, and Outlook URL checks.");
