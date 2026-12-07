const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {intersectionArea,triangles,signedArea}=require('./helpers/polygon-intersection.cjs');
const root=process.env.FLOORPLAN_TEST_ROOT||path.join(__dirname,'..'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),p=doc.plan;
const polygon=w=>w[5]||[[w[0],w[1]],[w[2],w[1]],[w[2],w[3]],[w[0],w[3]]];
function migrate(saved){const data=new Map([['huxing-active-plan-v1',p.id],['huxing-design-'+p.id+'-v1',JSON.stringify(saved)]]),ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});const script=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);assert.equal(vm.runInContext('validPlan(activePlan)',ctx),true);return JSON.parse(vm.runInContext('JSON.stringify(state)',ctx));}
test('900 mm dining window and 150 mm upper gap end at a common north wall outer face without changing measured C inner faces',()=>{
  const w=p.windows.find(w=>w.id==='W05_DINING_BALCONY_B'),s=p.northWallAlignmentSpec;
  assert.deepEqual(w.a,[12403,6044]);assert.deepEqual(w.b,[12403,6944]);assert.equal(w.b[1]-w.a[1],900);assert.equal(w.a[1]-p.walls[18][3],150);
  assert.equal(p.walls[21][3],w.a[1]);assert.equal(p.walls[22][1],w.b[1]);
  for(const i of [23,24,25]){assert.equal(p.walls[i][1],w.b[1]);assert.equal(p.walls[i][3],7224);assert.equal(p.walls[i][3]-p.walls[i][1],280);}
  assert.equal(s.wallThicknessMeasured,false);assert.equal(s.derivedThickness,280);
  assert.equal(p.walls[26][3]-p.walls[23][3],850);assert.equal(p.walls[28][1]-p.walls[23][3],4000);
  for(const id of ['W06_BATH_B_NORTH','W07_BATH_A_NORTH']){const n=p.windows.find(w=>w.id===id);assert.equal(n.t,280);assert.equal(n.a[1]-n.t/2,6944);assert.equal(n.a[1]+n.t/2,7224);}
});
test('1200 mm A entry retains 2770 mm pillar-left clearance by restoring the pillar projection to 630 mm and both partitions to 200 mm',()=>{
  const left=p.doors.find(d=>d.name==='卧室A门').rect[2],cab=doc.state.furniture.find(f=>f.id==='fmw3b6z61111');
  assert.equal(p.walls[48][0]-left,1200);assert.equal(p.walls[48][2]-p.walls[48][0],200);assert.equal(cab.w,2000);assert.equal(cab.d,600);
  assert.equal(cab.cx-cab.w/2,p.walls[48][2]);assert.equal(cab.cx+cab.w/2,p.walls[49][0]);
  assert.equal(p.walls[50][0]-left,2770);assert.equal(p.walls[49][0]-p.walls[50][0],630);
  assert.equal(p.walls[49][2]-p.walls[49][0],200);assert.equal(p.walls[53][2]-p.walls[53][0],200);assert.equal(p.walls[47][2]-left,3600);
  assert.equal(p.bedroomASpec.sharedLivingWallThicknessMeasured,false);
});
test('adjusted floors and actual door openings clear the connected walls including the concave stepped entry',()=>{
  for(const i of [18,19,21,22,23,24,25,26,33,34,47,48,49,50,51,52,53,54,55,56,57,58,60,61,62]){
    const wall=polygon(p.walls[i]);assert.ok(Math.abs(triangles(wall).reduce((sum,t)=>sum+Math.abs(signedArea(t)),0)-Math.abs(signedArea(wall)))<.01,'wall triangulation '+i);
    for(const room of p.rooms)assert.ok(intersectionArea(room.poly,wall)<.05,room.id+' overlaps wall '+i);
    for(const door of p.doors)assert.ok(intersectionArea(polygon(door.rect),wall)<.05,door.name+' overlaps wall '+i);
  }
  const [c,b,t,a]=p.entrySteppedSpec.innerPath;assert.equal(b[0],t[0]);assert.equal(b[1]-t[1],150);assert.notEqual((b[1]-c[1])/(b[0]-c[0]),(a[1]-t[1])/(a[0]-t[0]));assert.equal(p.entrySteppedSpec.lengthsRequireRemeasurement,true);
});
test('revision 27 migration moves only default attached furniture once and preserves personal poses, finishes, demolitions and light controls',()=>{
  const saved=structuredClone(doc.state);saved.planRevision=27;
  for(const m of p.entrySteppedSpec.furnitureMoves){const f=saved.furniture.find(f=>f.id===m.id);if(f)Object.assign(f,m.before);}
  const custom=saved.furniture.find(f=>f.id==='fmw3b6z61111');custom.cx+=17;saved.bedroomBMainOn=false;saved.rooms.ENTRY.mat='tile600';saved.demolished.push('w47');saved.measures=[{a:{x:12503,y:6094},b:{x:12503,y:9694}}];
  const actual=migrate(saved);for(const f of saved.furniture){const move=p.entrySteppedSpec.furnitureMoves.find(m=>m.id===f.id);assert.deepEqual(actual.furniture.find(g=>g.id===f.id),move&&f.id!==custom.id?doc.state.furniture.find(g=>g.id===f.id):f,f.id);}
  for(const k of ['rooms','demolished','measures','bedroomBMainOn'])assert.deepEqual(actual[k],saved[k]);assert.equal(actual.planRevision,doc.plan.revision);assert.deepEqual(migrate(actual),actual);
});

