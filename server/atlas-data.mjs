import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const atlasFiles=['calendar.ics','place.csv','config.json'];
const projectRoot=fileURLToPath(new URL('../',import.meta.url));

export function atlasDataDirectory(root=projectRoot){
 const override=process.env.ATLAS_DATA_DIR;
 if(override)return pathToFileURL(path.resolve(override)+path.sep);
 return pathToFileURL(path.join(root,'atlas-data')+path.sep);
}
