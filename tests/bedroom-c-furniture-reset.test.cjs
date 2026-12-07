const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT||path.join(__dirname,'..'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),p=doc.plan,html=fs.readFileSync(path.join(root,'index.html'),'utf8');
function app(saved){const data=new Map([['huxing-active-plan-v1',p.id]]);if(saved)data.set('huxing-design-'+p.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}}),script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expr=>JSON.parse(vm.runInContext('JSON.stringify('+expr+')',ctx));}
const item=(id,cx,cy)=>({id,type:'chair',name:'自定义家具',cx,cy,w:400,d:400,rot:0,color:'#d0c8bb'});
test('revision 36 adds paired wardrobe doors without resetting cabinet poses or other saved furniture',()=>{
  const saved=app(doc.state)('state');saved.planRevision=36;const f=saved.furniture.find(f=>f.id==='fmw3afwyh98');delete f.doorLeafCount;delete f.doorPairCount;delete f.doorStyle;f.cy+=11;
  const actual=app(saved)('state');assert.deepEqual(actual.furniture,saved.furniture.map(g=>g.id===f.id?{...g,doorLeafCount:4,doorPairCount:2,doorStyle:'paired-hinged'}:g));assert.deepEqual(app(actual)('state'),actual);
});
test('bedroom C retains its bed, two 600 by 400 mm nightstands built-in wardrobe and measured radiator, with 1200 mm from bed right edge to cabinet front',()=>{
  const ids=['source-furniture-01','source-furniture-04','source-furniture-05','fmw3afwyh98','bed-c-west-radiator'],run=app(),inRoom=run('state.furniture.filter(f=>!f.electricalPoint&&!f.hvacPoint&&bedroomCFurnitureContains(f,activePlan)).map(f=>f.id)');assert.deepEqual(inRoom.sort(),ids.sort());assert.equal(p.bedroomCFurnitureResetSpec.removedFurnitureIds.length,9);
  const get=id=>doc.state.furniture.find(f=>f.id===id),bed=get('source-furniture-01'),reference=get('source-furniture-02'),cab=get('fmw3afwyh98'),left=get('source-furniture-04'),right=get('source-furniture-05');
  assert.deepEqual([bed.w,bed.d],[1800,2100]);assert.deepEqual([bed.w,bed.d],[reference.w,reference.d]);assert.equal(bed.cy-bed.d/2,p.walls[23][3]);assert.equal(cab.cx-cab.d/2-bed.cx-bed.w/2,1200);assert.equal(cab.builtIn,true);assert.deepEqual([cab.w,cab.d],[2250,600]);
  for(const f of [left,right])assert.deepEqual([f.w,f.d],[600,400]);assert.equal(left.cx+left.w/2,bed.cx-bed.w/2);assert.equal(right.cx-right.w/2,bed.cx+bed.w/2);
  for(const id of ['source-furniture-06','source-furniture-07'])assert.deepEqual([get(id).w,get(id).d],[550,400]);
  const labels=run("measuredDimensionAnnotations(activePlan,state.furniture).filter(a=>a.id.startsWith('bed-c-'))");assert.equal(labels.some(a=>a.id==='bed-c-passage-cabinet-length'),false);assert.ok(labels.some(a=>a.id==='bed-c-wardrobe-length'));assert.equal(labels.find(a=>a.id==='bed-c-bed-wardrobe-gap').label,'床右到柜门 1200');
});
test('revision 30 clears custom bedroom furniture, retains wardrobe settings and other-room furniture, and applies measured bed placement once',()=>{
  const saved=app(doc.state)('state');saved.planRevision=30;const get=id=>saved.furniture.find(f=>f.id===id);Object.assign(get('source-furniture-01'),{cx:3750,w:1932,d:2100});Object.assign(get('source-furniture-04'),{cx:2590,w:550});Object.assign(get('source-furniture-05'),{cx:4900,w:550});get('fmw3afwyh98').scanHeight=2350;
  const removed=[item('old-desk',4000,10300),item('old-passage-cabinet',9500,10000)],kept=item('custom-bedroom-a-chair',14300,13000);saved.furniture.push(...removed,kept);saved.bedroomBMainOn=false;saved.rooms.BED_C.mat='tile600';saved.demolished.push('w47');
  const actual=app(saved)('state'),expected=structuredClone(doc.state.furniture);expected.find(f=>f.id==='fmw3afwyh98').scanHeight=2350;assert.deepEqual(actual.furniture,[...expected,kept]);
  for(const k of ['rooms','demolished','mep','bedroomBMainOn'])assert.deepEqual(actual[k],saved[k]);assert.equal(actual.planRevision,doc.plan.revision);assert.deepEqual(app(actual)('state'),actual);
});
test('furniture added and nightstand dimensions edited after revision 31 persist on refresh',()=>{
  const saved=app(doc.state)('state');saved.furniture.push(item('new-c-chair',4000,10300));saved.furniture.find(f=>f.id==='source-furniture-04').w=620;assert.deepEqual(app(saved)('state'),saved);
});
