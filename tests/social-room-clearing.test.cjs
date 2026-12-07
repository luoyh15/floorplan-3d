const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT||path.join(__dirname,'..'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
function reopen(saved){const data=new Map([['huxing-active-plan-v1',doc.plan.id]]);if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}}),script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);assert.equal(vm.runInContext('validPlan(activePlan)',ctx),true);return JSON.parse(vm.runInContext('JSON.stringify(state)',ctx));}
const item=(id,cx,cy)=>({id,type:'chair',name:'自定义家具',cx,cy,w:400,d:400,rot:0,color:'#d0c8bb'});
test('retired dining/living furniture stays removed after measured radiators are added',()=>{
  assert.equal(doc.plan.roomFurnitureRemovalSpec.removedFurnitureIds.length,23);for(const id of doc.plan.roomFurnitureRemovalSpec.removedFurnitureIds)assert.equal(doc.plan.furniture.some(f=>f.id===id),false,id);
  for(const id of doc.plan.roomFurnitureRemovalSpec.removedFurnitureIds)assert.equal(doc.state.furniture.some(f=>f.id===id),false,id);
  for(const id of ['source-furniture-02','source-furniture-03','fmw3afwyh98','fmw3bjgix116','fmw3e4wo072','bed-b-left-switch'])assert.ok(doc.state.furniture.some(f=>f.id===id),id);
  assert.deepEqual(reopen().furniture,doc.state.furniture);
});
test('revision 29 saves clear custom room furniture and boundary items while preserving furniture moved elsewhere and personal settings',()=>{
  const saved=reopen(doc.state);saved.planRevision=29;
  for(const m of doc.plan.bedroomARestorationSpec.furnitureMoves)Object.assign(saved.furniture.find(f=>f.id===m.id),m.before);
  const removed=[item('custom-dining',13960,8170),item('custom-living',18500,12000),item('custom-boundary',12503,8000)];
  const kept=[item('custom-kitchen',14000,3500),item('custom-balcony',19000,15400),item('source-furniture-08',9000,12500)];
  saved.furniture.push(...removed,...kept);saved.bedroomBMainOn=false;saved.rooms.DINING.mat='tile600';saved.demolished.push('w47');saved.measures=[{a:{x:12503,y:5894},b:{x:12503,y:9694}}];
  const actual=reopen(saved);assert.deepEqual(actual.furniture,[...doc.state.furniture,...kept]);assert.equal(actual.planRevision,doc.plan.revision);
  for(const key of ['rooms','demolished','measures','mep','bedroomBMainOn'])assert.deepEqual(actual[key],saved[key]);assert.deepEqual(reopen(actual),actual);
});
test('new furniture added after the one-time clearing remains saved on refresh',()=>{
  const saved=reopen(doc.state),newChair=item('new-dining-chair',13960,8170);saved.furniture.push(newChair);
  assert.deepEqual(reopen(saved).furniture,saved.furniture);assert.deepEqual(reopen(reopen(saved)),reopen(saved));
});
