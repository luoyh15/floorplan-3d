import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.join(root,'dist');
fs.mkdirSync(path.join(output,'floorplans'),{recursive:true});
for(const file of ['index.html','share-scene.mjs','furniture-scene.mjs']){
 fs.mkdirSync(path.dirname(path.join(output,file)),{recursive:true});
 fs.copyFileSync(path.join(root,file),path.join(output,file));
}
for(const file of fs.readdirSync(path.join(root,'floorplans')).filter(f=>f.endsWith('.json'))){
 fs.copyFileSync(path.join(root,'floorplans',file),path.join(output,'floorplans',file));
}
console.log('Web release ready: '+output);
