const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
function app(initial={}){
  const storage=new Map(Object.entries(initial)),nodes=new Map(),notices=[];
  const node=key=>{if(!nodes.has(key)) nodes.set(key,{value:'',classList:{remove(){},toggle(){}},setAttribute(){}});return nodes.get(key);};
  const ctx=vm.createContext({localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
    document:{querySelector:node,querySelectorAll:()=>[]},matchMedia:()=>({matches:false}),window:{},notices});
  const run=code=>vm.runInContext(code,ctx);
  run(classic.slice(0,classic.indexOf('/* ======================= 颜色')));
  run(classic.slice(classic.indexOf('/* ======================= 机电点位：交互'),classic.indexOf('function renderAll(){')));
  run(`let switching=false,viewMode='2d',drag=null,libDrag=null;const touches=new Map();
    const is3D=()=>viewMode==='3d';async function setView(m){viewMode=m;}
    function renderAll(){}function renderPanel(){}function buildMepLibrary(){}function closeDrawers(){}
    function renderMep(){}function renderSel(){}function select(s){ui.sel=s;}
    function setTool(t){ui.tool=t;}function toast(s){notices.push(s);}
    function renderPlanOptions(){}function renderOpenings(){}function renderDims(){}function fitView(){}`);
  run(classic.slice(classic.indexOf('async function switchPlan('),classic.indexOf("$('#planSelect').onchange")));
  return {run,storage,nodes,notices,json:code=>JSON.parse(run('JSON.stringify('+code+')'))};
}
function simplePlan(run){
  run(`const p={...copyData(activePlan),ceilingHeight:2.8,windows:[],walls:[[0,-100,3000,0,'n'],[-100,0,0,3000,'n']]};`);
}

test('old arrangements gain an empty MEP model without changing furniture or rooms',()=>{
  const {run,json}=app();
  const before=json('state.furniture');
  run(`const legacy=copyData(state);delete legacy.mep;state=fixState(legacy);`);
  assert.deepEqual(json('state.furniture'),before);
  assert.deepEqual(json('state.mep'),{version:1,devices:[],routes:[],connections:[],systems:[],circuits:[],controls:[],zones:[]});
  assert.equal(run('exportPlanDocument().version'),3);
});

test('every device type has valid dimensions, mounting heights and ports at varying ceiling heights',()=>{
  const {run}=app();
  for(const height of [1,2.8,3.3,5]){
    assert.equal(run(`Object.keys(MEP_CATALOG).every(type=>{const p={...activePlan,ceilingHeight:${height}},d=createMepDevice(type,8000,6000,p);return validMep({...emptyMep(),devices:[d]},p) && mepPorts(d).every(p=>p.at.every(Number.isFinite));})`),true);
  }
  assert.equal(run(`createMepDevice('light',8000,6000,activePlan).z`),3270);
  assert.equal(run(`createMepDevice('drain',8000,6000,activePlan).z`),5);
});

test('orthogonal wall snapping produces a flush mount with a stable along-wall offset',()=>{
  const {run,json}=app();simplePlan(run);
  run(`const d=createMepDevice('socket',1000,30,p);`);
  assert.equal(run('d.y'),6);assert.equal(run('d.x'),1000);assert.equal(run('d.rot'),0);
  assert.equal(run('d.anchor.offset'),1000);
  assert.equal(run('validMep({...emptyMep(),devices:[d]},p)'),true);
  const anchor=json('d.anchor');
  run('p.walls.reverse();');
  assert.deepEqual(json('d.anchor'),anchor);
  assert.equal(run('validMep({...emptyMep(),devices:[d]},p)'),true);
  assert.equal(run('mepAnchoredPose(d,d.anchor,p).x'),1000);
});

