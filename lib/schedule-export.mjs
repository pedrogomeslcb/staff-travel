import {resolveScheduleDay,isWeekend} from './planner.mjs';

const DAY_MS=86400000;
const MONTH_NAMES=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const WEEKDAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const STATUSES=[
  ['onsite','TAAG','FF7030A0','FFFFFFFF',1,40],
  ['onsite-half','TAAG (0.5)','FFBD92DE','FF35184C',0.5,41],
  ['remote','GER','FFFFC000','FF493600',1,42],
  ['offsite-half','GER (0.5)','FFFFE593','FF493600',0.5,43],
  ['off','F-Day','FF00B050','FF063D20',1,44],
  ['other','Other','FFE97132','FF552508',1,46],
  ['vacation','VAC','FFFF0000','FFFFFFFF',1,47],
];
const BY_STATUS=new Map(STATUSES.map(status=>[status[0],status]));
const color=argb=>({argb});
const fill=argb=>({type:'pattern',pattern:'solid',fgColor:color(argb)});
const border=(style='thin',argb='FF000000')=>({style,color:color(argb)});
const font=(size=10,argb='FF000000',bold=false)=>({name:'Aptos Narrow',size,color:color(argb),bold});
const center={horizontal:'center',vertical:'middle'};
const grid={top:border('hair'),bottom:border('hair'),left:border('hair'),right:border('hair')};
const monthLabel=key=>MONTH_NAMES[Number(key.slice(5,7))-1]+'-'+key.slice(2,4);
const validMonth=key=>/^\d{4}-(0[1-9]|1[0-2])$/.test(key);

// ISO 8601 calendar week, including weeks crossing calendar-year boundaries.
export function isoCalendarWeek(day){
  const date=new Date(day+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+4-(date.getUTCDay()||7));
  const start=Date.UTC(date.getUTCFullYear(),0,1);
  return Math.ceil(((date.getTime()-start)/DAY_MS+1)/7);
}

