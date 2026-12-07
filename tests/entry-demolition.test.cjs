const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
const plain=value=>JSON.parse(JSON.stringify(value));
function app(saved){
  const storage=new Map([['huxing-active-plan-v1',doc.plan.id]]);
  if(saved) storage.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));
  const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},
    document:{querySelector:()=>({})},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
  vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);
  return expression=>plain(vm.runInContext(expression,ctx));
}
test('the demolition preview removes the entry partitions and inner doors in its actual geometry',()=>{
  const run=app();
  assert.equal(run('validPlan(activePlan)'),true);
  assert.deepEqual(run('activePlan'),doc.plan);
  assert.equal(run('WALLS.length'),63);
  for(const rect of [[16506,5481,16653,7770],[18228,5460,18396,7812],[18228,7644,18879,7833],[20034,7644,20643,7833]]){
    assert.equal(run(`WALLS.some(w=>JSON.stringify(w.slice(0,4))===${JSON.stringify(JSON.stringify(rect))})`),false);
  }
  assert.equal(run("DOORS.some(d=>d.name.startsWith('入户内门'))"),false);
  assert.equal(run("DOORS.filter(d=>d.name.startsWith('入户外门')).length"),2);
  assert.equal(run('state.furniture.length'),doc.state.furniture.length);
  assert.deepEqual(run('state.furniture'),doc.state.furniture);
});
test('existing saves migrate wall references once and preserve furniture, finishes and measurements',()=>{
  const saved=structuredClone(doc.state);
  saved.planRevision=1;
  saved.demolished=['w56','w57','w58','w59','w47','w62'];
  saved.furniture[0].cx=12345;
  saved.rooms.ENTRY.mat='marble';
  saved.measures=[{a:{x:0,y:0},b:{x:1000,y:0}}];
  const run=app(saved),migrated=run('state');
  assert.deepEqual(migrated.demolished,['w58']);
  assert.equal(migrated.planRevision,doc.plan.revision);
  assert.deepEqual(migrated.furniture,saved.furniture);
  assert.deepEqual(migrated.rooms,saved.rooms);
  assert.deepEqual(migrated.measures,saved.measures);
  assert.deepEqual(app(migrated)('state'),migrated);
});
test('revision 2 saves resize every nightstand without moving furniture or changing other dimensions',()=>{
  const saved=structuredClone(doc.state);
  saved.planRevision=2;
  const nightstands=saved.furniture.filter(f=>f.type==='nightstand');
  nightstands.forEach((f,i)=>{f.w=[378,399,480,500,510,520][i];});
  const expected=structuredClone(saved.furniture);
  expected.filter(f=>f.type==='nightstand').forEach(f=>{f.w=doc.state.furniture.find(g=>g.id===f.id).w;f.d=400;});
  const migrated=app(saved)('state');
  assert.deepEqual(migrated.furniture,expected);
  assert.equal(migrated.furniture.filter(f=>f.type==='nightstand').length,6);
  assert.equal(migrated.planRevision,doc.plan.revision);
  assert.deepEqual(app(migrated)('state'),migrated);
});
test('floor polygons cover the former entry walls without moving the dining room',()=>{
  const inside=([x,y],poly)=>{
    let hit=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const [a,b]=poly[i],[c,d]=poly[j];
      if((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) hit=!hit;
    }
    return hit;
  };
  for(const point of [[16580,6500],[18310,6500],[18500,7740],[20300,7740]])
    assert.equal(doc.plan.rooms.some(r=>inside(point,r.poly)),true);
});
