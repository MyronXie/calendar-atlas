// Lightweight perf sanity check (synthetic data only). Run: node tools/perf-bench.mjs
import { parseCalendar, expand } from '../lib/core.js';

function pad(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()); }

function syntheticICS(count) {
 const base = Date.UTC(2023, 0, 1);
 const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'CALSCALE:GREGORIAN', 'PRODID:-//atlas-bench//EN'];
 for (let i = 0; i < count; i++) {
  const day = new Date(base + (i % 1000) * 86400000);
  const d = ymd(day);
  lines.push(
   'BEGIN:VEVENT',
   'UID:bench-' + i + '@example',
   'DTSTAMP:20250101T000000Z',
   'DTSTART:' + d + 'T090000Z',
   'DTEND:' + d + 'T100000Z',
   'SUMMARY:Event ' + i,
   'LOCATION:Place ' + (i % 50),
   'END:VEVENT',
  );
 }
 // one long-running daily recurrence (~2 years)
 lines.push(
  'BEGIN:VEVENT',
  'UID:bench-recurring@example',
  'DTSTAMP:20250101T000000Z',
  'DTSTART:20240101T120000Z',
  'DTEND:20240101T130000Z',
  'RRULE:FREQ=DAILY;COUNT=730',
  'SUMMARY:Daily standup',
  'END:VEVENT',
  'END:VCALENDAR',
 );
 return lines.join('\r\n') + '\r\n';
}

function timeIt(label, fn) {
 const t = performance.now();
 const out = fn();
 const ms = performance.now() - t;
 console.log(label.padEnd(34), ms.toFixed(1) + 'ms', Array.isArray(out) ? '(' + out.length + ' events)' : '');
 return out;
}

for (const n of [1000, 5000]) {
 const ics = syntheticICS(n);
 console.log('\n--- ' + n + ' events ---');
 const events = timeIt('parseCalendar', () => parseCalendar(ics));
 const from = new Date('2023-01-01T00:00:00Z');
 const to = new Date('2026-01-01T00:00:00Z');
 const expanded = timeIt('expand(2023-2026)', () => expand(events, from, to).events);
 timeIt('expand no-recurring', () => expand(events, from, to, false).events);
 console.log('expanded total sample:', expanded.length);
}
