const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
const classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const nodes=new Map();
const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:k=>{if(!nodes.has(k))nodes.set(k,{});return nodes.get(k);}},localStorage:{getItem:()=>null,setItem(){},removeItem(){}}});
vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);
function labels(furniture){ctx.fixture=structuredClone({plan:doc.plan,furniture});return JSON.parse(vm.runInContext('JSON.stringify(measuredDimensionAnnotations(fixture.plan,fixture.furniture))',ctx));}
test('all twenty-seven model dimension labels match their geometric endpoints',()=>{
  const dimensions=labels(doc.state.furniture).filter(a=>a.type==='dimension');
  assert.equal(dimensions.length,27);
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
  assert.equal(chain[0].b[0]-chain[0].a[0],950);
  assert.equal(chain[2].b[0]-chain[2].a[0],600);
  const bed=find('bed-b-bed-length'),foot=find('bed-b-foot-clearance');
  assert.deepEqual(bed.b,foot.a);assert.equal(bed.a[0],foot.b[0]);
  assert.equal(bed.labelRotation,-90);assert.equal(foot.labelRotation,-90);
  assert.equal(find('bed-b-net-width').a[1],find('bed-b-wardrobe-clearance').a[1]);
  assert.equal(find('bed-b-window-left').a[1],find('bed-b-window-width').a[1]);
});

const rendering=html.slice(html.indexOf('function dimensionBaselineSegments('),html.indexOf('function renderGrid(){'));
vm.runInContext(html.match(/^const esc = .+$/m)[0],ctx);
vm.runInContext(rendering,ctx);
test('all bedroom B rulers and labels lie inside its room polygon, with horizontal solid and vertical dashed lines',()=>{
  const a=labels(doc.state.furniture).filter(a=>!a.id?.startsWith('pass-b-') && !a.id?.startsWith('bed-a-')),poly=doc.plan.rooms.find(r=>r.id==='BED_B').poly;
  function inside([x,y]){let result=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [x0,y0]=poly[j],[x1,y1]=poly[i];
    if(Math.abs((x-x0)*(y1-y0)-(y-y0)*(x1-x0))<.01 && x>=Math.min(x0,x1) && x<=Math.max(x0,x1) && y>=Math.min(y0,y1) && y<=Math.max(y0,y1))return true;
    if((y0>y)!==(y1>y) && x<(x1-x0)*(y-y0)/(y1-y0)+x0)result=!result;
  }return result;}
  for(const d of a.filter(d=>d.type==='dimension')){
    for(const p of [d.a,d.b,d.labelAt,[(d.a[0]+d.b[0])/2,(d.a[1]+d.b[1])/2]])assert.ok(inside(p),d.id+' outside room');
    assert.equal(d.dashed,d.a[0]===d.b[0],d.id);
  }
  ctx.fixture={plan:doc.plan,furniture:doc.state.furniture};
  vm.runInContext("activePlan=fixture.plan;state.furniture=fixture.furniture",ctx);
  const svg=vm.runInContext('renderPlanAnnotations()',ctx);
  for(const d of a.filter(d=>d.type==='dimension')){
    const group=svg.match(new RegExp('<g class="layout-dimension" data-dimension="'+d.id+'">([\\s\\S]*?)</g>'))[1];
    const lines=group.match(/<line [^>]+>/g);
    assert.ok(lines.length>0);
    const color=d.a[0]===d.b[0]?'#b45309':'#2563a6';
    for(const line of lines){assert.equal(line.includes('stroke-dasharray="5 3"'),d.a[0]===d.b[0],d.id);assert.ok(line.includes(`stroke="${color}"`),d.id);}
    assert.ok(group.match(/<path [^>]+>/)[0].includes(`stroke="${color}"`),d.id+' ticks');
    assert.ok(group.match(/<text [^>]+>/)[0].includes(`fill="${color}"`),d.id+' label');
  }
});
test('vertical rulers leave visible gaps at horizontal ruler crossings without changing measured endpoints',()=>{
  const a=labels(doc.state.furniture),horizontal=a.filter(d=>d.type==='dimension' && d.a[1]===d.b[1]);
  const vertical=a.filter(d=>d.type==='dimension' && d.a[0]===d.b[0]);
  for(const v of vertical){
    ctx.fixture={dimension:v,dimensions:a};const segments=JSON.parse(vm.runInContext('JSON.stringify(dimensionBaselineSegments(fixture.dimension,fixture.dimensions))',ctx));
    assert.deepEqual(segments[0][0],v.a);assert.deepEqual(segments.at(-1)[1],v.b);
    for(const h of horizontal)for(const [p,q] of segments){const crosses=p[0]>Math.min(h.a[0],h.b[0]) && p[0]<Math.max(h.a[0],h.b[0]) && h.a[1]>=p[1] && h.a[1]<=q[1];assert.equal(crosses,false,`${h.id} crosses ${v.id}`);}
  }
});
