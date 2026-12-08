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
test('explicitly mounted storage wall AC fits its 2400 to 2700 mm elevation without a second legacy offset',async()=>{
  const build=await builder(),current=JSON.parse(fs.readFileSync(path.join(root,'floorplans/home-renovation.json'),'utf8')),f=current.state.furniture.find(f=>f.id==='store-wall-ac'),g=build(f);
  g.position.set(f.cx/1000,f.scanElevation/1000,f.cy/1000);g.rotation.set(0,-f.rot*Math.PI/180,0);
  const b=new THREE.Box3().setFromObject(g,true);
  for(const [value,expected]of [[b.min.y*1000,2400],[b.max.y*1000,2700],[b.max.z*1000,current.plan.storageDepthSpec.southFinishedFace],[(b.max.x-b.min.x)*1000,900]])assert.ok(Math.abs(value-expected)<.02,`${value} vs ${expected}`);
  g.traverse(o=>o.geometry?.dispose());
});

test('all 85 saved furniture models match their declared outer width, depth and center',async()=>{
  const build=await builder();
  assert.equal(doc.state.furniture.length,85);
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
  assert.ok(rad.min.z*1000>=doc.plan.bedroomBSpec.top-.01);
  assert.ok(rad.max.z*1000<=doc.plan.walls[42][3]+.01);
});

test('window chest and three sockets meet actual wall faces, floor and measured upper heights in 3D',async()=>{
  const build=await builder(),{left,bottom}=doc.plan.bedroomBSpec;
  for(const f of doc.state.furniture.filter(f=>f.id==='bed-b-window-chest' || f.id.startsWith('bed-b-corner-socket-'))){
    const g=build(f);g.position.set(f.cx/1000,f.scanElevation/1000,f.cy/1000);g.rotation.set(0,-f.rot*Math.PI/180,0);
    const b=new THREE.Box3().setFromObject(g,true),size=b.getSize(new THREE.Vector3());
    assert.ok(Math.abs(b.min.x*1000-left)<.01,f.id+' wall contact');
    if(f.id==='bed-b-window-chest'){
      for(const [actual,expected] of [[size.x*1000,550],[size.z*1000,1100],[size.y*1000,930],[b.max.z*1000,bottom],[b.min.y*1000,0]])assert.ok(Math.abs(actual-expected)<.01,`${actual} vs ${expected}`);
    }else{assert.ok(Math.abs(b.max.y*1000-370)<.01);assert.ok(b.max.z*1000<=bottom+.01);}
    g.traverse(o=>o.geometry?.dispose());
  }
});

test('all electrical fixtures use upper-edge heights, with 100 mm bedside switch clearances in 3D',async()=>{
  const build=await builder(),bed=doc.state.furniture.find(f=>f.id==='source-furniture-02');
  for(const f of doc.state.furniture.filter(f=>f.electricalPoint)){
    const g=build(f);g.position.set(f.cx/1000,f.scanElevation/1000,f.cy/1000);g.rotation.set(0,-f.rot*Math.PI/180,0);
    const b=new THREE.Box3().setFromObject(g,true),center=b.getCenter(new THREE.Vector3());
    assert.ok(Math.abs(center.y*1000-f.requestedCenterHeight)<.01,f.id);
    assert.ok(Math.abs(b.max.y*1000-f.requestedMountHeight)<.01,`${f.id}: upper edge`);
    if(f.type==='bedSwitch2'){
      const edge=f.cx<bed.cx?b.max.x*1000:b.min.x*1000;
      const bedEdge=f.cx<bed.cx?bed.cx-bed.w/2:bed.cx+bed.w/2;
      assert.ok(Math.abs(Math.abs(edge-bedEdge)-100)<.01);
    }
    g.traverse(o=>o.geometry?.dispose());
  }
});
test('each reading light emits only when its own powered flag is enabled',async()=>{
  const build=await builder(),f=doc.state.furniture.find(f=>f.id==='bed-b-left-reading');
  for(const powered of [false,true]){
    const g=build({...f,powered}),lights=[];g.traverse(o=>{if(o.isPointLight)lights.push(o);});
    assert.equal(lights.length,1);assert.equal(lights[0].intensity>0,powered);
    g.traverse(o=>o.geometry?.dispose());
  }
});

test('main-light switching affects bedroom B only and keeps other rooms lit',()=>{
  const lamps=new THREE.Group();
  for(const room of ['BED_B','LIVING']){
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(.22,.22,.02),new THREE.MeshStandardMaterial({emissive:'#fff2d6'})),light=new THREE.PointLight();
    mesh.userData.room=light.userData.room=room;lamps.add(mesh,light);
  }
  const state={bedroomBMainOn:false},ctx=vm.createContext({THREE,lampG:lamps,state,activePlan:doc.plan,opt:{hour:10,night:true},sun:new THREE.DirectionalLight(),hemi:new THREE.HemisphereLight(),scene:{},ground:new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshStandardMaterial()),renderer:{},matCache:new Map(),envK:1,$:()=>({})});
  const start=html.indexOf('function applyLight(){'),end=html.indexOf('\n}',start)+2;
  vm.runInContext(html.slice(start,end),ctx);vm.runInContext('applyLight()',ctx);
  assert.equal(lamps.children[1].intensity,0);assert.equal(lamps.children[0].material.emissiveIntensity,0);
  assert.equal(lamps.children[3].intensity,6);
  state.bedroomBMainOn=true;vm.runInContext('applyLight()',ctx);
  assert.equal(lamps.children[1].intensity,6);assert.equal(lamps.children[3].intensity,6);
  assert.match(html,/lamp\.userData\.room=r\.id/);assert.match(html,/pl\.userData\.room=r\.id/);
  lamps.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
});

test('socket geometry has five visible holes and physical switch keys have distinct click targets and pressed states',async()=>{
  const build=await builder();
  for(const f of doc.state.furniture.filter(f=>f.type==='bedSocket')){
    const g=build(f),holes=[];g.traverse(o=>{if(o.userData.socketHole)holes.push(o);});assert.equal(holes.length,5);
    g.traverse(o=>o.geometry?.dispose());
  }
  const original=doc.state.furniture.find(f=>f.id==='bed-b-left-switch');
  for(const on of [false,true]){
    const g=build({...original,switchStates:[on,!on]});g.position.set(0,0,0);g.rotation.set(0,0,0);g.updateMatrixWorld(true);
    const keys=[];g.traverse(o=>{if(o.userData.bedSwitchId)keys.push(o);});assert.equal(keys.length,2);
    for(let i=0;i<2;i++){
      const key=keys[i],p=key.getWorldPosition(new THREE.Vector3());
      assert.equal(key.userData.bedSwitchId,original.id);assert.equal(key.userData.bedSwitchKey,i);assert.equal(key.userData.pressed,i===0?on:!on);
      assert.equal(key.rotation.x<0,key.userData.pressed);
      const ray=new THREE.Raycaster(new THREE.Vector3(p.x,p.y,1),new THREE.Vector3(0,0,-1));
      const hit=ray.intersectObject(g,true).find(h=>h.object.userData.bedSwitchId);
      assert.equal(hit.object.userData.bedSwitchKey,i);
    }
    g.traverse(o=>o.geometry?.dispose());
  }
});
