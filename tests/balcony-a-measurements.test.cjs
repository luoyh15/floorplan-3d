const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
function app(saved){const data=new Map([['huxing-active-plan-v1',doc.plan.id]]);if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expr=>JSON.parse(vm.runInContext('JSON.stringify('+expr+')',ctx));}
test('living is 4220 mm wall-to-wall and balcony glazing has 1380/1720 mm depths from the balcony-facing sliding-door edge',()=>{
  const p=doc.plan,w=p.windows.find(w=>w.id==='W12_LIVING_BALCONY_A'),start=w.a[1]+w.t/2,left=p.walls[49][2],right=p.walls[54][0],run=app();
  assert.equal(right-left,4220);assert.equal(w.a[1]-w.t/2-p.walls[47][1],4000);
  assert.ok(Math.abs(run('bedroomACurveInnerY(activePlan,16103)')-start-1380)<.000001);
  assert.ok(Math.abs(run('bedroomACurveInnerY(activePlan,20323)')-start-1720)<.000001);
  const labels=run("measuredDimensionAnnotations(activePlan,state.furniture).filter(a=>a.id.startsWith('balcony-a-measured-'))");assert.equal(labels.length,4);
  for(const a of labels)assert.ok(Math.abs(Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1])-Number(a.label.match(/\d+$/)[0]))<.000001);
  assert.deepEqual(run('activePlan'),p);
});
test('150 mm visible pillar tail is included in the 1720 mm right depth, leaving 1570 mm to the glazing',()=>{
  const p=doc.plan,s=p.balconyASpec,w=p.windows.find(w=>w.id==='W12_LIVING_BALCONY_A'),start=w.a[1]+w.t/2,tail=p.walls[Number(s.extensionWallId.slice(1))],living=p.walls[Number(p.livingSpec.lowerPillarId.slice(1))];
  assert.equal(tail[1],living[3]);assert.equal(tail[3]-start,150);assert.equal(s.rightGlazingY-tail[3],1570);assert.equal(s.rightDepth,1720);assert.equal(s.rightDepthIncludesPillarTail,true);
  assert.equal(living[3]-living[1],1400);assert.equal(tail[0],living[0]);assert.equal(tail[2],living[2]);
  const poly=p.rooms.find(r=>r.id==='BAL_A').poly;assert.deepEqual(poly.slice(1,4),[[20003,14720],[20003,14870],[20323,14870]]);
});
test('corrected room floors and measured bedroom A glazing match the approved references',()=>{
  const rooms=[...require('./fixtures/dining-protected-rooms.json'),...require('./fixtures/living-protected-dining-kitchen.json')];
  for(const room of rooms)assert.deepEqual(doc.plan.rooms.find(r=>r.id===room.id),room);
  assert.deepEqual(doc.plan.windows.filter(w=>w.id?.startsWith('W13_SOUTH_CURVED_')).slice(0,8),require('./fixtures/balcony-a-protected-glazing.json'));
  const windows=doc.plan.windows.filter(w=>w.id?.startsWith('W13_SOUTH_CURVED_'));for(let i=1;i<windows.length;i++)assert.deepEqual(windows[i-1].b,windows[i].a);
});
test('revision 26 saves move default wall-attached furniture once and preserve custom poses and controls',()=>{
  const saved=app(doc.state)('state');saved.planRevision=26;
  for(const m of doc.plan.balconyASpec.furnitureMoves){const f=saved.furniture.find(f=>f.id===m.id);if(f)Object.assign(f,m.before);}
  const custom=saved.furniture.find(f=>f.id==='fmw3bjgix116');custom.cx+=11;saved.bedroomBMainOn=false;
  const actual=app(saved)('state');for(const f of saved.furniture){const m=doc.plan.balconyASpec.furnitureMoves.find(m=>m.id===f.id);assert.deepEqual(actual.furniture.find(g=>g.id===f.id),m&&f.id!==custom.id?doc.state.furniture.find(g=>g.id===f.id):f,f.id);}
  assert.equal(actual.bedroomBMainOn,false);assert.deepEqual(actual.rooms,saved.rooms);assert.deepEqual(app(actual)('state'),actual);
});
