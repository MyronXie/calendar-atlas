// Annual-review summary templates: stat cards, memory highlights, overview table and YoY table.
// Pure HTML builders with app.js wiring live review state and drilldown callbacks.
import { escape as E } from '../lib/core.js';
import { annualMetricMeta } from './annual-heatmap.js';
import { annualExtraMemories, annualOverviewRows, annualYearSummaries } from './annual-insights.js';

const annualMemoryThemeOrder = { time: 0, activity: 1, companions: 2, footprint: 3 };

export function annualMemoryCardHtml(item) {
 const { label, value, name, theme } = item;
 const hasAction = Number.isInteger(item.actionIndex);
 return (
  '<div class="annual-memory-item" data-memory-theme="' +
  E(theme || 'footprint') +
  '"' +
  (label === '单日足迹之最' ? ' title="按天去重有效地点，并列取最早一天"' : '') +
  (hasAction
   ? ' data-memory-action="' +
     item.actionIndex +
     '" role="button" tabindex="0" aria-controls="annual-drilldown" aria-expanded="false" aria-label="' +
     E(label + ' ' + value + (name ? '，' + name : '') + '，查看详情') +
     '"'
   : '') +
  '><span class="annual-memory-label">' +
  E(label) +
  '</span><b class="annual-memory-value">' +
  E(value) +
  '</b>' +
  (name ? '<span class="annual-memory-name">' + E(name) + '</span>' : '') +
  '</div>'
 );
}

