import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCashBalanceProjection as read } from '../lib/cash-ledger-projection.mjs';
const anchor='2026-01-01T10:00:00-05:00';
const encode=(fields)=>fields.map(encodeURIComponent).join('|');
const entries=[
  ['draw-a','','-10.00','Cleared','Yes','historic'],
  ['draw-b','','-10.00','Cleared','Yes','historic'],
  ['bill','','','Pending','No','bill']
];
function input(rows=entries,tracked=123456){return [{id:'evt-ows-20261130',automationMeta:{lvptCashLedgerProjection:{version:1,openingCents:123456,trackedCents:tracked,asOf:encodeURIComponent(anchor),entries:rows.map(encode).join(';')}}}];}
test('baseline and prior draws',()=>assert.equal(read(input()).cents,123456));
test('pending amount excluded',()=>assert.equal(read(input([...entries.slice(0,2),['bill','','-25.00','Pending','No','bill']])).cents,123456));
test('new cleared expense',()=>assert.equal(read(input([...entries.slice(0,2),['bill','2026-01-02T10:00:00-05:00','-25.00','Cleared','No','bill']],120956)).cents,120956));
test('new cleared deposit',()=>assert.equal(read(input([...entries,['deposit','2026-01-02T10:00:00-05:00','25.00','Cleared','No','deposit']],125956)).cents,125956));
test('duplicate ids',()=>assert.equal(read(input([...entries,entries[0]])).status,'unavailable'));
test('duplicate sources',()=>assert.equal(read(input([...entries,['a','2026-01-02T10:00:00-05:00','1.00','Cleared','No','dup'],['b','2026-01-03T10:00:00-05:00','1.00','Cleared','No','dup']],123656)).status,'unavailable'));
test('old or missing settlement date',()=>assert.equal(read(input([...entries,['a',anchor,'1.00','Cleared','No','a']],123556)).status,'unavailable'));
test('invalid amount',()=>assert.equal(read(input([...entries,['a','2026-01-02T10:00:00-05:00','1.001','Cleared','No','a']],123556)).status,'unavailable'));
test('formula discrepancy',()=>assert.equal(read(input(entries,1)).status,'unavailable'));
test('missing projection',()=>assert.equal(read([]).status,'unavailable'));
test('duplicate anchor',()=>assert.equal(read([...input(),...input()]).status,'unavailable'));
test('unknown status',()=>assert.equal(read(input([...entries,['a','','1','Paid maybe','No','a']])).status,'unavailable'));
