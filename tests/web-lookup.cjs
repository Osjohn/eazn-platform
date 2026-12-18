const fs=require("node:fs"),assert=require("node:assert/strict"),vm=require("node:vm"),path=require("node:path");
const root=path.join(__dirname,".."),c=vm.createContext({URL});
vm.runInContext(fs.readFileSync(path.join(root,"frontend/assets/web-lookup.js"),"utf8"),c);
const api=vm.runInContext("webLookup",c);
for(const x of [
 "Is the Osun State governor in his second term?",
 "Who is the Osun State governor?",
 "Did the Osun state governor resume his second term already?",
 "What is the current USD to NGN exchange rate?",
 "What is 50 dollars in naira?",
 "Who won the Premier League matches today?",
 "How much does n8n cost?",
 "What is the weather in Osogbo today?",
 "What are the latest visa rules?"
])assert.equal(api.mayNeedCurrentSource(x),true,x);
for(const x of [
 "Who was governor in 2019?", "Who is the governor in the 2019 case study?",
 "Show my latest emails","Plan my next meeting", "Remember that my favorite colour is purple",
 "Write a message about the current exchange rate",
 "What is Ada's favorite color?", "Tell me the latest score for jane@example.org"
])assert.equal(api.mayNeedCurrentSource(x),false,x);
assert.equal(api.searchURL("Find jane@example.org"),null);
assert.equal(api.searchURL("my api key is abc"),null);
assert.equal(api.searchURL("+234 810 111 1234"),null);
const result=new URL(api.searchURL("Search the web for Nigeria election rules & timetable?"));
assert.equal(result.origin,"https://www.google.com");
assert.equal(result.searchParams.get("q"),"Nigeria election rules & timetable?");
const html=fs.readFileSync(path.join(root,"frontend/index.html"),"utf8");
const send=html.indexOf('$("send").onsubmit');
assert(html.indexOf('if(webLookup.explicitlyRequested',send)<html.indexOf('await db("eazn_turns", "POST"',send));
assert.match(html,/id="publicWebLink" class="primary" target="_blank" rel="noopener noreferrer" hidden/);
console.log("Public freshness, private-context separation and voluntary search tests passed");

for(const x of ["What is photosynthesis?", "Is the Osun State governor in his second term?", "How much does n8n cost?", "What is the latest exchange rate?", "What can I search on Google?"]){
  assert.equal(api.explicitlyRequested(x),false,x);
}
for(const x of ["Search the web for the new Google features","Check online for Osun election results","Look up on Google: Nigeria news"]){
  assert.equal(api.explicitlyRequested(x),true,x);
}
assert.equal(api.explicitlyRequested("Search the web for test@example.org"),false);
const submit=html.slice(send,html.indexOf("const upsert",send));
assert.doesNotMatch(submit,/mayNeedCurrentSource/);
assert.match(html,/if\(!fact&&webLookup.mayNeedCurrentSource\(publicQuestion\)\)/);
