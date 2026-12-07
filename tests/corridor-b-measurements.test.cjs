const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
function app(saved){const data=new Map([['huxing-active-plan-v1',doc.plan.id]]);if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expression=>JSON.parse(vm.runInContext('JSON.stringify('+expression+')',ctx));}
const polygon=w=>w[5] || [[w[0],w[1]],[w[2],w[1]],[w[2],w[3]],[w[0],w[3]]];
function clippedArea(poly,rect){let points=poly;for(const [axis,bound,sign] of [[0,rect[0],1],[0,rect[2],-1],[1,rect[1],1],[1,rect[3],-1]]){const out=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],insideA=(a[axis]-bound)*sign>=0,insideB=(b[axis]-bound)*sign>=0;if(insideA)out.push(a);if(insideA!==insideB){const t=(bound-a[axis])/(b[axis]-a[axis]);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}}points=out;}return Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2);}
test('corridor B real wall faces and door-opening edges match all five supplied measurements',()=>{
  const p=doc.plan,door=p.doors.find(d=>d.name==='卧室B门'),spec=p.corridorBSpec;
  assert.equal(p.walls[44][0]-p.walls[41][2],1560);assert.equal(p.walls[43][1]-p.walls[39][3],2000);
  assert.equal(p.walls[41][2]-p.walls[42][0],200);
  assert.equal(door.rect[3]-p.walls[40][3],1100);assert.equal(spec.corridorWallLength,undefined);
  assert.equal(spec.dimensionReference,'inner-wall-face');assert.equal(spec.wallLengthReference,'door-opening-edge');
  const labels=p.annotations.filter(a=>a.id.startsWith('pass-b-'));assert.equal(labels.length,5);
  for(const a of labels)assert.equal(Math.round(Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1])),Number(a.label.match(/\d+$/)[0]));
  const run=app();assert.equal(run('validPlan(activePlan)'),true);assert.equal(run('state.planRevision'),doc.plan.revision);
});
test('all five corridor door openings remain clear of the connected wall bodies and use the unified 900 mm clear width',()=>{
  const widths={'卧室B门':900,'卧室C门':900,'卫生间A门':900,'过道B—餐厅门':900,'卧室A门':900};
  for(const door of doc.plan.doors.filter(d=>widths[d.name])){assert.equal(door.len,widths[door.name]);for(const index of [38,39,40,41,42,43,44,45,47])assert.ok(clippedArea(polygon(doc.plan.walls[index]),door.rect)<.01,door.name+' overlaps wall '+index);}
});
test('corridor floor and its door recesses do not extend into the adjusted wall bodies',()=>{
  const floor=doc.plan.rooms.find(r=>r.id==='PASS_B').poly;
  for(const index of [38,39,40,42,43,44,47])assert.ok(clippedArea(floor,doc.plan.walls[index])<.01,'floor overlaps wall '+index);
});
test('confirmed bedroom B dimensions, cabinet clearance and switch/radiator attachment survive the corridor correction',()=>{
  const {plan:p,state:s}=doc,b=p.bedroomBSpec,bed=s.furniture.find(f=>f.id==='source-furniture-02'),wardrobe=s.furniture.find(f=>f.id==='fmw3b6q15110'),sw=s.furniture.find(f=>f.id==='bed-b-entry-switch'),rad=s.furniture.find(f=>f.id==='bed-b-radiator');
  assert.equal(p.walls[42][0]-p.walls[30][2],3500);assert.equal(p.walls[31][1]-p.walls[40][3],3250);
  assert.equal(p.walls[42][0]-bed.cx-bed.w/2,750);assert.equal(wardrobe.cx-wardrobe.d/2-p.walls[42][0],1100);
  assert.equal(b.windowWallInsideY-bed.cy-bed.d/2,1150);assert.equal(sw.cx-sw.d/2,p.walls[41][2]);assert.equal(sw.scanElevation+sw.scanHeight,1300);
  assert.equal(rad.cy-rad.w/2,p.walls[40][3]);assert.equal(rad.cy+rad.w/2,p.walls[42][3]);
});
test('revision 11 saves move only default attached objects and preserve personal edits, light states and repeated loading',()=>{
  const old=structuredClone(doc.state);old.planRevision=11;
  Object.assign(old.furniture.find(f=>f.id==='bed-b-entry-switch'),{cx:10801});
  Object.assign(old.furniture.find(f=>f.id==='fmw3bccbc114'),{cx:11828,cy:11518,rot:180});
  Object.assign(old.furniture.find(f=>f.id==='bed-b-radiator'),{cy:11350.5});
  old.furniture[0].cx+=222;old.bedroomBMainOn=false;
  const saved=app(old)('state');assert.equal(saved.planRevision,doc.plan.revision);assert.equal(saved.bedroomBMainOn,false);assert.equal(saved.furniture[0].cx,old.furniture[0].cx);assert.equal(saved.furniture.length,old.furniture.length);
  for(const id of ['bed-b-entry-switch','fmw3bccbc114','bed-b-radiator'])assert.deepEqual(saved.furniture.find(f=>f.id===id),doc.state.furniture.find(f=>f.id===id));
  assert.deepEqual(app(saved)('state'),saved);
  saved.furniture.find(f=>f.id==='fmw3bccbc114').cx-=50;assert.deepEqual(app(saved)('state'),saved);
});

test('bedroom C doorway is flush with the fixed corridor wall, and adjoining bathroom walls and floors move together',()=>{
  const p=doc.plan,c=p.doors.find(d=>d.name==='卧室C门'),bath=p.doors.find(d=>d.name==='卫生间A门');
  assert.equal(c.rect[2],p.corridorBSpec.left);
  assert.equal(c.rect[0],p.bedroomBSpec.right);
  assert.deepEqual(p.walls[38].slice(0,3).filter((_,i)=>i!==1),[c.rect[0],c.rect[2]]);
  assert.equal(p.walls[41][0],c.rect[0]);assert.equal(p.walls[41][2],c.rect[2]);
  assert.equal(p.walls[38][2]-p.walls[38][0],200);
  assert.equal(p.walls[41][2]-p.walls[41][0],200);
  assert.equal(bath.rect[0],p.walls[38][2]);assert.equal(bath.rect[2],p.walls[39][0]);
  assert.equal(p.walls[38][1],p.walls[37][1]);assert.ok(p.walls[37][2]>p.walls[38][0]);
  assert.equal(c.len,900);assert.equal(bath.len,900);
  const floor=p.rooms.find(r=>r.id==='BED_C').poly;
  assert.ok(floor.some(([x,y])=>x===c.rect[0] && y===p.walls[37][3]));
  assert.ok(floor.some(([x,y])=>x===c.h[0] && y===c.rect[1]));
  const run=app();assert.deepEqual(run('activePlan'),p);
});

test('revision 19 saves retain user furniture, lights, measurements and demolition choices after the wall-only correction',()=>{
  const saved=app(doc.state)('state');saved.planRevision=19;
  saved.furniture[0].cx+=73;saved.bedroomBMainOn=false;saved.demolished.push('w47');
  saved.measures=[{a:{x:10743,y:9694},b:{x:12303,y:9694}}];
  const actual=app(saved)('state');
  for(const key of ['furniture','bedroomBMainOn','demolished','measures','rooms','mep'])assert.deepEqual(actual[key],saved[key]);
  assert.equal(actual.planRevision,doc.plan.revision);assert.deepEqual(app(actual)('state'),actual);
});
