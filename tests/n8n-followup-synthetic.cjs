const assert=require('node:assert/strict'),vm=require('node:vm');
const flow=require('../workflows/eazn-followup-synthetic.json');
assert.equal(flow.active,false);
assert.ok(flow.nodes.every(n=>['n8n-nodes-base.manualTrigger','n8n-nodes-base.code'].includes(n.type)));
const code=flow.nodes.find(n=>n.name==='Evaluate synthetic follow-ups').parameters.jsCode;
const results=vm.runInNewContext('(function(){'+code+'})()');
assert.equal(results.length,19);
for(const {json:r} of results) assert.equal(r.passed,true,r.scenario+' '+JSON.stringify(r.actual));
console.log(results.length+' synthetic follow-up scenarios passed.');
