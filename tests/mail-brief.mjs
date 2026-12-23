import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mailBrief} from '../supabase/functions/google-connection/mail-brief.js';
test('quote summary extracts substantive points, action and stated deadline without inventing facts',()=>{
 const result=mailBrief('Hi John,\nThe quote for 10 laptops is ₦3.5 million. Shipping takes three days.\nPlease approve the quote by Friday at 5 pm.\nRegards,\nNora\nOn last week wrote:\nPlease send by Monday.');
 assert.deepEqual(result.points,['The quote for 10 laptops is ₦3.5 million.','Shipping takes three days.']);
 assert.equal(result.action,'Please approve the quote by Friday at 5 pm.');
 assert.match(result.deadline,/Friday at 5 pm/i);
 assert.ok(!JSON.stringify(result).includes('Monday'));
});
test('newsletter and status updates do not invent action or deadline; huge text is bounded',()=>{
 const info=mailBrief('Hello,\nPaid.\nYour invoice has been settled.\nUnsubscribe from this list.\nRegards,\nFinance');
 assert.equal(info.action,'');assert.equal(info.deadline,'');assert.ok(info.points.includes('Paid.'));
 const long=mailBrief('The report contains '+('very long text '.repeat(4000))+'.',{partial:true});
 assert.ok(long.points.length<=2);assert.ok(long.points.every(p=>p.length<=150));assert.equal(long.partial,true);
});
