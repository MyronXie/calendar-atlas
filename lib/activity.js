import {eventParts} from './filters.js';
import {splitLabels} from './place-categories.js';

const categories=[
 ['旅行',/之旅|^旅行$/,null],
 ['生日',/生日|生诞|birthday/i,null],
 ['婚礼',/婚礼|婚宴|结婚/,null],
 ['生活事件',/葬礼|追悼|搬家|搬(?:(?:回|到|至)(?:新|过渡)?)?寝室|乔迁|提车|买车|购车|上牌照|买电动车|买自行车|换[^，。]{0,6}手机|配眼镜|换眼镜|剪头发|理发|看病|住院|手术|开药|挂号|体检|接种[^，。]{0,6}疫苗|核酸|身份证|护照|签证|驾照|科目[一二三四]|驾校|年检|装修|交房|落户|户籍/,null],
 ['探亲访友',/^(?!.*(?:玩家|宜家|国家|大家|老家|回家|搬家|作家|画家|专家|科学家|美食家|商家|厂家|店家|行家|东家|亲家|评论家|收藏家)).{1,12}家$|来访|看望|探访|串门/,null],
 ['游戏',/打游戏|玩游戏|游戏机|主机游戏|splatoon|塞尔达|动物森友会|动森|一败涂地|矿机|联机|道馆教学|湖滨漫游|switch\s*直面会|super mario|马里奥|马力欧|odyssey/i,null],
 ['运动',/跑|马拉松|路跑|夜跑|长跑|半马|接力赛|定向越野|城市定向|定向赛|院运会|校运会|运动会|体能测试|世界杯|亚冠/i,/跑步|马拉松|田径|操场|体育/],
 ['餐饮',/吃吃吃|聚餐|约饭|吃饭|晚饭|午饭|散伙饭|漂亮饭|餐饮|小龙虾|牛蛙|宴|中秋|夜宵|饺子|烘焙|农家乐|月饼|吃火锅|煮火锅|煮咖喱乌冬|烤饼干|做蛋糕|年夜饭|蹭饭|家烤肉/,/餐饮/],
 ['购物',/逛街|购物|买衣服|逛吃/,/购物|商场/],
 ['电影',/看电影|观影|电影(?:[《「『：:]|首映|节|$)|(?:^|[^\p{L}])IMAX(?:$|[^\p{L}])/iu,/影院|影城|电影|cinema|\bcgv\b/i],
 ['音乐剧',/音乐剧|\bmusical\b/i,/音乐剧/],
 ['话剧',/话剧/,/话剧/],
 ['脱口秀',/脱口秀|单口喜剧|单口季|开放麦/,/脱口秀|单口喜剧/],
 ['桌游',/桌游|board[ -]?games?|狼人杀|狼人|棋牌/i,/桌游|board[ -]?games?|狼人杀|棋牌/i],
 ['打麻将',/麻将/,/麻将/],
 ['剧本杀',/剧本杀|谋杀之谜/,/剧本杀/],
 ['密室逃脱',/密室|escape[ -]?room|逃脱/i,/密室|escape[ -]?room/i],
 ['派对',/派对|轰趴|狂欢夜|跨年夜|万圣夜/,/派对|轰趴/],
 ['晚会',/晚会|联欢会|文艺汇演/,null],
 ['聚会',/同学聚会|班级聚会|三家聚会|家庭聚会|聚会$/,null],
 ['KTV',/KTV|卡拉OK/i,/KTV|卡拉OK/i],
 ['现场音乐',/演唱会|音乐会|音乐节|live[ -]?house|\blive\b|lovelive|\btours?\b|巡演|公演|concert|bilibili macro link|\bbml\b/i,/演唱会|音乐会|音乐节|live[ -]?house|音乐厅/i],
 ['游乐园',/迪士尼乐园|欢乐谷|锦江乐园|游乐园|(?:^|[^乐])乐园/,/游乐园|主题乐园|欢乐谷|迪士尼/],
 ['展会',/漫展|游戏展|动漫展|博览会|\bweplay\b|签售会|义卖会/i,/会展中心|博览中心|动漫展|展览馆|博览馆/],
 ['参观博物馆',/博物[馆院]|参观纪念馆|参观(?!.*(?:美术馆|艺术|画展|油画|美展))/,/博物[馆院]|纪念馆|陈列馆/],
 ['美术展览',/美术展|艺术展|美术馆|画展|油画|美展/,/美术馆|美术展|画廊|艺术展/],
 ['看展',/^展览[:：]|看展/,null],
 ['散步',/散步|压马路|citywalk|逛公园|秋游|春游|晒太阳|逛.*大学|逛校园|back to campus|校园刷街|校园寻踪/i,null],
 ['徒步',/徒步|登山|爬山|爬[\p{Script=Han}]{1,8}[山峰岭](?![\p{Script=Han}])/u,/徒步|登山/],
 ['露营',/露营/,/露营/],
 ['野餐',/野餐/,/野餐/],
 ['温泉',/温泉/,/温泉/],
 ['划船',/划龙舟|龙舟|划船/,/龙舟|划船/],
 ['酒吧',/喝喝喝|喝酒|酒吧|清吧/,/酒吧|清吧/],
 ['骑行',/骑行/,null],
 ['游泳',/游泳/,/游泳|泳池/],
 ['羽毛球',/羽毛球/,/羽毛球/],
 ['攀岩',/攀岩|抱石/,/攀岩|抱石/],
 ['滑雪',/滑雪/,/滑雪/],
 ['滑冰',/滑冰/,/滑冰|冰场/],
 ['健身',/健身|\bfitness\b/i,/健身|fitness|\bgym\b/i],
 ['篮球',/篮球/,/篮球/],
 ['足球',/足球/,/足球/],
 ['乒乓球',/乒乓球/,/乒乓球/],
 ['保龄球',/保龄球/,/保龄球/],
 ['台球',/台球|桌球/,/台球|桌球/],
 ['射箭',/射箭/,/射箭/],
 ['卡丁车',/卡丁车/,/卡丁车/],
 ['电竞',/电竞/,/电竞/],
];
const coarseTypes={food:'餐饮',shop:'购物',out:'户外',sport:'运动'};
const sports=new Set(['徒步','划船','骑行','游泳','羽毛球','攀岩','滑雪','滑冰','健身','篮球','足球','乒乓球','保龄球','台球','射箭']);
const activityGroup=label=>sports.has(label)?'运动':label;
const text=value=>String(value??'').normalize('NFKC').trim();
const exact=value=>text(value).toLowerCase();
const icons=new Map([
 ['旅行','travel'],['生日','birthday'],['婚礼','wedding'],['生活事件','life'],
 ['餐饮','food'],['购物','shopping'],['电影','film'],['音乐剧','stage'],['话剧','drama'],['现场演出','performance'],
 ['脱口秀','talk'],
 ['桌游','dice'],['打麻将','mahjong'],['剧本杀','script'],['密室逃脱','key'],['KTV','microphone'],['现场音乐','music'],
 ['派对','party'],['晚会','evening'],['聚会','gather'],['游乐园','ticket'],
 ['展会','exhibit'],['参观博物馆','building'],['美术展览','gallery'],['看展','picture'],['散步','run'],
 ['露营','camp'],['野餐','picnic'],['温泉','wave'],['酒吧','glass'],['卡丁车','wheel'],
 ['电竞','esports'],['户外','compass'],['运动','exercise'],['探亲访友','visit'],['游戏','gamepad'],
]);
// 活动映射引用的图标名，供测试核对 index.html 符号区是否都有对应 <symbol>。
export const activityIconNames=[...new Set(icons.values())];