function addMonth(book,title,key,snapshot,team,staysByPerson){
  const sheet=book.addWorksheet(title,{views:[{state:'frozen',xSplit:5,ySplit:4,zoomScale:85,showGridLines:false}]});
  sheet.properties.defaultRowHeight=14.5;
  sheet.getRow(2).height=18.5;
  sheet.getRow(3).height=43.5;
  sheet.getRow(4).height=15;
  const widths={1:10,2:5,3:24,4:22,5:11,37:3,38:13,39:3,40:9,41:12,42:9,43:12,44:9,45:3,46:9,47:9,48:3,49:28};
  for(let c=1;c<=49;c++)sheet.getColumn(c).width=widths[c]??5.6328125;
  const label=monthLabel(key);
  const [year,month]=key.split('-').map(Number);
  const dayCount=new Date(Date.UTC(year,month,0)).getUTCDate();
  const dates=Array.from({length:dayCount},(_,i)=>key+'-'+String(i+1).padStart(2,'0'));
  sheet.mergeCells('C2:C4');
  sheet.getCell('C2').value=label;
  sheet.getCell('C2').font=font(14);
  sheet.getCell('C2').alignment={horizontal:'left',vertical:'middle'};
  sheet.getCell('D4').value='Stream';
  sheet.getCell('E2').value='Cal-Week';
  sheet.getCell('E3').value='Date';
  sheet.getCell('E4').value='Weekday';
  for(const address of ['D4','E2','E3','E4'])sheet.getCell(address).font=font();
  for(let i=0;i<31;i++){
    const col=6+i,date=dates[i],weekend=date&&isWeekend(date);
    for(let r=2;r<=4;r++){
      const cell=sheet.getCell(r,col);
      cell.font=font();cell.alignment=center;
      if(date)cell.fill=fill(weekend?'FFF2F2F2':'FFFFFFFF');
      if(r===2)cell.border={top:border()};
      if(r===4)cell.border={bottom:border('medium')};
    }
    if(date){
      sheet.getCell(2,col).value=isoCalendarWeek(date);
      sheet.getCell(3,col).value=i+1;
      sheet.getCell(4,col).value=WEEKDAYS[new Date(date+'T00:00:00Z').getUTCDay()];
    }
  }
  for(let c=2;c<=49;c++)if(c!==3)sheet.getCell(4,c).border={bottom:border('medium')};
  sheet.mergeCells('AN2:AR2');
  const project=sheet.getCell('AN2');
  project.value='project days';project.font=font(11,'FF000000',true);project.fill=fill('FFF2F2F2');project.alignment=center;
  const totalHeader=sheet.getCell('AL3');
  totalHeader.value='all project days';totalHeader.font=font(11,'FF0070C0',true);totalHeader.alignment={...center,wrapText:true};totalHeader.border={left:border(),right:border()};
  for(const [status,label,background,foreground,weight,col] of STATUSES){
    const cell=sheet.getCell(3,col);
    cell.value=label;cell.font=font(11,'FFFFFFFF',true);cell.fill=fill(status==='other'?'FFBE5014':background);cell.alignment={...center,wrapText:true};
    cell.border={left:border('thin','FFFFFFFF'),right:border('thin','FFFFFFFF'),top:border('thin','FFFFFFFF'),bottom:border('thin','FFFFFFFF')};
  }
  sheet.getCell('AW3').value='Remarks';sheet.getCell('AW3').font=font(11,'FF000000',true);

  const tagNames=new Map((snapshot.tags??[]).map(tag=>[tag.id,tag.name]));
  let row=5,number=0,previousStream;
  for(const person of team){
    const stream=tagNames.get(person.tagId)??person.department??'';
    if(number>0&&stream!==previousStream){
      sheet.getCell(row,1).value=label;sheet.getCell(row,1).font=font(11,'FFD9D9D9');
      row++;
    }
    previousStream=stream;
    sheet.getCell(row,1).value=label;sheet.getCell(row,1).font=font(11,'FFD9D9D9');
    for(const [col,value] of [[2,++number],[3,person.name],[4,stream],[5,'']]){
      const cell=sheet.getCell(row,col);cell.value=value;cell.font=font(11,'FF0070C0',true);cell.fill=fill('FFF2F2F2');cell.border={top:border('hair'),bottom:border('hair')};cell.alignment={vertical:'middle'};
    }
    const counts=new Map(STATUSES.map(([status])=>[status,0]));
    for(let i=0;i<31;i++){
      const cell=sheet.getCell(row,6+i),date=dates[i];
      cell.font=font();cell.alignment={...center,shrinkToFit:true};cell.border=grid;
      if(!date)continue;
      const entry=resolveScheduleDay(snapshot.schedule,staysByPerson.get(person.id)??[],person.id,date);
      if(entry?.status==='holiday'||entry?.status==='event'){
        cell.value=entry.status==='holiday'?'H':'E';cell.fill=fill(entry.status==='holiday'?'FF64748B':'FF0F766E');cell.font=font(10,'FFFFFFFF');
        if(entry.name)cell.note=entry.name;
        continue;
      }
      const category=BY_STATUS.get(entry?.status);
      cell.fill=fill(category?.[2]??'FFF2F2F2');
      if(!category)continue;
      const [status,code,background,foreground,weight]=category;
      cell.value=code;cell.font=font(10,foreground);
      counts.set(status,counts.get(status)+weight);
    }
    for(const [status,code,background,foreground,weight,col] of STATUSES){
      const cell=sheet.getCell(row,col);
      cell.value={formula:'COUNTIF(F'+row+':AJ'+row+',"'+code+'")'+(weight===0.5?'*0.5':''),result:counts.get(status)};
      cell.font=font(11);cell.alignment=center;cell.border={left:border(),right:border(),bottom:border('hair')};cell.numFmt='0.##';
    }
    // The supplied template's all project days includes F-Day (unlike the app's man-days KPI).
    const total=sheet.getCell(row,38);
    total.value={formula:'SUM(AN'+row+':AR'+row+')',result:STATUSES.slice(0,5).reduce((sum,[status])=>sum+counts.get(status),0)};
    total.font=font(11);total.alignment=center;total.border={left:border(),right:border(),bottom:border('hair')};total.numFmt='0.##';
    sheet.getCell(row,49).border={left:border(),bottom:border('hair')};
    row++;
  }
  return sheet;
}

// Keep every month previously represented in the full export and include the selected month even when empty.
export function addMonthlyScheduleSheets(book,snapshot,team,rawRows,{year,month}){
  const selected=String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0');
  if(!validMonth(selected))throw new RangeError('Choose a valid schedule month.');
  const months=new Set([selected]);
  for(const [,date] of rawRows)if(validMonth(date.slice(0,7)))months.add(date.slice(0,7));
  const staysByPerson=new Map();
  for(const stay of snapshot.presence){
    if(!staysByPerson.has(stay.userId))staysByPerson.set(stay.userId,[]);
    staysByPerson.get(stay.userId).push(stay);
  }
  addMonth(book,'Schedule',selected,snapshot,team,staysByPerson);
  for(const key of [...months].sort())if(key!==selected)addMonth(book,'Schedule '+key,key,snapshot,team,staysByPerson);
}
