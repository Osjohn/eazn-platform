const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(readFileSync(require('node:path').join(__dirname,'../frontend/assets/approval-history.js'),'utf8'),context);
const api=vm.runInContext('approvalHistory',context);
test('validates month, rejects malformed and excess rows',()=>{
 assert.equal(api.validMonth('2026-12'),true);
 for(const v of ['0000-01','2026-1','2026-13','2026-12\n','2026-12-01',null])assert.equal(api.validMonth(v),false);
 assert.throws(()=>api.csv(Array(2001).fill({})),/verify/);
 assert.throws(()=>api.csv([null]),/verify/);
});
test('escapes and neutralizes formulas, preserves currency/amount, never includes supplier URL',()=>{
 const out=api.csv([{item:'  =HYPERLINK("malicious")',requester:'+tag@example.com',reason:'One, two\r\nSecond line',amount:'1234.50',currency:'USD',review_note:'\u200b＠formula',supplier_quote_url:'https://example.org/secret'}]);
 assert.ok(out.includes(`"'  =HYPERLINK(""malicious"")"`));
 assert.ok(out.includes(`"'+tag@example.com",1234.50,"USD"`));
 assert.ok(out.includes(`"One, two\r\nSecond line"`));
 assert.ok(out.includes(`"'\u200b＠formula"`));
 assert.ok(!out.includes('example.org/secret'));
 assert.ok(api.csv([]).startsWith('"Request ID","Item"'));
});
