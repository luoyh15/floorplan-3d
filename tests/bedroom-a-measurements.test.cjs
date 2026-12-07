const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
function app(saved){const data=new Map([['huxing-active-plan-v1',doc.plan.id]]);if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expression=>JSON.parse(vm.runInContext('JSON.stringify('+expression+')',ctx));}
function bounds(f){const a=f.rot*Math.PI/180,x=(Math.abs(Math.cos(a))*f.w+Math.abs(Math.sin(a))*f.d)/2,y=(Math.abs(Math.sin(a))*f.w+Math.abs(Math.cos(a))*f.d)/2;return [f.cx-x,f.cy-y,f.cx+x,f.cy+y];}
function overlap(a,b){return Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));}
function clippedArea(poly,rect){let points=poly;for(const [axis,bound,sign] of [[0,rect[0],1],[0,rect[2],-1],[1,rect[1],1],[1,rect[3],-1]]){const out=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],insideA=(a[axis]-bound)*sign>=0,insideB=(b[axis]-bound)*sign>=0;if(insideA)out.push(a);if(insideA!==insideB){const t=(bound-a[axis])/(b[axis]-a[axis]);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}}points=out;}return Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2);}
test('bedroom A door wall, entry nook and solid pillar match all supplied straight measurements',()=>{
  const p=doc.plan,door=p.doors.find(d=>d.name==='卧室A门'),wardrobe=doc.state.furniture.find(f=>f.id==='fmw3b6z61111'),pillarTop=p.walls[50][1],pillarBottom=p.walls[52][3];
  assert.equal(door.rect[2]-door.rect[0],200);assert.equal(door.len,900);
  assert.equal(p.walls[48][0]-door.rect[2],1200);assert.equal(p.walls[48][3]-p.bedroomASpec.entryTop,600);
  assert.equal(pillarTop-bounds(wardrobe)[3],1900);assert.equal(pillarBottom-pillarTop,1500);assert.equal(p.walls[49][0]-p.walls[50][0],630);
  assert.equal(p.walls[50][3],p.walls[51][1]);assert.equal(p.walls[51][3],p.walls[52][1]);
  for(const i of [50,51,52])assert.equal(p.walls[i][4],'u');
  const run=app();assert.equal(run('validPlan(activePlan)'),true);assert.equal(run('state.planRevision'),doc.plan.revision);
});
test('actual window-wall inner faces meet the 3600, 1200 and 1250 mm clearances and adjoining glazing has no gaps',()=>{
  const p=doc.plan,door=p.doors.find(d=>d.name==='卧室A门'),run=app();
  const polys=run("activePlan.windows.filter(w=>w.id.startsWith('W13_SOUTH_CURVED_')).map(w=>segmentPoly(w.a,w.b,w.t))");
  const innerAt=x=>Math.min(...polys.flatMap(poly=>{const [a,b]=[poly[3],poly[2]];return x>=Math.min(a[0],b[0])-.001 && x<=Math.max(a[0],b[0])+.001?[a[1]+(x-a[0])*(b[1]-a[1])/(b[0]-a[0])]:[];}));
  for(const [x,from,gap] of [[door.rect[2],door.rect[3],3600],[p.walls[50][0],p.walls[52][3],1200],[p.walls[49][0],p.walls[52][3],1250]])assert.ok(Math.abs(innerAt(x)-from-gap)<.001,`${x}: ${innerAt(x)-from}`);
  const windows=p.windows.filter(w=>w.id.startsWith('W13_SOUTH_CURVED_'));
  for(let i=1;i<windows.length;i++)assert.deepEqual(windows[i-1].b,windows[i].a);
  assert.equal(p.bedroomASpec.unmeasuredBalconyConnection,'smooth-estimate');
});
test('corrected pillar does not occupy bedroom/living floors and provisional bed and desk clear both pillar and inner glazing',()=>{
  const p=doc.plan,run=app();
  for(const i of [50,51,52])for(const id of ['BED_A','LIVING','BAL_A'])assert.ok(clippedArea(p.rooms.find(r=>r.id===id).poly,p.walls[i])<.01,id+' overlaps pillar '+i);
  for(const id of ['source-furniture-03','fmw3b99fe112']){const f=doc.state.furniture.find(f=>f.id===id),b=bounds(f);for(const i of [49,50,51,52,53])assert.ok(overlap(b,p.walls[i])<.01,id+' overlaps wall '+i);
    for(const x of [b[0],b[2]]){const edge=run(`bedroomACurveInnerY(activePlan,${x})`);assert.ok(b[3]<edge,id+' crosses glazing');}
  }
});
test('new dimensions follow edited wardrobe and actual glazing rather than retaining saved measurement labels',()=>{
  const run=app();run("state.furniture.find(f=>f.id==='fmw3b6z61111').cy+=50");
  assert.equal(run("measuredDimensionAnnotations(activePlan,state.furniture).find(a=>a.id==='bed-a-wardrobe-pillar').label"),'柜到柱 1850');
  run("(activePlan.windows.filter(w=>w.id.startsWith('W13_SOUTH_CURVED_')).forEach(w=>{w.a[1]+=20;w.b[1]+=20;}),true)");
  assert.equal(run("measuredDimensionAnnotations(activePlan,state.furniture).find(a=>a.id==='bed-a-short-wall').label"),'门侧短墙 3620');
});
test('revision 12 saves apply the later measured bedroom A bed placement while retaining heights and light controls',()=>{
  const old=structuredClone(doc.state);old.planRevision=12;old.bedroomBMainOn=false;
  for(const move of doc.plan.bedroomASpec.furnitureMoves)Object.assign(old.furniture.find(f=>f.id===move.id),move.before,{scanHeight:777});
  const saved=app(old)('state');assert.equal(saved.planRevision,doc.plan.revision);assert.equal(saved.bedroomBMainOn,false);assert.equal(saved.furniture.length,old.furniture.length);
  for(const move of doc.plan.bedroomASpec.furnitureMoves){const f=saved.furniture.find(f=>f.id===move.id);for(const k of ['cx','cy','rot'])assert.equal(f[k],doc.state.furniture.find(g=>g.id===move.id)[k]);assert.equal(f.scanHeight,777);}
  assert.deepEqual(app(saved)('state'),saved);
  old.furniture.find(f=>f.id==='source-furniture-03').cy+=50;
  assert.equal(app(old)("state.furniture.find(f=>f.id==='source-furniture-03').cy"),doc.state.furniture.find(f=>f.id==='source-furniture-03').cy);
});
test('wardrobe is 2000 mm long, approximately flush with the 200 mm entry partition, and its rear wall is solid but removable',()=>{
  const {plan:p,state:s}=doc,cab=s.furniture.find(f=>f.id==='fmw3b6z61111');
  assert.equal(cab.w,2000);assert.equal(cab.d,600);assert.equal(bounds(cab)[1],p.walls[47][3]);assert.equal(bounds(cab)[3],p.walls[48][3]);assert.equal(p.walls[48][2]-p.walls[48][0],200);
  assert.equal(p.walls[50][1]-bounds(cab)[3],1900);assert.equal(p.walls[47][4],'n');assert.equal(s.demolished.includes('w47'),false);
  assert.equal(p.bedroomASpec.wardrobeEntryOffsetMeasured,false);
});
test('revision 13 saves restore only the wardrobe rear wall and retain later demolition edits after migration',()=>{
  const old=structuredClone(doc.state);old.planRevision=13;old.demolished.push('w47');
  Object.assign(old.furniture.find(f=>f.id==='fmw3b6z61111'),{w:2090,cx:14873,cy:10859});
  Object.assign(old.furniture.find(f=>f.id==='source-furniture-03'),{cx:14898,cy:12169});
  Object.assign(old.furniture.find(f=>f.id==='fmw3b99fe112'),{cx:15268,cy:15236.000107566788,rot:180});
  const saved=app(old)('state');assert.deepEqual(saved.demolished,doc.state.demolished);assert.equal(saved.planRevision,doc.plan.revision);
  for(const id of ['fmw3b6z61111','source-furniture-03','fmw3b99fe112'])assert.deepEqual(saved.furniture.find(f=>f.id===id),doc.state.furniture.find(f=>f.id===id));
  assert.deepEqual(app(saved)('state'),saved);saved.demolished.push('w47');assert.deepEqual(app(saved)('state'),saved);
});
test('pillar-left clear width follows the 2770 mm field measurement without inventing skirting deductions',()=>{
  const p=doc.plan,left=p.doors.find(d=>d.name==='卧室A门').rect[2];
  assert.equal(p.walls[50][0]-left,2770);assert.equal(p.walls[49][0]-p.walls[50][0],630);
  const a=p.annotations.find(a=>a.id==='bed-a-pillar-left-clearance');assert.equal(a.b[0]-a.a[0],2770);assert.match(a.label,/约 2770$/);
  assert.equal(p.bedroomASpec.measurementUncertainty.skirtingThicknessMeasured,false);assert.equal(p.bedroomASpec.measurementUncertainty.correctionApplied,false);
});
test('revision 14 updates the default furniture with the narrowed room while preserving user demolition changes and customized positions',()=>{
  const old=structuredClone(doc.state);old.planRevision=14;old.demolished.push('w47');
  Object.assign(old.furniture.find(f=>f.id==='fmw3b6z61111'),{cx:14918,cy:10993,rot:0});
  Object.assign(old.furniture.find(f=>f.id==='source-furniture-03'),{cx:14898,cy:12303,rot:90});
  const saved=app(old)('state');assert.equal(saved.planRevision,doc.plan.revision);assert.deepEqual(saved.demolished,old.demolished);
  for(const id of ['fmw3b6z61111','source-furniture-03'])assert.deepEqual(saved.furniture.find(f=>f.id===id),doc.state.furniture.find(f=>f.id===id));
  assert.deepEqual(app(saved)('state'),saved);
  old.furniture.find(f=>f.id==='source-furniture-03').cx-=50;assert.equal(app(old)("state.furniture.find(f=>f.id==='source-furniture-03').cx"),doc.state.furniture.find(f=>f.id==='source-furniture-03').cx);
});
test('revision 15 wardrobe gains measured 600 mm depth with front aligned and back against the wall while preserving other edits',()=>{
  const old=structuredClone(doc.state);old.planRevision=15;old.bedroomBMainOn=false;old.demolished.push('w47');
  Object.assign(old.furniture.find(f=>f.id==='fmw3b6z61111'),{d:550,cy:10993,scanHeight:2350});old.furniture[0].cx+=88;
  const saved=app(old)('state'),cab=saved.furniture.find(f=>f.id==='fmw3b6z61111');
  assert.equal(cab.w,2000);assert.equal(cab.d,600);assert.equal(cab.scanHeight,2350);assert.equal(cab.cy+cab.d/2,doc.plan.walls[48][3]);assert.equal(cab.cy-cab.d/2,doc.plan.walls[47][3]);
  assert.equal(saved.furniture[0].cx,old.furniture[0].cx);assert.equal(saved.bedroomBMainOn,false);assert.deepEqual(saved.demolished,old.demolished);assert.equal(saved.planRevision,doc.plan.revision);
  assert.deepEqual(app(saved)('state'),saved);cab.d=580;assert.deepEqual(app(saved)('state'),saved);
});
