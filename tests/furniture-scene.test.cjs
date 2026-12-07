const {test} = require('node:test');
const assert = require('node:assert/strict');
const THREE = require('./geometry-runtime/node_modules/three/build/three.cjs');

test('dragging retains geometry, resizing replaces one mesh, removing disposes it', async () => {
  const {FurnitureScene} = await import('../furniture-scene.mjs');
  let builds = 0, disposed = 0;
  const group = new THREE.Group();
  const scene = new FurnitureScene(group, () => {
    builds++;
    const node = new THREE.Mesh(new THREE.BoxGeometry());
    node.geometry.addEventListener('dispose', () => disposed++);
    return node;
  }, (node, item) => node.position.x = item.cx);
  const desk = {id:'desk', cx:10, w:900}, bed = {id:'bed', cx:15, w:1500};
  scene.sync([desk,bed]);
  const originalBed = scene.node('bed');
  scene.sync([{...desk,cx:50,rot:90},bed]);
  assert.equal(builds,2);
  assert.equal(scene.node('desk').position.x,50);
  scene.sync([{...desk,w:1100},bed]);
  assert.equal(builds,3);
  assert.equal(disposed,1);
  assert.equal(scene.node('bed'),originalBed);
  scene.sync([bed]);
  assert.deepEqual(group.children,[originalBed]);
  assert.equal(disposed,2);
});
