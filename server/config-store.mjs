import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {backupText,atomicWrite} from './atomic-file.mjs';
import {parseAtlasConfig,normalizeBlacklist} from '../lib/data-formats.js';
import {normalizePartnerAliases} from '../lib/aliases.js';

const version=raw=>createHash('sha256').update(raw).digest('hex');
const encodeConfig=({blacklist,photoExclusions=[],partnerAliases={}})=>{
 const config={version:2,filters:{blacklist},photos:{exclusions:photoExclusions}};
 if(Object.keys(partnerAliases).length)config.partners={aliases:partnerAliases};
 return JSON.stringify(config,null,2)+'\n';
};

export async function readConfig(dir){
 const raw=await fs.readFile(path.join(dir,'config.json'),'utf8');
 return {...parseAtlasConfig(raw),version:version(raw)};
}

export async function saveConfig(dir,input){
 const file=path.join(dir,'config.json');
 const raw=await fs.readFile(file,'utf8');
 const expected=input.version;
 if(version(raw)!==expected){
  const error=Error('配置文件已被修改，请重新读取后再操作');
  error.status=409;
  throw error;
  }
 const current=parseAtlasConfig(raw);
 const blacklist=input.blacklist!==undefined?normalizeBlacklist(input.blacklist):current.blacklist;
 const partnerAliases=input.partnerAliases!==undefined?normalizePartnerAliases(input.partnerAliases):current.partnerAliases;
 const output=encodeConfig({blacklist,photoExclusions:current.photoExclusions,partnerAliases});
 if(output===raw)return {...parseAtlasConfig(raw),version:expected};
 await backupText(file,raw);
 if(version(await fs.readFile(file,'utf8'))!==expected){
  const error=Error('配置在保存期间被修改，请重新读取');
  error.status=409;
  throw error;
 }
 await atomicWrite(file,output);
 return {...parseAtlasConfig(output),version:version(output)};
}
