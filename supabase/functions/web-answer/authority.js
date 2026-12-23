
const sourceRules=[
 [/\b(?:premier league|epl)\b/i,"Premier League",["premierleague.com"]],
 [/\b(?:uefa|champions league|europa league|conference league|euro \d{4})\b/i,"UEFA",["uefa.com"]],
 [/\b(?:fifa|world cup|afcon|africa cup of nations|caf champions league)\b/i,"competition organizer",["fifa.com","cafonline.com"]],
 [/\b(?:nba|wnba)\b/i,"league",["nba.com","wnba.com"]],
 [/\b(?:nfl|super bowl)\b/i,"NFL",["nfl.com"]],
 [/\b(?:f1|formula 1|formula one)\b/i,"Formula 1 and FIA",["formula1.com","fia.com"]],
 [/\b(?:olympics?|paralympics?)\b/i,"Olympic or Paralympic organizer",["olympics.com","paralympic.org"]],
 [/\b(?:tennis|wimbledon|us open tennis)\b/i,"tournament or tour",["atptour.com","wtatennis.com","itftennis.com","wimbledon.com","usopen.org"]],
 [/\b(?:cricket|ipl)\b/i,"cricket organizer",["icc-cricket.com","iplt20.com"]],
 [/\b(?:la liga|laliga|serie a|bundesliga|ligue 1|mls|major league soccer|npfl|nigeria premier football league)\b/i,"league",["laliga.com","legaseriea.it","bundesliga.com","ligue1.com","mlssoccer.com","npfl.com.ng"]],
 [/\b(?:oauth|supabase|n8n|tavily|weweb|resend|airtable|zapier|hoppscotch|github|prisma)\b/i,"vendor documentation",["supabase.com","n8n.io","tavily.com","weweb.io","resend.com","airtable.com","zapier.com","hoppscotch.io","docs.github.com","prisma.io","ietf.org"]],
 [/\b(?:openai|chatgpt|gemini|google cloud|google sheets|google calendar|gmail|google oauth|microsoft|outlook|slack)\b/i,"vendor documentation",["openai.com","google.com","microsoft.com","slack.com","slack.dev","azure.com"]],
 [/\b(?:api|rest api|webhooks?|javascript|typescript|python|react|node\.js|postgres(?:ql)?|html|css|http status|web standards|docker|kubernetes|linux)\b/i,"project documentation or standards body",["python.org","typescriptlang.org","react.dev","nodejs.org","postgresql.org","mozilla.org","w3.org","tc39.es","ietf.org","docker.com","kubernetes.io","kernel.org"]],
 [/\b(?:waec|jamb|neco|nuc|nysc)\b/i,"Nigerian education authority",["waec.org","waecnigeria.org","jamb.gov.ng","neco.gov.ng","nuc.edu.ng","nysc.gov.ng"]],
 [/\b(?:visa|immigration|passport|work permit|student permit|travel advisory)\b/i,"destination government",[]],
 [/\b(?:weather|forecast|wind speed|temperature|rainfall|rain|raining|flood warning|storm warning)\b/i,"meteorological service",[]],
 [/\b(?:election|elections|vote count|voter|president|governor|prime minister|government|senate|senator|parliament|congress|ministry|law|laws|regulation|regulations|tax|lawmakers?|court|legislation|public holidays?)\b/i,"government or election authority",[]],
 [/\b(?:exchange rate|fx rate|naira|ngn|inflation|interest rates?|stock market|stocks|share price|treasury|gdp|unemployment rate|economic growth|population)\b/i,"central bank, statistics office, or exchange",[]],
 [/\b(?:health|symptoms?|vaccine|vaccination|disease|cancer|virus|diabetes|medical|nutrition|pregnancy|malaria|cholera|antibiotics?|blood pressure|medicine|menstruation|asthma|heart attack|anxiety|depression|food safety)\b/i,"public health authority",["who.int","cdc.gov","nih.gov","nhs.uk","fda.gov","ncdc.gov.ng","nafdac.gov.ng"]],
 [/\b(?:climate|global warming|earthquake|tsunami|volcano|ocean|ice sheets|geology|seasons|photosynthesis|cells?|evolution|force|matter|gravity|chemical elements?|atoms?|biology|physics|chemistry|energy|planet|eclipse|astronomy|solar system|moon|mars|space|nasa|satellite)\b/i,"scientific institution",["nasa.gov","noaa.gov","usgs.gov","ipcc.ch","nsf.gov","si.edu","cern.ch","acs.org"]],
 [/\b(?:nigeria|nigerian|osun|lagos|osogbo|abuja|akure|oyo|ogun|kano|kaduna|rivers state)\b/i,"Nigerian public institution",["nigerianstat.gov.ng","statehouse.gov.ng","nigeria.gov.ng","inecnigeria.org","gov.ng"]],
 [/\b(?:united nations|unicef|unesco|world bank|imf|international monetary fund|world trade organization|european union|african union)\b/i,"international institution",["un.org","unicef.org","unesco.org","worldbank.org","imf.org","wto.org","europa.eu","au.int"]],
 [/\b(?:independence|historic|history|constitution|archaeology|historic event|civil war|world war|historical|museum)\b/i,"public archive or museum",["archives.gov","loc.gov","nationalarchives.gov.uk","si.edu","iwm.org.uk","loc.gov","unesco.org"]],
 [/\b(?:iphone|ipad|macbook|apple watch|ios|macos)\b/i,"manufacturer",["apple.com"]],
 [/\b(?:samsung|galaxy s\d|galaxy z)\b/i,"manufacturer",["samsung.com"]],
 [/\b(?:university|academic admission|admissions|scholarship|academic degree)\b/i,"education institution",["nuc.edu.ng","education.gov.ng","ox.ac.uk","cam.ac.uk","harvard.edu","mit.edu","uwc.ac.za","nrf.ac.za","dhet.gov.za"]],
 [/\b(?:electricity|renewables?|oil production|crude oil|electric vehicles?|energy prices)\b/i,"energy authority",["iea.org","eia.gov","opec.org","nerc.gov.ng"]],
];
const regions=[
 [/\b(?:nigeria|nigerian|lagos|osun|osogbo|abuja|akure|oyo|ogun|kaduna|kano|enugu|naira|ngn|inec)\b/i,["nigeria.gov.ng","statehouse.gov.ng","inecnigeria.org","gov.ng","osunstate.gov.ng","lagosstate.gov.ng"],["nimet.gov.ng"],["cbn.gov.ng","nigerianstat.gov.ng","ngxgroup.com","sec.gov.ng"],["immigration.gov.ng","foreignaffairs.gov.ng","gov.ng"]],
 [/\b(?:uk|british|britain|england|scotland|wales|london|sterling|gbp)\b/i,["gov.uk","parliament.uk","electoralcommission.org.uk","ons.gov.uk"],["metoffice.gov.uk"],["bankofengland.co.uk","ons.gov.uk","londonstockexchange.com","fca.org.uk"],["gov.uk"]],
 [/\b(?:united states|usa|u\.s\.|american|washington dc|nyse|nasdaq|usd|new york|california)\b/i,["whitehouse.gov","congress.gov","fec.gov","usa.gov","supremecourt.gov"],["weather.gov","noaa.gov"],["federalreserve.gov","bls.gov","bea.gov","sec.gov","nyse.com","nasdaq.com"],["state.gov","uscis.gov","travel.state.gov"]],
 [/\b(?:canada|canadian|toronto|vancouver|ottawa|cad)\b/i,["canada.ca","parl.ca","elections.ca"],["weather.gc.ca"],["bankofcanada.ca","statcan.gc.ca","tsx.com"],["canada.ca"]],
 [/\b(?:south africa|south african|cape town|johannesburg|pretoria|zar)\b/i,["gov.za","parliament.gov.za","elections.org.za"],["weathersa.co.za"],["resbank.co.za","statssa.gov.za","jse.co.za"],["dha.gov.za","gov.za"]],
 [/\b(?:australia|australian|sydney|melbourne|aud)\b/i,["gov.au","aec.gov.au","aph.gov.au"],["bom.gov.au"],["rba.gov.au","abs.gov.au","asx.com.au"],["homeaffairs.gov.au","gov.au"]],
 [/\b(?:european union|eu member|eurozone|eur)\b/i,["europa.eu"],["ecmwf.int"],["ecb.europa.eu","europa.eu"],["europa.eu"]],
 [/\b(?:india|indian|delhi|mumbai|inr)\b/i,["india.gov.in","eci.gov.in","gov.in"],["imd.gov.in"],["rbi.org.in","sebi.gov.in","nseindia.com"],["mha.gov.in","indianvisaonline.gov.in"]],
];
const regionalLabels=["destination government","meteorological service","government or election authority","central bank, statistics office, or exchange"];
export function authorityFor(q) {
 const matches=sourceRules.filter(r=>r[0].test(q)); const rule=matches[0];
 if(!rule)return {label:"primary source",domains:[]};
 const [_,label,domains]=rule;
 const i=regionalLabels.indexOf(label);
 if(i===-1) return {label,domains:[...new Set(matches.slice(0,1).flatMap(r=>r[2]))]};
 const field=[4,2,1,3][i];
 let places=regions.filter(r=>r[0].test(q));
 if(i===0){const destination=q.match(/\b(?:to|enter|for)\s+(?:the\s+)?(.+?)(?:\s+from\b|[?!.]|$)/i)?.[1];const selected=destination?places.filter(r=>r[0].test(destination)):[];if(selected.length===1)places=selected;}
 if(i===3 && !places.length && /\b(?:stock market|stocks|share price)\b/i.test(q))return {label,domains:[],clarify:"Which country or stock exchange do you mean?"};
 if(!places.length)return {label,domains:[],clarify:i===1?"Which city or country should I check?":"Which country or jurisdiction do you mean?"};
 const electionRecord=i===2&&/\b(?:election results?|vote count|voter registration|election date|polling stations?)\b/i.test(q);
 const electionAuthorities=["inecnigeria.org","electoralcommission.org.uk","fec.gov","elections.ca","elections.org.za","aec.gov.au","eci.gov.in"];
 const candidates=[...new Set(places.flatMap(r=>r[field]))];
 return {label,domains:electionRecord&&candidates.some(d=>electionAuthorities.includes(d))?candidates.filter(d=>electionAuthorities.includes(d)):candidates};
}
export function trustedResultUrl(raw, domains) {
 try{
  const u=new URL(raw);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&domains.some(d=>u.hostname===d||u.hostname.endsWith("."+d));
 }catch{return false}
}
