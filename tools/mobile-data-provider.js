import {parseCalendarData} from './lib/core.js';
import {parseAtlasConfig,parseCSV} from './lib/data-formats.js';

const importing=document.documentElement.dataset.mobileSource==='import';
document.documentElement.dataset.mobile='1';
const originalFetch=window.fetch.bind(window);
const base=new URL('.',location.href);
const sources={
 places:{name:'place.csv',parse:parseCSV},
 calendar:{name:'calendar.ics',accept:'.ics,text/calendar',parse:validateCalendar},
 config:{name:'config.json',parse:parseAtlasConfig},
};
const names=Object.values(sources).map(source=>source.name);
const dateKey=name=>'updatedAt:'+name;
const sourceDateKey=name=>'sourceModifiedAt:'+name;
const resultKey='packageImportResult';
const packageLabels={'calendar.ics':'日历','place.csv':'地点','config.json':'配置'};
const calendarGuidance='请重新导出 ICS。';
const calendarImportReason=message=>{
 const reason=String(message||'日历无效')
  .replace(/[，,。.\s]*请重新导出 ICS。?$/,'')
  .replace(/[。.\s]+$/,'')
  .trim();
 return /没有有效事件|未读到有效事件/.test(reason)?'未读到有效事件':reason;
};
const calendarImportDetail=(message,{kept=false}={})=>{
 const reason=calendarImportReason(message);
 return kept?reason+'，已保留原日历。'+calendarGuidance:reason+'。'+calendarGuidance;
};
const timestamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):null;
const formattedTime=value=>timestamp(value)===null?'未知':new Date(value).toLocaleString('zh-CN',{hour12:false});
let dbRequest,reading;
function getStoredData(){
 if(reading)return reading;
 const pending=readFiles();
 const shared=pending.then(
  files=>{if(reading===shared)reading=null;return files;},
  error=>{if(reading===shared)reading=null;throw error;}
 );
 reading=shared;
 return shared;
}
const invalidateStoredData=()=>{reading=null;};
const jsonResponse=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8'}});

function openDB(){
 if(!dbRequest){
  dbRequest=new Promise((resolve,reject)=>{
   const request=indexedDB.open('atlas-data',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('files');
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error);
  }).catch(error=>{dbRequest=null;throw error;});
 }
 return dbRequest;
}
async function readFiles(){
 const db=await openDB();
 const store=db.transaction('files','readonly').objectStore('files');
 const entries=await Promise.all([...names,...names.map(dateKey),...names.map(sourceDateKey)].map(name=>new Promise((resolve,reject)=>{
  const request=store.get(name);
  request.onsuccess=()=>resolve([name,request.result??null]);
  request.onerror=()=>reject(request.error);
 })));
 return Object.fromEntries(entries);
}
async function writeFiles(files,{sourceModifiedAt={},result,expected}={}){
 for(const source of Object.values(sources)){
  if(!Object.hasOwn(files,source.name))continue;
  try{source.parse(files[source.name]);}
  catch(error){
   const wrapped=Error(source.name==='calendar.ics'?calendarImportReason(error.message):source.name+'：'+error.message);
   if(source.name==='calendar.ics')wrapped.calendarError=true;
   throw wrapped;
  }
 }
 const db=await openDB();
 const savedAt=new Date().toISOString();
 try{
  await new Promise((resolve,reject)=>{
   const transaction=db.transaction('files','readwrite');
   transaction.oncomplete=()=>resolve();
   let conflict=false;
   transaction.onabort=()=>reject(conflict?new DOMException('数据已在其他页面更新','VersionError'):transaction.error||Error('浏览器未能保存文件，请检查站点存储后重试。'));
   const store=transaction.objectStore('files');
   for(const [name,text] of Object.entries(files)){
    // Queue checks before writes. Aborting rolls back all selected files and the receipt.
    if(expected)for(const key of [name,dateKey(name),sourceDateKey(name)]){
     const check=store.get(key);
     check.onsuccess=()=>{
      if(!conflict&&(check.result??null)!==expected[key]){
       conflict=true;
       transaction.abort();
      }
     };
    }
    store.put(text,name);
    store.put(savedAt,dateKey(name));
    const sourceTime=sourceModifiedAt[name];
    if(timestamp(sourceTime)!==null)store.put(sourceTime,sourceDateKey(name));
    else store.delete(sourceDateKey(name));
   }
   if(result){
    store.put(result,resultKey);
    store.put({...result,time:new Date().toISOString()},'lastPackage');
   }
  });
 }finally{
  // A read that began before this write must not be reused by later reads.
  invalidateStoredData();
 }
}
async function consumeImportResult(){
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  const transaction=db.transaction('files','readwrite');
  const store=transaction.objectStore('files');
  const request=store.get(resultKey);
  request.onsuccess=()=>{if(request.result)store.delete(resultKey);};
  transaction.oncomplete=()=>resolve(request.result??null);
  transaction.onabort=()=>reject(transaction.error||Error('无法读取导入结果。'));
 });
}
function validateCalendar(text){
 const {events}=parseCalendarData(text);
 if(!events?.length)throw Error('未读到有效事件');
}

