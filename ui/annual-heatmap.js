// Annual review heatmap rendering: metric metadata plus compact and month-by-month
// calendar heatmaps. Pure HTML builders imported by app.js.
import { escape as E } from '../lib/core.js';
import {
 annualCompactCalendarHeatmap,
 annualHeatScaleStrength,
 annualHeatStrength,
 annualMonthHeatmaps,
 annualMonthLabel,
 annualMonthYearHeatmap,
 annualWeekdayLabels,
} from './annual-insights.js';

export const annualMetricTitles = {
 events: '月度分布',
 days: '月度分布',
 places: '月度分布',
 partners: '月度分布',
};
export const annualMetricMeta = {
 events: { key: 'events', label: '事件', unit: '件', icon: 'event', sideTitle: '类别排行' },
 days: { key: 'days', label: '天数', unit: '天', icon: 'sun', sideTitle: '活跃热力图' },
 places: { key: 'places', label: '地点', unit: '个', icon: 'place', sideTitle: '常去地点' },
 partners: { key: 'partners', label: '同伴', unit: '位', icon: 'person', sideTitle: '同伴排行' },
};
export const annualMetricAria = { events: '个事件', days: '天', places: '个地点', partners: '位同伴' };

export function annualHeatmapLegendHtml(future = false, minCount = 0, maxCount = 0, outside = false) {
 const min = Math.max(0, Math.round(Number(minCount) || 0));
 const max = Math.max(0, Math.round(Number(maxCount) || 0));
 const counts = [];
 if (max > 0) {
  const low = min > 0 && min <= max ? min : 1;
  if (max - low <= 12) for (let count = low; count <= max; count++) counts.push(count);
  else counts.push(low, Math.round((low + max) / 2), max);
 }
 const range = { min, max };
 const scale = [...new Set(counts)]
  .map((count) => {
   const strength = annualHeatScaleStrength(count, range);
   return (
    '<span><i class="is-level-active' +
    (strength >= 72 ? ' is-strong' : '') +
    '" style="--heat-strength:' +
    strength +
    '%"></i>' +
    count +
    ' 件</span>'
   );
  })
  .join('');
 return (
  '<div class="annual-heatmap-legend"><span><i class="is-level-0"></i>无记录</span>' +
  scale +
  (future ? '<span><i class="is-future"></i>未来</span>' : '') +
  (outside ? '<span><i class="is-outside"></i>范围外</span>' : '') +
  '</div>'
 );
}
export function annualHeatmapPanelHtml(
 charts,
 { includeYear = false, future = false, alwaysLabel = false } = {},
) {
 const labeled = alwaysLabel || charts.length > 1 || includeYear;
 const shared = charts.find((chart) => Number.isFinite(chart.minCount) && Number.isFinite(chart.maxCount));
 const maxCount = shared
  ? shared.maxCount
  : Math.max(
     0,
     ...charts.flatMap((chart) =>
      chart.cells.filter((cell) => cell.inRange && !(future && cell.future)).map((cell) => cell.count),
     ),
    );
 const minCount = shared
  ? shared.minCount
  : Math.min(
     ...charts
      .flatMap((chart) =>
       chart.cells
        .filter((cell) => cell.inRange && !(future && cell.future) && cell.count > 0)
        .map((cell) => cell.count),
      )
      .concat([maxCount || 0]),
    );
 const range = { min: minCount, max: maxCount };
 const calendars = charts
  .map((chart) => {
   const month = chart.month;
   const cells = [];
   for (let blank = 0; blank < chart.offset; blank++)
    cells.push('<td class="annual-heatmap-cell is-blank" aria-hidden="true"></td>');
   for (const cell of chart.cells) {
    const date =
     chart.year + '-' + String(month + 1).padStart(2, '0') + '-' + String(cell.day).padStart(2, '0');
    const futureCell = future && cell.future;
    const state = futureCell
     ? '未来'
     : !cell.inRange
       ? '范围外'
       : cell.count
         ? cell.count + ' 件事件'
         : '无记录';
    const active = !futureCell && cell.inRange && cell.count > 0;
    const strength = active ? (cell.strength ?? annualHeatScaleStrength(cell.count, range)) : 0;
    const strong = active && (cell.strong ?? strength >= 72);
    const cellClass = futureCell
     ? 'is-future'
     : !cell.inRange
       ? 'is-outside'
       : active
         ? 'is-level-active' + (strong ? ' is-strong' : '')
         : 'is-level-0';
    cells.push(
     '<td class="annual-heatmap-cell ' +
      cellClass +
      '" data-heat-date="' +
      date +
      '"' +
      (active ? ' data-annual-day="' + date + '" role="button" tabindex="0"' : '') +
      (active ? ' style="--heat-strength:' + strength + '%"' : '') +
      '>' +
      '<span class="annual-heatmap-inner" aria-hidden="true"><time datetime="' +
      date +
      '">' +
      cell.day +
      '</time></span><span class="sr-only">' +
      E(chart.year + '年' + (month + 1) + '月' + cell.day + '日，' + state) +
      '</span></td>',
    );
   }
   while (cells.length % 7) cells.push('<td class="annual-heatmap-cell is-blank" aria-hidden="true"></td>');
   const weekdays = annualWeekdayLabels.map((label) => '<th scope="col">' + label + '</th>').join('');
   const body = [];
   for (let index = 0; index < cells.length; index += 7)
    body.push('<tr>' + cells.slice(index, index + 7).join('') + '</tr>');
   return (
    '<section class="annual-heatmap"' +
    (labeled ? ' aria-label="' + E(chart.year + '年' + (month + 1) + '月活跃日历') + '"' : '') +
    '>' +
    (labeled
     ? '<p class="annual-heatmap-year"><b>' + chart.year + ' 年 ' + (month + 1) + ' 月</b></p>'
     : '') +
    '<table class="annual-heatmap-table" aria-label="' +
    E(chart.year + '年' + (month + 1) + '月日历热力图，按周一至周日排列，色块深浅和数字表示当日事件数') +
    '"><thead><tr>' +
    weekdays +
    '</tr></thead><tbody>' +
    body.join('') +
    '</tbody></table></section>'
   );
  })
  .join('');
 return (
  '<div class="annual-heatmap-panel' +
  (future ? ' annual-year-heatmap' : '') +
  '">' +
  calendars +
  annualHeatmapLegendHtml(
   future && charts.some((chart) => chart.cells.some((cell) => cell.future)),
   minCount,
   maxCount,
   charts.some((chart) => chart.cells.some((cell) => !cell.inRange)),
  ) +
  '</div>'
 );
}
export function annualHeatmapHtml(month, rows, period, includeYear, year = null) {
 const charts = annualMonthHeatmaps(rows, month, period, year);
 if (!charts.length) return '<p class="annual-detail-note">该月不在所选日期范围内。</p>';
 return annualHeatmapPanelHtml(charts, { includeYear, future: false });
}
export function splitAnnualWeekBands(weeks, maxWeeks = 28) {
 if (weeks.length <= maxWeeks) return [weeks];
 const mid = Math.round(weeks.length / 2);
 let split = mid;
 for (let offset = 0; offset <= 5; offset++) {
  const hit = [mid - offset, mid + offset].find(
   (index) => index > 0 && index < weeks.length && weeks[index].some((day) => day && day.dayNum === 1),
  );
  if (hit !== undefined) {
   split = hit;
   break;
  }
 }
 return [
  ...splitAnnualWeekBands(weeks.slice(0, split), maxWeeks),
  ...splitAnnualWeekBands(weeks.slice(split), maxWeeks),
 ];
}
export function splitAnnualHalfYearBands(weeks) {
 const bands = [];
 let start = 0;
 for (let index = 1; index < weeks.length; index++) {
  if (weeks[index].some((day) => day && day.dayNum === 1 && (day.month === 0 || day.month === 6))) {
   bands.push(weeks.slice(start, index));
   start = index;
  }
 }
 bands.push(weeks.slice(start));
 return bands.flatMap((band) => splitAnnualWeekBands(band));
}

