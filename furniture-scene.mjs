// One scene node per furniture ID. Moving a piece updates its transform only.
// The shape builder consumes dimensions, material and type-specific options.
export class FurnitureScene {
  constructor(group, build, place) {
    this.group = group;
    this.build = build;
    this.place = place;
    this.entries = new Map();
  }

  node(id) {
    return this.entries.get(id)?.node;
  }

  remove(id) {
    const node = this.node(id);
    node.traverse(child => child.geometry?.dispose());
    this.group.remove(node);
    this.entries.delete(id);
  }

  sync(items) {
    const ids = new Set(items.map(item => item.id));
    let changed = false;
    for (const id of this.entries.keys()) {
      if (!ids.has(id)) {
        this.remove(id);
        changed = true;
      }
    }
    for (const item of items) {
      const { id, cx, cy, rot, scanElevation, name, showDimensions, ...shape } = item;
      const signature = JSON.stringify(shape);
      let entry = this.entries.get(id);
      if (entry?.signature !== signature) {
        if (entry) this.remove(id);
        const node = this.build(item);
        entry = { signature, node };
        this.entries.set(id, entry);
        this.group.add(node);
        changed = true;
      }
      this.place(entry.node, item);
    }
    return changed;
  }
}
