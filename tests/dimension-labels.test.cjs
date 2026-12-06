const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
const classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const nodes=new Map();
const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:k=>{if(!nodes.has(k))nodes.set(k,{});return nodes.get(k);}},localStorage:{getItem:()=>null,setItem(){},removeItem(){}}});
vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);
function labels(furniture){ctx.fixture=structuredClone({plan:doc.plan,furniture});return JSON.parse(vm.runInContext('JSON.stringify(measuredDimensionAnnotations(fixture.plan,fixture.furniture))',ctx));}
test('all twelve model dimension labels match their geometric endpoints',()=>{
  const dimensions=labels(doc.state.furniture).filter(a=>a.type==='dimension');
  assert.equal(dimensions.length,12);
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

test('window starts 600 mm from the left wall and its inferred right end aligns with the wardrobe',()=>{
  const win=doc.plan.windows.find(w=>w.id==='W11_BED_B_SOUTH'),wardrobe=doc.state.furniture.find(f=>f.id==='fmw3b6q15110');
  assert.equal(win.a[0]-doc.plan.walls[30][2],600);
  assert.equal(win.b[0],wardrobe.cx-wardrobe.d/2);
  assert.equal(doc.plan.walls[31][2],win.a[0]);assert.equal(doc.plan.walls[32][0],win.b[0]);
  assert.equal(doc.plan.bedroomBSpec.windowWidthMeasured,false);
  assert.match(labels(doc.state.furniture).find(a=>a.id==='bed-b-window-width').label,/约/);
});
test('bedside widths form one horizontal chain and bed length/foot clearance form one vertical chain',()=>{
  const a=labels(doc.state.furniture),find=id=>a.find(a=>a.id===id);
  const chain=['bed-b-left-aisle','bed-b-bed-width','bed-b-radiator-clearance','bed-b-radiator-thickness'].map(find);
  assert.deepEqual(chain.map(a=>a.a[1]),[13240,13240,13240,13240]);
  for(let i=1;i<chain.length;i++) assert.deepEqual(chain[i-1].b,chain[i].a);
  assert.equal(chain[0].b[0]-chain[0].a[0],1007);
  assert.equal(chain[2].b[0]-chain[2].a[0],600);
  const bed=find('bed-b-bed-length'),foot=find('bed-b-foot-clearance');
  assert.deepEqual(bed.b,foot.a);assert.equal(bed.a[0],foot.b[0]);
  assert.equal(bed.labelRotation,-90);assert.equal(foot.labelRotation,-90);
  assert.equal(find('bed-b-net-width').a[1],find('bed-b-wardrobe-clearance').a[1]);
  assert.equal(find('bed-b-window-left').a[1],find('bed-b-window-width').a[1]);
  const horizontal=a.filter(d=>d.type==='dimension' && d.a[1]===d.b[1]);
  const vertical=a.filter(d=>d.type==='dimension' && d.a[0]===d.b[0]);
  for(const h of horizontal) for(const v of vertical){
    const crosses=v.a[0]>Math.min(h.a[0],h.b[0]) && v.a[0]<Math.max(h.a[0],h.b[0]) && h.a[1]>Math.min(v.a[1],v.b[1]) && h.a[1]<Math.max(v.a[1],v.b[1]);
    assert.equal(crosses,false,`${h.id} crosses ${v.id}`);
  }
});