export function annualHeatLabelBox(node) {
 try {
  const range = document.createRange?.();
  if (!range) return null;
  range.selectNodeContents(node);
  const rect = range.getBoundingClientRect();
  return rect.width > 0 ? rect : null;
 } catch {
  return null;
 }
}
export function annualHeatBoxesOverlap(a, b) {
 if (!a || !b) return false;
 return (
  a.left < b.right - 0.01 && b.left < a.right - 0.01 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
 );
}
export function syncAnnualHeatmapWeekLabels(panel) {
 const bands = panel?.querySelectorAll?.('.annual-year-band') || [];
 for (const band of bands) {
  const labels = [...band.querySelectorAll('.annual-year-week-number')];
  if (!labels.length) continue;
  for (const label of labels) label.classList.remove('is-week-hidden');
  const boxes = labels.map(annualHeatLabelBox);
  let crowded = false;
  for (let index = 1; index < labels.length; index++) {
   if (annualHeatBoxesOverlap(boxes[index - 1], boxes[index])) {
    crowded = true;
    break;
   }
  }
  band.classList.toggle('is-compact-weeks', crowded);
  if (!crowded) continue;
  const currentIndex = labels.findIndex((label) => label.classList.contains('is-current-week'));
  const lastIndex = labels.findIndex((label) => label.classList.contains('is-last-week'));
  const visible = new Set();
  for (let index = 0; index < labels.length; index += 2) visible.add(index);
  const show = (index) => {
   if (index < 0 || index >= labels.length || visible.has(index)) return;
   for (const other of [...visible]) {
    if (other !== index && annualHeatBoxesOverlap(boxes[other], boxes[index])) visible.delete(other);
   }
   visible.add(index);
  };
  if (currentIndex >= 0) {
   if (visible.has(currentIndex)) {
    for (const other of [...visible]) {
     if (other !== currentIndex && annualHeatBoxesOverlap(boxes[other], boxes[currentIndex]))
      visible.delete(other);
    }
   } else show(currentIndex);
  }
  if (lastIndex >= 0 && !visible.has(lastIndex)) {
   if (currentIndex < 0 || !annualHeatBoxesOverlap(boxes[lastIndex], boxes[currentIndex])) show(lastIndex);
  }
  for (let index = 0; index < labels.length; index++)
   labels[index].classList.toggle('is-week-hidden', !visible.has(index));
 }
}