export function createAnnualCards({
 $,
 entityIcon,
 getAnnualReviewMetric,
 formatMemoryDay,
 formatMemoryDistance,
 annualDetailSource,
 openAnnualEventList,
 openAnnualDay,
 openAnnualRowList,
 openPartnerDetails,
 showAnnualPlace,
}) {
 function reviewStatCards(report) {
  const { stats, custom } = report;
  const large =
   stats.some(([, value]) => String(value).length > 4) ||
   (parseInt($('ui-font-size').value) > 16 && window.innerWidth < 480);
  const statKeys = { 事件: 'events', 天数: 'days', 地点: 'places', 同伴: 'partners' };
  const statIcons = { events: 'event', days: 'sun', places: 'place', partners: 'person' };
  const currentMetric = getAnnualReviewMetric();
  const selected = annualMetricMeta[currentMetric] ? currentMetric : null;
  const cards = stats
   .map(([label, value]) => {
    const key = statKeys[label] || '';
    const meta = annualMetricMeta[key];
    const hint = meta ? meta.label + '详情' : '详情';
    const pressed = Boolean(key) && key === selected;
    return (
     '<button type="button" class="annual-stat" data-annual-stat="' +
     key +
     '" aria-pressed="' +
     String(pressed) +
     '" aria-controls="annual-detail" aria-label="' +
     E(label + ' ' + value + '，' + (pressed ? '收起' : '查看') + hint) +
     '"><b>' +
     value +
     '</b><span class="annual-stat-label">' +
     entityIcon(statIcons[key] || 'circle', 'annual-stat-glyph') +
     E(label) +
     '</span></button>'
    );
   })
   .join('');
  return (
   '<div class="annual-stats' +
   (custom ? ' annual-stats-range' : '') +
   (large ? ' large' : '') +
   '" role="group" aria-label="年度指标">' +
   cards +
   '</div>'
  );
 }

 let annualMemoryActions = [];

 function reviewHighlights(report, rows = [], period = null) {
  const memories = [];
  for (const item of annualExtraMemories(rows, report.custom)) memories.push(item);
  const most = report.mostPlacesDay;
  if (most) {
   const dateText = formatMemoryDay(most.day, report.custom);
   memories.push({
    theme: 'activity',
    label: '单日足迹之最',
    value: most.count + '个地点',
    name: dateText,
    day: most.day,
   });
  }
  if (report.custom && report.top?.length) {
   const [name, count] = report.top[0];
   memories.push({ theme: 'footprint', label: '时段据点', value: count + '次', name });
  }
  const far = report.farthestPlace;
  if (far) {
   const distance = formatMemoryDistance(far.km);
   memories.push({ theme: 'footprint', label: '最远足迹', value: distance, name: far.name });
  }
  annualMemoryActions = [];
  const memorySource = period ? annualDetailSource(period, rows) : null;
  const actionFor = (item) => {
   if (!period) return null;
   if (item.label === '最长连续活跃' && Number.isFinite(item.start) && Number.isFinite(item.end)) {
    return (trigger) => {
     const entries = rows.filter((row) => row.day >= item.start && row.day <= item.end);
     openAnnualEventList(item.label + ' · ' + item.value, entries, trigger, rows, period, memorySource);
    };
   }
   if (item.label === '最活跃月份' && item.months?.length) {
    return (trigger) => {
     const months = new Set(item.months);
     const entries = rows.filter((row) => {
      const date = new Date(row.day);
      return months.has(Math.floor(date.getUTCFullYear() * 12 + date.getUTCMonth()));
     });
     openAnnualEventList(item.label + ' · ' + item.value, entries, trigger, rows, period, memorySource);
    };
   }
   if ((item.label === '单日事件之最' || item.label === '单日足迹之最') && Number.isFinite(item.day))
    return (trigger) => openAnnualDay(item.day, trigger, rows, period);
   if (item.label === '同行人数之最') {
    const count = parseInt(item.value, 10);
    if (!count) return null;
    return (trigger) => {
     const entries = [];
     const seen = new Set();
     for (const row of rows) {
      if (!row?.event || seen.has(row.event)) continue;
      if (new Set(row.event.partners || []).size !== count) continue;
      seen.add(row.event);
      entries.push(row);
     }
     openAnnualRowList(item.label + ' · ' + item.value, entries, trigger, rows, period, memorySource);
    };
   }
   if (item.label === '最常同行')
    return (trigger) => openPartnerDetails(item.name, { trigger, source: memorySource });
   if (item.label === '时段据点' || item.label === '最远足迹')
    return (trigger) => showAnnualPlace(item.name, { trigger, source: memorySource });
   return null;
  };
  for (const item of memories) {
   const action = actionFor(item);
   if (!action) continue;
   item.actionIndex = annualMemoryActions.length;
   annualMemoryActions.push(action);
  }
  memories.sort((a, b) => (annualMemoryThemeOrder[a.theme] ?? 9) - (annualMemoryThemeOrder[b.theme] ?? 9));
  if (!memories.length && report.custom) return '';
  return (
   '<section class="annual-memory-panel" aria-labelledby="annual-memory-title"><div class="annual-panel-head"><h3 id="annual-memory-title">' +
   (report.custom ? '时段记忆' : '年度记忆') +
   '</h3></div><div class="annual-memory-list">' +
   memories.map(annualMemoryCardHtml).join('') +
   '</div></section>'
  );
 }

 function annualOverviewHtml(period, rows) {
  if (period.custom) {
   const years = annualYearSummaries(rows, period, Boolean($('merge-same-day')?.checked)).years;
   const columns = ['events', 'days', 'places', 'partners'];
   const maxima = {};
   for (const key of columns) maxima[key] = Math.max(0, ...years.map((row) => row[key]));
   const minPositive = {};
   for (const key of columns) {
    const positive = years.map((row) => row[key]).filter((value) => value > 0);
    minPositive[key] = positive.length ? Math.min(...positive) : 0;
   }
   const body = years
    .map((row) => {
     const number = (key) => {
      const value = row[key];
      const peak = value > 0 && value === maxima[key];
      const ratio = maxima[key] ? value / maxima[key] : 0;
      const min = minPositive[key];
      const position = value > 0 ? (min === maxima[key] ? 1 : (value - min) / (maxima[key] - min)) : 0;
      const strength = value > 0 ? Math.round(20 + 80 * position) : 0;
      return (
       '<td class="annual-overview-num' +
       (value ? '' : ' is-zero') +
       (peak ? ' is-peak' : '') +
       '" data-annual-col="' +
       key +
       '">' +
       (value
        ? '<span class="annual-overview-bar" aria-hidden="true" data-bar-strength="' +
          strength +
          '" style="--ratio:' +
          ratio +
          ';--bar-strength:' +
          strength +
          '%"></span>'
        : '') +
       '<span class="annual-overview-value">' +
       value +
       '</span></td>'
      );
     };
     return (
      '<tr><th scope="row"><button type="button" class="annual-overview-year-link" data-annual-overview-year="' +
      row.year +
      '" aria-expanded="false" aria-controls="annual-drilldown" aria-label="' +
      E(row.year + '年，查看该年记录') +
      '"><time datetime="' +
      row.year +
      '">' +
      row.year +
      '年</time></button></th>' +
      columns.map(number).join('') +
      '</tr>'
     );
    })
    .join('');
   return (
    '<section id="annual-overview-table" class="annual-overview-panel" aria-labelledby="annual-overview-title"><div class="annual-panel-head"><h3 id="annual-overview-title">年度概览</h3></div><table class="annual-overview-table"><caption class="sr-only">所选时段每年事件数、活跃天数、不同地点数和同伴数，按自然年分别统计</caption><thead><tr><th scope="col" class="annual-overview-corner" aria-label="年份"></th><th scope="col">事件</th><th scope="col">天数</th><th scope="col">地点</th><th scope="col">同伴</th></tr></thead><tbody>' +
    body +
    '</tbody></table></section>'
   );
  }
  const list = annualOverviewRows(rows, period, Boolean($('merge-same-day')?.checked));
  const crossYear = period.custom && period.start.getFullYear() !== period.end.getFullYear();
  const caption =
   (period.custom ? '所选时段' : period.start.getFullYear() + '年') +
   '每月事件数、活跃天数、不同地点数和同伴数，按月分别统计';
  const columns = ['events', 'days', 'places', 'partners'];
  const maxima = {};
  for (const key of columns) maxima[key] = Math.max(0, ...list.map((row) => row[key]));
  const minPositive = {};
  for (const key of columns) {
   const positive = list.map((row) => row[key]).filter((value) => value > 0);
   minPositive[key] = positive.length ? Math.min(...positive) : 0;
  }
  const body = list
   .map((row) => {
    const date = row.year + '-' + String(row.month + 1).padStart(2, '0');
    const monthCell = crossYear
     ? '<span class="annual-overview-year">' + row.year + '年</span><span>' + (row.month + 1) + '月</span>'
     : row.month + 1 + '月';
    const number = (key) => {
     const value = row[key];
     const peak = value > 0 && value === maxima[key];
     const ratio = maxima[key] ? value / maxima[key] : 0;
     const min = minPositive[key];
     const position = value > 0 ? (min === maxima[key] ? 1 : (value - min) / (maxima[key] - min)) : 0;
     const strength = value > 0 ? Math.round(20 + 80 * position) : 0;
     return (
      '<td class="annual-overview-num' +
      (value ? '' : ' is-zero') +
      (peak ? ' is-peak' : '') +
      '" data-annual-col="' +
      key +
      '">' +
      (value
       ? '<span class="annual-overview-bar" aria-hidden="true" data-bar-strength="' +
         strength +
         '" style="--ratio:' +
         ratio +
         ';--bar-strength:' +
         strength +
         '%"></span>'
       : '') +
      '<span class="annual-overview-value">' +
      value +
      '</span></td>'
     );
    };
    return (
     '<tr><th scope="row"><button type="button" class="annual-overview-month" data-annual-overview-month="' +
     date +
     '" aria-controls="annual-drilldown" aria-expanded="false" aria-label="' +
     E(row.year + '年' + (row.month + 1) + '月，查看当月事件') +
     '"><time datetime="' +
     date +
     '">' +
     monthCell +
     '</time></button></th>' +
     columns.map(number).join('') +
     '</tr>'
    );
   })
   .join('');
  const emptyTable = list.every((row) => !row.events && !row.days && !row.places && !row.partners);
  const tableHtml =
   '<table class="annual-overview-table"><caption class="sr-only">' +
   E(caption) +
   '</caption><thead><tr><th scope="col" class="annual-overview-corner" aria-label="月份"></th><th scope="col">事件</th><th scope="col">天数</th><th scope="col">地点</th><th scope="col">同伴</th></tr></thead><tbody>' +
   body +
   '</tbody></table>';
  return (
   '<section id="annual-overview-table" class="annual-overview-panel" aria-labelledby="annual-overview-title"><div class="annual-panel-head"><h3 id="annual-overview-title">月度概览</h3></div>' +
   (emptyTable
    ? '<details class="annual-overview-collapse"><summary>展开查看月度零值</summary>' +
      tableHtml +
      '</details>'
    : tableHtml) +
   '</section>'
  );
 }

 function annualYoyHtml(report, hidden = false) {
  const comparison = report.comparison;
  if (report.custom || !comparison) return '';
  const basis = comparison ? (comparison.basis === 'year' ? '上年全年' : '上年同期') : '';
  const items = [
   ['events', '事件'],
   ['days', '活跃天数'],
   ['places', '地点'],
   ['partners', '同伴'],
  ];
  const rowHtml = ([key, label]) => {
   const previous = Number(comparison.previous?.[key]) || 0;
   const current = Number(comparison.current?.[key]) || 0;
   const delta = current - previous;
   const direction = delta === 0 ? 'flat' : delta > 0 ? 'up' : 'down';
   const change = delta === 0 ? '持平' : (delta > 0 ? '+' : '-') + Math.abs(delta);
   const spoken =
    delta === 0
     ? label + '与' + basis + '持平'
     : label + '比' + basis + (delta > 0 ? '增加 ' : '减少 ') + Math.abs(delta);
   return (
    '<tr data-yoy-metric="' +
    key +
    '"><th scope="row">' +
    label +
    '</th><td data-yoy-previous>' +
    previous +
    '</td><td data-yoy-current>' +
    current +
    '</td><td data-yoy-change="' +
    direction +
    '" data-delta="' +
    delta +
    '" aria-label="' +
    E(spoken) +
    '">' +
    change +
    '</td></tr>'
   );
  };
  const tableHtml = comparison
   ? '<table class="annual-yoy-table" aria-label="年度对比：本年与' +
     basis +
     '的四项指标"><caption class="sr-only">年度对比：上年值、本年值与变化，基准为' +
     basis +
     '</caption><thead><tr><th scope="col">指标</th><th scope="col">上年</th><th scope="col">本年</th><th scope="col">变化</th></tr></thead><tbody>' +
     items.map(rowHtml).join('') +
     '</tbody></table>'
   : '';
  const changes = report.yoyChanges;
  let breakdownHtml = '';
  if (comparison && changes) {
   const added = changes.places?.comparedNew || [];
   const historical = changes.places?.historicalFirst || [];
   const revisit = changes.revisits || {};
   const changedActivities = (changes.activities || []).filter((item) => item.delta !== 0);
   const activityNames = changedActivities
    .slice(0, 3)
    .map((item) => item.label + ' ' + (item.delta > 0 ? '+' : '') + item.delta)
    .join('、');
   const placeLabel = '新增地点 ' + added.length + '（历史首次 ' + historical.length + '）';
   const placeTitle =
    '较上一期新增 ' +
    added.length +
    ' 个地点，其中历史首次 ' +
    historical.length +
    ' 个' +
    (changes.places?.comparedMissing?.length
     ? '；较上一期减少 ' + changes.places.comparedMissing.length + ' 个'
     : '');
   const revisitLabel =
    '重访地点 ' + (revisit.current?.length || 0) + '（上期 ' + (revisit.previous?.length || 0) + '）';
   const revisitTitle =
    '本期重访 ' +
    (revisit.current?.length || 0) +
    ' 个，上期 ' +
    (revisit.previous?.length || 0) +
    ' 个，变化 ' +
    (revisit.delta === 0 ? '持平' : (revisit.delta > 0 ? '+' : '') + revisit.delta);
   const activityLabel = '共同活动变化 ' + changedActivities.length + '项';
   const activityTitle = changedActivities.length
    ? changedActivities.map((item) => item.label + ' ' + (item.delta > 0 ? '+' : '') + item.delta).join('、')
    : '共同活动与上一期持平';
   const chip = (kind, label, title) =>
    '<button type="button" class="annual-month-chip" data-yoy-detail="' +
    kind +
    '" aria-controls="annual-drilldown" aria-expanded="false" aria-label="' +
    E(title) +
    '" title="' +
    E(title) +
    '">' +
    E(label) +
    '</button>';
   breakdownHtml =
    '<div class="annual-yoy-breakdown" role="group" aria-label="年度变化明细">' +
    chip('places', placeLabel, placeTitle) +
    chip('revisits', revisitLabel, revisitTitle) +
    chip('activities', activityLabel, activityTitle) +
    (activityNames ? '<span class="annual-yoy-note">' + E(activityNames) + '</span>' : '') +
    '</div>';
  }
  return (
   '<details id="annual-yoy" class="annual-yoy"' +
   (hidden ? ' hidden' : '') +
   ' data-yoy-basis="' +
   (comparison?.basis || '') +
   '"><summary><span class="annual-yoy-title">年度对比</span>' +
   entityIcon('chevron', 'annual-yoy-chevron') +
   '</summary><div class="annual-yoy-panel">' +
   tableHtml +
   breakdownHtml +
   '</div></details>'
  );
 }

 return {
  reviewStatCards,
  reviewHighlights,
  annualOverviewHtml,
  annualYoyHtml,
  get annualMemoryActions() {
   return annualMemoryActions;
  },
 };
}
