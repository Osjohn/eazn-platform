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
assert.match(html,/if\(GENERAL_WEB_ENABLED&&!fact&&webLookup.mayNeedCurrentSource\(publicQuestion\)\)/);
for(const x of [
  "What is the current USD to NGN exchange rate?",
  "Will it rain in Lagos tomorrow?",
  "Who is the Osun State governor?",
  "Who won the Premier League matches today?",
  "What are the latest visa rules?",
  "Search the web for the new Google features",
]) assert.ok(api.inlineQuery(x),x);
for(const x of [
  "What is photosynthesis?","Hello", "What is my first meeting tomorrow?",
  "What is the latest news about our client?",
  "What is the latest news? Here are details from the client",
  "What is the latest market news about alice@example.org?",
  "Search the web for our invoices",
  "Search the web for https://example.com/products",
  "Write a report about current weather",
  "Who was governor in 2019?",
]) assert.equal(api.inlineQuery(x), null, x);
const auto=submit.indexOf("if(publicQuestion){await answerPublicInChat(prompt,publicQuestion);return;}");
assert(auto>=0);assert(auto<submit.indexOf('await db("eazn_turns", "POST"'));
assert.match(html,/if\(r.publicWeb\)\{renderInlineWebTurn\(feed,r\);continue;\}/);
assert.match(html,/function renderInlineWebTurn[\s\S]*?a.textContent="web source"/);
assert.match(html,/if\(typeof value\?\.answer!=="string"\|\|!value.answer.trim\(\)\|\|!sources.length\)/);
assert.match(html,/publicWebTurns.length=0;savedWebTurns=\[\];\s*active=null/);
assert.equal(api.followUp("What did you find earlier?"),"recall");
assert.equal(api.followUp("What was the source for that?"),"recall");
assert.equal(api.followUp("Is that still current?"),"refresh");
assert.equal(api.followUp("What is the exchange rate today?"),null);
assert.match(html,/r.thread_id===threadId&&r.query/);
assert.match(html,/answerPublicInChat\(last.query,last.query\)/);
assert.match(html,/Saved result, not a fresh search/);
for(const q of [
  "what is the stock market news at the moment",
  "How is the Nigerian stock market doing at present?",
  "What’s the stock market news now?",
  "What is the latest stock market news?",
  "What are the headlines at this time?",
  "What is the exchange rate at the moment?"
]) assert.equal(api.inlineQuery(q),q,q);
for(const q of [
  "What’s in my stock portfolio at the moment?",
  "What is our company stock situation at the moment?",
  "Should I buy shares now?",
  "What is a stock market?"
]) assert.equal(api.inlineQuery(q),null,q);

for(const x of ["What causes the seasons?", "What is photosynthesis?", "Who was governor in 2019?", "How do Python exceptions work?"]) assert.equal(api.inlineQuery(x,true),x);
for(const x of ["Who is the owner of my company?", "What appointments did I have?", "Could you draft a report?", "What is the home address of Ada in Lagos?"]) assert.equal(api.inlineQuery(x,true),null,x);
assert(submit.indexOf("const generalFact=")>submit.indexOf("const command=inbox.parse"));

for (const q of ["english premier league fixtures for today?", "EPL matches tomorrow", "Champions League fixtures tonight"]) assert.equal(api.inlineQuery(q),q,q);
for (const q of ["EPL fixtures for our clients today", "Premier League scores today? My account is private", "EPL matches today for alex@example.com"]) assert.equal(api.inlineQuery(q),null,q);

assert.equal(api.fixtureFollowUp("fixtures for tomorrow", "english premier league fixtures for today?").query,"english premier league fixtures for tomorrow");
assert.equal(api.fixtureFollowUp("what about Sunday?", "EPL fixtures today in WAT").query,"EPL fixtures for Sunday in WAT");
assert.equal(api.fixtureFollowUp("fixtures for tomorrow", "Osun State governor").clarify,true);
assert.equal(api.fixtureFollowUp("my meetings tomorrow", "EPL fixtures today"),null);
assert.equal(api.inlineQuery("EPL fixtures for 2026-12-20"),"EPL fixtures for 2026-12-20");

assert.match(html,/const GENERAL_WEB_ENABLED=false/);
assert.match(html,/id="openWebLookup" class="memory" hidden/);
assert.match(html,/function openWebLookup\(typed=""\)\{\s*if\(!GENERAL_WEB_ENABLED\)return/);
assert.match(html,/function answerPublicInChat\(prompt,question\)\{\s*if\(!GENERAL_WEB_ENABLED\)return/);
assert.match(html,/const follow=GENERAL_WEB_ENABLED\?/);
assert(submit.indexOf("General web search is off")>submit.indexOf("const command=inbox.parse"));