export function activityIcon(label){
 const name=icons.get(activityGroup(label));
 return name?'activity-'+name:null;
}

function matching(values,patternIndex){
 return categories.filter(category=>values.some(value=>category[patternIndex]?.test(value))).map(([label])=>label);
}

function unique(values){
 return [...new Map(values.filter(Boolean).map(value=>[exact(value),value])).values()];
}

// 同一标题命中多个活动时，餐饮/购物/电影等常见项让位给更具体的活动（如 KTV、滑冰、打麻将）。
const genericTitleLabels=new Set(['餐饮','购物','电影','运动','散步','游戏','探亲访友','现场音乐']);
const categoryOrder=new Map(categories.map(([label],index)=>[label,index]));
function pickTitleActivity(hits){
 const specific=hits.filter(label=>!genericTitleLabels.has(label));
 const pool=specific.length?specific:hits;
 return [...pool].sort((a,b)=>(categoryOrder.get(b)??-1)-(categoryOrder.get(a)??-1))[0];
}

function explicitName(value){
 const matches=matching([value],1);
 return categories.find(([label])=>exact(label)===exact(value))?.[0]??(matches.length===1?matches[0]:value);
}

function placeActivity(name,row){
 const labels=splitLabels(row?.labels).map(text);
 const labelMatches=matching(labels,2);
 const placeName=text(row?.location||name);
 const nameMatches=matching([placeName],2);
 const fine=(labelMatches.length?labelMatches:nameMatches)
  .filter(label=>label!=='电影'||!/博物[馆院]|环球影城|主题乐园/.test(placeName))
  .map(activityGroup);
 const broad=/演出场馆|剧场|剧院/.test([placeName,...labels].join(' '))
  ?'现场演出':Object.hasOwn(coarseTypes,row?.type)?coarseTypes[row.type]:null;
 return {fine,broad,name:row?.location||name,source:labelMatches.length?'地点标签':'地点名称'};
}

