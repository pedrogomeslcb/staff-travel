import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAdminDashboard,dashboardActions,weeklyFlightMovements} from '../lib/admin-dashboard.mjs';
import {driverIdentity} from '../lib/driver-catalog.mjs';
import {DRIVERS} from '../lib/transfers.mjs';
import {buildTransferPlan,transferSlot} from '../lib/transfer-plan.mjs';
const today='2027-01-18';
const makeTrip=(id,extra={})=>({id,userId:id,person:'Person '+id,hotel:'Not specified',checkin:today,checkout:'2027-01-20',outDate:today,outTime:'06:20',outFlight:'LH560',outDestination:'NBJ',returnDate:'2027-01-20',returnFlight:'LH561',returnOrigin:'NBJ',pickupDate:'2027-01-20',pickupTime:'19:00',...extra});
const base={today,people:[],schedule:{},presence:[],allocations:{},transferTrips:[],drivers:DRIVERS};
test('hotel dashboard queues are mutually exclusive and distinguish pending and completed work',()=>{
 const trips=[makeTrip('new'),makeTrip('requested',{hotelRequested:true}),makeTrip('confirmed',{confirmationNumber:'A'}),makeTrip('edited',{confirmationNumber:'B',needsReview:true}),makeTrip('cancel',{canceledAt:today,hotelCancellationRequired:true}),makeTrip('notified',{canceledAt:today,hotelCancellationRequired:true,hotelCancellationNotifiedAt:today}),makeTrip('archived',{archivedAt:today})];
 const data=buildAdminDashboard({...base,trips});
 assert.deepEqual(Object.fromEntries(Object.entries(data.tasks).map(([k,v])=>[k,v.map(r=>r.id)])),{request:['new'],confirmation:['requested'],reconfirm:['edited'],cancel:['cancel'],transfer:[]});
 assert.equal(data.pending,4);assert.equal(data.checkins.length,4);assert.equal(data.movements.length,4);
});
test('transfer queue counts groups, seats and excludes canceled/archived requests',()=>{
 const trips=[makeTrip('a'),makeTrip('b'),makeTrip('c',{canceledAt:today}),makeTrip('d',{archivedAt:today})];
 const key=transferSlot(trips[0],'arrival').key;
 const result=buildAdminDashboard({...base,trips,transferTrips:trips,allocations:{[key]:{driverIds:['jos'],revision:1}}});
 assert.equal(result.tasks.transfer.length,1);
 assert.equal(result.tasks.transfer[0].people,2);
 assert.equal(result.tasks.transfer[0].unseated,2);
 assert.equal(result.todayTransfers.length,1);
});
test('driver rename keeps ID, capacity, existing group allocation and uses new contact details',()=>{
 const driver=driverIdentity({driver_id:'ota',name:'New name',license_plate:'UPDATED',contact:'+244 555'});
 assert.deepEqual(driver,{id:'ota',name:'New name',licensePlate:'UPDATED',contact:'+244 555',capacity:10});
 const trip=makeTrip('a'),key=transferSlot(trip,'arrival').key;
 const plan=buildTransferPlan([trip],{period:'all',today,drivers:[driver],allocations:{[key]:{driverIds:['ota'],revision:1}}});
 const group=plan.days.flatMap(d=>d.groups).find(g=>g.key===key);
 assert.equal(group.unseated,0);assert.equal(group.drivers[0].name,'New name');
 assert.equal(driverIdentity({name:'Jos'}).id,'jos');
});
test('Otavio vehicle seats 10 passengers and flags an eleventh as unseated',()=>{
 const trips=Array.from({length:11},(_,i)=>makeTrip('passenger-'+i));
 const key=transferSlot(trips[0],'arrival').key;
 const plan=buildTransferPlan(trips,{direction:'arrival',period:'all',today,allocations:{[key]:{driverIds:['ota'],revision:1}}});
 const group=plan.days.flatMap(d=>d.groups).find(g=>g.key===key);
 assert.equal(DRIVERS.find(d=>d.id==='ota').capacity,10);
 assert.equal(group.drivers[0].capacity,10);
 assert.equal(group.drivers[0].passengers.length,10);
 assert.equal(group.unseated,1);
});
test('missing driver references are not presented as a valid empty transfer queue',()=>{
 const data=buildAdminDashboard({...base,trips:[makeTrip('a')],drivers:undefined,transferTrips:[makeTrip('a')]});
 assert.equal(data.transferReady,false);assert.equal(data.tasks.transfer.length,0);
});

test('action queue prioritizes unresolved past dates, today and missing dates before upcoming work',()=>{
 const tasks={request:[{id:'future',date:'2027-01-20',name:'Future'},{id:'today',date:today,name:'Today'}],confirmation:[{id:'past',date:'2027-01-16',name:'Past'}],reconfirm:[],cancel:[],transfer:[{id:'unknown',date:'',name:'Unknown'},{id:'transfer',date:today,time:'08:00',name:'Transfer'}]};
 assert.deepEqual(dashboardActions(tasks,today).map(r=>r.id),['past','today','transfer','unknown','future']);
 assert.deepEqual(dashboardActions(tasks,today,'priority').map(r=>r.id),['past','today','transfer','unknown']);
 assert.deepEqual(dashboardActions(tasks,today,'hotel').map(r=>r.id),['past','today','future']);
 assert.deepEqual(dashboardActions(tasks,today,'transfer').map(r=>r.id),['transfer','unknown']);
 assert.equal(dashboardActions(tasks,today).find(r=>r.id==='unknown').timing,'undated');
 assert.equal(tasks.request[0].id,'future');
});

test('weekly movements include Monday–Sunday and cross-year boundaries, using flight not pickup times',()=>{
 const flights=[
  makeTrip('monday',{outDate:'2026-12-28',outTime:'06:20',returnDate:'2027-01-03',returnTime:'22:55',pickupTime:'19:00'}),
  makeTrip('next',{outDate:'2027-01-04',outTime:'08:15',returnDate:'2027-01-10',returnTime:'10:35'}),
  makeTrip('early',{outDate:'2027-01-04',outTime:'07:30',returnDate:'2027-01-11'}),
  makeTrip('cancel',{outDate:'2027-01-01',canceledAt:'2026-12-20'}),
  makeTrip('archive',{outDate:'2027-01-01',archivedAt:'2026-12-20'}),
  makeTrip('outside',{outDate:'2026-12-27',returnDate:'2027-01-11'}),
 ];
 const [current,next]=weeklyFlightMovements(flights,'2026-12-30');
 assert.deepEqual([current.start,current.end,next.start,next.end],['2026-12-28','2027-01-03','2027-01-04','2027-01-10']);
 assert.deepEqual(current.arrivals.map(m=>m.tripId),['monday']);
 assert.deepEqual(current.departures.map(m=>[m.tripId,m.date,m.time,m.flight]),[['monday','2027-01-03','22:55','LH561']]);
 assert.deepEqual(next.arrivals.map(m=>m.tripId),['early','next']);
 assert.deepEqual(next.departures.map(m=>m.tripId),['next']);
 assert.equal(weeklyFlightMovements([], '2027-01-03')[0].start,'2026-12-28');
});