test('diagonal walls use their real polygon faces and keep the device outside the wall',()=>{
  const {run}=app();
  run(`const p={...copyData(activePlan),walls:[segmentWall([0,0],[2000,2000],200,'n')]};
    const d=createMepDevice('socket',900,1100,p);const pose=mepAnchoredPose(d,d.anchor,p);`);
  assert.equal(run('!!d.anchor'),true);
  assert.equal(run('Math.abs((d.rot%90)-45)<1e-6'),true);
  assert.equal(run('pointInPoly(d.x,d.y,mepWallPolygon(p.walls[0]))'),false);
  assert.equal(run('validMep({...emptyMep(),devices:[d]},p)'),true);
});

test('wall mounting excludes demolished walls, curbs and walls below the device',()=>{
  const {run}=app();simplePlan(run);
  assert.equal(run(`createMepDevice('socket',1000,20,p,[],['w0']).anchor`),null);
  assert.equal(run(`createMepDevice('socket',1000,20,{...p,walls:[[0,-100,3000,0,'low',null,.05]]}).anchor`),null);
  assert.equal(run(`createMepDevice('switch',1000,20,{...p,walls:[[0,-100,3000,0,'n',null,1]]}).anchor`),null);
  assert.equal(run(`createMepDevice('socket',1600,20,{...p,walls:[[0,-100,900,0,'n'],[2000,-100,3000,0,'n']]}).anchor`),null);
});

test('ports transform with device position and rotation',()=>{
  const {run,json}=app();
  run(`const d=createMepDevice('wallAC',8000,6000,activePlan);d.anchor=null;d.x=1000;d.y=2000;d.z=2300;d.rot=90;`);
  const ports=json('mepPorts(d)');
  assert.deepEqual(ports.find(p=>p.id==='liquid').at,[1000,2400,2300]);
  assert.deepEqual(ports.find(p=>p.id==='gas').at,[980,2400,2300]);
  assert.equal(ports.find(p=>p.id==='drain').at[2],2200);
});

test('numbering is unique across related types and copy creates independent identity',()=>{
  const {run}=app();
  run(`addMep('switch',8000,6000);addMep('switch2',8100,6000);duplicateMep();`);
  assert.equal(run('state.mep.devices.map(d=>d.code).join(",")'),'SW-01,SW-02,SW-03');
  assert.equal(run('new Set(state.mep.devices.map(d=>d.id)).size'),3);
  assert.equal(run('validMep(state.mep,activePlan)'),true);
});

test('device placement, copy and delete participate in undo/redo',()=>{
  const {run}=app();
  run(`addMep('coldWater',8000,6000);duplicateMep();deleteMep();`);
  assert.equal(run('state.mep.devices.length'),1);
  run('undo();');assert.equal(run('state.mep.devices.length'),2);
  run('undo();');assert.equal(run('state.mep.devices.length'),1);
  run('undo();');assert.equal(run('state.mep.devices.length'),0);
  assert.equal(run('ui.sel'),null);
  run('redo();redo();');assert.equal(run('state.mep.devices.length'),2);
});

test('locking blocks add, copy, rotation and deletion',()=>{
  const {run}=app();run(`addMep('light',8000,6000);const before=snap();ui.mepLocked=true;duplicateMep();rotateMep(90);deleteMep();addMep('socket',8000,6000);`);
  assert.equal(run('snap()===before'),true);
  assert.equal(run('undoStack.length'),1);
});

test('MEP data survives reload, explicit save and per-layout switching',async()=>{
  const first=app();
  first.run(`addMep('socket',8000,6000);getMep(ui.sel.id).z=450;saveCurrentPlan();`);
  assert.equal(JSON.parse(first.storage.get('huxing-snapshot-img-0914-v1')).state.mep.devices[0].z,450);
  await first.run(`switchPlan('original');`);
  assert.equal(first.run('state.mep.devices.length'),0);
  first.run(`addMep('light',8000,6000);`);
  await first.run(`switchPlan('img-0914');`);
  assert.equal(first.run('state.mep.devices[0].type'),'socket');
  assert.equal(first.run('state.mep.devices[0].z'),450);
  const reopened=app(Object.fromEntries(first.storage));
  assert.equal(reopened.run('state.mep.devices[0].z'),450);
});