export function annualCompactHeatmapHtml(rows, period) {
 if (period.custom) return annualMonthYearHeatmapHtml(rows, period);
 const {
  days,
  weeks,
  maxCount: compactMax,
  minCount: compactMin,
 } = annualCompactCalendarHeatmap(rows, period, new Date());
 if (!weeks.length) return '';
 const maxCount = Number.isFinite(compactMax)
  ? compactMax
  : Math.max(0, ...days.filter((day) => !day.future).map((day) => day.count));
 const minCount = Number.isFinite(compactMin)
  ? compactMin
  : Math.min(
     ...days.filter((day) => !day.future && day.inRange && day.count > 0).map((day) => day.count),
     maxCount || 0,
    );
 const multiYear = new Set(days.map((day) => day.year)).size > 1;
 const monthKey = (day) => day.year * 12 + day.month;
 for (let weekIndex = 0; weekIndex < weeks.length; weekIndex++) {
  const week = weeks[weekIndex];
  for (let row = 0; row < 7; row++) {
   const day = week[row];
   if (!day) continue;
   if (row > 0 && week[row - 1] && monthKey(week[row - 1]) !== monthKey(day)) day.monthTop = true;
   if (weekIndex > 0 && weeks[weekIndex - 1][row] && monthKey(weeks[weekIndex - 1][row]) !== monthKey(day))
    day.monthLeft = true;
  }
 }
 const today = new Date();
 const todayKey =
  today.getFullYear() +
  '-' +
  String(today.getMonth() + 1).padStart(2, '0') +
  '-' +
  String(today.getDate()).padStart(2, '0');
 const currentWeek = weeks.findIndex((week) =>
  week.some((day) => day && day.inRange && day.date === todayKey),
 );
 let weekOffset = 0;
 const bandGroups = multiYear ? splitAnnualHalfYearBands(weeks) : splitAnnualWeekBands(weeks);
 const bands = bandGroups
  .map((band) => {
   const bandStart = weekOffset;
   weekOffset += band.length;
   const weekInfo = band.map((week) => {
    const numbers = [
     ...new Set(
      week
       .filter(Boolean)
       .map((day) => day.weekNumber)
       .filter(Number.isFinite),
     ),
    ];
    const parts = numbers.map((number) => String(number).padStart(2, '0'));
    const shownParts = parts.length > 1 && parts.includes('01') ? ['01'] : parts;
    return {
     text: shownParts.join('/'),
     numbers,
     html:
      shownParts.length > 1
       ? '<span class="annual-year-week-parts">' +
         shownParts
          .map(
           (part, index) =>
            (index ? '<span class="annual-year-week-slash">/</span>' : '') + '<span>' + part + '</span>',
          )
          .join('') +
         '</span>'
       : shownParts[0] || '',
    };
   });
   const monthSpans = new Map();
   band.forEach((week, index) => {
    for (const day of week) {
     if (!day) continue;
     const key = day.year * 12 + day.month;
     let span = monthSpans.get(key);
     if (!span) {
      span = { key, year: day.year, month: day.month, start: index, end: index, startsHere: false };
      monthSpans.set(key, span);
     }
     span.end = index;
     if (day.dayNum === 1) span.startsHere = true;
    }
   });
   let markerYear = null;
   const markers = [...monthSpans.values()]
    .filter((span) => span.startsHere)
    .sort((a, b) => a.start - b.start || a.key - b.key)
    .map((span) => {
     const includeYear = multiYear && (markerYear === null || markerYear !== span.year);
     markerYear = span.year;
     const label = annualMonthLabel(span.year, span.month, includeYear);
     return {
      start: span.start,
      end: span.end,
      label: label.text,
      title: label.title,
     };
    });
   const months = markers
    .map(
     (marker) =>
      '<span class="annual-heatmap-year annual-year-month" style="grid-column:' +
      (marker.start + 1) +
      ' / ' +
      (marker.end + 2) +
      '" title="' +
      E(marker.title) +
      '">' +
      E(marker.label) +
      '</span>',
    )
    .join('');
   const weekNumbers = band
    .map((_, index) => {
     const globalIndex = bandStart + index;
     const info = weekInfo[index];
     const text = info.text;
     const classes = ['annual-year-week-number'];
     if (globalIndex === currentWeek) classes.push('is-current-week');
     if (globalIndex === weeks.length - 1) classes.push('is-last-week');
     if (currentWeek >= 0 && Math.abs(globalIndex - currentWeek) === 1) classes.push('is-adjacent-current');
     return (
      '<span class="' +
      classes.join(' ') +
      '" data-week-number="' +
      text +
      '"' +
      (globalIndex === currentWeek ? ' aria-current="true"' : '') +
      ' aria-label="第 ' +
      info.numbers.map((number) => String(number).padStart(2, '0')).join('、') +
      ' 周' +
      (globalIndex === currentWeek ? '，当前周' : '') +
      '">' +
      info.html +
      '</span>'
     );
    })
    .join('');
   const cells = band
    .flatMap((week, index) => {
     const globalIndex = bandStart + index;
     const columnWeek = weekInfo[index].text;
     return week.map((day) => {
      if (!day)
       return (
        '<span class="annual-heatmap-cell is-blank" data-year-week="' +
        columnWeek +
        '" aria-hidden="true"></span>'
       );
      const weekNumber = String(day.weekNumber ?? '').padStart(2, '0');
      const outside = day.inRange === false;
      const state = outside ? '范围外' : day.future ? '未来' : day.count ? day.count + ' 件事件' : '无记录';
      const countText = outside || day.future ? '—' : day.count ? day.count + '件' : '0';
      const active = !outside && !day.future && day.count > 0;
      const strength = active ? (day.strength ?? annualHeatStrength(day.intensity ?? day.level)) : 0;
      const strong = active && (day.strong ?? strength >= 72);
      const classes = [
       'annual-heatmap-cell',
       outside
        ? 'is-outside'
        : day.future
          ? 'is-future'
          : active
            ? 'is-level-active' + (strong ? ' is-strong' : '')
            : 'is-level-0',
      ];
      if (day.monthTop) classes.push('is-month-top');
      if (day.monthLeft) classes.push('is-month-left');
      if (globalIndex === currentWeek) classes.push('is-current-week');
      const label =
       day.year +
       '年' +
       (day.month + 1) +
       '月' +
       day.dayNum +
       '日，第 ' +
       (day.weekNumber ?? '') +
       ' 周，' +
       state;
      return (
       '<span class="' +
       classes.join(' ') +
       '" data-heat-date="' +
       day.date +
       '"' +
       (active ? ' data-annual-day="' + day.date + '"' : '') +
       ' data-heat-count="' +
       day.count +
       '" data-year-week="' +
       weekNumber +
       '"' +
       (active ? ' style="--heat-strength:' + strength + '%"' : '') +
       ' role="' +
       (active ? 'button" tabindex="0' : 'img') +
       '" aria-label="' +
       E(label) +
       '" title="' +
       E(label) +
       '"><span class="annual-heatmap-count sr-only">' +
       countText +
       '</span></span>'
      );
     });
    })
    .join('');
   const weekdays = annualWeekdayLabels.map((label) => '<span>' + E(label[1]) + '</span>').join('');
   return (
    '<div class="annual-year-band" style="--year-weeks:' +
    band.length +
    '"><div class="annual-year-months" aria-hidden="true">' +
    months +
    '</div><div class="annual-year-week-numbers" role="group" aria-label="周次">' +
    weekNumbers +
    '</div><div class="annual-year-grid"><div class="annual-year-weekdays" aria-hidden="true">' +
    weekdays +
    '</div><div class="annual-year-weeks" style="--year-weeks:' +
    band.length +
    '">' +
    cells +
    '</div></div></div>'
   );
  })
  .join('');
 return (
  '<div class="annual-heatmap-panel annual-year-heatmap"><div class="annual-year-bands" role="group" aria-label="活跃热力图，按周为列、周一至周日为行">' +
  bands +
  '</div>' +
  annualHeatmapLegendHtml(
   days.some((day) => day.future),
   minCount,
   maxCount,
   days.some((day) => !day.inRange),
  ) +
  '</div>'
 );
}

