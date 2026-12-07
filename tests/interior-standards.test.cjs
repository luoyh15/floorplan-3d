const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
const beforeExterior={"0":252,"1":294,"2":294,"3":273,"6":252,"8":273,"9":273,"10":126,"11":168,"12":252,"13":252,"17":273,"23":273,"24":273,"25":210,"26":273,"27":273,"28":250,"29":250,"30":252,"31":252,"32":252,"46":305,"54":294,"55":273,"56":378,"57":441},beforeOutsideDoors=[{"name":"过道C外门","rect":[14595,1113,15393,1365],"h":[14595,1239],"c":[1,0],"o":[0,1],"len":798},{"name":"入户外门左扇","rect":[18808.069374533483,5943.175623260723,19447.48620554575,6319.97586439635,"e",[[18808.069374533483,6211.693026948707],[19398.217514507072,6319.97586439635],[19447.48620554575,6051.458460708366],[18857.33806557216,5943.175623260723]]],"h":[18832.70372005282,6077.434325104715],"c":[0.9835802332893158,0.1804713957460713],"o":[-0.1804713957460713,0.9835802332893158],"len":600,"entry":true},{"name":"入户外门右扇","rect":[19398.217514507072,6051.458460708365,20037.63434551934,6428.258701843992,"e",[[19988.36565448066,6428.258701843992],[19398.217514507072,6319.975864396349],[19447.48620554575,6051.458460708365],[20037.63434551934,6159.741298156008]]],"h":[20013,6294],"c":[-0.9835802332893158,-0.1804713957460713],"o":[-0.1804713957460713,0.9835802332893158],"len":600,"entry":true}];
function app(saved){const data=new Map([['huxing-active-plan-v1',doc.plan.id]]);if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expression=>JSON.parse(vm.runInContext('JSON.stringify('+expression+')',ctx));}
function polygon(w){return w[5]||[[w[0],w[1]],[w[2],w[1]],[w[2],w[3]],[w[0],w[3]]];}
function clippedArea(poly,rect){let points=poly;for(const [axis,bound,sign] of [[0,rect[0],1],[0,rect[2],-1],[1,rect[1],1],[1,rect[3],-1]]){const out=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],ia=(a[axis]-bound)*sign>=0,ib=(b[axis]-bound)*sign>=0;if(ia)out.push(a);if(ia!==ib){const t=(bound-a[axis])/(b[axis]-a[axis]);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}}points=out;}return Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2);}
function inside(p,poly){let result=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[j],b=poly[i];if(Math.abs((p[0]-a[0])*(b[1]-a[1])-(p[1]-a[1])*(b[0]-a[0]))<.01 && p[0]>=Math.min(a[0],b[0]) && p[0]<=Math.max(a[0],b[0]) && p[1]>=Math.min(a[1],b[1]) && p[1]<=Math.max(a[1],b[1]))return true;if((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])result=!result;}return result;}
test('all interior partition bodies are 200 mm, including measured body sections of junction walls',()=>{
  const p=doc.plan;for(let i=0;i<p.walls.length;i++){const w=p.walls[i];if(w[4]!=='n'||[22,41].includes(i))continue;if(p.interiorStandards.wallThicknessOverrides?.['w'+i]){assert.equal(w[2]-w[0],p.interiorStandards.wallThicknessOverrides['w'+i]);continue;}assert.ok(Math.abs(w[2]-w[0]-200)<.001 || Math.abs(w[3]-w[1]-200)<.001,'wall '+i);}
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
    let rects=[w];if(i===22 && w[5]){const q=w[5];rects=[[w[0],w[1],q[1][0],q[6][1]],[q[5][0],q[2][1],w[2],w[3]]];}if(i===41 && w[5]){const q=w[5];rects=[[q[3][0],q[0][1],q[1][0],q[2][1]],[q[0][0],q[0][1],q[3][0],q[4][1]]];}
    for(const room of p.rooms)for(const rect of rects)assert.ok(clippedArea(room.poly,rect)<.05,room.id+' overlaps wall '+i);
  }
});
test('exterior-wall thicknesses, outside doors and the measured pillar projection are excluded from the common standards',()=>{
  const p=doc.plan;for(const [index,thickness] of Object.entries(beforeExterior)){if(['23','24','25','56','57'].includes(index))continue;const w=p.walls[index];assert.ok(Math.abs(Math.min(w[2]-w[0],w[3]-w[1])-thickness)<.001,'exterior '+index);}
  assert.deepEqual(p.doors.filter(d=>beforeOutsideDoors.some(old=>old.name===d.name)),beforeOutsideDoors.map(d=>{if(!d.entry)return d;const q=structuredClone(d);q.h[0]-=10;q.rect[0]-=10;q.rect[2]-=10;q.rect[5]=q.rect[5].map(([x,y])=>[x-10,y]);return q;}));assert.equal(p.walls[49][0]-p.walls[50][0],630);assert.equal(p.walls[52][3]-p.walls[50][1],1500);
});
test('revision 16 migration updates default attached furniture once and preserves custom edits, lighting and demolition choices',()=>{
  const old=structuredClone(doc.state);old.planRevision=16;old.bedroomBMainOn=false;old.demolished.push('w47');
  for(const move of doc.plan.interiorStandards.furnitureMoves){const f=old.furniture.find(f=>f.id===move.id);if(f)Object.assign(f,move.before);}
  const sofa=old.furniture.find(f=>f.id==='fmw3bjgix116');sofa.cx+=123;
  const saved=app(old)('state');assert.equal(saved.planRevision,doc.plan.revision);assert.equal(saved.bedroomBMainOn,false);assert.deepEqual(saved.demolished,old.demolished);assert.equal(saved.furniture.find(f=>f.id===sofa.id).cx,sofa.cx);
  for(const move of doc.plan.interiorStandards.furnitureMoves.filter(m=>doc.state.furniture.some(f=>f.id===m.id)))for(const key of Object.keys(move.after))assert.equal(saved.furniture.find(f=>f.id===move.id)[key],doc.state.furniture.find(f=>f.id===move.id)[key]);
  assert.deepEqual(app(saved)('state'),saved);assert.equal(app(saved)('validPlan(activePlan)'),true);
  old.furniture.find(f=>f.id==='source-furniture-03').cx-=50;assert.equal(app(old)("state.furniture.find(f=>f.id==='source-furniture-03').cx"),doc.state.furniture.find(f=>f.id==='source-furniture-03').cx);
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

const bedroomBFixedReference={"room":{"id":"BED_B","name":"卧室B","poly":[[7043,10794],[10543,10794],[10543,11894],[10743,11894],[10743,11794],[11643,11794],[11643,11894],[12243,11894],[12243,14044],[11643,14044],[7643,14044],[7043,14044]],"mat":"wood","at":[9429,13419]},"spec":{"width":3500,"depth":3250,"left":7043,"top":10794,"right":10543,"bottom":14044,"wardrobeFrontX":11643,"wardrobeClearance":1100,"bedLength":2100,"bedFootClearance":1150,"windowWallInsideY":14044,"bedDoorWallClearance":750,"radiatorThickness":150,"bedRadiatorClearance":600,"radiatorLength":1100,"radiatorHeight":1020,"radiatorLengthHeightMeasured":true,"windowLeftClearance":600,"windowRightAlignedToWardrobe":true,"windowWidth":4000,"windowWidthMeasured":false,"bedWidth":1800,"bedLeftClearance":950,"windowSillHeight":880,"cornerCabinetWidth":1100,"cornerCabinetDepth":550,"cornerCabinetHeight":930,"cornerCabinetLongEdgeWall":"west-inner-wall","wardrobeDepthMeasured":true,"wardrobeDepth":600,"wardrobeBuiltIn":true},"walls":{"29":[6191,11224,7043,11474,"e"],"30":[6791,10626,7043,14296,"e"],"31":[6791,14044,7643,14296,"e"],"32":[11643,14044,12390,14296,"e"],"40":[6917,10594,10743,10794,"n"],"41":[10437,10594,10743,11894,"n",[[10437,10594],[10743,10594],[10743,11894],[10543,11894],[10543,10794],[10437,10794]]],"42":[10543,11694,10743,11894,"n"],"43":[11643,11694,12503,11894,"n"]},"furniture":[{"id":"source-furniture-02","type":"bed","name":"卧室B双人床","cx":8893,"cy":11844,"w":1800,"d":2100,"rot":0,"color":"#d5c6b6"},{"id":"source-furniture-06","type":"nightstand","name":"床头柜","cx":7718,"cy":10994,"w":550,"d":400,"rot":0,"color":"#e8dccb","bareTop":true},{"id":"source-furniture-07","type":"nightstand","name":"床头柜","cx":10068,"cy":10994,"w":550,"d":400,"rot":0,"color":"#e8dccb","bareTop":true},{"id":"fmw3b6q15110","type":"wardrobe","name":"衣柜","cx":11943,"cy":12907,"w":2000,"d":600,"rot":90,"color":"#fff2d5","builtIn":true},{"id":"bed-b-radiator","type":"radiator","name":"卧室B暖气片","cx":10468,"cy":11344,"w":1100,"d":150,"rot":90,"color":"#f2f2ed","scanHeight":1020,"scanElevation":150},{"id":"bed-b-left-switch","type":"bedSwitch2","name":"左床头双开开关","cx":7850,"cy":10800,"w":86,"d":12,"rot":0,"color":"#f5f3eb","scanHeight":86,"scanElevation":764,"electricalPoint":true,"heightReference":"top","requestedMountHeight":850,"requestedCenterHeight":807,"switchStates":[true,false]},{"id":"bed-b-left-socket-1","type":"bedSocket","name":"左床头五孔插座1","cx":7764,"cy":10800,"w":86,"d":12,"rot":0,"color":"#f5f3eb","scanHeight":86,"scanElevation":764,"electricalPoint":true,"heightReference":"top","requestedMountHeight":850,"requestedCenterHeight":807,"supply":"always-on","socketKind":"five-hole","holeCount":5},{"id":"bed-b-left-socket-2","type":"bedSocket","name":"左床头五孔插座2","cx":7678,"cy":10800,"w":86,"d":12,"rot":0,"color":"#f5f3eb","scanHeight":86,"scanElevation":764,"electricalPoint":true,"heightReference":"top","requestedMountHeight":850,"requestedCenterHeight":807,"supply":"always-on","socketKind":"five-hole","holeCount":5},{"id":"bed-b-left-reading","type":"bedReading","name":"左床头阅读灯","cx":7718,"cy":10884,"w":120,"d":180,"rot":0,"color":"#f5f3eb","scanHeight":230,"scanElevation":1370,"electricalPoint":true,"heightReference":"top","requestedMountHeight":1600,"requestedCenterHeight":1485,"powered":false},{"id":"bed-b-right-switch","type":"bedSwitch2","name":"右床头双开开关","cx":9936,"cy":10800,"w":86,"d":12,"rot":0,"color":"#f5f3eb","scanHeight":86,"scanElevation":764,"electricalPoint":true,"heightReference":"top","requestedMountHeight":850,"requestedCenterHeight":807,"switchStates":[true,false]},{"id":"bed-b-right-socket-1","type":"bedSocket","name":"右床头五孔插座1","cx":10022,"cy":10800,"w":86,"d":12,"rot":0,"color":"#f5f3eb","scanHeight":86,"scanElevation":764,"electricalPoint":true,"heightReference":"top","requestedMountHeight":850,"requestedCenterHeight":807,"supply":"always-on","socketKind":"five-hole","holeCount":5},{"id":"bed-b-right-socket-2","type":"bedSocket","name":"右床头五孔插座2","cx":10108,"cy":10800,"w":86,"d":12,"rot":0,"color":"#f5f3eb","scanHeight":86,"scanElevation":764,"electricalPoint":true,"heightReference":"top","requestedMountHeight":850,"requestedCenterHeight":807,"supply":"always-on","socketKind":"five-hole","holeCount":5},{"id":"bed-b-right-reading","type":"bedReading","name":"右床头阅读灯","cx":10068,"cy":10884,"w":120,"d":180,"rot":0,"color":"#f5f3eb","scanHeight":230,"scanElevation":1370,"electricalPoint":true,"heightReference":"top","requestedMountHeight":1600,"requestedCenterHeight":1485,"powered":false},{"id":"bed-b-entry-switch","type":"bedSwitch1","name":"门外右手墙主灯开关","cx":10749,"cy":11600,"w":86,"d":12,"rot":270,"color":"#f5f3eb","scanHeight":86,"scanElevation":1214,"electricalPoint":true,"heightReference":"top","requestedMountHeight":1300,"requestedCenterHeight":1257,"heightProvisional":false,"switchStates":[true]},{"id":"bed-b-window-chest","type":"cabinet","name":"窗边斗柜","cx":7318,"cy":13494,"w":1100,"d":550,"rot":270,"color":"#dfc9ab","scanHeight":930,"scanElevation":0,"drawerOnly":true,"bareTop":true},{"id":"bed-b-corner-socket-1","type":"bedSocket","name":"窗角五孔插座1","cx":7049,"cy":14001,"w":86,"d":12,"rot":270,"color":"#f5f3eb","scanHeight":86,"scanElevation":284,"electricalPoint":true,"heightReference":"top","requestedMountHeight":370,"requestedCenterHeight":327,"supply":"always-on","socketKind":"five-hole","holeCount":5},{"id":"bed-b-corner-socket-2","type":"bedSocket","name":"窗角五孔插座2","cx":7049,"cy":13915,"w":86,"d":12,"rot":270,"color":"#f5f3eb","scanHeight":86,"scanElevation":284,"electricalPoint":true,"heightReference":"top","requestedMountHeight":370,"requestedCenterHeight":327,"supply":"always-on","socketKind":"five-hole","holeCount":5},{"id":"bed-b-corner-socket-3","type":"bedSocket","name":"窗角五孔插座3","cx":7049,"cy":13829,"w":86,"d":12,"rot":270,"color":"#f5f3eb","scanHeight":86,"scanElevation":284,"electricalPoint":true,"heightReference":"top","requestedMountHeight":370,"requestedCenterHeight":327,"supply":"always-on","socketKind":"five-hole","holeCount":5}]};
const previousAlignmentPoses=[{"id":"source-furniture-03","pose":{"cx":14883,"cy":12303,"rot":90,"w":1530,"d":2040}},{"id":"fmw3b6z61111","pose":{"cx":14903,"cy":10968,"rot":0,"w":2000,"d":600}},{"id":"fmw3b99fe112","pose":{"cx":15253,"cy":15357.339385785568,"rot":180,"w":1300,"d":630}},{"id":"fmw3bccbc114","pose":{"cx":11888,"cy":11494,"rot":180,"w":830,"d":400}}];
test('opposite door planes are parallel and the dining/A and bedroom B/C divider faces are one straight line with no dining recess',()=>{
  const p=doc.plan,c=p.doors.find(d=>d.name==='卧室C门'),d=p.doors.find(d=>d.name==='过道B—餐厅门');
  assert.equal(c.c[0]*d.c[1]-c.c[1]*d.c[0],0);assert.equal(c.rect[1],d.rect[1]);assert.equal(c.rect[3],d.rect[3]);
  for(const i of [44,47]){assert.equal(p.walls[i][1],p.walls[40][1]);assert.equal(p.walls[i][3],p.walls[40][3]);}
  const dining=p.rooms.find(r=>r.id==='DINING').poly;assert.equal(Math.max(...dining.map(p=>p[1])),d.rect[3]);
  for(const t of [.01,.25,.5,.75,.99])assert.ok(inside([d.rect[2]+1,d.rect[1]+900*t],dining),'dining doorway is recessed into the divider');
  assert.equal(p.bedroomASpec.entryTop,p.walls[40][3]);const a=p.doors.find(d=>d.name==='卧室A门');assert.equal(a.rect[1],p.walls[40][3]);assert.equal(a.rect[3],p.corridorBSpec.bottom);
});
test('bedroom B measured geometry and every measured bedside/corner fixture remain fixed while other rooms align to it',()=>{
  const p=doc.plan;assert.deepEqual(p.rooms.find(r=>r.id==='BED_B'),bedroomBFixedReference.room);assert.deepEqual(p.bedroomBSpec,{...bedroomBFixedReference.spec,radiatorBottom:0,radiatorTop:1020,radiatorFloorMounted:true,radiatorWallProjection:150});
  for(const [index,wall] of Object.entries(bedroomBFixedReference.walls)){if(index==='41'){assert.equal(p.walls[index][0],p.bedroomBSpec.right);assert.deepEqual(p.walls[index].slice(2,4),wall.slice(2,4));}else if(index==='29'){assert.equal(p.walls[index][0],wall[0]);assert.equal(p.walls[index][2],wall[2]);assert.equal(p.walls[index][3]-p.walls[index][1],250);}else if(index==='30'){assert.equal(p.walls[index][1],p.walls[40][1]);assert.deepEqual([p.walls[index][0],...p.walls[index].slice(2)],[wall[0],...wall.slice(2)]);}else if(index==='40'){assert.equal(p.walls[index][0],p.walls[30][0]);assert.deepEqual(p.walls[index].slice(1),wall.slice(1));}else assert.deepEqual(p.walls[index],wall);}
  for(const f of bedroomBFixedReference.furniture)assert.deepEqual(doc.state.furniture.find(p=>p.id===f.id),f.id==='bed-b-radiator'?{...f,scanElevation:0,installationBottomMeasured:true,projectionReference:'wall-face-to-outermost-face'}:f);
});
test('the provisional corridor cabinet moves clear of all doorways and leaves over 900 mm of circulation',()=>{
  const p=doc.plan,f=doc.state.furniture.find(f=>f.id==='fmw3bccbc114'),rect=[f.cx-f.d/2,f.cy-f.w/2,f.cx+f.d/2,f.cy+f.w/2];
  assert.equal(f.rot,270);assert.equal(rect[0],p.corridorBSpec.left);assert.equal(rect[1],p.doors.find(d=>d.name==='卧室C门').rect[3]);assert.ok(p.corridorBSpec.right-rect[2]>=900);
  for(const d of p.doors)assert.ok(clippedArea(polygon(rect),d.rect)<.01,'cabinet obstructs '+d.name);
});
test('revision 18 default furniture follows the aligned room, while personal edits, lighting and demolition state survive',()=>{
  const old=structuredClone(doc.state);old.planRevision=18;old.bedroomBMainOn=false;old.demolished.push('w47');
  for(const previous of previousAlignmentPoses)Object.assign(old.furniture.find(f=>f.id===previous.id),previous.pose);
  const sofa=old.furniture.find(f=>f.id==='fmw3bjgix116');sofa.cx+=80;
  const saved=app(old)('state');assert.equal(saved.planRevision,doc.plan.revision);assert.equal(saved.bedroomBMainOn,false);assert.deepEqual(saved.demolished,old.demolished);assert.equal(saved.furniture.find(f=>f.id===sofa.id).cx,sofa.cx);
  for(const previous of previousAlignmentPoses)assert.deepEqual(saved.furniture.find(f=>f.id===previous.id),doc.state.furniture.find(f=>f.id===previous.id));
  assert.deepEqual(app(saved)('state'),saved);
  old.furniture.find(f=>f.id==='source-furniture-03').cx-=50;assert.equal(app(old)("state.furniture.find(f=>f.id==='source-furniture-03').cx"),doc.state.furniture.find(f=>f.id==='source-furniture-03').cx);
  const older=structuredClone(doc.state);older.planRevision=15;Object.assign(older.furniture.find(f=>f.id==='fmw3b6z61111'),{cx:14843,cy:10968,d:550});
  const wardrobe=app(older)("state.furniture.find(f=>f.id==='fmw3b6z61111')");assert.equal(wardrobe.cx,doc.state.furniture.find(f=>f.id==='fmw3b6z61111').cx);assert.equal(wardrobe.cy,doc.state.furniture.find(f=>f.id==='fmw3b6z61111').cy);assert.equal(wardrobe.d,600);
});

test('bathroom/dining and kitchen/balcony wall bodies remain collinear and flush with the fixed dining doorway',()=>{
  const p=doc.plan,door=p.doors.find(d=>d.name==='过道B—餐厅门');
  for(const i of [7,20,21,22,44]){
    assert.equal(p.walls[i][0],12303,'west face of wall '+i);
    assert.equal(p.walls[i][2],12503,'east face of wall '+i);
    assert.equal(p.walls[i][0],door.rect[0]);assert.equal(p.walls[i][2],door.rect[2]);
  }
  assert.equal(p.walls[22][3],door.rect[1]);
  assert.equal(p.walls[45][2],door.rect[2]);
  for(const [id,y1,y2] of [['W04_KITCHEN_BALCONY_B',4305,5145],['W05_DINING_BALCONY_B',6044,6944]]){
    const w=p.windows.find(w=>w.id===id);
    assert.deepEqual(w.a,[12403,y1]);assert.deepEqual(w.b,[12403,y2]);assert.equal(w.t,105);
  }
  assert.equal(p.walls[18][0],12329.5);assert.equal(p.walls[18][2],14803);
  assert.equal(p.walls[25][2],12476.5);assert.equal(p.walls[25][0],11319);
  assert.equal(p.walls[48][0],13703);assert.equal(p.walls[49][0],15903);
  assert.deepEqual(app()('activePlan'),p);
});

const previousSpineFurnitureX={fmw3bsyth126:12680,'source-furniture-19':12595,fmw382pvj60:12590,fmw38puxz67:11810,fmw38shgv70:12655,fmw39kqai84:11893,fmw39qk2588:12008,fmw38rtkf68:13373,fmw3e4wo072:13495};
test('revision 20 saves shift default attached furniture once while preserving personal poses and the measured bedrooms',()=>{
  const old=app(doc.state)('state');old.planRevision=20;
  for(const [id,x] of Object.entries(previousSpineFurnitureX)){
    if(!doc.state.furniture.some(f=>f.id===id))continue;
    assert.equal(doc.state.furniture.find(f=>f.id===id).cx,x+86.5+(id==='fmw382pvj60'?26.5:0));
    Object.assign(old.furniture.find(f=>f.id===id),doc.plan.spineAlignmentSpec.furnitureMoves.find(m=>m.id===id).before);
  }
  const custom=old.furniture.find(f=>f.id==='fmw38shgv70');custom.cy+=55;
  old.bedroomBMainOn=false;old.demolished.push('w47');
  const actual=app(old)('state');
  for(const f of old.furniture){const expected=Object.hasOwn(previousSpineFurnitureX,f.id) && f.id!==custom.id?doc.state.furniture.find(g=>g.id===f.id):f;assert.deepEqual(actual.furniture.find(g=>g.id===f.id),expected,f.id);}
  assert.deepEqual(actual.demolished,old.demolished);assert.equal(actual.bedroomBMainOn,false);
  assert.equal(actual.planRevision,doc.plan.revision);assert.deepEqual(app(actual)('state'),actual);
});

test('bedroom C wardrobe length migration retains its north anchor and preserves personally edited positions',()=>{
  const old=app(doc.state)('state');old.planRevision=21;
  Object.assign(old.furniture.find(f=>f.id==='fmw3afwyh98'),{cx:6211,w:2470,d:640,cy:8333});
  old.bedroomBMainOn=false;
  const actual=app(old)('state'),f=actual.furniture.find(f=>f.id==='fmw3afwyh98');
  assert.equal(f.w,2250);assert.equal(f.cy-f.w/2,doc.plan.walls[23][3]);assert.equal(f.cx,6191);assert.equal(f.d,600);
  assert.equal(actual.bedroomBMainOn,false);assert.deepEqual(app(actual)('state'),actual);
  old.furniture.find(f=>f.id==='fmw3afwyh98').cy+=50;
  const custom=app(old)('state').furniture.find(f=>f.id==='fmw3afwyh98');
  assert.equal(custom.cy,8383);assert.equal(custom.w,2250);
  const labels=app()("measuredDimensionAnnotations(activePlan,state.furniture).filter(a=>a.id==='bed-c-wardrobe-length')");
  assert.equal(labels.length,1);assert.equal(labels[0].label,'衣柜长 2250');
  assert.equal(Math.hypot(labels[0].b[0]-labels[0].a[0],labels[0].b[1]-labels[0].a[1]),2250);
});
