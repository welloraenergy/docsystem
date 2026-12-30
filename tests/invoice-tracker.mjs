import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync(new URL('../invoice-tracker.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
const ctx=vm.createContext({window:{},Intl,Date,Map,Number,Math,String,Error,console});
vm.runInContext(src+'\nObject.assign(globalThis,{minor,day,plusDays,paid,balance,status,summaries,todayMY,csvCell});',ctx);
const {minor,day,plusDays,paid,balance,status,summaries,todayMY,csvCell}=ctx;
assert.equal(minor('100.01'),10001);assert.equal(minor('0.09'),9);assert.throws(()=>minor('1.005'));assert.throws(()=>minor('-1'));assert.throws(()=>minor('0'));
assert.equal(plusDays('2028-02-28',1),'2028-02-29');assert.throws(()=>day('2027-02-29'));assert.equal(todayMY(new Date('2026-12-30T16:30:00Z')),'2026-12-31');
const invoice={amountMinor:100000,direction:'OUT',currency:'MYR',dueDate:'2027-01-02',payments:[{amountMinor:30000},{amountMinor:10000,voided:true}]};
assert.equal(paid(invoice),30000);assert.equal(balance(invoice),70000);
assert.equal(status(invoice,'2026-12-25'),'Outstanding');assert.equal(status(invoice,'2026-12-26'),'Due Soon');assert.equal(status(invoice,'2027-01-02'),'Due Today');assert.equal(status(invoice,'2027-01-03'),'Overdue');assert.equal(status({...invoice,voided:true},'2027-01-03'),'Voided');assert.equal(status({...invoice,payments:[{amountMinor:100000}]},'2027-01-03'),'Settled');
const result=summaries([invoice,{...invoice,direction:'IN'},{...invoice,currency:'USD'},{...invoice,voided:true}],'2027-01-03');
assert.equal(result.length,3);for(const x of result){assert.equal(x.total,100000);assert.equal(x.paid,30000);assert.equal(x.balance,70000);assert.equal(x.overdue,70000)}
assert.equal(csvCell('=1+1'),'"\'=1+1"');assert.equal(csvCell('A"B'),'"A""B"');
const index=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),auth=fs.readFileSync(new URL('../auth.js',import.meta.url),'utf8');
assert.match(index,/data-tab="invoice-tracker" hidden/);assert.match(index,/id="invoice-tracker" class="panel"/);assert.match(index,/!window.DocSystemInvoiceAccess/);assert.match(auth,/profile\.invoiceTrackerAccess===true/);assert.match(auth,/DocSystemInvoiceClear/);assert.match(src,/cfg\.data\(\)\.enabled!==true/);assert.match(src,/const C='invoiceTrackerInvoices', F='invoiceTrackerFiles'/);
console.log('PASS: invoice money, Malaysia dates, due states, partial and void payments, currency/direction isolation, CSV safety, activation and module wiring.');
