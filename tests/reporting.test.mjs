import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import {countryMonths,yearCounts} from '../lib/country-days.mjs';
import {plannerWorkbook} from '../lib/export-workbook.mjs';
import {isoCalendarWeek} from '../lib/schedule-export.mjs';

const stay=(outDate,returnDate,extra={})=>({userId:'p',outDate,returnDate,...extra});
test('country days include weekends and both endpoints, merge overlaps and split years',()=>{
  const counts=countryMonths([stay('2026-12-30','2027-01-03'),stay('2027-01-02','2027-01-04'),
    stay('2027-01-08','2027-01-08'),stay('2027-02-01','2027-02-08',{canceledAt:'2026-12-01'}),
    stay('2027-02-30','2027-03-01'),stay('2027-03-04','2027-03-01')]).get('p');
  assert.deepEqual([...counts],[['2026-12',2],['2027-01',5]]);
  assert.equal(yearCounts(countryMonths([stay('2028-01-01','2028-03-31')]).get('p'),2028).reduce((a,b)=>a+b),91);
});
test('Excel round trip keeps permissions, text identifiers and separate weekday and calendar totals',async()=>{
  const person={id:'p',name:'Traveler'};
  const trip=stay('2026-11-20','2026-11-23',{id:'t',person:'Traveler',checkin:'2026-11-20',checkout:'2026-11-23',membership:'000123'});
  const snapshot={currentUser:{...person,role:'user'},people:[person],presence:[trip],schedule:{},trips:[trip],transferTrips:[trip],tags:[],users:[person]};
  assert.throws(()=>plannerWorkbook(snapshot),/Administrator access required/);
  snapshot.currentUser.role='admin';
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(await plannerWorkbook(snapshot,{year:2026,month:11}).xlsx.writeBuffer());
  const calendar=book.getWorksheet('Schedule');
  assert.equal(calendar.getCell('C2').value,'Nov-26');
  assert.equal(calendar.getCell('C5').value,'Traveler');
  assert.equal(calendar.getCell('Y5').value,'TAAG'); // 20 November, Friday
  assert.equal(calendar.getCell('Z5').value,null); // Saturday
  assert.equal(calendar.getCell('AB5').value,'TAAG'); // 23 November, Monday
  assert.equal(calendar.getCell('AN5').value.result,2);
  assert.equal(book.getWorksheet('Schedule data').rowCount,3);
  assert.equal(book.getWorksheet('Days in country').getCell('M2').value,4);
  assert.equal(book.getWorksheet('Hotel and flights').getCell('H2').value,'000123');
  assert.equal(book.getWorksheet('Hotel and flights').getCell('V1').value,'Confirmation requested to hotel');
  assert.equal(book.getWorksheet('Transfers').rowCount,3);
  assert.equal(!!book.getWorksheet('Logs'),true);
  assert.equal(!!book.getWorksheet('Users and access'),true);
});

test('monthly export preserves the reference format, half-day weights and cross-year records',async()=>{
  const p={id:'p',name:'Member',tagId:'t'},q={id:'q',name:'Second',tagId:'u'};
  const statuses=['onsite','onsite-half','remote','offsite-half','off','other','vacation','blank'];
  const dates=['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07','2026-12-08','2026-12-09','2026-12-10'];
  const schedule=Object.fromEntries(dates.map((date,i)=>['p|'+date,{status:statuses[i]}]));
  schedule['p|2027-01-04']={status:'remote'};
  schedule['p|2026-12-05']={status:'onsite'}; // weekends never count
  const snapshot={currentUser:{...p,role:'admin'},people:[p,q,{id:'root',name:'admin',isPrimaryAdmin:true}],presence:[],schedule,trips:[],transferTrips:[],tags:[{id:'t',name:'TMO'},{id:'u',name:'Workstream'}],users:[p,q]};
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(await plannerWorkbook(snapshot,{year:2026,month:12}).xlsx.writeBuffer());
  const sheet=book.getWorksheet('Schedule');
  assert.equal(sheet.getCell('C2').value,'Dec-26');
  assert.equal(sheet.getCell('F2').value,49);
  assert.equal(sheet.getCell('F3').value,1);
  assert.equal(sheet.getCell('F4').value,'Tue');
  assert.equal(sheet.getCell('D5').value,'TMO');
  assert.equal(sheet.getCell('F5').value,'TAAG');
  assert.equal(sheet.getCell('F5').fill.fgColor.argb,'FF7030A0');
  assert.equal(sheet.getCell('G5').value,'TAAG (0.5)');
  assert.equal(sheet.getCell('I5').value,'GER (0.5)');
  assert.equal(sheet.getCell('J5').value,null);
  assert.equal(sheet.getCell('L5').value,'F-Day');
  assert.equal(sheet.getCell('O5').value,null);
  assert.equal(sheet.getCell('AO5').value.result,0.5);
  assert.equal(sheet.getCell('AQ5').value.result,0.5);
  assert.equal(sheet.getCell('AL5').value.result,4);
  assert.equal(sheet.getCell('AL5').value.formula,'SUM(AN5:AR5)');
  assert.equal(sheet.getCell('AT5').value.result,1);
  assert.equal(sheet.getCell('AU5').value.result,1);
  assert.equal(sheet.getCell('C6').value,null);
  assert.equal(sheet.getCell('C7').value,'Second');
  assert.equal(sheet.getCell('AW3').value,'Remarks');
  const jan=book.getWorksheet('Schedule 2027-01');
  assert.equal(jan.getCell('F2').value,53);
  assert.equal(jan.getCell('I5').value,'GER');
  assert.equal(isoCalendarWeek('2027-01-04'),1);
  const feb=plannerWorkbook(snapshot,{year:2028,month:2}).getWorksheet('Schedule');
  assert.equal(feb.getCell('AH3').value,29);
  assert.equal(feb.getCell('AI3').value,null);
});
