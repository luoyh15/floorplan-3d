const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
function reopen(saved){
  const data=new Map([['huxing-active-plan-v1',doc.plan.id],['huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved)]]);
  const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},
    localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});
  vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);
  assert.equal(vm.runInContext('validPlan(activePlan)',ctx),true);
  return JSON.parse(vm.runInContext('JSON.stringify(state)',ctx));
}
test('bedroom B clear dimensions are measured from wall faces, with 1100 mm in front of the wardrobe',()=>{
  const {plan,state}=doc,[,north,,]=plan.walls[40],left=plan.walls[30][2],right=plan.walls[42][0],top=plan.walls[40][3],bottom=plan.walls[31][1];
  assert.equal(right-left,3500);assert.equal(bottom-top,3250);
  assert.equal(plan.walls[30][2]-plan.walls[30][0],252);
  assert.equal(plan.walls[40][3]-north,200);
  assert.equal(plan.walls[42][2]-plan.walls[42][0],200);
  const wardrobe=state.furniture.find(f=>f.id==='fmw3b6q15110');
  assert.equal(wardrobe.rot,90);assert.equal(wardrobe.cx-wardrobe.d/2-right,1100);
  assert.equal(wardrobe.cx+wardrobe.d/2,plan.walls[45][0]);
  for(const id of ['source-furniture-02','source-furniture-06','source-furniture-07']){
    const f=state.furniture.find(f=>f.id===id);
    assert.ok(f.cx-f.w/2>=left);assert.ok(f.cx+f.w/2<=right);
    assert.ok(f.cy-f.d/2>=top);assert.ok(f.cy+f.d/2<=bottom);
  }
  const items=state.furniture.filter(f=>['source-furniture-02','source-furniture-06','source-furniture-07'].includes(f.id)).sort((a,b)=>a.cx-b.cx);
  for(let i=1;i<items.length;i++) assert.ok(items[i-1].cx+items[i-1].w/2<=items[i].cx-items[i].w/2);
  assert.equal(plan.doors.find(d=>d.name==='卧室B门').len,900);
  assert.equal(plan.windows.find(w=>w.id==='W11_BED_B_SOUTH').a[1],bottom+126);
  assert.equal(state.furniture.filter(f=>f.type==='nightstand').length,6);
  for(const source of [plan,state]) for(const f of source.furniture.filter(f=>f.type==='nightstand')) assert.deepEqual([f.w,f.d],[['source-furniture-04','source-furniture-05'].includes(f.id)?600:550,400]);
});
test('revision 3 saves receive measured bedroom placement while preserving custom furniture edits and earlier removals',()=>{
  const saved=structuredClone(doc.state);saved.planRevision=3;
  const old={
    'source-furniture-02':[8370,11749.5],
    'source-furniture-06':[7270,10989],
    'source-furniture-07':[9452,11004]
  };
  for(const f of saved.furniture){if(old[f.id]) [f.cx,f.cy]=old[f.id];if(f.type==='nightstand'){f.w=600;f.d=420;}}
  saved.furniture.find(f=>f.id==='fmw3bjgix116').cx=19555;
  const expected=structuredClone(saved.furniture);
  for(const f of expected){if(f.type==='nightstand'){f.w=doc.state.furniture.find(g=>g.id===f.id).w;f.d=400;}if(old[f.id]){const latest=doc.state.furniture.find(n=>n.id===f.id);f.cx=latest.cx;f.cy=latest.cy;}}
  const updated=reopen(saved);
  assert.deepEqual(updated.furniture,expected);assert.deepEqual(updated.demolished,saved.demolished);
  assert.equal(updated.planRevision,doc.plan.revision);assert.deepEqual(reopen(updated),updated);
  saved.furniture.find(f=>f.id==='source-furniture-02').cx=8750;
  const custom=reopen(saved);
  // 本次明确指定床到墙 750 mm，因此升级时校准床位；其他家具编辑仍保留。
  assert.equal(custom.furniture.find(f=>f.id==='source-furniture-02').cx,8893);
});

test('revision 5 adds exactly one measured radiator and preserves the 1150 mm foot clearance',()=>{
  const saved=structuredClone(doc.state);saved.planRevision=5;
  saved.furniture=saved.furniture.filter(f=>f.id!=='bed-b-radiator');
  saved.furniture.find(f=>f.id==='source-furniture-02').cx=8793;
  const updated=reopen(saved),bed=updated.furniture.find(f=>f.id==='source-furniture-02');
  assert.equal(updated.furniture.filter(f=>f.id==='bed-b-radiator').length,1);
  assert.equal(doc.plan.walls[42][0]-bed.cx-bed.w/2,750);
  assert.equal(doc.plan.bedroomBSpec.windowWallInsideY-bed.cy-bed.d/2,1150);
  const rad=updated.furniture.find(f=>f.id==='bed-b-radiator');
  assert.deepEqual([rad.w,rad.scanHeight,rad.d],[1100,1020,150]);
  assert.deepEqual(reopen(updated),updated);
});
