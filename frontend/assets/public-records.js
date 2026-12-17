"use strict";
const publicRecords=(()=>{
  const osunOath={
    label:"Osun State Government: Second-term inauguration",
    url:"https://www.osunstate.gov.ng/2026/11/governor-adeleke-unveils-second-term-agenda-says-osun-lg-crisis-will-be-resolved-within-one-week/"
  };
  const federalOath={
    label:"Federal Ministry of Information: Second-term swearing-in",
    url:"https://fmino.gov.ng/tinubu-intervened-in-local-government-crisis-in-osun-says-adeleke-during-his-swearing-in-for-second-term/"
  };
  const federalElection={
    label:"Federal Ministry of Information: 2026 Osun election result",
    url:"https://fmino.gov.ng/inec-declares-adeleke-winner-of-osun-2026-governorship-election/"
  };
  const entity=/\b(?:adeleke|(?:osun(?: state)?['’]s? (?:current )?governor)|governor (?:of|in) osun(?: state)?|osun(?: state)? (?:current )?governor)\b/i;
  const otherOffice=/\b(?:deputy governor|vice president|president|mayor|prime minister)\b|\b(?:or|and|vs\.?|versus)\s+(?:the )?(?:governor|president|[A-Z][a-z]+ (?:state|governor))\b/i;
  const personal=/\b(?:my|our|your)\s+(?:brother|dad|friend|governor|boss|father|uncle)\b/i;
  const pronoun=/^(?:(?:and|so|then|okay|ok)[\s,]+)*(?:is|has|did|was|when did|when was|what term is)\s+(?:he|his|the governor)\b/i;
  const checkedAt=Date.parse("2026-12-17T00:00:00+01:00");
  const before=Date.parse("2027-01-17T00:00:00+01:00");
  function resolve(question,previousQuestion="",now=Date.now()){
    const q=String(question||"").trim(), prior=String(previousQuestion||"").trim();
    if(!q||q.length>230||otherOffice.test(q)||personal.test(q)||/\b(?:draft|write|translate|hypothetical|audit|fiction|compare|explain why|who will|after 20\d\d|before 20\d\d|until 20\d\d)\b/i.test(q))return null;
    if(/\b(?:19\d{2}|20(?!26)\d{2})\b/.test(q) || now<checkedAt)return null;
    const direct=entity.test(q);
    if(!direct&&!(pronoun.test(q)&&entity.test(prior)&&!otherOffice.test(prior)&&!personal.test(prior)&&prior.length<=230&&!/\b(?:oyo|ogun|ekiti|lagos|ondo|kwara|imo|kano|fashola|oyetola|makinde|sanwo-olu)\b/i.test(q+" "+prior)))return null;
    const verifyTerm=/\b(?:second|2nd|first|1st)\s*[- ]?term\b|\b(?:term (?:of|in) office|what term)\b/i.test(q);
    const oath=/\b(?:sworn|swearing|oath|inaugurat\w*|resum\w*|commenc\w*|start(?:ed)? (?:his|the) term)\b/i.test(q);
    const election=/\b(?:re\s*[- ]?elect\w*|won|win|winner|election result)\b/i.test(q);
    if(!(verifyTerm||oath||election))return null;
    if(/^(?:why|how|should|will)\b/i.test(q) || /\b(?:would|could|might|if he)\b/i.test(q))return null;
    const oathText="Ademola Adeleke was sworn in for his second term as Osun State governor on November 27, 2026.";
    const electionText="INEC declared him the winner of the August 15, 2026 Osun governorship election.";
    if(election&&!oath)return {text:oathText+" "+electionText,sources:[federalElection,federalOath]};
    if(oath||/^when\b/i.test(q))return {text:oathText,sources:[osunOath,federalOath]};
    const old=/\b(?:first|1st)\s*[- ]?term\b/i.test(q);
    const affirmative=/^(?:(?:and|so|then|okay|ok)[\s,]+)*(?:is|has|did)\b/i.test(q)?(old?"No. ":"Yes. "):"";
    const dated=now<before?`${affirmative}As of December 17, 2026, Ademola Adeleke was in his second term as Osun State governor. He was sworn in on November 27, 2026.`:oathText+" That confirms when the term began, not his current status.";
    return {text:dated,sources:[osunOath,federalOath]};
  }
  return {resolve};
})();
