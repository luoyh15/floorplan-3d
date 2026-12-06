const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const threePath=require.resolve('three',{paths:[path.join(__dirname,'geometry-runtime'),path.join(__dirname,'../ios/WebEditorBuild')]});
const THREE=require(threePath);
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
async function builder(){
  const {RoundedBoxGeometry}=await import(pathToFileURL(path.resolve(path.dirname(threePath),'../examples/jsm/geometries/RoundedBoxGeometry.js'))) ;
  const start=html.indexOf('function buildFurniture('),end=html.indexOf('\n}',html.indexOf('  return g;',start))+2;
  const material=new THREE.MeshStandardMaterial();
  const ctx=vm.createContext({THREE,RoundedBoxGeometry,M:v=>v/1000,wx:v=>v/1000,wz:v=>v/1000,mat:()=>material,rng:()=>()=>.5,glassMat:material,frameMat:material,COARSE:false});
  vm.runInContext(html.slice(html.indexOf('const asMat ='),end),ctx);
  return f=>{ctx.item=f;return vm.runInContext('buildFurniture(item)',ctx);};
}
test('all 72 saved furniture models match their declared outer width, depth and center',async()=>{
  const build=await builder();
  assert.equal(doc.state.furniture.length,72);
  for(const f of doc.state.furniture){
    const g=build(f);g.position.set(0,0,0);g.rotation.set(0,0,0);
    const b=new THREE.Box3().setFromObject(g,true),size=b.getSize(new THREE.Vector3()),center=b.getCenter(new THREE.Vector3());
    assert.ok(Math.abs(size.x*1000-f.w)<.01,`${f.id}: width`);
    assert.ok(Math.abs(size.z*1000-f.d)<.01,`${f.id}: depth`);
    assert.ok(Math.abs(center.x*1000)<.01 && Math.abs(center.z*1000)<.01,`${f.id}: center`);
    g.traverse(o=>o.geometry?.dispose());
  }
});

test('measured radiator is 1100 x 1020 x 150 mm and leaves 600 mm between its exterior and the bed',async()=>{
  const build=await builder();
  const bounds=id=>{
    const f=doc.state.furniture.find(f=>f.id===id),g=build(f);
    g.position.set(f.cx/1000,(f.scanElevation || 0)/1000,f.cy/1000);g.rotation.set(0,-f.rot*Math.PI/180,0);
    const b=new THREE.Box3().setFromObject(g,true);g.traverse(o=>o.geometry?.dispose());return b;
  };
  const rad=bounds('bed-b-radiator'),bed=bounds('source-furniture-02'),cab=bounds('source-furniture-07');
  const size=rad.getSize(new THREE.Vector3()),wall=doc.plan.walls[42][0];
  for(const [actual,expected] of [[size.x*1000,150],[size.y*1000,1020],[size.z*1000,1100],[wall-bed.max.x*1000,750],[(rad.min.x-bed.max.x)*1000,600],[(rad.min.x-cab.max.x)*1000,50],[rad.max.x*1000,wall]]) assert.ok(Math.abs(actual-expected)<.01,`${actual} vs ${expected}`);
  assert.ok(rad.min.z*1000>=doc.plan.bedroomBSpec.top);
  assert.ok(rad.max.z*1000<=doc.plan.walls[42][3]);
});
