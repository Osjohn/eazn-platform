const {test} = require("node:test");
const assert = require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const root=path.resolve(__dirname,"..");
const src=name=>fs.readFileSync(path.join(root,"supabase/functions/web-answer",name),"utf8");
const esm=code=>"data:text/javascript;base64,"+Buffer.from(code).toString("base64");
const authority=import(esm(src("authority.js")));
const mod=import(esm(src("index.js").replace("./authority.js",esm(src("authority.js"))).replace("./fixtures.js",esm(src("fixtures.js").replace("./fixture-snapshot.js",esm(src("fixture-snapshot.js")))))));
const sample={answer:"The Earth's axial tilt causes its seasons.",results:[{score:.98,url:"https://spaceplace.nasa.gov/seasons/en/",title:"NASA",content:"Earth's tilted axis changes which hemisphere gets more direct sunlight."}]};
test("Only meaningful HTTPS results support a returned answer",async()=>{
 const {answerFromSearch}=await mod;
 assert.equal(answerFromSearch(sample).sources[0].url,sample.results[0].url);
 for (const url of ["javascript:alert(1)","https://user@website.com","http://website.com","https://192.168.0.1","https://mail.internal"]) {
  assert.deepEqual(answerFromSearch({...sample,results:[{...sample.results[0],url}]}),{answer:null,sources:[]});
 }
 assert.deepEqual(answerFromSearch({...sample,results:[{...sample.results[0],score:.04}]}),{answer:null,sources:[]});
});
test("Authenticated route sends only a selected public question and uses basic search",async()=>{
 const {handle}=await mod;
 let calls=[];
 const opts={env:k=>({SUPABASE_URL:"https://project.example.invalid",SUPABASE_ANON_KEY:"anon",EAZN_TAVILY_API_KEY:"fake-server-only-key"}[k]),now:()=>10000,fetcher:async(url,settings)=>{
  calls.push({url,settings});
  return url.endsWith("/auth/v1/user") ? Response.json({id:"user",role:"authenticated"}) : Response.json(sample);
 }};
 const request=(body,auth=true,origin="https://eazn.com.ng")=>new Request("https://project.example.invalid/functions/v1/web-answer",{method:"POST",headers:{"content-type":"application/json",origin,...auth&&{authorization:"Bearer example.placeholder.value"}},body:JSON.stringify(body)});
 assert.equal((await handle(request({query:"What causes the seasons?"},false),opts)).status,401);
 assert.equal((await handle(request({query:"What causes the seasons?"},true,"https://other.example"),opts)).status,403);
 assert.equal(calls.length,0);
 assert.equal((await handle(request({query:"Ask someone@example.com"}),opts)).status,400);
 assert.equal((await handle(request({query:"What causes the seasons?",calendar:"private"}),opts)).status,400);
 assert.equal(calls.filter(x=>x.url.includes("tavily")).length,0);
 const ok=await handle(request({query:"What causes the seasons?"}),opts);
 assert.equal(ok.status,200);
 assert.equal((await ok.json()).sources[0].url,sample.results[0].url);
 const call=calls.at(-1);
 assert.equal(call.settings.headers.authorization,"Bearer fake-server-only-key");
 const payload=JSON.parse(call.settings.body);
 assert.equal(payload.query,"What causes the seasons?");assert.equal(payload.search_depth,"basic");assert.equal(payload.auto_parameters,false);
 assert.ok(!JSON.stringify(payload).includes("user"));
 assert.equal((await handle(request({query:"What causes tides?"}),opts)).status,429);
});
test("UI labels the real link and sends only the question after Search",()=>{
 const html=fs.readFileSync(path.join(root,"frontend/index.html"),"utf8");
 assert.match(html,/lookupButton.onclick=async/);
 assert.match(html,/JSON.stringify\(\{query:question\}\)/);
 assert.match(html,/a.textContent="web source"/);
 assert.match(html,/paragraph.textContent=result.answer/);
 assert.match(html,/if\(webLookup.explicitlyRequested\(prompt\)\)\{closeMobile\(\);openWebLookup\(prompt\);return;\}/);
});
test("Chat history is written by the server from the verified owner; Tavily sees only the public query",async()=>{
  const {handle}=await mod; const calls=[];
  const thread="00000000-0000-4000-8000-000000000003";
  const payload={query:"What causes the seasons?",thread_id:thread};
  const request=()=>new Request("https://project.example.invalid/functions/v1/web-answer",{method:"POST",
    headers:{"content-type":"application/json",authorization:"Bearer example.placeholder.value"},body:JSON.stringify(payload)});
  let owner="verified-owner";
  const opts={env:k=>({SUPABASE_URL:"https://project.example.invalid",SUPABASE_ANON_KEY:"anon",SUPABASE_SERVICE_ROLE_KEY:"fixture-only",EAZN_TAVILY_API_KEY:"fixture"}[k]), now:()=>19000,
    fetcher:async(url,settings)=>{
      calls.push({url,settings});
      if(url.endsWith("/auth/v1/user"))return Response.json({id:owner,role:"authenticated"});
      if(url.includes("tavily"))return Response.json(sample);
      return Response.json([{id:"saved-row",checked_at:"2026-12-18T12:00:00Z"}]);
    }};
  const response=await handle(request(),opts);
  assert.equal((await response.json()).saved_id,"saved-row");
  const tavily=JSON.parse(calls[1].settings.body);
  assert.equal(tavily.query,payload.query);
  assert.equal(tavily.thread_id,undefined);
  assert.equal(tavily.user_id,undefined);
  const stored=JSON.parse(calls[2].settings.body);
  assert.equal(stored.user_id,owner);
  assert.equal(stored.thread_id,thread);
  assert.equal(stored.sources[0].url,sample.results[0].url);
  assert.ok(Date.parse(stored.checked_at)>0);
});