test('v3 JSON round trips MEP data and v2 files remain importable',async()=>{
  const {run,json}=app();
  run(`addMep('socket',8000,6000);const doc=exportPlanDocument();`);
  const expected=json('doc.state.mep');
  await run(`switchPlan('original');`);await run('importPlanDocument(doc);');
  assert.deepEqual(json('state.mep'),expected);
  run(`const v2=copyData(doc);v2.version=2;delete v2.state.mep;`);
  await run('importPlanDocument(v2);');assert.equal(run('state.mep.devices.length'),0);
});

test('invalid imports are rejected before modifying the layout, catalog or local storage',async()=>{
  const {run,storage}=app();run(`addMep('socket',8000,6000);const original=snap();const doc=exportPlanDocument();doc.plan.ceilingHeight=3.5;`);
  const before=JSON.stringify([...storage]);
  for(const mutation of [
    `d.z=-1`, `d.z=9999`, `d.x=null`, `d.type='missing'`, `d.code='<script>'`, `d.anchor={wallKey:'missing',edgeKey:'missing',offset:0}`,
    `bad.state.mep.devices.push(copyData(d))`, `bad.state.mep.routes.push({id:'unsupported'})`, `bad.version=99`
  ]){
    run(`var bad=copyData(doc);var d=bad.state.mep.devices[0];${mutation};`);
    await assert.rejects(()=>run('importPlanDocument(bad)'));
    assert.equal(run('snap()===original'),true);
    assert.equal(JSON.stringify([...storage]),before);
  }
});

test('duplicate codes, dangling anchors, mismatched geometry and out-of-floor drains fail validation',()=>{
  const {run}=app();simplePlan(run);
  run(`const d=createMepDevice('socket',1000,20,p);`);
  for(const change of [`d.x+=2`,`d.rot=90`,`d.w=4000`,`d.anchor.offset=-1`]){
    assert.equal(run(`(()=>{const q=copyData(d);const check=d=>{${change}};check(q);return validMep({...emptyMep(),devices:[q]},p);})()`),false);
  }
  assert.equal(run(`(()=>{const f=createMepDevice('drain',8000,6000,p);f.z=500;return validMep({...emptyMep(),devices:[f]},p);})()`),false);
});

test('real property handlers apply heights and along-wall edits and reject duplicate codes atomically',()=>{
  const {run,nodes}=app();simplePlan(run);
  run(`activePlan=p;state.mep.devices=[createMepDevice('socket',1000,20,p),createMepDevice('socket',1400,20,p,[{code:'SO-01'}])];
    const d=state.mep.devices[0];bindMepPanel(d);`);
  nodes.get('#mZ').onchange({target:{value:'500'}});
  assert.equal(run('d.z'),500);
  nodes.get('#mAlong').onchange({target:{value:'1250'}});
  assert.equal(run('d.x'),1250);assert.equal(run('d.anchor.offset'),1250);
  const before=run('snap()');
  nodes.get('#mCode').onchange({target:{value:'SO-02'}});
  assert.equal(run('snap()'),before);
  nodes.get('#mZ').onchange({target:{value:'99999'}});
  assert.equal(run('snap()'),before);
});


test('window masonry accepts low water points while excluding glazing at switch height',()=>{
  const {run}=app();
  run(`const p={...activePlan,walls:[],windows:[{a:[0,0],b:[2000,0],t:200,sill:1,head:3.3}]};
    const cold=createMepDevice('coldWater',1000,120,p);const sw=createMepDevice('switch',1000,120,p);`);
  assert.equal(run('!!cold.anchor'),true);assert.equal(run('sw.anchor'),null);
  assert.equal(run('validMep({...emptyMep(),devices:[cold]},p)'),true);
});

test('device resizing scales port locations along with its geometry',()=>{
  const {run}=app();
  run(`const d=createMepDevice('wallAC',8000,6000,activePlan);d.anchor=null;d.x=1000;d.y=2000;d.w=450;d.h=600;d.rot=0;`);
  assert.equal(run(`mepPorts(d).find(p=>p.id==='liquid').at[0]`),1200);
  assert.equal(run(`mepPorts(d).find(p=>p.id==='drain').at[2]`),2150);
});


