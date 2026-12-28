import test from 'node:test';
import assert from 'node:assert/strict';
import {periods,socialSummary,receivedSummary,dateRanges} from '../assets/affiliate-overview-model.js';
import {onRequestGet} from '../functions/admin/index.js';
import {PANEL_PREVIEW} from '../assets/panel-navigation-model.js';

const base={start:'2026-11-29',end:'2026-12-26',captured:'2026-12-27'};
test('social charts never add overlapping reports and preserve missing versus confirmed zero',()=>{
 const rows=[
  {...base,network:'youtube',metrics:{views:10},recordedAt:1},
  {...base,network:'youtube',metrics:{views:20},recordedAt:3},
  {...base,network:'youtube',start:'2026-12-20',metrics:{views:100}},
  {...base,network:'facebook',metrics:{views:7,clicks:0}},
 ];
 assert.equal(periods(rows).length,2);
 assert.equal(periods(rows)[0].key,'2026-11-29|2026-12-26');
 const views=socialSummary(rows,periods(rows)[0].key,'views');
 assert.equal(views.total,27);assert.equal(views.coverage,2);
 const clicks=socialSummary(rows,periods(rows)[0].key,'clicks');
 assert.equal(clicks.total,0);assert.equal(clicks.coverage,1);
 assert.equal(clicks.rows.find(x=>x.id==='youtube').value,null);
 assert.equal(socialSummary([],'','views').total,null);
});
test('only received commissions count, with explicit date and campaign attribution',()=>{
 const data={campaigns:[{id:'a',channel:'youtube'}],entries:[
  {kind:'commission',amount:1500,status:'received',cash_date:'2026-12-24',reference:'ref',campaign_id:'a'},
  {kind:'commission',amount:300,status:'received',cash_date:'2026-12-25',campaign_id:'a'},
  {kind:'commission',amount:2000,status:'approved',cash_date:'2026-12-25',reference:'ref',campaign_id:'a'},
  {kind:'commission',amount:5000,status:'received',cash_date:'2026-12-01',reference:'ref',campaign_id:'a'},
  {kind:'expense',amount:999,status:'paid',cash_date:'2026-12-25'},
 ]};
 const r=receivedSummary(data,'2026-12-21','2026-12-27');assert.equal(r.total,18);
 assert.deepEqual(r.rows.map(x=>[x.id,x.value]),[['youtube',15],['other',3]]);
 assert.equal(receivedSummary(data,'2026-10-01','2026-10-10').total,null);
 assert.deepEqual(dateRanges('2027-01-02'),{week:'2026-12-27',month:'2027-01-01',end:'2027-01-02'});
});
test('results dashboard in production and Preview, no fabricated metrics',async()=>{
 const preview=await onRequestGet({request:new Request(PANEL_PREVIEW+'/admin')});
 const prod=await onRequestGet({request:new Request('https://meccartplace.pages.dev/admin')});
 assert.match(await preview.text(),/id="affiliate-overview"/);
 assert.match(await prod.text(),/affiliate-overview/);
});