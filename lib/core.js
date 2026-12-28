import ICAL from '../vendor/ical.min.js';
// 地点名称解析器：应用可注入“别名→主名称(location)”的映射，使同一地点在显示与计数时统一。
let placeResolver = null;
let placeResolverRevision = 0;
export function setPlaceResolver(fn) {
 placeResolver = typeof fn === 'function' ? fn : null;
 placeResolverRevision++;
}
export function parseCalendar(text){
 return parseCalendarData(text).events;
}
export function parseCalendarData(text){
 const root=new ICAL.Component(ICAL.parse(text));
 for(const component of root.getAllSubcomponents('vtimezone')){
  const zone=new ICAL.Timezone(component);
  ICAL.TimezoneService.register(zone.tzid,zone);
 }
 const groups=new Map();
 const records=root.getAllSubcomponents('vevent');
 for(const component of records){
  // Attach exceptions by UID below so ICAL does not scan every sibling for every event.
  const event=new ICAL.Event(component,{exceptions:[]});
  const uid=event.uid||crypto.randomUUID();
  if(!groups.has(uid))groups.set(uid,[]);
  groups.get(uid).push(event);
 }
 const result=[];
 for(const events of groups.values()){
  if(events.length===1){
   result.push(events[0]);
   continue;
  }
  const main=events.find(event=>!event.isRecurrenceException());
  if(!main){
   result.push(...events);
   continue;
  }
  for(const event of events){
   if(event.isRecurrenceException())main.relateException(event);
  }
  result.push(main);
 }
 return {events:result,recordCount:records.length};
}
export function details(event){
const desc=String(event.description||'').replace(/<br\s*\/?\s*>|<\/(?:p|div|li)>/gi,'\n').replace(/<[^>]*>/g,'').replace(/\r\n?/g,'\n');
const unique=xs=>[...new Set(xs.map(s=>s.trim()).filter(Boolean))];
const withoutParentheses=(text,standaloneOnly=false)=>{let out='';for(let i=0;i<text.length;i++){if(text[i]!=='('&&text[i]!=='（'){out+=text[i];continue;}const start=i;let depth=1,j=i+1;for(;j<text.length&&depth;j++){if(text[j]==='('||text[j]==='（')depth++;else if(text[j]===')'||text[j]==='）')depth--;}if(depth){out+=text.slice(i);break;}const standalone=(start===0||/\s/.test(text[start-1]))&&(j===text.length||/\s/.test(text[j]));if(standaloneOnly&&!standalone)out+=text.slice(start,j);i=j-1;}return out;};
const clean=t=>t.trim();const isNoise=t=>/^(?:&|＆|\.{2,}|…+|等|等(?:几|数|若干|[一二三四五六七八九十百两0-9]+)?(?:人|位)|Day\s*\d+|第[一二三四五六七八九十0-9]+天|(?:\d{4}年)?\d{1,2}月\d{1,2}日|\d{1,2}[-/.]\d{1,2}[:：]?)$/i.test(t)||/^[\p{P}]+$/u.test(t);
const split=(text,person)=>{text=withoutParentheses(text,!person).replace(/\.{3,}|…+/g,' ').replace(/等(?:几|数|若干|[一二三四五六七八九十百两0-9]+)?(?:人|位)/g,' ');const result=[];let token='',depth=0,quote=null,wholePlaceQuoted=false;const Q={'"':'"','“':'”','「':'」','『':'』'};for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c===quote){
 quote=null;
 // A standalone quoted place may be followed by another place after a space.
 if(wholePlaceQuoted&&/^\s+[^\s(（,，;；、|&＆]/.test(text.slice(i+1))){
  if(clean(token)&&!isNoise(clean(token)))result.push(clean(token));
  token='';
 }
}else token+=c;continue;}if(Q[c]){wholePlaceQuoted=!person&&depth===0&&!clean(token);quote=Q[c];continue;}if(c==='('||c==='（')depth++;else if(c===')'||c==='）')depth=Math.max(0,depth-1);const nextChar=text.slice(i+1).trimStart()[0]||'';const separator=depth===0&&(/[,，;；、|&＆]/.test(c)||(/\s/.test(c)&&(person||/[\u3400-\u9fff]/.test(token)||/[\u3400-\u9fff]/.test(nextChar)||(!!Q[nextChar]&&!!clean(token)))));if(separator){if(clean(token)&&!isNoise(clean(token)))result.push(clean(token));token='';}else token+=c;}if(clean(token)&&!isNoise(clean(token)))result.push(clean(token));return result;};
const partners=[],places=[String(event.location||'').trim()];for(const line of desc.split('\n')){if(/[【】]/.test(line))continue;const m=line.match(/^\s*(Partner|Place)\s*[:：]\s*(.*)$/i);if(!m)continue;if(m[1].toLowerCase()==='partner')partners.push(...split(m[2],true));else places.push(...split(m[2],false));}
return {title:event.summary||'未命名事件',note:desc,partners:unique(partners),places:unique(places.map(p=>placeResolver?placeResolver(p)||p:p))};}
const expansionMetadata=new WeakMap();
function metadata(event){
 let info=expansionMetadata.get(event);
 if(!info){
  info={
   uid:event.uid,recurring:event.isRecurring(),
   cancelled:String(event.component.getFirstPropertyValue('status')).toUpperCase()==='CANCELLED'
  };
  expansionMetadata.set(event,info);
 }
 return info;
}

