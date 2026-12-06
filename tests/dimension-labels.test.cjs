const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
const classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const nodes=new Map();
const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:k=>{if(!nodes.has(k))nodes.set(k,{});return nodes.get(k);}},localStorage:{getItem:()=>null,setItem(){},removeItem(){}}});
vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);
function labels(furniture){ctx.fixture=structuredClone({plan:doc.plan,furniture});return JSON.parse(vm.runInContext('JSON.stringify(measuredDimensionAnnotations(fixture.plan,fixture.furniture))',ctx));}
test('all eight measured dimension labels match their geometric endpoints',()=>{
  const dimensions=labels(doc.state.furniture).filter(a=>a.type==='dimension');
  assert.equal(dimensions.length,8);
  for(const a of dimensions){const value=Number(a.label.match(/[\d.]+$/)[0]);assert.ok(Math.abs(Math.hypot(a.a[0]-a.b[0],a.a[1]-a.b[1])-value)<.01,a.id);}
  const bed=doc.state.furniture.find(f=>f.id==='source-furniture-02'),win=doc.plan.windows.find(w=>w.id==='W11_BED_B_SOUTH');
  const head=bed.cy-bed.d/2,foot=bed.cy+bed.d/2,wallInside=win.a[1]-win.t/2;
  assert.equal(bed.d,2100);assert.equal(head,doc.plan.walls[40][3]);assert.equal(wallInside-foot,1150);
  assert.equal(wallInside,doc.plan.walls[31][1]);assert.equal(bed.d+wallInside-foot,3250);
});
test('measurement labels follow furniture changes instead of keeping old numbers',()=>{
  const furniture=structuredClone(doc.state.furniture),bed=furniture.find(f=>f.id==='source-furniture-02'),wardrobe=furniture.find(f=>f.id==='fmw3b6q15110');
  bed.d=2000;bed.cy=10794+1000;wardrobe.cx+=100;
  const a=labels(furniture);
  assert.equal(a.find(a=>a.id==='bed-b-bed-length').label,'床架长 2000');
  assert.equal(a.find(a=>a.id==='bed-b-foot-clearance').label,'床尾净距 1250');
  assert.equal(a.find(a=>a.id==='bed-b-wardrobe-clearance').label,'柜前净距 1200');
  assert.equal(labels(furniture.filter(f=>f.id!==bed.id)).some(a=>a.id==='bed-b-foot-clearance'),false);
});
