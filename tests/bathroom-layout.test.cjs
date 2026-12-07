const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/home-renovation.json'),'utf8'));
const get=id=>doc.state.furniture.find(f=>f.id===id),near=(a,b,msg)=>assert.ok(Math.abs(a-b)<.01,(msg||'')+': '+a+' vs '+b);
const helpers=classic.slice(classic.indexOf('function diamondShowerGeometry('),classic.indexOf('function furnSVG('));
const geometry=vm.createContext({tr:(a,b)=>a});vm.runInContext(helpers,geometry);
const shape=f=>{geometry.item=f;return JSON.parse(vm.runInContext('JSON.stringify(diamondShowerGeometry(item))',geometry));};
const angle=(a,b,c)=>{const u=[a[0]-b[0],a[1]-b[1]],v=[c[0]-b[0],c[1]-b[1]];return Math.acos((u[0]*v[0]+u[1]*v[1])/(Math.hypot(...u)*Math.hypot(...v)))*180/Math.PI;};
function app(){const nodes=new Map(),ctx=vm.createContext({setTimeout,clearTimeout,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:{querySelector:k=>{if(!nodes.has(k))nodes.set(k,{});return nodes.get(k);}},matchMedia:()=>({matches:false}),window:{}});vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);return source=>vm.runInContext(source,ctx);}
function bounds(f){const r=f.rot*Math.PI/180,dx=Math.abs(Math.cos(r))*f.w/2+Math.abs(Math.sin(r))*f.d/2,dy=Math.abs(Math.sin(r))*f.w/2+Math.abs(Math.cos(r))*f.d/2;return[f.cx-dx,f.cy-dy,f.cx+dx,f.cy+dy];}
const overlap=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>.01&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>.01;
function contains(poly,[x,y]){for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[j],b=poly[i],cross=(x-a[0])*(b[1]-a[1])-(y-a[1])*(b[0]-a[0]);if(Math.abs(cross)<.01&&x>=Math.min(a[0],b[0])-.01&&x<=Math.max(a[0],b[0])+.01&&y>=Math.min(a[1],b[1])-.01&&y<=Math.max(a[1],b[1])+.01)return true;}let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}

test('bathroom columns retain confirmed depths and A window reflects the latest 50 mm right shift',()=>{
  assert.equal(doc.plan.bathroomLayoutSpec.revision,51);assert.equal(doc.state.planRevision,doc.plan.revision);
  for(const c of doc.plan.bathroomLayoutSpec.columns){const r=c.rect;near(r[2]-r[0],600);near(r[3]-r[1],c.room==='BATH_A'?600:1000);assert.deepEqual(doc.plan.walls[c.wallIndex],[...r,'e']);assert.equal(r[1],7224);assert.equal(c.room==='BATH_A'?r[2]:r[0],c.room==='BATH_A'?12303:6715);}
  const before=doc.plan.bathroomLayoutSpec.window.before,win=doc.plan.windows.find(w=>w.id===before.id);for(const k of ['a','b']){near(win[k][0]-before[k][0],50);near(win[k][1],before[k][1]);}near(doc.plan.walls[24][2],win.a[0]);near(doc.plan.walls[25][0],win.b[0]);near(win.b[0]-win.a[0],before.b[0]-before.a[0]);
});

test('sanitary fixtures occupy requested corners, window centers and east bathtub without overlaps',()=>{
  const aWindow=doc.plan.windows.find(w=>w.id==='W07_BATH_A_NORTH'),bWindow=doc.plan.windows.find(w=>w.id==='W06_BATH_B_NORTH');
  near(get('fmw39kqai84').cx,(aWindow.a[0]+aWindow.b[0])/2);near(get('fmw39kja583').cx,(bWindow.a[0]+bWindow.b[0])/2);
  near(bounds(get('fmw39qk2588'))[2],12303);near(bounds(get('fmw39qk2588'))[3],9494);
  near(bounds(get('fmw39kzdm85'))[0],6715);near(bounds(get('fmw39kzdm85'))[3],9494);
  assert.equal(get('fmw39t1cn89').type,'bathtub');near(bounds(get('fmw39t1cn89'))[2],9623);assert.ok(get('fmw39t1cn89').cx>get('fmw39kja583').cx);assert.ok(bounds(get('fmw39q2m887'))[2]<bounds(get('fmw39kja583'))[0]);
  for(const roomId of ['BATH_A','BATH_B']){const room=doc.plan.rooms.find(r=>r.id===roomId),fixtures=doc.state.furniture.filter(f=>f.roomId===roomId),columns=doc.plan.bathroomLayoutSpec.columns.filter(c=>c.room===roomId);for(const f of fixtures){const b=bounds(f),points=f.showerShape==='diamond'?shape(f).polygon.map(([x,y])=>[f.cx+x,f.cy+y]):[[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]]];for(const p of points)assert.ok(contains(room.poly,p),f.id+' stays inside '+roomId);for(const c of columns)assert.equal(overlap(b,c.rect),false,f.id+' clears column');}for(let i=0;i<fixtures.length;i++)for(let j=i+1;j<fixtures.length;j++)assert.equal(overlap(bounds(fixtures[i]),bounds(fixtures[j])),false,fixtures[i].id+' clears '+fixtures[j].id);}
});

