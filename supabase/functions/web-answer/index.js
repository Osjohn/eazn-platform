import {authorityFor,trustedResultUrl} from "./authority.js";
import { isDailyEpl, officialFixtures } from "./fixtures.js";
const origins = new Set(["https://eazn.com.ng", "https://www.eazn.com.ng", "https://eazn-assistant.cherishedcart4.chatgpt.site"]);
const searchUrl = "https://api.tavily.com/search";
const queryPattern = /(?:@|https?:\/\/|www\.|\b(?:password|passcode|api key|access token|secret key|private key|bank details|account number|routing number|credit card|debit card|confidential|my inbox|my calendar|my appointments|my meetings|my emails|my approvals|our customer|our client)\b|(?:\+?\d[ ().-]*){10,}|[\r\n\u0000-\u001f])/i;

export function publicQuery(value) {
  if (typeof value !== "string" || queryPattern.test(value)) return null;
  const query = value.trim();
  if (/\b(?:my|our)\b|\b(?:patient|medical record|payroll|employee record|order number|tracking number|insurance claim)\b/i.test(query)) return null;
  return query.length >= 5 && query.length <= 240 ? query : null;
}
export function answerFromSearch(value) {
  const sources = new Map();
  for (const result of Array.isArray(value?.results) ? value.results.slice(0,4) : []) {
    if (!Number.isFinite(result?.score) || result.score < 0.45 ||
        typeof result?.content !== "string" || result.content.trim().length < 35 ||
        typeof result?.url !== "string" || result.url.length > 2048) continue;
    try {
      const link = new URL(result.url);
      if (link.protocol !== "https:" || link.username || link.password || link.port ||
          !link.hostname.includes(".") || /^(?:\d+\.|localhost\.)/.test(link.hostname) ||
          /\.(?:local|internal|test|localhost)$/.test(link.hostname)) continue;
      const title = typeof result.title === "string" ? result.title.slice(0,180) : link.hostname;
      sources.set(link.href,{url:link.href,title});
    } catch {}
  }
  const answer = typeof value?.answer === "string" ? value.answer.trim() : "";
  if (!answer || answer.length>2500 || /\b(?:conflicting (?:information|reports|dates|times|sources)|sources? (?:disagree|conflict)|one source (?:lists|says|reports).*[\s\S]*another source)\b/i.test(answer) || !sources.size || /\b(?:could not find|couldn't find|unable to find|no relevant (?:results|information)|not enough information)\b/i.test(answer))
    return {answer:null,sources:[]};
  return {answer,sources:[...sources.values()]};
}
const recent = new Map();
export async function handle(req, {env,fetcher=fetch,now=Date.now}={env:(key)=>Deno.env.get(key)}) {
  const origin = req.headers.get("origin");
  const cors = origin && origins.has(origin) ? {"access-control-allow-origin":origin,
    "access-control-allow-methods":"POST,OPTIONS","access-control-allow-headers":"authorization,apikey,content-type","vary":"Origin"} : {};
  const respond = (status,data) => Response.json(data,{status,headers:{...cors,"cache-control":"no-store","x-content-type-options":"nosniff"}});
  if (origin && !origins.has(origin)) return respond(403,{error:"origin"});
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
  if (req.method !== "POST") return respond(405,{error:"method"});
  const auth = req.headers.get("authorization") || "";
  if (!/^Bearer [A-Za-z0-9_.-]{20,4096}$/.test(auth)) return respond(401,{error:"sign_in"});
  try {
    const response = await fetcher(env("SUPABASE_URL")+"/auth/v1/user",{
      headers:{authorization:auth,apikey:env("SUPABASE_ANON_KEY")||""},
      redirect:"error",signal:AbortSignal.timeout(5000)
    });
    if (!response.ok) return respond(401,{error:"sign_in"});
    const user=await response.json();
    if (!user?.id || user.is_anonymous || user.role !== "authenticated") return respond(401,{error:"sign_in"});
    if (!req.headers.get("content-type")?.includes("application/json")) return respond(415,{error:"query"});
    const size=Number(req.headers.get("content-length"));
    if (size > 1600) return respond(413,{error:"query"});
    const raw=await req.text();
    if(raw.length>1600) return respond(413,{error:"query"});
    let body; try{body=JSON.parse(raw)}catch{return respond(400,{error:"query"})}
    const query=publicQuery(body?.query);
    if(!query || Object.keys(body).some(k=>k!=="query"&&k!=="thread_id")) return respond(400,{error:"query"});
    const threadId = body.thread_id;
    if(threadId!==undefined && (typeof threadId!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(threadId)))) return respond(400,{error:"query"});
    const ts=now();
    for(const [id,t] of recent) if(ts-t>=8000) recent.delete(id);
    if(recent.has(user.id)||recent.size>=400) return respond(429,{error:"limit"});
    recent.set(user.id,ts);
    let result;
    if(isDailyEpl(query)){
      const alternate=new URL(req.url).searchParams.get("fixture_origin_retry")==="1";
      const fallback=alternate?undefined:async()=>{
        const host=new URL(env("SUPABASE_URL"));
        if(host.protocol!=="https:"||!/^[a-z0-9]+\.supabase\.co$/.test(host.hostname))return null;
        const backup=new URL("/functions/v1/web-answer",host);
        const local=env("SB_REGION");
        backup.searchParams.set("forceFunctionRegion",local==="eu-west-2"?"us-east-1":"eu-west-2");
        backup.searchParams.set("fixture_origin_retry","1");
        const response=await fetcher(backup.href,{method:"POST",redirect:"error",signal:AbortSignal.timeout(8300),
          headers:{authorization:auth,apikey:env("SUPABASE_ANON_KEY")||"","content-type":"application/json"},
          body:JSON.stringify({query})});
        if(!response.ok)return null;
        const candidate=await response.json();
        if(!Array.isArray(candidate?.sources)||!candidate.sources.every(x=>trustedResultUrl(x.url,["premierleague.com"])))return null;
        return candidate;
      };
      result=await officialFixtures(query,ts,fetcher,{fallback,allowSnapshot:!alternate});
    }
    else {
    const key=env("EAZN_TAVILY_API_KEY");
    if(!key) return respond(503,{error:"unavailable"});
    const authority=authorityFor(query);
    if(!authority.domains.length)return respond(200,{answer:null,sources:[],notice:authority.clarify||"I couldn’t identify a reliable primary source for this question. Try naming the institution, product, country, or competition."});
    const recentNews=/\b(?:latest|today|current|this week|at the moment)\b/i.test(query)&&/\b(?:news|headlines|updates|developments)\b/i.test(query);
    const search=await fetcher(searchUrl,{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),
      headers:{"authorization":"Bearer "+key,"content-type":"application/json"},
      body:JSON.stringify({query,search_depth:"basic",auto_parameters:false,include_answer:"basic",max_results:4,include_raw_content:false,include_domains:authority.domains,...(recentNews?{time_range:"week"}:{})})
    });
    if(search.status===429||search.status===432) return respond(429,{error:"limit"});
    if(!search.ok) return respond(503,{error:"unavailable"});
    const candidate=await search.json();
    if(!Array.isArray(candidate?.results) || candidate.results.some(r=>!trustedResultUrl(r?.url,authority.domains))) return respond(200,{answer:null,sources:[]});
    result=answerFromSearch(candidate);
    }
    if(!result.answer || !threadId) return respond(200,result);
    const checkedAt=result.checked_at||new Date().toISOString();
    try{
      const service=env("SUPABASE_SERVICE_ROLE_KEY");
      if(!service) return respond(200,{...result,checked_at:checkedAt,saved:false});
      const saved=await fetcher(env("SUPABASE_URL")+"/rest/v1/eazn_web_answers?select=id,checked_at",{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(4500),
        headers:{authorization:"Bearer "+service,apikey:service,"content-type":"application/json",prefer:"return=representation"},
        body:JSON.stringify({user_id:user.id,thread_id:threadId,prompt:query,query,answer:result.answer,sources:result.sources,checked_at:checkedAt})
      });
      const row=saved.ok?(await saved.json())[0]:null;
      if(row?.id) return respond(200,{...result,checked_at:row.checked_at,saved_id:row.id});
    }catch{}
    return respond(200,{...result,checked_at:checkedAt,saved:false});
  }catch{return respond(503,{error:"unavailable"})}
}
if(typeof Deno!=="undefined") Deno.serve(req=>handle(req));
