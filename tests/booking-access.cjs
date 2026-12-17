const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),test=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'../frontend/assets/drafts.js'),'utf8').split('// Review locally.')[0];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function load(connected){
 const nodes=new Map(),calls=[];
 const get=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,disabled:false,checked:false,textContent:'',removeAttribute(){}});return nodes.get(id)};
 const ctx=vm.createContext({document:{getElementById:get},key:'mock',base:'https://fixture.invalid',token:'mock',activeId:'john',
    URL,Date,crypto,AbortSignal,fetch:async(url,opt)=>{
     const request=JSON.parse(opt.body);calls.push(request);
     const data=request.action==='saved'?connected?{pass:'server-pass',email:'john@example.invalid',until:Date.now()+60000,saved:true}:{connectRequired:true}:
       request.action==='prepare'?{proof:'review-proof',email:'john@example.invalid'}:
       request.action==='start'?{url:'https://accounts.google.com/o/oauth2/auth',ticket:'consent-ticket'}:{created:true,email:'john@example.invalid'};
     return {ok:true,json:async()=>data};
    }});
 vm.runInContext(src,ctx);
 return {api:vm.runInContext('calendarSave',ctx),get,calls};
}
test('saved booking access prepares the hold without consent or calendar writes',async()=>{
 const {api,get,calls}=load(true);
 api.show(true,{bookingProof:'fixture',conference:'meet'});
 await tick();
 assert.deepEqual(calls.map(x=>x.action),['saved','prepare']);
 assert.equal(get('saveMeeting').textContent,'Confirm & Save');
 assert.equal(get('keepBookingRow').hidden,true);
 assert.equal(calls[1].pass,'server-pass');assert.equal(calls[1].confirmed,false);
 get('saveMeeting').onclick();await tick();
 assert.deepEqual(calls.map(x=>x.action),['saved','prepare','create']);
 assert.equal(calls[2].confirmed,true);
});
test('first consent is offered only when needed, and saving permission is opt-in',async()=>{
 const {api,get,calls}=load(false);
 api.show(true,{bookingProof:'fixture',conference:'meet'});
 await tick();
 assert.deepEqual(calls.map(x=>x.action),['saved']);
 assert.equal(get('keepBookingRow').hidden,false);
 assert.equal(get('keepBookingAccess').checked,false);
 get('keepBookingAccess').checked=true;get('saveMeeting').onclick();await tick();
 assert.equal(calls[1].action,'start');assert.equal(calls[1].keep,true);
 assert.ok(calls.every(x=>!x.confirmed));
});
