import ICAL from '../vendor/ical.min.js';
// 地点名称解析器：应用可注入“别名→主名称(location)”的映射，使同一地点在显示与计数时统一。
let placeResolver = null;
let placeResolverRevision = 0;
export function setPlaceResolver(fn) {
 placeResolver = typeof fn === 'function' ? fn : null;
 placeResolverRevision++;
}
let partnerResolver = null;
let partnerResolverRevision = 0;
export function setPartnerResolver(fn) {
 partnerResolver = typeof fn === 'function' ? fn : null;
 partnerResolverRevision++;
}
export function parseCalendar(text){
 return parseCalendarData(text).events;
}
const ianaZoneCache=new Map();
function ianaZone(tzid){
 if(ianaZoneCache.has(tzid))return ianaZoneCache.get(tzid);
 let formatter;
 try{
  formatter=new Intl.DateTimeFormat('en-US',{timeZone:tzid,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
 }catch{}
 if(!formatter){ianaZoneCache.set(tzid,null);return null;}
 const wallUtc=(year,month,day,hour,minute,second)=>{
  const date=new Date(0);
  date.setUTCFullYear(year,month-1,day);
  date.setUTCHours(hour,minute,second,0);
  return date.getTime();
 };
 const offsetAt=utc=>{
  const parts={};
  for(const {type,value} of formatter.formatToParts(new Date(utc)))if(type!=='literal')parts[type]=Number(value);
  return (wallUtc(parts.year,parts.month,parts.day,parts.hour%24,parts.minute,parts.second)-utc)/1000;
 };
 const zone=new ICAL.Timezone({tzid});
 zone.utcOffset=time=>{
  const wall=wallUtc(time.year,time.month,time.day,time.hour,time.minute,time.second);
  let utc=wall;
  for(let attempt=0;attempt<3;attempt++)utc=wall-offsetAt(utc)*1000;
  return (wall-utc)/1000;
 };
 ianaZoneCache.set(tzid,zone);
 return zone;
}
function validDateValue(value){
 const match=typeof value==='string'?/^(\d{4})-(\d{2})-(\d{2})$/.exec(value):null;
 if(!match)return false;
 const [year,month,day]=match.slice(1).map(Number);
 if(year<1||year>9999||month<1||month>12||day<1)return false;
 const days=new Date(0);
 days.setUTCFullYear(year,month,0);
 return day<=days.getUTCDate();
}
function validDateTimeValue(value){
 const match=typeof value==='string'?/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:Z)?$/.exec(value):null;
 if(!match)return false;
 if(!validDateValue(match[1]+'-'+match[2]+'-'+match[3]))return false;
 const hour=Number(match[4]),minute=Number(match[5]),second=Number(match[6]);
 return hour<=23&&minute<=59&&second<=60;
}
const calendarValidationError=message=>Object.assign(Error(message),{calendarValidation:true});
function parseErrorRecordIndex(text){
 const unfolded=[];
 for(const line of String(text).replace(/\r\n?/g,'\n').split('\n')){
  if((line.startsWith(' ')||line.startsWith('\t'))&&unfolded.length)unfolded[unfolded.length-1]+=line.slice(1);
  else unfolded.push(line);
 }
 let depth=0,start=-1,index=0;
 for(let i=0;i<unfolded.length;i++){
  const upper=unfolded[i].toUpperCase();
  if(upper==='BEGIN:VEVENT'&&depth===0){start=i;depth=1;continue;}
  if(!depth)continue;
  if(upper.startsWith('BEGIN:'))depth++;
  else if(upper==='END:VEVENT'&&--depth===0){
   index++;
   try{ICAL.parse(['BEGIN:VCALENDAR','VERSION:2.0',...unfolded.slice(start,i+1),'END:VCALENDAR'].join('\r\n'));}
   catch{return index;}
  }
 }
 return 0;
}
export function parseCalendarData(text){
 let root;
 try{root=new ICAL.Component(ICAL.parse(text));}
 catch(error){
  const message=String(error?.message||'');
  if(/BYDAY|BYMONTH|BYSETPOS|BYWEEKNO|BYYEARDAY|BYHOUR|BYMINUTE|BYSECOND|frequency|invalid BY|Could not extract integer/i.test(message)){
   const index=parseErrorRecordIndex(text);
   throw calendarValidationError(index?'第 '+index+' 个 VEVENT 的 RRULE 无效':'重复规则 RRULE 无效');
  }
  throw calendarValidationError('日历文件格式无效');
 }
 if(!root||root.name!=='vcalendar')throw calendarValidationError('日历文件格式无效');
 const records=root.getAllSubcomponents('vevent');
 if(!records.length)throw calendarValidationError('日历没有有效事件');
 const zoneComponents=new Map();
 for(const component of root.getAllSubcomponents('vtimezone')){
  const tzid=component.getFirstPropertyValue('tzid');
  if(typeof tzid==='string'&&tzid&&!zoneComponents.has(tzid))zoneComponents.set(tzid,component);
 }
 const temporaryZones=new Map();
 const useZone=(tzid,zone)=>{
  if(temporaryZones.has(tzid))return;
  const had=ICAL.TimezoneService.has(tzid);
  const prior=had?ICAL.TimezoneService.get(tzid):undefined;
  ICAL.TimezoneService.register(tzid,zone);
  temporaryZones.set(tzid,{had,prior});
 };
 try{
  records.forEach((component,recordIndex)=>{
   const index=recordIndex+1;
   const fail=(field,reason='无效')=>{throw calendarValidationError('第 '+index+' 个 VEVENT 的 '+field+' '+reason);};
   const cancelled=String(component.getFirstPropertyValue('status')??'').toUpperCase()==='CANCELLED';
   const resolveZone=(tzid,field)=>{
    if(zoneComponents.has(tzid))return;
    if(/^(?:UTC|GMT|Z)$/i.test(tzid)){useZone(tzid,ICAL.Timezone.utcTimezone);return;}
    const zone=ianaZone(tzid);
    if(!zone)fail(field,'时区无法解析');
    useZone(tzid,zone);
   };
   const timeValid=time=>{
    try{return typeof time?.toJSDate==='function'&&Number.isFinite(+time.toJSDate());}
    catch{return false;}
   };
   const checkDateProperty=field=>{
    for(const prop of component.getAllProperties(field.toLowerCase())){
     const [,,type,...values]=prop.jCal;
     const flat=[];
     const collect=value=>{if(Array.isArray(value))for(const item of value)collect(item);else flat.push(value);};
     for(const value of values)collect(value);
     if(!['date','date-time','period'].includes(type)||!flat.length)fail(field);
     if(type==='date'){
      if(flat.some(value=>!validDateValue(value)))fail(field);
     }else if(type==='date-time'){
      if(flat.some(value=>!validDateTimeValue(value)))fail(field);
     }else{
      for(const value of flat){
       if(typeof value!=='string')fail(field);
       if(/^[+-]?P/i.test(value))continue;
       if(!validDateTimeValue(value)&&!validDateValue(value))fail(field);
      }
     }
     const params=prop.jCal[1]||{};
     const tzid=Array.isArray(params.tzid)?params.tzid[0]:params.tzid;
     if(type!=='date'&&typeof tzid==='string'&&tzid&&flat.some(value=>typeof value==='string'&&validDateTimeValue(value)&&!value.endsWith('Z')))resolveZone(tzid,field);
     let parsed;
     try{parsed=prop.getValues();}catch{fail(field);}
     if(!parsed.length)fail(field);
     for(const value of parsed){
      const time=value?.toJSDate?value:value?.start?.toJSDate?value.start:null;
      if(!time||!timeValid(time))fail(field);
      if(value?.end?.toJSDate&&!timeValid(value.end))fail(field);
     }
    }
   };
   if(!component.getAllProperties('dtstart').length&&!cancelled)throw calendarValidationError('第 '+index+' 个 VEVENT 缺少 DTSTART');
   for(const field of ['DTSTART','DTEND','RECURRENCE-ID','RDATE','EXDATE'])checkDateProperty(field);
   for(const prop of component.getAllProperties('duration')){
    let value;
    try{value=prop.getFirstValue();}catch{fail('DURATION');}
    if(!value||typeof value.toSeconds!=='function')fail('DURATION');
   }
   for(const prop of component.getAllProperties('rrule')){
    const raw=prop.jCal[3];
    if(!raw||typeof raw!=='object'||typeof raw.freq!=='string')fail('RRULE');
    if(raw.until!==undefined&&!(validDateTimeValue(raw.until)||validDateValue(raw.until)))fail('RRULE');
    let rule;
    try{rule=prop.getFirstValue();}catch{fail('RRULE');}
    if(!rule||typeof rule.freq!=='string')fail('RRULE');
    if(rule.until?.toJSDate&&!timeValid(rule.until))fail('RRULE');
   }
  });
 const groups=new Map();
 const allMainEvents=[];
  for(const component of records){
  // Attach exceptions by UID below so ICAL does not scan every sibling for every event.
  const event=new ICAL.Event(component,{exceptions:[]});
  const uid=event.uid||crypto.randomUUID();
  if(!groups.has(uid))groups.set(uid,[]);
  groups.get(uid).push(event);
 }
 const warnings=[];
 // Detect duplicate main events before deduplicating by UID. Legal
 // RECURRENCE-ID exceptions (moved or cancelled instances) are not duplicates.
 for(const [uid,events] of groups){
  const mains=events.filter(event=>!event.isRecurrenceException());
  if(mains.length>1){
   const kept=details(mains[0]);
   warnings.push({
    type:'duplicate-uid',uid,count:mains.length,keptTitle:kept.title,
    droppedCount:mains.length-1,
   });
  }
  const main=mains[0];
  if(!main)continue;
  if(String(main.component.getFirstPropertyValue('status')??'').toUpperCase()==='CANCELLED')continue;
  const info=details(main);
  const start=main.startDate?.toJSDate?.();
  const end=main.endDate?.toJSDate?.()||start;
  if(!start||!Number.isFinite(start.getTime()))continue;
  allMainEvents.push({
   uid,title:info.title,start:+start,end:+end,
   places:[...info.places].sort(),
  });
 }
 // Suspected duplicates across different UIDs share title, start, end and
 // places. They are reported only; nothing is merged or removed.
 const suspects=new Map();
 for(const event of allMainEvents){
  const key=JSON.stringify([event.title.trim(),event.start,event.end,event.places]);
  let entry=suspects.get(key);
  if(!entry){entry={...event,uids:[]};suspects.set(key,entry);}
  entry.uids.push(event.uid);
 }
 for(const entry of suspects.values()){
  if(entry.uids.length>1){
   warnings.push({
    type:'suspected-duplicate',title:entry.title,
    start:new Date(entry.start).toISOString(),
    end:new Date(entry.end).toISOString(),
    places:entry.places,count:entry.uids.length,uids:entry.uids,
   });
  }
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
  if(!result.some(event=>Number.isFinite(event.startDate?.toJSDate().getTime())))throw calendarValidationError('日历没有有效事件');
  return {events:result,recordCount:records.length,warnings};
 }catch(error){
  if(error?.calendarValidation)throw error;
  throw calendarValidationError('日历格式无效');
 }finally{
  for(const [tzid,{had,prior}] of [...temporaryZones].reverse()){
   if(had)ICAL.TimezoneService.register(tzid,prior);
   else ICAL.TimezoneService.remove(tzid);
  }
 }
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
const partnerOrigins=unique(partners);
const partnerOriginMap={};
for(const name of partnerOrigins)partnerOriginMap[name]=partnerResolver?partnerResolver(name)||name:name;
return {title:event.summary||'未命名事件',note:desc,partners:unique(partnerOrigins.map(name=>partnerOriginMap[name])),partnerOrigins,partnerOriginMap,places:unique(places.map(p=>placeResolver?placeResolver(p)||p:p))};}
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
   const add=(start,end,item,sourceStart,sourceEnd)=>{
    if(start>to||!(end>start?end>from:start>=from))return;
    const entry=metadata(item);
    if(entry.placeResolverRevision!==placeResolverRevision||entry.partnerResolverRevision!==partnerResolverRevision){
     entry.details={...details(item),allDay:item.startDate.isDate};
     entry.placeResolverRevision=placeResolverRevision;
     entry.partnerResolverRevision=partnerResolverRevision;
    }
    // Keep reliable source-zone wall dates so trip headings written in the
    // source calendar can be mapped onto displayed local days. Floating and
    // date-only times stay on the local fallback path.
    const sourceDays=(()=>{
     const zone=sourceStart?.zone;
     const tzid=zone?.tzid;
     if(!tzid||tzid==='floating')return null;
     const wallDay=t=>Date.UTC(t.year,t.month-1,t.day);
     const first=wallDay(sourceStart);
     if(!Number.isFinite(first))return null;
     let last=first;
     if(end>start&&sourceEnd){
      last=wallDay(sourceEnd);
      if(sourceEnd.hour===0&&sourceEnd.minute===0&&sourceEnd.second===0)last-=86400000;
      if(last<first)last=first;
     }
     const localEnd=end>start?new Date(+end-1):new Date(start);
     const localFirst=Date.UTC(start.getFullYear(),start.getMonth(),start.getDate());
     const localLast=Date.UTC(localEnd.getFullYear(),localEnd.getMonth(),localEnd.getDate());
     if(first===localFirst&&last===localLast)return null;
     const iso=day=>new Date(day).toISOString().slice(0,10);
     return {start:iso(first),end:iso(last)};
    })();
    out.push({...entry.details,places:[...entry.details.places],partners:[...entry.details.partners],
     partnerOrigins:[...(entry.details.partnerOrigins||[])],partnerOriginMap:{...(entry.details.partnerOriginMap||{})},
     start:new Date(start),end:new Date(end),uid:info.uid,recurring:info.recurring,
     ...(sourceDays?{sourceDays}:{})});
   };
   if(!info.recurring||!recurring){
    if(!info.start){
     const start=event.startDate.toJSDate();
     const end=event.endDate?.toJSDate()||start;
     Object.assign(info,{start,end});
    }
    add(info.start,info.end,event,event.startDate,event.endDate);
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
     add(start,occurrence.endDate?.toJSDate()||start,occurrence.item,occurrence.startDate,occurrence.endDate);
   }
   // A later occurrence may have moved into this interval.
   for(const item of exceptions.values()){
    if(!metadata(item).cancelled)add(item.startDate.toJSDate(),item.endDate?.toJSDate()||item.startDate.toJSDate(),item,item.startDate,item.endDate);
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