const routes=new Map([...Object.keys(sources),'meta','package-result'].map(name=>[new URL('api/'+name,base).href,name]));
window.fetch=async (input,init)=>{
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,base);
 const route=routes.get(url.href);
 if(!route)return originalFetch(input,init);
 const method=(init?.method||input?.method||'GET').toUpperCase();
 try{
  if(route==='package-result'){
   if(!importing||method!=='POST')return new Response(null,{status:404});
   return jsonResponse(await consumeImportResult());
  }
  if(route==='meta'){
   if(!importing||method!=='GET')return new Response(null,{status:404});
   const files=await getStoredData();
   return jsonResponse({
    calendar:files[dateKey(sources.calendar.name)],
    places:files[dateKey(sources.places.name)],
    blacklist:files[dateKey(sources.config.name)],
   });
  }
  const {name,parse}=sources[route];
  if(importing&&method==='PUT'){
   const request=new Request(input instanceof Request?input:url,init);
   const text=await request.text();
   if(route==='calendar'){
    const snapshot=await getStoredData();
    const expectedVersion=request.headers.get('X-Atlas-Version');
    if(expectedVersion&&(snapshot[dateKey(name)]??'')!==expectedVersion){
     throw Object.assign(Error('本地日历已更改，请重新选择文件并核对'),{status:409});
    }
    await writeFiles({[name]:text},{expected:snapshot});
   }else await writeFiles({[name]:text});
   return new Response(null,{status:204});
  }
  if(method!=='GET')return new Response(null,{status:405});
  let text,snapshot;
  if(importing){
   snapshot=await getStoredData();
   text=snapshot[name];
  }else{
   const response=await originalFetch(new URL('data/'+name,base),init);
   if(!response.ok)return response;
   text=await response.text();
  }
  if(text==null)return jsonResponse({error:name+' 尚未导入'},404);
  if(route==='calendar'){
   const headers={'Content-Type':'text/calendar; charset=utf-8'};
   if(importing){
    const saved=snapshot[dateKey(name)];
    if(saved)headers.ETag=saved;
   }
   return new Response(text,{headers});
  }
  return jsonResponse({...parse(text),file:name,version:'mobile'});
 }catch(error){
  return jsonResponse({error:error.message},error.status||(error.name==='VersionError'?409:400));
 }
};

