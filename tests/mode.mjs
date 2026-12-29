const VALID_MODES = new Set(['core', 'full']);

export function resolveMode({argv = [], env = {}, envVar, suite = 'test', defaultMode = 'core'} = {}) {
 const core = argv.includes('--core');
 const full = argv.includes('--full');
 if (core && full) {
  throw new Error(suite + ' 模式冲突：--core 与 --full 不能同时使用');
 }
 if (core) return 'core';
 if (full) return 'full';
 const raw = envVar ? env[envVar] : undefined;
 if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
  const value = String(raw).trim().toLowerCase();
  if (!VALID_MODES.has(value)) {
   throw new Error(suite + ' 模式无效：' + envVar + '=' + raw + '，只支持 core 或 full');
  }
  return value;
 }
 return defaultMode;
}

export function readMode(options = {}) {
 try {
  return resolveMode(options);
 } catch (error) {
  console.error(error.message);
  process.exit(1);
 }
}
