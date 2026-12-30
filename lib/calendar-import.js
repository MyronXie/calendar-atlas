import ICAL from '../vendor/ical.min.js';
import {details,parseCalendarData} from './core.js';

const relevant=new Set(['summary','description','location','dtstart','dtend','duration','rrule','rdate','exdate','status']);
const zonedFields=new Set(['dtstart','dtend','rdate','exdate','recurrence-id']);

function zoneSignature(zone){
 // Match the observance fields ICAL uses to calculate transitions. Labels
 // and serialization order do not change an event's time.
 return JSON.stringify(zone.getAllSubcomponents().map(observance=>{
  const rule=observance.getFirstProperty('rrule')?.jCal[3];
  const ruleParts=Object.entries(rule||{}).sort(([a],[b])=>a.localeCompare(b))
   .map(([key,value])=>[key,Array.isArray(value)?[...value].sort():value]);
  return JSON.stringify([
   observance.name,
   observance.getFirstPropertyValue('dtstart')?.toString(),
   observance.getFirstPropertyValue('tzoffsetfrom')?.toSeconds(),
   observance.getFirstPropertyValue('tzoffsetto')?.toSeconds(),
   ruleParts,
   observance.getAllProperties('rdate').map(property=>property.getFirstValue()?.toString()).sort(),
  ]);
 }).sort());
}

function snapshot(text){
 if(!String(text||'').trim())return new Map();
 const calendar=new ICAL.Component(ICAL.parse(text));
 if(calendar.name!=='vcalendar')throw Error('请选择有效的 ICS 日历文件');
 const rows=new Map();
 const zoneDefinitions=new Map();
 for(const zone of calendar.getAllSubcomponents('vtimezone')){
  const id=zone.getFirstPropertyValue('tzid');
  if(id&&!zoneDefinitions.has(id))zoneDefinitions.set(id,zone);
 }
 const zoneSignatures=new Map();
  const seenMains=new Set();
  for(const component of calendar.getAllSubcomponents('vevent')){
   const event=new ICAL.Event(component);
   const start=event.startDate?.toString()||'';
   const info=details(event);
   const recurrenceId=component.getFirstPropertyValue('recurrence-id')?.toString()||'';
   // Match parseCalendarData's current retention rule: the first non-exception
   // main event per real UID wins; legal RECURRENCE-ID exceptions stay separate.
   if(!recurrenceId&&event.uid){
    if(seenMains.has(event.uid))continue;
    seenMains.add(event.uid);
   }
   const key=JSON.stringify([event.uid||[start,info.title],recurrenceId]);
  let unique=key;
  for(let suffix=2;rows.has(unique);suffix++)unique=key+'#'+suffix;
  const properties=component.getAllProperties();
  const usedZones=new Set();
  for(const property of properties){
   if(!zonedFields.has(property.name))continue;
   const [,,type,...values]=property.jCal;
   if(type!=='date-time'&&type!=='period')continue;
   const parameter=property.getParameter('tzid');
   const id=Array.isArray(parameter)?parameter[0]:parameter;
   if(!zoneDefinitions.has(id)||!values.flat().some(value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T[\d:]+$/.test(value)))continue;
   if(!zoneSignatures.has(id))zoneSignatures.set(id,zoneSignature(zoneDefinitions.get(id)));
   usedZones.add(id);
  }
  const signature=JSON.stringify([
   properties.filter(property=>relevant.has(property.name)).map(property=>JSON.stringify(property.toJSON())).sort(),
   [...usedZones].sort().map(id=>[id,zoneSignatures.get(id)]),
  ]);
  rows.set(unique,{...info,start,signature});
 }
 return rows;
}

export function compareCalendars(current,incoming,isKnown){
 const old=snapshot(current),next=snapshot(incoming);
 if(![...next.values()].some(event=>event.start))throw Error('新日历没有有效事件');
 const parsed=parseCalendarData(incoming);
 const warnings=parsed.warnings||[];
 const added=[],changed=[],missing=[],unmatched=new Set();
 for(const [key,event] of next){
  const prior=old.get(key);
  if(!prior)added.push(event);
  else if(event.signature!==prior.signature){
   const addedPlaces=event.places.filter(place=>!prior.places.includes(place));
   const addedPartners=event.partners.filter(person=>!prior.partners.includes(person));
   changed.push({...event,addedPlaces,addedPartners});
  }
  for(const place of event.places)if(!isKnown(place))unmatched.add(place);
 }
 for(const [key,event] of old)if(!next.has(key))missing.push(event);
 for(const group of [added,changed,missing])group.sort((a,b)=>b.start.localeCompare(a.start));
 return {
  added,changed,missing,
  unmatched:[...unmatched].sort((a,b)=>a.localeCompare(b,'zh-CN')),
  warnings,
  duplicateUids:warnings.filter(item=>item.type==='duplicate-uid'),
  suspectedDuplicates:warnings.filter(item=>item.type==='suspected-duplicate'),
 };
}
