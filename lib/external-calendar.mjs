// Derived schedule defaults are not stored as manual entries or travel records.
export function calendarPresence(people,events){
  const rows=[];
  for(const person of people){
    if(person.scheduleHidden)continue;
    const country=person.holidayCountry||'DE',byDate=new Map();
    for(const event of events){
      if(event.country!=='ALL'&&event.country!==country)continue;
      const previous=byDate.get(event.day);
      if(!previous||event.kind==='holiday'&&previous.kind!=='holiday'||event.kind===previous.kind&&event.country===country&&previous.country==='ALL')byDate.set(event.day,event);
    }
    for(const event of byDate.values())rows.push({userId:person.id,checkin:event.day,checkout:event.day,calendarStatus:event.kind==='event'?'other':event.kind,calendarName:event.name});
  }
  return rows;
}
