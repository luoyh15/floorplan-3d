const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const protectedRooms=[...require('./fixtures/dining-protected-rooms.json'),...require('./fixtures/living-protected-dining-kitchen.json')];
function app(saved){const data=new Map([['huxing-active-plan-v1',doc.plan.id]]);if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expr=>JSON.parse(vm.runInContext('JSON.stringify('+expr+')',ctx));}
test('living east wall has a 700/6200/1400 mm chain and two 320 mm inward projections',()=>{
  const p=doc.plan,s=p.livingSpec,a=p.walls[Number(s.upperPillarId.slice(1))],b=p.walls[Number(s.lowerPillarId.slice(1))];
  assert.equal(a[3]-a[1],700);assert.equal(b[1]-a[3],6200);assert.equal(b[3]-b[1],1400);assert.equal(b[3]-a[1],8300);
  for(const w of [a,b]){assert.equal(w[2]-w[0],320);assert.equal(w[2],p.walls[54][0]);assert.equal(w[4],'u');}
  const window=p.windows.find(w=>w.id==='W12_LIVING_BALCONY_A');
  assert.equal(window.a[1]-window.t/2-p.walls[47][1],4000);assert.equal(b[3],window.a[1]-window.t/2);
  assert.equal(p.walls[54][0],20323);assert.equal(p.walls[54][2],20617);
  assert.deepEqual(app()('activePlan'),p);
});
test('1200 mm entrance opening directly meets the upper pillar and connects through two nonparallel stepped slants',()=>{
  const p=doc.plan,s=p.livingSpec,doors=p.doors.filter(d=>d.name.startsWith('入户外门')),[a,b]=doors.map(d=>d.h),column=p.walls[Number(s.upperPillarId.slice(1))];
  assert.ok(Math.abs(Math.hypot(b[0]-a[0],b[1]-a[1])-1200)<.000001);assert.equal(doors[0].len,600);assert.equal(doors[1].len,600);
  assert.deepEqual(b,[column[0],column[1]]);assert.deepEqual(p.walls[56][5][0],[17803,5888.5]);assert.deepEqual(p.walls[56][5][3],a);
  const [c,stepBottom,stepTop]=p.walls[56][5];assert.equal(stepBottom[0],stepTop[0]);assert.equal(stepBottom[1]-stepTop[1],150);assert.notEqual((stepBottom[1]-c[1])/(stepBottom[0]-c[0]),(a[1]-stepTop[1])/(a[0]-stepTop[0]));
  const entry=p.rooms.find(r=>r.id==='ENTRY').poly,index=entry.findIndex(q=>q[0]===b[0]&&q[1]===b[1]);
  assert.deepEqual(entry[index+1],[column[0],column[3]]);
});
test('eight living labels follow actual geometry and vertical rulers break at the sloping entry-width ruler',()=>{
  const a=app()("measuredDimensionAnnotations(activePlan,state.furniture)"),labels=a.filter(a=>a.id.startsWith('living-measured-'));
  assert.equal(labels.length,8);assert.equal(new Set(labels.map(a=>a.id)).size,8);
  for(const d of labels)assert.ok(Math.abs(Math.hypot(d.b[0]-d.a[0],d.b[1]-d.a[1])-Number(d.label.match(/\d+$/)[0]))<.000001);
  const ctx=vm.createContext({});vm.runInContext(html.slice(html.indexOf('function dimensionBaselineSegments('),html.indexOf('function dimensionColor(')),ctx);
  const entry=labels.find(a=>a.id.endsWith('entry-width'));
  for(const v of labels.filter(d=>d.a[0]===d.b[0])){const x=v.a[0];if(x<=Math.min(entry.a[0],entry.b[0])||x>=Math.max(entry.a[0],entry.b[0]))continue;const y=entry.a[1]+(x-entry.a[0])*(entry.b[1]-entry.a[1])/(entry.b[0]-entry.a[0]);if(y<=v.a[1]||y>=v.b[1])continue;
    ctx.fixture={a:v,all:a};const pieces=JSON.parse(vm.runInContext('JSON.stringify(dimensionBaselineSegments(fixture.a,fixture.all))',ctx));
    assert.deepEqual(pieces[0][0],v.a);assert.deepEqual(pieces.at(-1)[1],v.b);assert.ok(pieces.every(([p,q])=>y<p[1]||y>q[1]));
  }
});
test('measured bedrooms, corridor and dining/kitchen boundaries remain unchanged',()=>{
  for(const room of protectedRooms)assert.deepEqual(doc.plan.rooms.find(r=>r.id===room.id),room);
  assert.equal(doc.plan.walls[39][3]-doc.plan.walls[18][3],3800);
});
test('revision 25 living-room migrations do not restore furniture after clearing, while light settings and finishes survive',()=>{
  const saved=app(doc.state)('state');saved.planRevision=25;saved.bedroomBMainOn=false;saved.rooms.ENTRY.mat='tile600';
  for(const id of ['source-furniture-08','source-furniture-10']){const m=doc.plan.livingSpec.furnitureMoves.find(m=>m.id===id);saved.furniture.push({id,type:id.endsWith('08')?'sofa':'armchair',name:'旧客厅家具',color:'#594333',...m.before});}
  saved.furniture.find(f=>f.id==='source-furniture-10').cx+=17;
  const actual=app(saved)('state');assert.deepEqual(actual.furniture,doc.state.furniture);assert.equal(actual.bedroomBMainOn,false);assert.deepEqual(actual.rooms,saved.rooms);assert.deepEqual(app(actual)('state'),actual);
});
