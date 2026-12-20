import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {activityIcon,activityIconNames,classifyActivity} from '../lib/activity.js';
import {expand,parseCalendar,setPlaceResolver} from '../lib/core.js';
import {createEventMatcher,criterion} from '../lib/filters.js';

const locations=new Map([
 ['体育馆',{location:'体育馆',type:'sport',labels:'足球'}],
 ['通用剧场',{location:'通用剧场',type:'art',labels:'演出场馆'}],
 ['影院',{location:'影院',type:'fun',labels:'电影'}],
 ['环球影城',{location:'环球影城',type:'fun',labels:'电影'}],
]);
const lookup=name=>locations.get(name);
const sample=(title,note='',places=[])=>({title,note,places,partners:[]});
const result=(event,label,source)=>assert.deepEqual(classifyActivity(event,lookup),{label,source});
result(sample('[周末] 演出', '备注\n活动：桌游',['影院']),'桌游','备注标注');
result(sample('音乐剧《示例》','',['体育馆']),'音乐剧','事件标题');
result(sample('吃吃吃'),'餐饮','事件标题');
result(sample('广州之旅 · 看电影','',['影院']),'旅行','事件标题');
result(sample('生日聚餐'),'生日','事件标题');
result(sample('ONE MAN LIVE China Tour'),'现场音乐','事件标题');
assert.equal(classifyActivity(sample('Live Photo 整理'),lookup),null);
assert.equal(activityIcon(classifyActivity(sample('[示例组] 看电影《示例》'),lookup)?.label),'activity-film');
result(sample('电影：示例'),'电影','事件标题');
result(sample('[示例组]电影：示例'),'电影','事件标题');
assert.equal(activityIcon(classifyActivity(sample('电影：示例影片'),lookup)?.label),'activity-film');
result(sample('朋友家'),'探亲访友','事件标题');
result(sample('[示例组]朋友家'),'探亲访友','事件标题');
assert.equal(classifyActivity(sample('回家'),lookup),null);
assert.equal(classifyActivity(sample('搬家'),lookup)?.label,'生活事件');
assert.equal(classifyActivity(sample('电影：星际玩家'),lookup)?.label,'电影');
result(sample('打游戏'),'游戏','事件标题');
assert.equal(activityIcon(classifyActivity(sample('Splatoon 3'),lookup)?.label),'activity-gamepad');
result(sample('荧光夜跑'),'运动','事件标题');
result(sample('院运会'),'运动','事件标题');
result(sample('逛吃逛吃'),'购物','事件标题');
result(sample('包饺子大赛'),'餐饮','事件标题');
result(sample('示例乐队 ASIA TOUR'),'现场音乐','事件标题');
result(sample('脱口秀：示例专场'),'脱口秀','事件标题');
assert.equal(activityIcon(classifyActivity(sample('校园脱口秀'),lookup)?.label),'activity-talk');
result(sample('周末游乐园'),'游乐园','事件标题');
result(sample('湖边露营'),'露营','事件标题');
result(sample('打台球'),'运动','事件标题');
result(sample('周末打羽毛球'),'运动','事件标题');
result(sample('活动日','活动：足球\n活动：游泳'),'运动','备注标注');
assert.deepEqual(classifyActivity(sample('活动日','',['体育馆','羽毛球馆']),lookup),
 {label:'运动',source:'地点标签',place:'体育馆'});
result(sample('狼人杀'),'桌游','事件标题');
result(sample('电影：火锅奇遇'),'电影','事件标题');
assert.equal(classifyActivity(sample('某某事项','',['某展览馆']),lookup)?.label,'展会');
assert.equal(classifyActivity(sample('某某事项','',['某体育馆']),lookup)?.label,'运动');
assert.equal(classifyActivity(sample('某某事项','',['某商场']),lookup)?.label,'购物');
assert.equal(activityIcon('未配置活动'),null);
result(sample('逛吃逛吃','',['影院']),'购物','事件标题');
assert.equal(classifyActivity(sample('看电影再玩桌游','',['影院']),lookup)?.label,'桌游');
result(sample('聚餐&KTV'),'KTV','事件标题');
result(sample('滑冰&看电影'),'运动','事件标题');
result(sample('吃吃吃&打麻将'),'打麻将','事件标题');
result(sample('迎新晚会'),'晚会','事件标题');
result(sample('示例婚礼'),'婚礼','事件标题');
result(sample('某某亚洲巡演'),'现场音乐','事件标题');
result(sample('脱口秀：示例专场巡演'),'脱口秀','事件标题');
result(sample('爬示例岭'),'运动','事件标题');
result(sample('年夜饭'),'餐饮','事件标题');
result(sample('Super Mario Odyssey'),'游戏','事件标题');
result(sample('逛示例大学'),'散步','事件标题');
result(sample('示例葬礼'),'生活事件','事件标题');
result(sample('搬家'),'生活事件','事件标题');
result(sample('提车'),'生活事件','事件标题');
result(sample('体检'),'生活事件','事件标题');
assert.equal(classifyActivity(sample('领取毕业证'),lookup),null);
assert.equal(classifyActivity(sample('近况','活动：桌游\n活动：电影',['影院']),lookup),null);
assert.equal(classifyActivity(sample('近况','上周看电影了'),lookup),null);
assert.equal(classifyActivity(sample('体验','',['环球影城']),lookup),null);
assert.deepEqual(classifyActivity(sample('演出','',['通用剧场']),lookup),
 {label:'现场演出',source:'地点类型',place:'通用剧场'});
const match=createEventMatcher([criterion('activity','音乐剧'),criterion('businessArea','示例商圈')],null,
 (event,kind)=>kind==='activity'?[classifyActivity(event,lookup)?.label]:event.places.map(place=>place==='体育馆'?'示例商圈':''));
assert(match(sample('音乐剧《示例》','',['体育馆'])));
assert(!match(sample('看电影','',['体育馆'])));
assert(!match(sample('音乐剧《示例》','',['影院'])));

const text=await fs.readFile(new URL('./fixtures/fixture.ics',import.meta.url),'utf8');
const source=parseCalendar(text);
const start=new Date('2026-01-01T00:00:00Z'),end=new Date('2026-01-04T00:00:00Z');
setPlaceResolver(name=>name==='Test city'?'地点甲':name);
assert(expand(source,start,end).events.some(event=>event.places.includes('地点甲')));
setPlaceResolver(name=>name==='Test city'?'地点乙':name);
const changed=expand(source,start,end).events.flatMap(event=>event.places);
assert(changed.includes('地点乙'));
assert(!changed.includes('地点甲'));
setPlaceResolver(null);

// 合成回归：活动映射里的每个图标名都必须在 index.html 符号区有对应 <symbol id="icon-activity-...">，
// 否则事件列表、活动筛选 chip 与活动排行会缺少标志（婚礼、打麻将、卡丁车、电竞此前正因此缺失）。
const html=await fs.readFile(new URL('../index.html',import.meta.url),'utf8');
const symbolIds=new Set([...html.matchAll(/<symbol id="([^"]+)"/g)].map(match=>match[1]));
for(const name of activityIconNames){
 assert.ok(symbolIds.has('icon-activity-'+name),'缺少活动图标 SVG 符号：#icon-activity-'+name);
}
assert.equal(activityIcon('婚礼'),'activity-wedding');
assert.equal(activityIcon('打麻将'),'activity-mahjong');
assert.equal(activityIcon('卡丁车'),'activity-wheel');
assert.equal(activityIcon('电竞'),'activity-esports');
