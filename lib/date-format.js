// 统一的斜杠日期展示格式（短日期 YY/MM/DD、完整日期 YYYY/MM/DD、直撇号短日期）。
// 两种口径必须显式区分，避免在非东八区或跨日时混用：
// - 本地口径 formatLocal*：入参是本地时区的 Date。地点列表先用 utcDayToLocalDate 把
//   UTC 日历日重建成「本地零点」再交给 formatLocal*；lib/place-dates.js 的 fmtDate 与
//   地点维护脚本的「今天」也走本地口径。
// - UTC 口径 formatUtc*：入参是 UTC 日历日的毫秒序号或等价 Date（如回顾 rows[].day），
//   始终读取 UTC 年月日，不受运行环境时区影响。
const pad2 = (value) => String(value).padStart(2, '0');

function toValidDate(value) {
 if (value == null || value === '') return null;
 const date = value instanceof Date ? value : new Date(value);
 return Number.isFinite(date.getTime()) ? date : null;
}

// UTC 日历日（毫秒序号或 Date）→ 本地零点 Date；null/空值/无效日期返回 null。
export function utcDayToLocalDate(day) {
 if (day == null || day === '') return null;
 const date = day instanceof Date ? day : new Date(day);
 if (!Number.isFinite(date.getTime())) return null;
 return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

// 本地 Date → YY/MM/DD。只接受有效 Date，不把字符串/时间戳按本地时区猜测。
export function formatLocalShortDate(date) {
 if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return '';
 return String(date.getFullYear()).slice(-2) + '/' + pad2(date.getMonth() + 1) + '/' + pad2(date.getDate());
}

// 本地 Date → YYYY/MM/DD。
export function formatLocalFullDate(date) {
 if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return '';
 return date.getFullYear() + '/' + pad2(date.getMonth() + 1) + '/' + pad2(date.getDate());
}

// 本地 Date → 'YY/MM/DD（直撇号 U+0027 加两位年份）。
export function formatLocalShortStamp(date) {
 const text = formatLocalShortDate(date);
 return text ? "'" + text : '';
}

// UTC 日历日 → YY/MM/DD。
export function formatUtcShortDate(day) {
 const date = toValidDate(day);
 if (!date) return '';
 return String(date.getUTCFullYear()).slice(-2) + '/' + pad2(date.getUTCMonth() + 1) + '/' + pad2(date.getUTCDate());
}

// UTC 日历日 → 'YY/MM/DD。
export function formatUtcShortStamp(day) {
 const text = formatUtcShortDate(day);
 return text ? "'" + text : '';
}

// UTC 日历日 → YYYY/MM/DD（四位年）。
export function formatUtcFullDate(day) {
 const date = toValidDate(day);
 if (!date) return '';
 return date.getUTCFullYear() + '/' + pad2(date.getUTCMonth() + 1) + '/' + pad2(date.getUTCDate());
}
