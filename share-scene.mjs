// USDZExporter accepts one material per mesh. Split grouped geometry without
// changing the live editor, and leave labels and view helpers out of the model.
export function createShareScene(THREE, roots) {
  const materials = new Map();
  function materialFor(source) {
    if (!source || source.visible === false) return null;
    if (materials.has(source)) return materials.get(source);
    let material;
    if (source.isMeshStandardMaterial) material = source.clone();
    else if (source.isMeshBasicMaterial) material = new THREE.MeshStandardMaterial({
      color: source.color, map: source.map, alphaMap: source.alphaMap,
      opacity: source.opacity, transparent: source.transparent, side: source.side,
      roughness: 1, metalness: 0
    });
    else throw Error('模型包含暂不支持的材质，未能完整导出。');
    materials.set(source, material);
    return material;
  }
  function section(source, start, count) {
    const geometry = source.clone();
    if (source.index) {
      geometry.setIndex(new THREE.BufferAttribute(source.index.array.slice(start, start + count), 1));
    } else {
      for (const [key, attribute] of Object.entries(source.attributes)) {
        const array = attribute.isInterleavedBufferAttribute ? attribute.data.array : attribute.array;
        const values = new array.constructor(count * attribute.itemSize);
        for (let i = 0; i < count; i++) for (let j = 0; j < attribute.itemSize; j++) {
          const offset = attribute.isInterleavedBufferAttribute
            ? (start + i) * attribute.data.stride + attribute.offset + j
            : (start + i) * attribute.itemSize + j;
          values[i * attribute.itemSize + j] = array[offset];
        }
        geometry.setAttribute(key, new THREE.BufferAttribute(values, attribute.itemSize, attribute.normalized));
      }
    }
    geometry.clearGroups(); geometry.setDrawRange(0, Infinity);
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    return geometry;
  }
  function clone(source, root = false) {
    if (source.userData.exportIgnore || (!root && !source.visible && !source.userData.walkOnly)) return null;
    if (!source.isMesh && !source.isGroup && !source.isScene && source.type !== 'Object3D') return null;
    let target;
    if (source.isMesh) {
      if (Array.isArray(source.material)) {
        target = new THREE.Group();
        const groups = source.geometry.groups.length ? source.geometry.groups
          : [{start: 0, count: source.geometry.index?.count ?? source.geometry.attributes.position.count, materialIndex: 0}];
        for (const group of groups) {
          const material = materialFor(source.material[group.materialIndex]);
          if (material && group.count > 0) target.add(new THREE.Mesh(section(source.geometry, group.start, group.count), material));
        }
      } else {
        const material = materialFor(source.material);
        if (!material) return null;
        target = new THREE.Mesh(source.geometry.clone(), material);
        if (!target.geometry.attributes.normal) target.geometry.computeVertexNormals();
      }
    } else target = new THREE.Group();
    target.name = source.name;
    target.position.copy(source.position); target.quaternion.copy(source.quaternion); target.scale.copy(source.scale);
    if (!source.matrixAutoUpdate) {
      source.matrix.decompose(target.position, target.quaternion, target.scale);
    }
    if (root) target.scale.y = 1; // View transition growth never changes exported dimensions.
    for (const child of source.children) {
      const copy = clone(child);
      if (copy) target.add(copy);
    }
    return target;
  }
  const scene = new THREE.Scene();
  for (const root of roots) {
    const copy = clone(root, true);
    if (copy) scene.add(copy);
  }
  scene.updateMatrixWorld(true);
  return scene;
}

export function disposeShareScene(scene) {
  const materials = new Set();
  scene.traverse(object => {
    object.geometry?.dispose();
    if (object.material) materials.add(object.material);
  });
  // Textures are shared with the editor; dispose only our material/geometry copies.
  for (const material of materials) material.dispose();
}