function showImport(files={},storageUnavailable=false){
 const {name,accept}=sources.calendar;
 if(files[name])return;
 const dialog=document.createElement('dialog');
 dialog.id='atlas-import-card';
 dialog.setAttribute('aria-labelledby','atlas-import-title');
 const choice=(id,icon,label,detail)=>'<button type="button" class="import-choice" id="'+id+'"><svg width="24" height="24" aria-hidden="true"><use href="#icon-'+icon+'"/></svg><span><b>'+label+'</b><small>'+detail+'</small></span></button>';
 dialog.innerHTML='<form><h2 id="atlas-import-title">导入数据</h2>'
  +'<p>数据只保存在当前浏览器，清除站点数据会删除本地副本。</p>'
  +choice('imp-package','download','导入电脑数据包','选择 .json 或 .json.gz 文件，可包含地点和配置')
  +choice('imp-calendar','event','仅导入日历（.ics）','可稍后添加地点和配置')
  +'<input name="'+name+'" type="file" accept="'+accept+'" required hidden>'
  +'<p id="imp-msg" role="status"></p><div class="quick"><button id="imp-close" type="button">稍后再说</button>'
  +'<button id="imp-go" class="primary" type="submit" hidden>导入并进入</button></div></form>';
 document.body.append(dialog);
 dialog.showModal();
 const form=dialog.querySelector('form'),button=dialog.querySelector('#imp-go');
 const close=dialog.querySelector('#imp-close'),status=dialog.querySelector('#imp-msg');
 if(storageUnavailable)status.textContent='无法读取浏览器存储。请检查站点存储权限，或改用普通浏览窗口后重试。';
 const hasExisting=Boolean(files[name]);
 dialog.onclose=()=>dialog.remove();
 dialog.oncancel=event=>{if(button.disabled)event.preventDefault();};
 const input=form.elements.namedItem(name);
 const calendar=dialog.querySelector('#imp-calendar'),pack=dialog.querySelector('#imp-package');
 calendar.onclick=()=>input.click();
 pack.onclick=()=>showPackageImport();
 input.onchange=()=>{
  button.hidden=!input.files.length;
  status.textContent=input.files[0]?.name||'';
 };
 close.onclick=()=>dialog.close();
 form.onsubmit=async event=>{
  event.preventDefault();
  button.disabled=close.disabled=calendar.disabled=pack.disabled=true;
  status.textContent='正在导入…';
  try{
   const file=form.elements.namedItem(name).files[0];
   await writeFiles({[name]:await file.text()});
   status.textContent='';
   location.reload();
  }catch(error){
   status.textContent='导入失败：'+(error.calendarError?calendarImportDetail(error.message,{kept:hasExisting}):error.message);
   button.disabled=close.disabled=calendar.disabled=pack.disabled=false;
  }
 };
}
if(importing)getStoredData().then(showImport,()=>showImport({},true));
const packageLimit=32*1024*1024;
async function readPackageFile(file){
 if(file.size>packageLimit)throw Error('数据包超过 32 MiB。');
 const [first,second]=new Uint8Array(await file.slice(0,2).arrayBuffer());
 if(first!==31||second!==139)return file.text();
 if(typeof DecompressionStream!=='function')throw Error('此浏览器无法解压 gzip 数据包，请更新系统或使用 JSON 数据包。');
 const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let bytes=0,text='';
 try{
  while(true){
   const {value,done}=await reader.read();
   if(done)return text+decoder.decode();
   bytes+=value.byteLength;
   if(bytes>packageLimit){
    await reader.cancel();
    throw Error('解压后的数据包超过 32 MiB。');
   }
   text+=decoder.decode(value,{stream:true});
  }
 }finally{reader.releaseLock();}
}
function recordCount(name,text){
 if(!text)return 0;
 if(name==='calendar.ics')return (text.match(/^BEGIN:VEVENT\s*$/gmi)||[]).length;
 const parsed=sources[Object.keys(sources).find(k=>sources[k].name===name)].parse(text);
 return (parsed.places||parsed.blacklist||[]).length;
}
function showPackageImport(){
 const dialog=document.createElement('dialog');
 dialog.className='atlas-dialog';
 dialog.setAttribute('aria-labelledby','atlas-package-title');
  dialog.innerHTML='<form><header class="atlas-dialog-head"><h2 id="atlas-package-title">导入电脑数据包</h2></header>'
  +'<label>数据包 <input type="file" accept=".json,.gz,application/json,application/gzip,application/x-gzip" required></label>'
  +'<p class="package-generated" hidden></p><div class="package-sources"></div><p role="status">选择从电脑下载的数据包。</p>'
  +'<div class="dialog-actions"><button type="button">关闭</button><button class="primary" disabled>更新所选数据</button></div></form>';
 document.body.append(dialog);
 dialog.showModal();
 const form=dialog.querySelector('form'),input=dialog.querySelector('input'),list=dialog.querySelector('.package-sources');
 const status=dialog.querySelector('[role="status"]'),close=dialog.querySelector('button[type="button"]');
 const apply=dialog.querySelector('.primary'),generated=dialog.querySelector('.package-generated');
 let snapshot,candidate={},sourceTimes={},unchanged=[],busy=false,revision=0;
 const updateApply=()=>{apply.disabled=busy||!list.querySelector('input:checked');};
 close.onclick=()=>dialog.close();
 dialog.onclose=()=>{revision++;dialog.remove();};
 dialog.oncancel=event=>{if(busy)event.preventDefault();};
 list.onchange=updateApply;
 input.onchange=async()=>{
  const selection=++revision;
  list.replaceChildren();
  candidate={};
  sourceTimes={};
  unchanged=[];
  generated.hidden=true;
  updateApply();
  const file=input.files[0];
  if(!file){status.textContent='选择从电脑下载的数据包。';return;}
  status.textContent='正在读取数据包…';
  try{
   const pack=JSON.parse((await readPackageFile(file)).replace(/^\uFEFF/,''));
   if(pack?.format!=='calendar-atlas-transfer'||pack.version!==1||!pack.files||
     typeof pack.files['calendar.ics']!=='string'||
     Object.entries(pack.files).some(([name,text])=>!names.includes(name)||typeof text!=='string')){
    throw Error('数据包格式无效。');
   }
   const current=await readFiles();
   if(selection!==revision)return;
   snapshot=current;
   generated.textContent='数据包生成时间：'+formattedTime(pack.generatedAt);
   generated.hidden=false;
   for(const [name,text] of Object.entries(pack.files)){
    const incoming=pack.sourceModifiedAt?.[name];
    const saved=current[sourceDateKey(name)];
    const same=text===current[name];
    const present=current[name]!==null;
    const older=present&&timestamp(incoming)!==null&&timestamp(saved)!==null&&timestamp(incoming)<timestamp(saved);
    const row=document.createElement('div');
    row.className='package-source-row';
    const label=document.createElement(same?'span':'label');
    if(same){
     unchanged.push(name);
     label.textContent=packageLabels[name]+'（无变化）';
    }else{
     candidate[name]=text;
     sourceTimes[name]=incoming;
     label.className='check';
     const checkbox=document.createElement('input');
     checkbox.type='checkbox';
     checkbox.value=name;
     checkbox.checked=!older;
     label.append(checkbox,packageLabels[name]+(older?'（可能是旧版本）':present?'（替换）':'（新增）'));
    }
    const times=document.createElement('small');
    times.className='package-file-times';
    const addTime=(title,value)=>{
     const key=document.createElement('span');
     const stamp=document.createElement('span');
     key.textContent=title;
     stamp.textContent=formattedTime(value);
     times.append(key,stamp);
    };
    addTime('包内修改时间',incoming);
    if(present)addTime('本机文件时间',saved);
    row.append(label);
    if(!same){
     const counts=document.createElement('small');
     try{
      counts.textContent=(name==='calendar.ics'?'原始事件':name==='place.csv'?'地点':'规则')+' '+recordCount(name,current[name])+' → '+recordCount(name,text)+' 条';
      row.append(counts);
     }catch{ /* Validation on submit reports invalid selected files. */ }
    }
    row.append(times);
    list.append(row);
   }
   status.textContent=Object.keys(candidate).length?'确认要更新的数据。':'手机上的数据已是这个版本。';
   updateApply();
  }catch(error){
   if(selection===revision)status.textContent='无法读取数据包：'+error.message;
  }
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  const selected=[...list.querySelectorAll('input:checked')];
  if(busy||!selected.length)return;
  busy=true;
  input.disabled=close.disabled=true;
  updateApply();
  status.textContent='正在更新…';
  try{
   const updated=selected.map(({value})=>value);
   const skipped=Object.keys(candidate).filter(name=>!updated.includes(name));
   await writeFiles(Object.fromEntries(updated.map(name=>[name,candidate[name]])),{
    expected:snapshot,sourceModifiedAt:sourceTimes,
    result:{updated:updated.map(name=>packageLabels[name]),unchanged:unchanged.map(name=>packageLabels[name]),skipped:skipped.map(name=>packageLabels[name])},
   });
   status.textContent='';
   location.reload();
  }catch(error){
   busy=false;
   input.disabled=close.disabled=false;
   if(error.name==='VersionError'){
    const next=revision+1;
    await input.onchange();
    if(next===revision&&list.childElementCount)status.textContent='数据已在其他页面更新，请重新核对后再确认。';
    return;
   }
   status.textContent='更新失败：'+(error.calendarError?calendarImportDetail(error.message,{kept:Boolean(snapshot?.['calendar.ics'])}):error.message);
   updateApply();
  }
 };
}

if(importing){
 const entry=document.getElementById('data-package-action');
 entry.textContent='导入数据包';
 entry.hidden=false;
 entry.onclick=showPackageImport;
 openDB().then(db=>{
  const request=db.transaction('files').objectStore('files').get('lastPackage');
  request.onsuccess=()=>{
   const receipt=request.result;
   if(!receipt)return;
   const line=document.createElement('small');
   line.className='package-receipt';
   line.textContent='上次更新 '+formattedTime(receipt.time)+' · '+receipt.updated.join('、');
   entry.after(line);
  };
 }).catch(()=>{});
}
