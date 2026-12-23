/* Snapshot of current official Premier League Matchweek 16 schedule, verified 08:59 UTC. */
const checkedAt="2026-12-19T08:59:12Z";
const expires="2026-12-19T14:59:12Z";
const data={
 "2026-12-19":[["12:30","Brentford","Newcastle"],["15:00","Bournemouth","Coventry City"],["15:00","Leeds","Fulham"],["15:00","Man City","Hull City"],["17:30","Liverpool","Tottenham"]],
 "2026-12-20":[["14:00","Brighton","Ipswich Town"],["14:00","Nottingham Forest","Everton"],["14:00","Sunderland","Crystal Palace"],["16:30","Arsenal","Manchester United"]],
 "2026-12-21":[["20:00","Chelsea","Aston Villa"]]
};
export function fixtureSnapshot(q,ts,zone,date,word){
 if(ts<Date.parse(checkedAt)||ts>=Date.parse(expires)||!Object.hasOwn(data,date))return null;
 const label=zone==="Africa/Lagos"?"Nigeria time (WAT)":"UK time";
 const fmt=new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const local=new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",dateStyle:"full"}).format(new Date(date+"T12:00:00Z"));
 const lines=data[date].map(([kick,home,away])=>[fmt.format(new Date(date+"T"+kick+":00Z")),home,away]).filter(([kick])=>word!=="tonight"||parseInt(kick,10)>=18).map(([kick,home,away])=>"• "+kick+" — "+home+" vs "+away);
 return {answer:"Premier League fixtures for "+local+" ("+label+"):\n"+(lines.join("\n")||"No evening games listed.")+
  "\n\nFrom the league schedule checked at 08:59 GMT (09:59 WAT). The live feed couldn’t be rechecked, so late changes may not be reflected.",
  checked_at:checkedAt,sources:[{url:"https://www.premierleague.com/en/matches/premier-league/2026-27",title:"Official Premier League schedule, Matchweek 16"}]};
}