test('final right-wall chain remains 8300 mm with a 6200 mm middle, and differs from the corrected left chain by 400 mm',()=>{
  const opening=p.windows.find(w=>w.id==='W12_LIVING_BALCONY_A'),a=p.walls[Number(p.livingSpec.upperPillarId.slice(1))],b=p.walls[Number(p.livingSpec.lowerPillarId.slice(1))];
  const leftWall=opening.a[1]-opening.t/2-p.walls[47][1],door=p.doors.find(d=>d.name==='过道B—餐厅门'),depth=p.walls[39][3]-p.walls[18][3],leftChain=leftWall+door.len+depth,rightChain=b[3]-a[1];
  assert.equal(leftWall,4000);assert.equal(door.len,900);assert.equal(depth,3800);assert.equal(leftChain,8700);assert.equal(rightChain,8300);assert.equal(b[1]-a[3],6200);assert.equal(leftChain-rightChain,400);assert.equal(a[1]-p.walls[18][3],400);
  assert.equal(p.widthCornerCorrectionSpec.sideDifference,400);assert.equal(p.livingSpec.width,4220);assert.equal(p.diningSpec.kitchenDoorToEntryTurn,2100);
  const [c,s,t,j]=p.entrySteppedSpec.innerPath;assert.ok(Math.abs(Math.hypot(s[0]-c[0],s[1]-c[1])-650)<.000001);assert.ok(Math.abs(Math.hypot(j[0]-t[0],j[1]-t[1])-427)<.000001);assert.deepEqual(p.entrySteppedSpec.requestedApproximateLengths,[400,600]);assert.equal(p.entrySteppedSpec.lengthsRequireRemeasurement,true);
});
test('revision 28 correction migrates only default attached poses and preserves custom positions and furniture heights',()=>{
  const saved=structuredClone(doc.state);saved.planRevision=28;
  for(const m of p.widthCornerCorrectionSpec.furnitureMoves){const f=saved.furniture.find(f=>f.id===m.id);if(f)Object.assign(f,m.before);}
  const custom=saved.furniture.find(f=>f.id==='fmw3e4wo072');custom.cx+=7;const dresser=saved.furniture.find(f=>f.id==='fmw3b99fe112');dresser.scanHeight=870;saved.bedroomBMainOn=false;
  const actual=migrate(saved);for(const f of saved.furniture){const m=p.widthCornerCorrectionSpec.furnitureMoves.find(m=>m.id===f.id);assert.deepEqual(actual.furniture.find(g=>g.id===f.id),m&&f.id!==custom.id?{...f,...m.after}:f,f.id);}
  assert.equal(actual.bedroomBMainOn,false);assert.equal(actual.furniture.find(f=>f.id===dresser.id).scanHeight,870);assert.deepEqual(migrate(actual),actual);
});

test('dining slant lower-right endpoint is about 50 mm below the left door jamb and the near-door slant runs right and down',()=>{
  const [c,b,t,j]=p.entrySteppedSpec.innerPath;
  assert.ok(Math.abs((b[1]-j[1])-50)<1);assert.equal(b[0],t[0]);assert.equal(b[1]-t[1],150);
  assert.ok(j[0]>t[0]);assert.ok(j[1]>t[1]);assert.ok(b[0]>c[0]);assert.ok(b[1]>c[1]);
  assert.equal(p.entrySteppedSpec.requestedEndpointVerticalOffset,50);assert.equal(p.entrySteppedSpec.endpointVerticalOffsetApproximate,true);assert.equal(p.entrySteppedSpec.nearSlopeDirection,'right-down');
});
