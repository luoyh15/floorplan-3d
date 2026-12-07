import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.join(root,'dist');
const selfContained=process.argv.includes('--self-contained');
const threeRoot=path.join(root,'node_modules','three');
if(selfContained && !fs.existsSync(path.join(threeRoot,'build','three.module.js'))){
 throw new Error('Run npm ci --ignore-scripts before building the self-contained site.');
}
fs.mkdirSync(path.join(output,'floorplans'),{recursive:true});
for(const file of ['index.html','share-scene.mjs','furniture-scene.mjs']){
 fs.mkdirSync(path.dirname(path.join(output,file)),{recursive:true});
 fs.copyFileSync(path.join(root,file),path.join(output,file));
}
for(const file of fs.readdirSync(path.join(root,'floorplans')).filter(f=>f.endsWith('.json'))){
 fs.copyFileSync(path.join(root,'floorplans',file),path.join(output,'floorplans',file));
}
if(selfContained){
 const vendor=path.join(output,'vendor','three');
 for(const dir of ['build','examples/jsm']){
  fs.cpSync(path.join(threeRoot,dir),path.join(vendor,dir),{recursive:true});
 }
 fs.copyFileSync(path.join(threeRoot,'LICENSE'),path.join(vendor,'LICENSE'));
 const entry=path.join(output,'index.html');
 let html=fs.readFileSync(entry,'utf8').replaceAll('https://cdn.jsdelivr.net/npm/three@0.160.0/','./vendor/three/');
 const icp=(process.env.ICP_NUMBER || '').trim();
 if(icp){
  const escaped=icp.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  html=html.replace('</body>',`<a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" style="position:fixed;bottom:2px;left:50%;transform:translateX(-50%);z-index:5;padding:2px 6px;background:#fff;color:#555;font-size:11px">${escaped}</a>\n</body>`);
 }
 fs.writeFileSync(entry,html);
}
console.log('Web release ready: '+output);