test('keyboard nudges preserve wall offsets along the face and detach across it',()=>{
  const {run}=app();simplePlan(run);run(`activePlan=p;const d=createMepDevice('socket',1000,20,p);nudgeMep(d,10,0);`);
  assert.equal(run('d.anchor.offset'),1010);assert.equal(run('d.y'),6);
  run('nudgeMep(d,0,10);');assert.equal(run('d.anchor'),null);assert.equal(run('d.y'),16);
});

test('cancelling a MEP drag restores position and attachment without adding undo history',()=>{
  const {run}=app();simplePlan(run);
  run(`activePlan=p;state.mep.devices=[createMepDevice('socket',1000,20,p)];const original=snap();
    drag={kind:'mepMove',before:original,moved:true};state.mep.devices[0].x=1900;state.mep.devices[0].anchor=null;`);
  run(classic.slice(classic.indexOf('function endDrag('),classic.indexOf("svg.addEventListener('pointerdown'")));
  run('endDrag(true);');
  assert.equal(run('snap()===original'),true);assert.equal(run('undoStack.length'),0);
});

test('3D synchronization updates only changed points and rebuilds when the plan origin changes',()=>{
  const {run}=app();
  run(`addMep('light',8000,6000);addMep('socket',8500,6000);
    const mepMeshes=new Map();let OX=0,OY=0,anim=null,selKey=null,builds=0,removed=0,disposed=0;
    const opt={mode:'orbit'},mepG={add(){},remove(){removed++;}};
    function buildMepDevice(d){builds++;return {g:{visible:true,traverse(fn){fn({geometry:{dispose(){disposed++;}}});}},label:{visible:true,element:{remove(){}}}};}`);
  run(html.slice(html.indexOf('function syncMep(){'),html.indexOf('function buildLabels(){')));
  run('syncMep();');assert.equal(run('builds'),2);
  run('syncMep();');assert.equal(run('builds'),2);
  run('state.mep.devices[0].z-=50;syncMep();');assert.equal(run('builds'),3);assert.equal(run('removed'),1);
  run(`ui.mepVisible.power=false;syncMep();`);
  assert.equal(run('[...mepMeshes.values()].every(e=>!e.g.visible && !e.label.visible)'),true);
  run('OX=500;syncMep();');assert.equal(run('builds'),5);
  run('state.mep.devices=[];syncMep();');assert.equal(run('mepMeshes.size'),0);assert.equal(run('disposed'),5);
});


test('disabling wall snap applies consistently when placing and dragging MEP points',()=>{
  const {run}=app();simplePlan(run);
  run(`activePlan=p;ui.layers.wallSnap=false;addMep('socket',1000,20);const d=state.mep.devices[0];`);
  assert.equal(run('d.anchor'),null);assert.equal(run('d.y'),20);
  run('moveMep(d,1200,30);');assert.equal(run('d.anchor'),null);assert.equal(run('d.y'),30);
});

test('bathroom legacy saves gain the component once and preserve other MEP points and furniture edits',async()=>{
  const first=app();await first.run(`switchPlan('bathroom-1800-1700');`);
  first.run(`state.planRevision=13;state.mep.devices=[];addMep('hotWater',30,1500);state.furniture[0].cx=840;save();`);
  const reopened=app(Object.fromEntries(first.storage));
  assert.equal(reopened.run(`state.mep.devices.filter(d=>d.id==='mep-wc-drain').length`),1);
  assert.equal(reopened.run(`state.mep.devices.some(d=>d.type==='hotWater')`),true);
  assert.equal(reopened.run('state.furniture[0].cx'),840);
  assert.equal(reopened.run(`validMep(state.mep,activePlan)`),true);
  reopened.run(`const drain=getMep('mep-wc-drain');Object.assign(drain,{x:900,y:1300,w:150,d:150});save();`);
  const moved=app(Object.fromEntries(reopened.storage));
  assert.equal(moved.run(`getMep('mep-wc-drain').x`),900);
  assert.equal(moved.run(`getMep('mep-wc-drain').w`),150);
  moved.run(`ui.sel={kind:'mep',id:'mep-wc-drain'};deleteMep();save();`);
  const deleted=app(Object.fromEntries(moved.storage));
  assert.equal(deleted.run(`state.mep.devices.some(d=>d.id==='mep-wc-drain')`),false);
});

