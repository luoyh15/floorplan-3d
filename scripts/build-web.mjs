import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {build,transform} from 'esbuild';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const outputArg=process.argv.find(arg=>arg.startsWith('--outdir='));
const output=outputArg?path.resolve(outputArg.slice('--outdir='.length)):path.join(root,'dist');
const selfContained=process.argv.includes('--self-contained');
const threeRoot=path.join(root,'node_modules','three');
if(selfContained && !fs.existsSync(path.join(threeRoot,'build','three.module.js')))throw Error('Run npm ci --ignore-scripts before building the self-contained site.');
fs.mkdirSync(path.join(output,'floorplans'),{recursive:true});
for(const file of ['index.html','share-scene.mjs','furniture-scene.mjs'])fs.copyFileSync(path.join(root,file),path.join(output,file));
for(const file of fs.readdirSync(path.join(root,'floorplans')).filter(f=>f.endsWith('.json')))fs.copyFileSync(path.join(root,'floorplans',file),path.join(output,'floorplans',file));
if(selfContained){
  // Keep existing module URLs available for tabs opened before this deployment.
  const vendor=path.join(output,'vendor','three');
  for(const dir of ['build','examples/jsm'])fs.cpSync(path.join(threeRoot,dir),path.join(vendor,dir),{recursive:true});
  fs.copyFileSync(path.join(threeRoot,'LICENSE'),path.join(vendor,'LICENSE'));
  const assets=path.join(output,'assets');fs.mkdirSync(assets,{recursive:true});
  const hash=body=>crypto.createHash('sha256').update(body).digest('hex').slice(0,16);
  const writeAsset=(name,extension,body)=>{const file=name+'-'+hash(body)+'.'+extension;fs.writeFileSync(path.join(assets,file),body);return './assets/'+file;};
  let html=fs.readFileSync(path.join(output,'index.html'),'utf8').replaceAll('\r\n','\n');
  const css=html.match(/<style>\s*([\s\S]*?)<\/style>/),classic=html.match(/<script>\s*([\s\S]*?)<\/script>/),scene=html.match(/<script type="module">\s*([\s\S]*?)<\/script>/);
  if(!css||!classic||!scene)throw Error('Expected the stylesheet, editor script and 3D module.');
  // Resolve this fixed module graph inside the project; no parent-directory scans.
  const localModules={name:'local-three-and-scene',setup(builder){
    builder.onResolve({filter:/.*/},args=>{
      let file;
      if(args.path==='three')file=path.join(threeRoot,'build','three.module.js');
      else if(args.path.startsWith('three/addons/'))file=path.join(threeRoot,'examples','jsm',args.path.slice('three/addons/'.length));
      else if(args.path.startsWith('.'))file=path.resolve(args.importer?path.dirname(args.importer):root,args.path);
      else return {errors:[{text:'Unexpected external module: '+args.path}]};
      if(!file.startsWith(root+path.sep))return {errors:[{text:'Module outside project: '+args.path}]};
      return {path:file,namespace:'floorplan-files'};
    });
    builder.onLoad({filter:/.*/,namespace:'floorplan-files'},args=>({contents:fs.readFileSync(args.path,'utf8'),loader:'js'}));
  }};
  const bundled=await build({absWorkingDir:root,stdin:{contents:scene[1],sourcefile:'view3d-entry.js',loader:'js'},plugins:[localModules],bundle:true,format:'iife',platform:'browser',target:'es2020',minify:true,charset:'utf8',legalComments:'inline',write:false});
  const sceneUrl=writeAsset('view3d','js',bundled.outputFiles[0].contents);
  const cssResult=await transform(css[1],{loader:'css',minify:true,charset:'utf8'});
  const cssUrl=writeAsset('styles','css',cssResult.code);
  // 3D accesses the editor's global lexical bindings, so preserve identifiers.
  const editorResult=await transform(classic[1],{loader:'js',minifyWhitespace:true,minifySyntax:true,minifyIdentifiers:false,target:'es2020',charset:'utf8',legalComments:'inline'});
  const editorUrl=writeAsset('editor','js',editorResult.code);
  const loader=`(()=>{let pending;window.loadView3D=()=>window.View3D?Promise.resolve(window.View3D):pending||(pending=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=${JSON.stringify(sceneUrl)};script.async=true;script.onload=()=>{if(window.View3D)resolve(window.View3D);else{script.remove();reject(Error('3D initialization failed'));}};script.onerror=()=>{script.remove();reject(Error('3D download failed'));};document.head.appendChild(script);}).catch(error=>{pending=null;throw error;}));})();`;
  html=html.replace(css[0],'<link rel="stylesheet" href="'+cssUrl+'">').replace(/<script type="importmap">[\s\S]*?<\/script>\s*/,'').replace(scene[0],'').replace(classic[0],'<script>'+loader+'</script>\n<script src="'+editorUrl+'"></script>');
  const icp=(process.env.ICP_NUMBER || '').trim();
  if(icp){const escaped=icp.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));html=html.replace('</body>',`<a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" style="position:fixed;bottom:2px;left:50%;transform:translateX(-50%);z-index:5;padding:2px 6px;background:#fff;color:#555;font-size:11px">${escaped}</a>\n</body>`);}
  fs.writeFileSync(path.join(output,'index.html'),html);
  const manifest={version:1,entry:'index.html',initial:[cssUrl,editorUrl],lazy3d:sceneUrl};
  fs.writeFileSync(path.join(output,'asset-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  // Compress only generated entry assets; legacy vendor files use dynamic gzip.
  for(const file of ['index.html',...manifest.initial.map(p=>p.slice(2)),manifest.lazy3d.slice(2),'asset-manifest.json']){
    const absolute=path.join(output,file),body=fs.readFileSync(absolute);fs.writeFileSync(absolute+'.gz',gzipSync(body,{level:9}));const stat=fs.statSync(absolute);fs.utimesSync(absolute+'.gz',stat.atime,stat.mtime);
  }
  console.log(JSON.stringify({html:fs.statSync(path.join(output,'index.html')).size,initial:manifest.initial.map(p=>({file:p,bytes:fs.statSync(path.join(output,p.slice(2))).size,gzip:fs.statSync(path.join(output,p.slice(2))+'.gz').size})),lazy3d:{file:sceneUrl,bytes:fs.statSync(path.join(output,sceneUrl.slice(2))).size,gzip:fs.statSync(path.join(output,sceneUrl.slice(2))+'.gz').size}}));
}
console.log('Web release ready: '+output);
