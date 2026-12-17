const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../frontend/index.html'),'utf8');
const fields={email:{value:'example@example.invalid'},pass:{value:'test-fixture-only'},rememberDevice:{checked:true}};
const removed=[], listeners=new Map();
const fn=html.slice(html.indexOf('    function clearGateCredentials()'),html.indexOf('    const ok='));
const c=vm.createContext({$:(id)=>fields[id],localStorage:{removeItem:k=>removed.push(k)},deviceKey:'eazn-device-v1',
 addEventListener:(event,handler)=>listeners.set(event,handler),EazNAuth:class{constructor(config){this.config=config}},
 base:'https://fixture.invalid',key:'fixture',crypto:{randomUUID:()=>'test-id'},active:null,device:null});
vm.runInContext(fn,c);
assert.match(html,/<form id="auth" autocomplete="off">/);
listeners.get('pagehide')();
assert.deepEqual(fields,{email:{value:''},pass:{value:''},rememberDevice:{checked:false}});
assert.equal(vm.runInContext('authClient(false,false).config.persistSession',c),false);
assert.equal(vm.runInContext('authClient(true).config.persistSession',c),true);
assert.deepEqual(removed,[]);
assert.match(html,/if\(!keep\)clearRememberedSession\(\);\s*clearGateCredentials\(\);\s*await client.startAutoRefresh/);
assert.match(html,/if\(!saved\)\{clearGateCredentials\(\);return;\}/);
assert.match(html,/finally\{clearRememberedSession\(\)\}/);
console.log('Temporary sessions, remembered sessions, cleared form and reload policy verified');