export function annualMonthYearHeatmapHtml(rows, period) {
 const matrix = annualMonthYearHeatmap(rows, period);
 const monthLabels = Array.from({ length: 12 }, (_, month) => '<span>' + (month + 1) + '</span>').join('');
 const rowsHtml = matrix.years
  .map(({ year, cells }) => {
   const cellsHtml = cells
    .map((cell) => {
     const stateLabel = cell.outside
      ? '范围外'
      : cell.count
        ? cell.count + ' 个活跃日'
        : '0 个活跃日，无记录';
     const label = year + '年' + (cell.month + 1) + '月，' + stateLabel;
     const strength =
      cell.state === 'active' ? annualHeatStrength(matrix.maxCount ? cell.count / matrix.maxCount : 0) : 0;
     const classes = [
      'annual-heatmap-cell',
      'annual-month-heatmap-cell',
      cell.outside ? 'is-outside' : cell.state === 'active' ? 'is-level-active' : 'is-level-0',
      strength >= 72 ? 'is-strong' : '',
      cell.clipped ? 'is-clipped' : '',
     ]
      .filter(Boolean)
      .join(' ');
     const attrs =
      ' class="' +
      classes +
      '" data-heat-year="' +
      year +
      '" data-heat-month="' +
      (cell.month + 1) +
      '" data-heat-state="' +
      cell.state +
      '" data-heat-count="' +
      cell.count +
      '"' +
      (cell.state === 'active' ? ' style="--heat-strength:' + strength + '%"' : '');
     const content =
      '<b aria-hidden="true">' +
      (cell.outside ? '—' : cell.count) +
      '</b><span class="sr-only">' +
      E(stateLabel) +
      '</span>';
     if (cell.state === 'active')
      return (
       '<button type="button"' +
       attrs +
       ' data-annual-year-month="' +
       cell.year +
       '-' +
       String(cell.month + 1).padStart(2, '0') +
       '" aria-label="' +
       E(label) +
       '" title="' +
       E(label) +
       '">' +
       content +
       '</button>'
      );
     return (
      '<span' +
      attrs +
      ' role="img" aria-label="' +
      E(label) +
      '" title="' +
      E(label) +
      '">' +
      content +
      '</span>'
     );
    })
    .join('');
   return (
    '<div class="annual-month-year-row" role="row"><span class="annual-month-year-label" role="rowheader" aria-label="' +
    year +
    '年">' +
    "'" +
    String(year).slice(-2) +
    '</span>' +
    cellsHtml +
    '</div>'
   );
  })
  .join('');
 const range = { min: matrix.minCount, max: matrix.maxCount };
 const scaleValue = (value) =>
  '<span><i class="is-level-active' +
  (matrix.minCount === matrix.maxCount || value === matrix.maxCount ? ' is-strong' : '') +
  '" style="--heat-strength:' +
  annualHeatScaleStrength(value, range) +
  '%"></i>' +
  value +
  ' 天</span>';
 const scale =
  matrix.maxCount > 0
   ? matrix.minCount === matrix.maxCount
     ? scaleValue(matrix.maxCount)
     : scaleValue(matrix.minCount || 1) + scaleValue(matrix.maxCount)
   : '';
 return (
  '<div class="annual-heatmap-panel annual-year-heatmap annual-month-year-heatmap"><div class="annual-month-year-grid" role="grid" aria-label="活跃热力图，横轴 12 个月，纵轴年份；每格为该年月的活跃天数"><div class="annual-month-year-row annual-month-year-head" role="row" aria-hidden="true"><span class="annual-month-year-label">年&#92;月</span>' +
  monthLabels +
  '</div>' +
  rowsHtml +
  '</div><div class="annual-heatmap-legend"><span><i class="is-level-0"></i>无记录</span>' +
  scale +
  '<span><i class="is-outside"></i>范围外</span></div></div>'
 );
}
