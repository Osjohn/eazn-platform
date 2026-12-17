// Conservative checks for meaningful details and explicit next steps in a working draft.
// This is not a policy engine or proof of semantic equivalence. The customer reply
// still goes through human review. A rejected model rewrite never replaces the draft.
const refund=/\brefunds?\b/i;
const replacement=/\breplacements?\b/i;
const orderRef=/\b(?:order\s+(?:number|id|reference|details)|receipt(?:\s+(?:number|id|reference))?)\b/i;
const apology=/\b(?:sorry|apolog(?:y|ies|ize|ise))\b/i;
const followUp=/\b(?:get back to you|follow up|keep you posted|send (?:you )?an update|share (?:an |the )?update|(?:let (?:you|them) know|update you) (?:after|once|when|with|on))\b/i;
const followUpEquivalent=/\b(?:get back to you|follow up|keep you posted|update you|share (?:my |our |the |an )?(?:notes|feedback|findings|update|recommendations)|send (?:you )?(?:my |our |the |an )?(?:notes|feedback|findings|update|recommendations)|let (?:you|them) know)\b/i;
const preserve=[refund,replacement,orderRef,apology];
const common=new Set("thanks thank message reaching reach out someone thing things about sorry apology hear sharing share sent send sending give know when what where which your their these this with from have will would could should look review check please want need details detail best good appreciate update take really very something project available option next step time reply get back shortly forward supply provide had were that been because said".split(" "));
function topicWords(value) {
 return new Set((value.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu)||[])
  .map(word=>word.length>4?word.replace(/s$/,""):word).filter(word=>!common.has(word)));
}
function keepsTopic(original,candidate,source){
 if(!source)return true;
 const sourceWords=topicWords(source), originalWords=topicWords(original), candidateWords=topicWords(candidate);
 const anchors=[...originalWords].filter(word=>sourceWords.has(word));
 if(anchors.length)return anchors.every(word=>candidateWords.has(word));
 // A generic baseline is not a reason to accept another generic response.
 return !sourceWords.size||[...candidateWords].some(word=>sourceWords.has(word));
}
const unconditional=/\b(?:refund|replacement)\b.{0,65}\b(?:is|has been|was|will be)\s+(?:approved|guaranteed|processed|issued|sent|on its way)\b|\b(?:i|we)\s+(?:will|can|have|already|are going to)\s+(?:(?:immediately|definitely|already)\s+)?(?:refund\b|replace\b|(?:issue|process|send|guarantee|approve)\b.{0,40}\b(?:refund|replacement)\b)|\b(?:i|we)['’]ll\s+(?:refund\b|replace\b|(?:issue|process|send|guarantee|approve)\b.{0,40}\b(?:refund|replacement)\b)|\b(?:no|not eligible for|cannot offer|can['’]t offer)\s+(?:a\s+)?(?:refund|replacement)\b/i;
const qualified=/\b(?:check|review|look into|see|explore|consider|available|possible|options|subject to)\b/i;
export function safeRewrite(original, candidate, source="") {
 if(typeof original!=="string"||typeof candidate!=="string"||!candidate.trim())return false;
 if(preserve.some(pattern=>pattern.test(original)&&!pattern.test(candidate)))return false;
 if(followUp.test(original)&&!followUpEquivalent.test(candidate))return false;
 if(!keepsTopic(original,candidate,source))return false;
 if((refund.test(candidate)||replacement.test(candidate))&&(
   unconditional.test(candidate)||(!refund.test(original)&&refund.test(candidate))||
   (!replacement.test(original)&&replacement.test(candidate))||!qualified.test(candidate)
 ))return false;
 return true;
}
