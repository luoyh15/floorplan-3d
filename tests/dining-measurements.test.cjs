const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const protectedRooms=require('./fixtures/dining-protected-rooms.json');
function app(saved){const data=new Map([['huxing-active-plan-v1',doc.plan.id]]);if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expr=>JSON.parse(vm.runInContext('JSON.stringify('+expr+')',ctx));}
const wallPoly=w=>w[5] || [[w[0],w[1]],[w[2],w[1]],[w[2],w[3]],[w[0],w[3]]];
const {intersectionArea}=require('./helpers/polygon-intersection.cjs');
test('dining wall faces and door-opening edges match all four field measurements',()=>{
  const p=doc.plan,k=p.doors.find(d=>d.name==='厨房—餐厅门'),d=p.doors.find(d=>d.name==='过道B—餐厅门'),turn=p.walls[56][5][0];
  assert.equal(p.walls[39][3]-p.walls[18][3],3800);
  assert.equal(p.walls[47][2]-d.rect[2],3600);
  assert.equal(k.rect[0]-d.rect[2],2300);
  assert.equal(turn[0]-k.rect[2],2100);
  assert.equal(k.len,900);assert.equal(p.walls[18][2],k.rect[0]);assert.equal(p.walls[19][0],k.rect[2]);
  const annotations=app()("measuredDimensionAnnotations(activePlan,state.furniture).filter(a=>a.id.startsWith('dining-'))");
  assert.equal(annotations.length,7);assert.equal(new Set(annotations.map(a=>a.id)).size,7);
  for(const a of annotations)assert.equal(Math.round(Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1])),Number(a.label.match(/\d+$/)[0]));
  assert.deepEqual(app()('activePlan'),p);
});
test('the measured dining turn remains fixed when the later living-room entry connection changes',()=>{
  const p=doc.plan;
  assert.deepEqual(p.walls[56][5][0],[17803,5888.5]);
  assert.deepEqual(p.diningSpec.displacement,{northWall:[0,260.5],kitchenDoor:[37,260.5],entryAssembly:[-425,260.5]});
  assert.equal(p.walls[54][0],20323);assert.equal(p.walls[54][2],20617);
});
test('bedrooms A/B/C, balcony C and corridor B keep their full approved floor boundaries while adjusted floors avoid the connected walls',()=>{
  for(const room of protectedRooms)assert.deepEqual(doc.plan.rooms.find(r=>r.id===room.id),room);
  for(const id of ['DINING','KITCHEN','BAL_B','LIVING','ENTRY'])for(const i of [17,18,19,21,22,55,56,57])assert.ok(intersectionArea(doc.plan.rooms.find(r=>r.id===id).poly,wallPoly(doc.plan.walls[i]))<.05,id+' overlaps wall '+i);
});
test('revision 24 furniture follows default attached poses once and retains personal edits, room finishes and light states',()=>{
  const saved=app(doc.state)('state');saved.planRevision=24;
  for(const move of doc.plan.diningSpec.furnitureMoves){const f=saved.furniture.find(f=>f.id===move.id);if(f)Object.assign(f,move.before);}
  const custom=saved.furniture.find(f=>f.id==='fmw3e4wo072');custom.cx+=19;
  saved.bedroomBMainOn=false;saved.rooms.ENTRY.mat='tile600';saved.measures=[{a:{x:12503,y:5894},b:{x:12503,y:9694}}];
  const actual=app(saved)('state');
  for(const f of saved.furniture){const move=doc.plan.diningSpec.furnitureMoves.find(m=>m.id===f.id),expected=move && f.id!==custom.id?doc.state.furniture.find(g=>g.id===f.id):f;assert.deepEqual(actual.furniture.find(g=>g.id===f.id),expected,f.id);}
  assert.deepEqual(actual.rooms,saved.rooms);assert.deepEqual(actual.measures,saved.measures);assert.equal(actual.bedroomBMainOn,false);
  assert.deepEqual(app(actual)('state'),actual);
});