export function classifyActivity(event,lookupPlace){
 const explicit=unique([...String(event.note??'').matchAll(/^[ \t]*活动[ \t]*[:：][ \t]*([^\r\n]+)$/gm)]
  .map(match=>text(match[1])).filter(Boolean).map(value=>activityGroup(explicitName(value))));
 if(explicit.length)return explicit.length===1?{label:explicit[0],source:'备注标注'}:null;
 const title=text(eventParts(event.title).name);
 if(/取消|停课/.test(title))return null;
 const titleHits=matching([title],1);
 const priority=titleHits.find(label=>label==='旅行'||label==='生日');
 if(priority)return {label:priority,source:'事件标题'};
 if(/逛吃/.test(title)&&!titleHits.includes('购物'))return null;
 if(titleHits.includes('现场音乐')&&!/\blive[ -]*(?:photo|stream)\b|直播/i.test(title)){
  const others=titleHits.filter(label=>label!=='现场音乐'&&!genericTitleLabels.has(label));
  if(!others.length)return {label:'现场音乐',source:'事件标题'};
 }
 if(/\blive[ -]*(?:photo|stream)\b|直播/i.test(title)){
  const index=titleHits.indexOf('现场音乐');
  if(index>=0)titleHits.splice(index,1);
 }
 if(titleHits.length)return {label:activityGroup(pickTitleActivity(titleHits)),source:'事件标题'};

 const evidence=event.places.map(name=>placeActivity(name,lookupPlace(name)));
 const fine=unique(evidence.flatMap(item=>item.fine));
 // 餐饮、购物场所不能盖过同一事件有明确用途的场馆。
 const specific=fine.filter(label=>!['餐饮','购物'].includes(label));
 const activity=specific.length?specific:fine;
 if(activity.length){
  if(activity.length!==1)return null;
  const item=evidence.find(entry=>entry.fine.includes(activity[0]));
  return {label:activity[0],source:item.source,place:item.name};
 }
 const broad=unique(evidence.map(item=>item.broad));
 if(broad.length!==1)return null;
 return {label:broad[0],source:'地点类型',place:evidence.find(item=>item.broad===broad[0]).name};
}
