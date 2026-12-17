const assert=require('node:assert/strict'),vm=require('node:vm');
const flow=require('../workflows/eazn-followup-intent-synthetic.json');
const node=name=>flow.nodes.find(n=>n.name===name);
const run=(name,ctx)=>vm.runInNewContext('(function(){'+node(name).parameters.jsCode+'})()',ctx);
const batch=run('Build synthetic examples',{})[0].json;
const validate=input=>run('Validate follow-up intent',{$:()=>({first:()=>({json:batch})}),$input:{first:()=>({json:input})}}).map(x=>x.json);
const model=(rows,finishReason='STOP')=>({candidates:[{finishReason,content:{parts:[{text:JSON.stringify(rows)}]}}]});
assert.equal(flow.active,false);
assert.equal(node('Gemini synthetic check (disabled)').disabled,true);
assert.ok(!node('Gemini synthetic check (disabled)').credentials);
assert.ok(!JSON.stringify(batch.requestBody).includes('"expected"'));
assert.ok(!JSON.stringify(batch.requestBody).includes('"mock"'));
const results=validate(batch);
assert.equal(results.length,16);
assert.ok(results.every(r=>r.passed&&r.provider==='fixture'));
const good={id:'follow-01',intent:'followup',reason:'Requests a signed agreement.'};
assert.equal(validate(model([good]))[0].next_step,'check_sent_and_timing');
for(const input of [model([good],'MAX_TOKENS'),model([{...good,id:'unknown'}]),model([good,good]),model([{...good,intent:'send'}]),model([{...good,reason:''}]),{candidates:[{finishReason:'STOP',content:{parts:[{text:'{broken'}]}}]}]){
 const r=validate(input)[0];assert.equal(r.intent,'review');assert.equal(r.next_step,'manual_review');
}
console.log('16 synthetic intent fixtures and malformed-response checks passed.');