test('diamond shower has exact 330/600/570 glass lengths, two 135-degree corners and a middle door in SVG',()=>{
  const f=get('fmw39q2m887'),g=shape(f),p=g.front;for(let i=0;i<3;i++)near(Math.hypot(p[i+1][0]-p[i][0],p[i+1][1]-p[i][1]),[330,600,570][i]);near(angle(...p.slice(0,3)),135);near(angle(...p.slice(1,4)),135);assert.equal(g.polygon.length,5);
  geometry.item=f;const svg=vm.runInContext("diamondShowerSVG(item,item.color)",geometry),labels=vm.runInContext('diamondShowerDimensionsSVG(item)',geometry);assert.equal((svg.match(/data-glass-panel=/g)||[]).length,3);assert.match(svg,/data-glass-panel="1" data-panel-role="door"/);assert.match(labels,/600 门/);assert.equal((labels.match(/135°/g)||[]).length,2);assert.doesNotMatch(svg,/<rect/);
});

test('3D diamond glass preserves measured lengths and angles after final footprint fitting',async()=>{
  const threePath=require.resolve('three',{paths:[path.join(__dirname,'geometry-runtime')]}),THREE=require(threePath),{RoundedBoxGeometry}=await import(pathToFileURL(path.resolve(path.dirname(threePath),'../examples/jsm/geometries/RoundedBoxGeometry.js'))),material=new THREE.MeshStandardMaterial({side:THREE.DoubleSide});
  const start=html.indexOf('function buildFurniture('),end=html.indexOf('\n}',html.indexOf('  return g;',start))+2,ctx=vm.createContext({THREE,RoundedBoxGeometry,M:v=>v/1000,wx:v=>v/1000,wz:v=>v/1000,mat:()=>material,rng:()=>()=>.5,glassMat:material,frameMat:material,COARSE:false});vm.runInContext(helpers,ctx);vm.runInContext(html.slice(html.indexOf('const asMat ='),end),ctx);ctx.item=get('fmw39q2m887');const g=vm.runInContext('buildFurniture(item)',ctx);g.updateMatrixWorld(true);
  const panes=[];g.traverse(o=>{if(Number.isInteger(o.userData.showerPanel))panes.push(o);});assert.equal(panes.length,3);panes.sort((a,b)=>a.userData.showerPanel-b.userData.showerPanel);const points=[];
  for(let i=0;i<3;i++){const pane=panes[i],width=pane.geometry.parameters.width,a=new THREE.Vector3(-width/2,0,0).applyMatrix4(pane.matrixWorld),b=new THREE.Vector3(width/2,0,0).applyMatrix4(pane.matrixWorld);near(a.distanceTo(b)*1000,[330,600,570][i]);assert.equal(pane.userData.door,i===1);if(!i)points.push([a.x,a.z]);else near(Math.hypot(a.x-points[i][0],a.z-points[i][1])*1000,0,'panel joins');points.push([b.x,b.z]);}
  near(angle(...points.slice(0,3)),135);near(angle(...points.slice(1,4)),135);const size=new THREE.Box3().setFromObject(g,true).getSize(new THREE.Vector3());near(size.x*1000,ctx.item.w);near(size.z*1000,ctx.item.d);g.traverse(o=>o.geometry?.dispose());
});

test('revision 45 saved layouts upgrade only requested fixtures and preserve later edits on reopen',()=>{
  const run=app();run("activatePlanData(RENOVATION_DOCUMENT.plan);state=copyData(RENOVATION_DOCUMENT.state);state.planRevision=45;state.furniture[0].cx=1234;state.measures=[{a:{x:1,y:2},b:{x:3,y:4}}];state.rooms.BED_B.name='保留房名';state.socialCircuits['living-main-1']=false;state=fixState(state);state.planRevision=45;state.furniture.find(f=>f.id==='fmw39kja583').cx=7049;const beforeOther=JSON.stringify(state.furniture.filter(f=>!activePlan.bathroomLayoutSpec.fixtures.some(t=>t.id===f.id)));state=fixState(state)");assert.equal(run('state.planRevision'),doc.plan.revision);near(run("state.furniture.find(f=>f.id==='fmw39kja583').cx"),8526);assert.equal(run("JSON.stringify(state.furniture.filter(f=>!activePlan.bathroomLayoutSpec.fixtures.some(t=>t.id===f.id)))===beforeOther"),true);assert.equal(run('state.furniture[0].cx'),1234);assert.equal(run('state.measures.length'),1);assert.equal(run('state.rooms.BED_B.name'),'保留房名');assert.equal(run("state.socialCircuits['living-main-1']"),false);
  run("state.furniture.find(f=>f.id==='fmw39kja583').cx+=50;const edited=JSON.stringify(state);state=fixState(state)");assert.equal(run('JSON.stringify(state)===edited'),true);
});

