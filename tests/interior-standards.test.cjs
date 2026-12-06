const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
const beforeExterior={"0":252,"1":294,"2":294,"3":273,"6":252,"8":273,"9":273,"10":126,"11":168,"12":252,"13":252,"17":273,"23":273,"24":273,"25":210,"26":273,"27":273,"28":210,"29":210,"30":252,"31":252,"32":252,"46":305,"54":294,"55":273,"56":378,"57":441},beforeOutsideDoors=[{"name":"过道C外门","rect":[14595,1113,15393,1365],"h":[14595,1239],"c":[1,0],"o":[0,1],"len":798},{"name":"入户外门左扇","rect":[18726.65252,5494.06696,19419.84748,5887.93304,"e",[[18726.65252,5761.93304],[19367.15252,5887.93304],[19419.84748,5620.06696],[18779.34748,5494.06696]]],"h":[18753,5628],"c":[0.981194456491118,0.19302186029333468],"o":[-0.19302186029333468,0.981194456491118],"len":652.7758,"entry":true},{"name":"入户外门右扇","rect":[19367.15252,5620.06696,20060.34748,6013.93304,"e",[[20060.34748,5746.06696],[19419.84748,5620.06696],[19367.15252,5887.93304],[20007.65252,6013.93304]]],"h":[20034,5880],"c":[-0.981194456491118,-0.19302186029333468],"o":[-0.19302186029333468,0.981194456491118],"len":652.7758,"entry":true}];
function app(saved){const data=new Map([['huxing-active-plan-v1',doc.plan.id]]);if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expression=>JSON.parse(vm.runInContext('JSON.stringify('+expression+')',ctx));}
function polygon(w){return w[5]||[[w[0],w[1]],[w[2],w[1]],[w[2],w[3]],[w[0],w[3]]];}
function clippedArea(poly,rect){let points=poly;for(const [axis,bound,sign] of [[0,rect[0],1],[0,rect[2],-1],[1,rect[1],1],[1,rect[3],-1]]){const out=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],ia=(a[axis]-bound)*sign>=0,ib=(b[axis]-bound)*sign>=0;if(ia)out.push(a);if(ia!==ib){const t=(bound-a[axis])/(b[axis]-a[axis]);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}}points=out;}return Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2);}
function inside(p,poly){let result=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[j],b=poly[i];if(Math.abs((p[0]-a[0])*(b[1]-a[1])-(p[1]-a[1])*(b[0]-a[0]))<.01 && p[0]>=Math.min(a[0],b[0]) && p[0]<=Math.max(a[0],b[0]) && p[1]>=Math.min(a[1],b[1]) && p[1]<=Math.max(a[1],b[1]))return true;if((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])result=!result;}return result;}
test('all interior partition bodies are 200 mm, including measured body sections of junction walls',()=>{
  const p=doc.plan;for(let i=0;i<p.walls.length;i++){const w=p.walls[i];if(w[4]!=='n'||[22,41].includes(i))continue;assert.ok(Math.abs(w[2]-w[0]-200)<.001 || Math.abs(w[3]-w[1]-200)<.001,'wall '+i);}
  for(const [index,y] of [[22,8000],[41,11000]]){const points=polygon(p.walls[index]),hits=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];if((a[1]>y)!==(b[1]>y))hits.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));}assert.equal(Math.max(...hits)-Math.min(...hits),200);}
});
test('all ten indoor single doors have actual 900 mm openings clear of every active wall',()=>{
  const p=doc.plan,doors=p.doors.filter(d=>!d.name.includes('外门'));assert.equal(doors.length,10);
  for(const d of doors){assert.equal(d.len,900,d.name);const axis=Math.abs(d.c[0])>.5?0:1;assert.equal(d.rect[axis+2]-d.rect[axis],900,d.name);for(let i=0;i<p.walls.length;i++){if(doc.state.demolished.includes('w'+i))continue;assert.ok(clippedArea(polygon(p.walls[i]),d.rect)<.01,d.name+' overlaps wall '+i);}}
});
test('bedroom C connector has a full 900 mm clear section, with its door filling the width and no jamb projections',()=>{
  const p=doc.plan,d=p.doors.find(d=>d.name==='卧室C门'),r=p.corridorBSpec.bedroomCConnection.rect,floor=p.rooms.find(r=>r.id==='PASS_B').poly;
  assert.equal(r[3]-r[1],900);assert.equal(d.rect[1],r[1]);assert.equal(d.rect[3],r[3]);
  for(const t of [0,.1,.5,.9,1])for(const x of [d.rect[2],(d.rect[2]+r[2])/2,r[2]])assert.ok(inside([x,r[1]+t*900],floor),'connector floor has a notch');
  for(let i=0;i<p.walls.length;i++){if(doc.state.demolished.includes('w'+i))continue;assert.ok(clippedArea(polygon(p.walls[i]),r)<.01,'wall projects into connector '+i);}
  assert.equal(p.walls[44][0]-p.walls[41][2],1560);assert.equal(p.walls[43][1]-p.walls[39][3],2000);
});
test('room floors avoid the normalized partition bodies and the preserved pillar',()=>{
  const p=doc.plan;for(let i=0;i<p.walls.length;i++){const w=p.walls[i];if(!['n','u'].includes(w[4]) || doc.state.demolished.includes('w'+i))continue;
    let rects=[w];if(i===22){const q=w[5];rects=[[w[0],w[1],q[1][0],q[6][1]],[q[5][0],q[2][1],w[2],w[3]]];}if(i===41){const q=w[5];rects=[[q[3][0],q[0][1],q[1][0],q[2][1]],[q[0][0],q[0][1],q[3][0],q[4][1]]];}
    for(const room of p.rooms)for(const rect of rects)assert.ok(clippedArea(room.poly,rect)<.05,room.id+' overlaps wall '+i);
  }
});
test('exterior-wall thicknesses, outside doors and the measured pillar projection are excluded from the common standards',()=>{
  const p=doc.plan;for(const [index,thickness] of Object.entries(beforeExterior)){const w=p.walls[index];assert.ok(Math.abs(Math.min(w[2]-w[0],w[3]-w[1])-thickness)<.001,'exterior '+index);}
  assert.deepEqual(p.doors.filter(d=>d.name.includes('外门')),beforeOutsideDoors);assert.equal(p.walls[49][0]-p.walls[50][0],630);assert.equal(p.walls[52][3]-p.walls[50][1],1500);
});
test('revision 16 migration updates default attached furniture once and preserves custom edits, lighting and demolition choices',()=>{
  const old=structuredClone(doc.state);old.planRevision=16;old.bedroomBMainOn=false;old.demolished.push('w47');
  for(const move of doc.plan.interiorStandards.furnitureMoves)Object.assign(old.furniture.find(f=>f.id===move.id),move.before);
  const sofa=old.furniture.find(f=>f.type==='sofa');sofa.cx+=123;
  const saved=app(old)('state');assert.equal(saved.planRevision,18);assert.equal(saved.bedroomBMainOn,false);assert.deepEqual(saved.demolished,old.demolished);assert.equal(saved.furniture.find(f=>f.id===sofa.id).cx,sofa.cx);
  for(const move of doc.plan.interiorStandards.furnitureMoves)for(const [key,value] of Object.entries(move.after))assert.equal(saved.furniture.find(f=>f.id===move.id)[key],value);
  assert.deepEqual(app(saved)('state'),saved);assert.equal(app(saved)('validPlan(activePlan)'),true);
  old.furniture.find(f=>f.id==='source-furniture-03').cx-=50;assert.equal(app(old)("state.furniture.find(f=>f.id==='source-furniture-03').cx"),old.furniture.find(f=>f.id==='source-furniture-03').cx);
});
test('corridor B is located from its 2000 mm clear depth and the bedroom C opening is flush with both side-wall faces',()=>{
  const p=doc.plan,d=p.doors.find(d=>d.name==='卧室C门'),spec=p.corridorBSpec;
  assert.equal(spec.bottom-spec.top,2000);assert.equal(d.rect[1],p.walls[39][3]);assert.equal(d.rect[3],p.walls[40][1]);
  assert.equal(p.walls[38][3],d.rect[1]);assert.equal(p.walls[41][1],d.rect[3]);assert.equal(d.rect[3]-d.rect[1],900);
  assert.equal(spec.corridorWallLength,undefined);assert.equal(spec.primaryDepth,2000);
});
test('both bedroom C and dining connections are fully 900 mm clear, with aligned door ends and no floor or wall notches',()=>{
  const p=doc.plan,cDoor=p.doors.find(d=>d.name==='卧室C门'),diningDoor=p.doors.find(d=>d.name==='过道B—餐厅门');assert.equal(cDoor.rect[1],diningDoor.rect[1]);assert.equal(cDoor.rect[3],diningDoor.rect[3]);for(const [name,key,roomIds] of [['卧室C门','bedroomCConnection',['PASS_B','BED_C']],['过道B—餐厅门','diningConnection',['PASS_B','DINING']]]){
    const d=p.doors.find(d=>d.name===name),r=p.corridorBSpec[key].rect;
    assert.equal(r[1],d.rect[1]);assert.equal(r[3],d.rect[3]);assert.equal(r[3]-r[1],900);
    for(const tx of [.1,.5,.9])for(const ty of [.05,.25,.5,.75,.95]){const pt=[r[0]+tx*(r[2]-r[0]),r[1]+ty*900];assert.ok(roomIds.some(id=>inside(pt,p.rooms.find(room=>room.id===id).poly)),name+' has a floor notch');}
    for(let i=0;i<p.walls.length;i++){if(doc.state.demolished.includes('w'+i))continue;assert.ok(clippedArea(polygon(p.walls[i]),r)<.01,name+' has a projecting wall '+i);}
  }
});
test('retired corridor length and wall-thickness labels do not return in the drawing or active notes',()=>{
  const p=doc.plan,removed=new Set(['pass-b-corridor-wall-length','pass-b-shared-wall-thickness','bed-a-door-thickness']);
  assert.equal(p.annotations.some(a=>removed.has(a.id)),false);assert.equal(p.annotations.some(a=>/墙厚/.test(a.label)),false);assert.equal(p.notes.some(n=>/1270/.test(n.zh+' '+n.en)),false);
  assert.equal(p.dimensionPolicy.wallThicknessLabels,false);assert.equal(p.layoutAlignmentPolicy.priority[0],'clear-opening-width');assert.ok(p.layoutAlignmentPolicy.priority.includes('wall-back-residual'));
  const a=app()("measuredDimensionAnnotations(activePlan,state.furniture)");assert.equal(a.some(a=>removed.has(a.id)),false);
});