test('the drain uses the normal component lifecycle and annotations follow edits, visibility and deletion',async()=>{
  const {run,json}=app();await run(`switchPlan('bathroom-1800-1700');`);
  assert.equal(run(`!!activePlan.pipes?.some(p=>p.id==='wc-drain')`),false);
  assert.equal(run(`getMep('mep-wc-drain').x-getMep('mep-wc-drain').w/2`),305);
  assert.equal(run(`getMep('mep-wc-drain').y-800`),380);
  run(`ui.sel={kind:'mep',id:'mep-wc-drain'};mutate(()=>Object.assign(getMep('mep-wc-drain'),{x:600,y:1400,w:200,d:200}));`);
  const annotations=json('resolvedPlanAnnotations(activePlan,state.mep)');
  assert.equal(annotations.find(a=>a.mepDimension==='left').label,'500');
  assert.equal(annotations.find(a=>a.mepDimension==='curb').label,'600');
  assert.equal(annotations.find(a=>a.mepDimension==='label').label,'下水口 Φ200');
  run('deleteMep();');assert.equal(run(`resolvedPlanAnnotations(activePlan,state.mep).some(a=>a.mepId)`),false);
  run('undo();');assert.equal(run(`getMep('mep-wc-drain').x`),600);
  const roundTrip=json('exportPlanDocument()');assert.equal(roundTrip.state.mep.devices[0].type,'drain');
});

test('a migrated default drain gets a unique code when an older arrangement already uses FD-01',async()=>{
  const first=app();await first.run(`switchPlan('bathroom-1800-1700');`);
  first.run(`state.planRevision=13;state.mep.devices=[];addMep('drain',900,500);save();`);
  const reopened=app(Object.fromEntries(first.storage));
  assert.equal(reopened.run(`getMep('mep-wc-drain').code`),'FD-02');
  assert.equal(reopened.run(`validMep(state.mep,activePlan)`),true);
});

test('the committed bathroom snapshot and JSON import use the same editable drain defaults',async()=>{
  const {run,json}=app();const doc=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/bathroom-1800-1700.json'),'utf8'));
  await run(`importPlanDocument(${JSON.stringify(doc)});`);
  assert.equal(run('PLAN_ID'),'bathroom-1800-1700');
  assert.deepEqual(json('state.mep'),doc.state.mep);
  assert.deepEqual(json('activePlan.mep'),doc.plan.mep);
  assert.equal(run('state.mep.devices[0].w'),130);
});

test('legacy bathroom exports convert the old pipe to one editable drain and keep the saved layout',async()=>{
  const {run}=app();await run(`switchPlan('bathroom-1800-1700');`);
  run(`const doc=exportPlanDocument();doc.version=2;doc.plan.revision=13;doc.state.planRevision=13;
    delete doc.plan.mep;delete doc.state.mep;
    doc.plan.pipes=[{id:'wc-drain',cx:370,cy:1180,outerDiameter:130,wallThickness:3,height:0,color:'#c8cdd0'}];
    doc.plan.annotations.forEach(a=>{delete a.id;delete a.mepId;delete a.mepDimension;});
    doc.state.furniture[0].cx=835;`);
  await run('importPlanDocument(doc);');
  assert.equal(run('PLAN_ID'),'bathroom-1800-1700');
  assert.equal(run('state.furniture[0].cx'),835);
  assert.equal(run(`getMep('mep-wc-drain').w`),130);
  assert.equal(run('activePlan.pipes'),undefined);
});