// Use original instants within a single UID. A cancellation may omit DTSTART.
export function exceptionsByInstant(event){
 return new Map(Object.values(event.exceptions||{}).map(item=>[+item.recurrenceId.toJSDate(),item]));
}
export function calendarCancelled(event){
 return metadata(event).cancelled;
}
export function calendarEventYears(events,today=new Date()){
 let first=Infinity,last=-Infinity;
 const add=(start,end)=>{
  if(!Number.isFinite(+start))return;
  const finalDay=end>start?new Date(+end-1):start;
  first=Math.min(first,start.getFullYear());
  last=Math.max(last,finalDay.getFullYear());
 };
 for(const event of events){
  if(metadata(event).cancelled)continue;
  try{
   const exceptions=exceptionsByInstant(event);
   for(const exception of exceptions.values()){
    if(!metadata(exception).cancelled)add(exception.startDate.toJSDate(),exception.endDate?.toJSDate());
   }
   if(!event.isRecurring()){
    add(event.startDate.toJSDate(),event.endDate?.toJSDate());
    continue;
   }
   const rules=event.component.getAllProperties('rrule').map(prop=>prop.getFirstValue());
   const ongoing=rules.some(rule=>!rule.count&&!rule.until);
   if(ongoing){
    const start=event.startDate.toJSDate();
    add(start,event.endDate?.toJSDate());
    if(start<=today)add(today,today);
    for(const rule of rules)if(rule.until){
     const end=rule.until.toJSDate();
     add(end,end);
    }
    const dates=event.component.getAllProperties('rdate').flatMap(prop=>prop.getValues());
    for(const date of dates)add((date.start||date).toJSDate(),date.end?.toJSDate());
    continue;
   }
   const iterator=event.iterator();
   for(let count=0;count<100000;count++){
    const next=iterator.next();
    if(!next)break;
    if(exceptions.size&&exceptions.has(+next.toJSDate()))continue;
    const occurrence=event.getOccurrenceDetails(next);
    if(!metadata(occurrence.item).cancelled)add(occurrence.startDate.toJSDate(),occurrence.endDate?.toJSDate());
   }
  }catch{}
 }
 return Number.isFinite(first)?[Math.max(1,first),Math.min(9999,last)]:[today.getFullYear(),today.getFullYear()];
}

export function expand(events,from,to,recurring=true){
 const out=[];
 let capped=false,errors=0;
 for(const event of events){
  try{
   const info=metadata(event);
   if(info.cancelled)continue;
   const add=(start,end,item)=>{
    if(start>to||!(end>start?end>from:start>=from))return;
    const entry=metadata(item);
    if(entry.placeResolverRevision!==placeResolverRevision){
     entry.details={...details(item),allDay:item.startDate.isDate};
     entry.placeResolverRevision=placeResolverRevision;
    }
    out.push({...entry.details,places:[...entry.details.places],partners:[...entry.details.partners],
     start:new Date(start),end:new Date(end),uid:info.uid,recurring:info.recurring});
   };
   if(!info.recurring||!recurring){
    if(!info.start){
     const start=event.startDate.toJSDate();
     const end=event.endDate?.toJSDate()||start;
     Object.assign(info,{start,end});
    }
    add(info.start,info.end,event);
    continue;
   }
   const exceptions=exceptionsByInstant(event);
   const iterator=event.iterator();
   let attempts=0;
   while(attempts++<100000){
    const next=iterator.next();
    if(!next)break;
    const original=next.toJSDate();
    if(original>to)break;
    if(exceptions.has(+original))continue;
    const occurrence=event.getOccurrenceDetails(next);
    if(metadata(occurrence.item).cancelled)continue;
    const start=occurrence.startDate.toJSDate();
    add(start,occurrence.endDate?.toJSDate()||start,occurrence.item);
   }
   // A later occurrence may have moved into this interval.
   for(const item of exceptions.values()){
    if(!metadata(item).cancelled)add(item.startDate.toJSDate(),item.endDate.toJSDate(),item);
   }
   if(attempts>=100000)capped=true;
  }catch{errors++;}
 }
 return {events:out.sort((a,b)=>b.start-a.start),capped,errors};
}
export const escape=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
export function validCoord(p){
 if(!p||p.lat==null||p.lon==null)return false;
 if(typeof p.lat==='string'&&!p.lat.trim())return false;
 if(typeof p.lon==='string'&&!p.lon.trim())return false;
 const lat=Number(p.lat),lon=Number(p.lon);
 return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;
}
