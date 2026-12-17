import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const js=await readFile(new URL('../supabase/functions/_shared/booking-handoff.js',import.meta.url),'utf8');
const {parseOffers,matchReply,getOffer,busyStatus}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const now=Date.UTC(2026,11,17,18);
const offer=`Hi Sam,
Here are two 30-minute options for a call:

• Monday, 21 December 2026, 10:30–11:00 (UTC+01:00)
• Tuesday, 22 December 2026, 10:00–10:30 (UTC+01:00)

Please let me know which time works for you.`;
test('parses only the two previous offers and preserves precise UTC instant',()=>{
 const slots=parseOffers(offer,now);
 assert.equal(slots[1].start,Date.UTC(2026,11,22,9));
 assert.equal(slots[1].end-slots[1].start,1800000);
 assert.equal(parseOffers(offer.replace('Tuesday','Monday'),now),null);
 assert.equal(parseOffers('On Monday someone wrote:\n'+offer,now),null);
 assert.equal(parseOffers(offer.replace('10:00–10:30','10:00–10:15'),now),null);
});
test('only matches unambiguous replies; quoted, alternative, timezone and explicit-date cases are not silently chosen',()=>{
 const slots=parseOffers(offer,now);
 assert.equal(matchReply('Tuesday at 10 works for me.',slots),1);
 assert.equal(matchReply('Tuesday works for me.',slots),1);
 assert.equal(matchReply('Tuesday works for me.',[ {...slots[0],day:'Tuesday'}, slots[1]]),null);
 assert.equal(matchReply('Tuesday or Monday works for me.',slots),null);
 assert.equal(matchReply('Tuesday might work if timing is flexible.',slots),null);
 assert.equal(matchReply('The second one, please.',slots),1);
 assert.equal(matchReply('Option #2, please.',slots),1);
 assert.equal(matchReply("I’ll take the first option.",slots),0);
 assert.equal(matchReply("Either option works for me.",slots),null);
 assert.equal(matchReply("Tuesday at 10 works for me if my manager is free.",slots),null);
 assert.equal(matchReply("Tuesday 29 December at 10 works for me.",slots),null);
 assert.equal(matchReply("Tuesday at 10 EST works for me.",slots),null);
 assert.equal(matchReply("Do you have any other times?\nOn Monday Sam wrote:\nTuesday at 10 works.",slots),null);
 assert.equal(matchReply("The first option, Tuesday at 10 works.",slots),null);
});
function fixture(){
 const peer='sam@example.net',account='pilot@example.com';
 const mail=(id,stamp,flags,h)=>({id,internalDate:String(stamp),labelIds:flags,payload:{headers:Object.entries(h).map(([name,value])=>({name,value}))}});
 const out=mail('sent',now-3600000,['SENT'],{from:account,to:peer,'message-id':'<sent@test>'});
 const incoming=mail('in',now-1800000,['INBOX'],{from:peer,to:account,'in-reply-to':'<sent@test>'});
 let calls=[];
 const args={proof:{threadId:'thread',id:'in',recipient:peer},account,now,readBody:(p,s)=>s,get:async url=>{
  calls.push(url);
  if(url.includes('/threads/'))return {messages:[out,incoming]};
  if(url.includes('/messages/sent'))return {id:'sent',snippet:offer};
  return {id:'in',snippet:'Tuesday at 10 works for me.'};
 }};
 return {args,calls,out,incoming};
}
test('uses only the approved sender and their referenced sent offer from the same latest Gmail thread',async()=>{
 const {args,calls,incoming}=fixture();
 const result=await getOffer(args);
 assert.equal(result.choice,1);assert.equal(result.threadId,'thread');assert.equal(calls.length,3);
 incoming.payload.headers.find(x=>x.name==='from').value='other@example.net';
 assert.equal(await getOffer(args),null);
 assert.equal(calls.length,4,'do not fetch bodies for a mismatched sender');
});
test('rejects stale candidates, group email and unrelated replies',async()=>{
 const {args,incoming,out}=fixture();
 incoming.payload.headers.find(x=>x.name==='in-reply-to').value='<wrong@message>';
 assert.equal(await getOffer(args),null);
 incoming.payload.headers.find(x=>x.name==='in-reply-to').value='<sent@test>';
 incoming.payload.headers.push({name:'Cc',value:'third@example.net'});
 assert.equal(await getOffer(args),null);
 incoming.payload.headers.pop();
 out.internalDate=String(now-50*86400000);
 assert.equal(await getOffer(args),null);
});
test('calendar check fails closed for incomplete results and detects busy events',()=>{
 assert.equal(busyStatus({items:[]}),"free");
 assert.equal(busyStatus({items:[{status:'cancelled'},{transparency:'transparent'}]}),"free");
 assert.equal(busyStatus({items:[{status:'confirmed'}]}),"busy");
 assert.equal(busyStatus({items:[],nextPageToken:'extra'}),"unavailable");
 assert.equal(busyStatus({}),"unavailable");
});
