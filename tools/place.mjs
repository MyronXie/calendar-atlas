import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const commands={
 sync:'place-sync.mjs', verify:'place-verify.mjs', apply:'place-apply.mjs', pending:'refresh-pending-places.mjs',
 classify:'place-classify.mjs', screen:'place-screen.mjs', enrich:'place-enrich.mjs', merge:'place-merge.mjs', report:'place-report.mjs',
 migrate:'migrate-place-dates.mjs',
};
const name=process.argv[2];
if(!commands[name]){
 console.error('用法: npm run place -- <'+Object.keys(commands).join('|')+'> [参数]（兼容旧入口 npm run place:<子命令>）');
 process.exit(1);
}
const args=[fileURLToPath(new URL(commands[name],import.meta.url)),...process.argv.slice(3)];
const result=spawnSync(process.execPath,args,{stdio:'inherit'});
process.exit(result.status??1);