test('revision 46 corrects only two basins, with B back against west wall and A 800 mm wide',()=>{
  const a=get('fmw39qk2588'),b=get('fmw39kzdm85');assert.equal(a.w,800);assert.equal(a.d,470);assert.equal(a.rot,90);assert.equal(a.widthMeasured,true);near(bounds(a)[2],12303);near(bounds(a)[3],9494);assert.equal(b.rot,270);assert.equal(b.w,940);assert.equal(b.d,480);near(bounds(b)[0],6715);near(bounds(b)[3],9494);
  const r=b.rot*Math.PI/180;near(b.cx+Math.sin(r)*b.d/2,6715,'B basin back touches west wall');
  const run=app();run("activatePlanData(RENOVATION_DOCUMENT.plan);state=fixState(copyData(RENOVATION_DOCUMENT.state));state.planRevision=46;Object.assign(state.furniture.find(f=>f.id==='fmw39qk2588'),{w:1250,cy:8869});Object.assign(state.furniture.find(f=>f.id==='fmw39kzdm85'),{cx:7185,cy:9254,rot:0});state.furniture.find(f=>f.id==='fmw39kja583').cx+=25;state.furniture[0].cx=4321;const otherBefore=JSON.stringify(state.furniture.filter(f=>!['fmw39qk2588','fmw39kzdm85'].includes(f.id)));state=fixState(state)");assert.equal(run('state.planRevision'),doc.plan.revision);assert.equal(run("state.furniture.find(f=>f.id==='fmw39qk2588').w"),800);assert.equal(run("state.furniture.find(f=>f.id==='fmw39kzdm85').rot"),270);assert.equal(run("JSON.stringify(state.furniture.filter(f=>!['fmw39qk2588','fmw39kzdm85'].includes(f.id)))===otherBefore"),true);run("state.furniture.find(f=>f.id==='fmw39qk2588').w=850;const saved=JSON.stringify(state);state=fixState(state)");assert.equal(run('JSON.stringify(state)===saved'),true);
});

test('A window and toilet move 50 mm right together while reopening preserves other toilet properties',()=>{
  const win=doc.plan.windows.find(w=>w.id==='W07_BATH_A_NORTH'),toilet=get('fmw39kqai84');assert.deepEqual(win.a,[10865,7084]);assert.deepEqual(win.b,[11369,7084]);near(toilet.cx,11117);near(toilet.cx,(win.a[0]+win.b[0])/2);assert.deepEqual(doc.plan.bathroomLayoutSpec.window.lastOffset,[50,0]);
  const run=app();run("activatePlanData(RENOVATION_DOCUMENT.plan);state=fixState(copyData(RENOVATION_DOCUMENT.state));state.planRevision=47;Object.assign(state.furniture.find(f=>f.id==='fmw39kqai84'),{cx:11117,cy:7594});const otherWindowBefore=JSON.stringify(state.furniture.filter(f=>f.id!=='fmw39kqai84'));state=fixState(state)");assert.equal(run('state.planRevision'),doc.plan.revision);near(run("state.furniture.find(f=>f.id==='fmw39kqai84').cx"),11117);near(run("state.furniture.find(f=>f.id==='fmw39kqai84').cy"),7594);assert.equal(run("JSON.stringify(state.furniture.filter(f=>f.id!=='fmw39kqai84'))===otherWindowBefore"),true);run("state.furniture.find(f=>f.id==='fmw39kqai84').cx+=25;const afterWindowEdit=JSON.stringify(state);state=fixState(state)");assert.equal(run('JSON.stringify(state)===afterWindowEdit'),true);
});

test('revision 50 saves remove only the corridor cabinet and move the linked toilet once',()=>{
  const run=app();run("activatePlanData(RENOVATION_DOCUMENT.plan);state=copyData(RENOVATION_DOCUMENT.state);state.planRevision=50;state.furniture.push({id:'fmw3bccbc114',type:'shoecab',cx:10943,cy:11009,w:830,d:400,rot:270},{id:'custom-cabinet',type:'cabinet',cx:11200,cy:10900,w:600,d:400,rot:0});Object.assign(state.furniture.find(f=>f.id==='fmw39kqai84'),{cx:11092,cy:7600,color:'#123456'});state.furniture[0].cx=4321;const other=JSON.stringify(state.furniture.filter(f=>!['fmw3bccbc114','fmw39kqai84'].includes(f.id)));state=fixState(state)");
  assert.equal(run('state.planRevision'),51);assert.equal(run("state.furniture.some(f=>f.id==='fmw3bccbc114')"),false);near(run("state.furniture.find(f=>f.id==='fmw39kqai84').cx"),11142);near(run("state.furniture.find(f=>f.id==='fmw39kqai84').cy"),7600);assert.equal(run("state.furniture.find(f=>f.id==='fmw39kqai84').color"),'#123456');assert.equal(run("JSON.stringify(state.furniture.filter(f=>!['fmw3bccbc114','fmw39kqai84'].includes(f.id)))===other"),true);run('const after=JSON.stringify(state);state=fixState(state)');assert.equal(run('JSON.stringify(state)===after'),true);
  assert.equal(doc.state.furniture.some(f=>f.id==='fmw3bccbc114'),false);assert.equal(doc.plan.furniture.some(f=>f.id==='fmw3bccbc114'),false);
});
