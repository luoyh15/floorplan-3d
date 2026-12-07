const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const THREE=require('./geometry-runtime/node_modules/three/build/three.cjs');
const helper=import(pathToFileURL(path.join(__dirname,'../share-scene.mjs')).href);

test('model sharing keeps multi-material wall faces, furniture transforms and metric dimensions',async()=>{
  const {createShareScene,disposeShareScene}=await helper;
  const architecture=new THREE.Group(),furniture=new THREE.Group();
  architecture.scale.y=.001;furniture.scale.y=.001;furniture.visible=false;
  const wall=new THREE.Mesh(new THREE.BoxGeometry(4,2.8,.1),Array.from({length:6},(_,i)=>new THREE.MeshStandardMaterial({color:i%2?'white':'gray'})));
  wall.position.y=1.4;architecture.add(wall);
  const item=new THREE.Group();item.position.set(.8,.1,-.5);item.rotation.y=Math.PI/2;item.scale.y=1.9;
  item.add(new THREE.Mesh(new THREE.BoxGeometry(1.33,1,.6),new THREE.MeshStandardMaterial()));furniture.add(item);
  const scene=createShareScene(THREE,[architecture,furniture]);
  const meshes=[];scene.traverse(o=>{if(o.isMesh) meshes.push(o);});
  assert.equal(meshes.length,7);assert.ok(meshes.every(m=>!Array.isArray(m.material)));
  assert.equal(meshes.slice(0,6).reduce((n,m)=>n+m.geometry.index.count,0),36);
  const size=new THREE.Box3().setFromObject(scene.children[0]).getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.y-2.8)<1e-5);assert.ok(Math.abs(size.x-4)<1e-5);
  const bounds=new THREE.Box3().setFromObject(scene.children[1]);
  assert.ok(Math.abs(bounds.max.y-bounds.min.y-1.9)<1e-5);
  assert.ok(Math.abs(bounds.getCenter(new THREE.Vector3()).x-.8)<1e-5);
  assert.equal(architecture.scale.y,.001);assert.equal(furniture.visible,false);
  assert.notEqual(meshes[0].geometry,wall.geometry);disposeShareScene(scene);
});

test('model sharing slices non-indexed material groups and excludes view helpers',async()=>{
  const {createShareScene}=await helper;
  const root=new THREE.Group(),geometry=new THREE.BoxGeometry(1,1,1).toNonIndexed();
  root.add(new THREE.Mesh(geometry,Array.from({length:6},()=>new THREE.MeshStandardMaterial())));
  root.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry),new THREE.LineBasicMaterial()));
  const marker=new THREE.Mesh(new THREE.CircleGeometry(.1),new THREE.MeshBasicMaterial());marker.userData.exportIgnore=true;root.add(marker);
  const scene=createShareScene(THREE,[root]);let vertices=0,meshes=0;
  scene.traverse(o=>{if(o.isMesh){meshes++;vertices+=o.geometry.attributes.position.count;assert.equal(o.geometry.index,null);}});
  assert.equal(meshes,6);assert.equal(vertices,36);
});
