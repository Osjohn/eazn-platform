const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
class Node{
  constructor(){this.children=[];this.textContent='';this.open=false;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(){this.children=[];}
  setAttribute(){}
  showModal(){this.open=true;}
  close(){this.open=false;}
  addEventListener(){}
}
const saved=new Map(),start=Date.now()+86400000;
const message={from:'Dan <dan@example.com>',title:'Re: Meeting',bodyContext:'Tuesday works for me.',date:String(Date.now()),messageId:'abc123',replyProof:'fake-proof'};
function make(account='account-a'){
  const nodes=new Map(),calls=[],plans=[];
  const c=vm.createContext({activeId:account,token:'mock-auth',tabMail:null,Date,TextDecoder,atob,
    localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},
    document:{getElementById(id){if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);},createElement:()=>new Node()},
    actionLinks:{async request(...args){calls.push(args);return {slots:[
      {start,end:start+1800000,label:'Monday at 10 a.m.'},{start:start+86400000,end:start+88200000,label:'Tuesday at 10 a.m.'}
    ],choice:1,bookingProof:'fake-booking-proof',answer:'Tuesday works for me.'};}},
    openDraft:(...args)=>plans.push(args[2])
  });
  for(const file of ['booking-handoff','mail-assistance'])vm.runInContext(fs.readFileSync(path.join(root,'frontend/assets',file+'.js'),'utf8'),c);
  return {nodes,c,calls,plans,render(data){const row=new Node();vm.runInContext('mailAssistance',c).decorate(row,data);return row;}}
}
const labels=node=>[node.textContent,...node.children.flatMap(labels)].filter(Boolean);
const find=(node,text)=>node.textContent===text?node:node.children.map(n=>find(n,text)).find(Boolean);

test('a confirmed calendar save clears pending controls only for this exact email',async()=>{
  const qa=make(),row=qa.render(message);
  const check=find(row,'Check for a booking reply');
  assert.ok(check);
  assert.match(labels(row).join('|'),/Draft a reply|Review suggested reply/);
  assert.equal(saved.size,0);
  await check.onclick();
  qa.nodes.get('bookingChoices').children[0].onclick();
  assert.equal(qa.calls.length,1);
  assert.equal(qa.calls[0][1],'booking-offer');
  assert.equal(saved.size,0);
  qa.plans[0].onBooked({created:false,bookingConflict:true});
  assert.ok(find(row,'Check for a booking reply'));
  qa.plans[0].onBooked({created:true,joinUrl:'https://meet.google.com/fake-link',email:'organizer@example.com'});
  assert.deepEqual(labels(row),['Booking handled · Saved to Google Calendar']);
  assert.equal(qa.calls.length,1);
  const raw=[...saved.values()][0];
  assert.doesNotMatch(raw,/Dan|Tuesday|example|https|fake-proof/);
  assert.deepEqual(labels(make().render({...message})),labels(row));
  assert.ok(find(make('account-b').render(message),'Check for a booking reply'));
  assert.ok(find(make().render({...message,messageId:'later456'}),'Check for a booking reply'));
  assert.ok(find(make().render({...message,replyState:'sent'}),'Reply reviewed and sent'));
});

test('using the existing-event read path can refresh the same status without another write',async()=>{
  const qa=make(),m={...message,messageId:'old234'},row=qa.render(m);
  await find(row,'Check for a booking reply').onclick();
  qa.nodes.get('bookingChoices').children[0].onclick();
  qa.plans[0].onBooked({created:true,alreadyBooked:true});
  assert.deepEqual(labels(row),['Booking handled · Saved to Google Calendar']);
  const script=fs.readFileSync(path.join(root,'frontend/assets/drafts.js'),'utf8');
  assert.match(script,/action==='prepare'&&state.details.bookingProof&&result.alreadyBooked===true\)\{\s*finishSaved/);
  assert.match(script,/state.details.bookingProof&&result.created===true\)try\{state.onBooked/);
});

test('a late response after an account switch is ignored',async()=>{
  const qa=make(),m={...message,messageId:'switch345'},row=qa.render(m);
  await find(row,'Check for a booking reply').onclick();
  qa.nodes.get('bookingChoices').children[0].onclick();
  qa.c.activeId='account-b';
  qa.plans[0].onBooked({created:true});
  assert.ok(find(make().render(m),'Check for a booking reply'));
});