test("Primary-source registry narrows official sources by topic and country",async()=>{
 const {authorityFor,trustedResultUrl}=await authority;
 for(const [q,domain] of [["Osun State governor","osunstate.gov.ng"],["Nigeria election results","inecnigeria.org"],["UK election results","electoralcommission.org.uk"],["English Premier League fixtures","premierleague.com"],["Islamabad unknown",""],["Python exceptions","python.org"],["weather in Lagos","nimet.gov.ng"],["Malaria symptoms","who.int"],["Naira exchange rate","cbn.gov.ng"],["Canada visa","canada.ca"]]){
  const a=authorityFor(q);
  if(domain) assert.ok(a.domains.includes(domain),q);
  else assert.equal(a.domains.length,0,q);
 }
 for(const u of ["https://www.uefa.com.evil.com/page","https://uefa.com@evil.com","http://uefa.com"])assert.equal(trustedResultUrl(u,["uefa.com"]),false);
 assert.equal(trustedResultUrl("https://www.uefa.com/news",["uefa.com"]),true);
});

test("Tomorrow, a named day, and a date keep official fixtures even when the live feed is offline",async()=>{
 const {handle}=await mod;
 const providerTrips=[];
 let ts=Date.parse("2026-12-19T09:01:00Z");
 const deps={now:()=>ts+=10000,env:k=>({SUPABASE_URL:"https://project.supabase.co",SUPABASE_ANON_KEY:"mock",SB_REGION:"eu-central-1"}[k]),fetcher:async(url,init)=>{
  if(url.endsWith("/auth/v1/user"))return Response.json({id:"fixture-test",role:"authenticated"});
  if(url.startsWith("https://project.supabase.co/functions/")){providerTrips.push([url,JSON.parse(init.body)]);return Response.json({answer:null,sources:[]});}
  return new Response("",{status:503});
 }};
 const request=q=>new Request("https://project.supabase.co/functions/v1/web-answer",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer example.placeholder.value"},body:JSON.stringify({query:q})});
 for(const q of ["Premier League fixtures for tomorrow","EPL fixtures Sunday","EPL fixtures on 2026-12-20"]){
  const data=await (await handle(request(q),deps)).json();
  assert.match(data.answer,/14:00 .* Nottingham Forest vs Everton/);assert.match(data.answer,/16:30 .* Arsenal vs Manchester United/);
  assert.equal(data.checked_at,"2026-12-19T08:59:12Z");
 }
 assert.equal(new URL(providerTrips[0][0]).searchParams.get("forceFunctionRegion"),"eu-west-2");
 assert.deepEqual(Object.keys(providerTrips[0][1]),["query"]);
 ts=Date.parse("2026-12-20T09:01:00Z");assert.equal((await (await handle(request("EPL fixtures today"),deps)).json()).answer,null);
});
