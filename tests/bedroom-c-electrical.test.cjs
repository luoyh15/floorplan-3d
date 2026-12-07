const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT||path.join(__dirname,'..'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),p=doc.plan,html=fs.readFileSync(path.join(root,'index.html'),'utf8');
function app(saved){const data=new Map([['huxing-active-plan-v1',p.id]]);if(saved)data.set('huxing-design-'+p.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({}),querySelectorAll:()=>[]},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}}),script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expr=>JSON.parse(vm.runInContext('JSON.stringify('+expr+')',ctx));}
const get=id=>doc.state.furniture.find(f=>f.id===id);
test('bedside rows start 100 mm from the bed, touch without gaps, have 850 mm upper edges and match the requested order on both sides',()=>{
  const bed=get('source-furniture-01');assert.equal(p.bedroomCElectrical.fixtureIds.length,18);
  for(const [side,sign,ends] of [['left',-1,['reading-switch','switch','socket-1','socket-2']],['right',1,['reading-switch','switch','socket-1','socket-2']]]){
    const row=ends.map(end=>get('bed-c-'+side+'-'+end));assert.ok(row.every(Boolean));
    assert.deepEqual(row.map(f=>f.type),['bedSwitch1','bedSwitch2','bedSocket','bedSocket']);
    assert.equal(Math.abs(row[0].cx-bed.cx)-bed.w/2-row[0].w/2,100);
    for(let i=0;i<row.length;i++){const f=row[i];assert.equal(f.scanElevation+f.scanHeight,850);assert.equal(f.cy-f.d/2,p.walls[23][3]);assert.equal(f.rot,0);if(i)assert.equal(sign*(f.cx-row[i-1].cx),(f.w+row[i-1].w)/2);}
    for(const f of row.filter(f=>f.type==='bedSocket')){assert.equal(f.socketKind,'five-hole');assert.equal(f.holeCount,5);assert.equal(f.supply,'always-on');}
    const lamp=get('bed-c-'+side+'-reading');assert.equal(lamp.scanElevation+lamp.scanHeight,1600);assert.equal(lamp.cx,get(side==='left'?'source-furniture-04':'source-furniture-05').cx);
  }
  assert.equal(get('bed-c-left-network'),undefined);assert.equal(get('bed-c-right-network'),undefined);
});
test('third two-gang control is outside the door on its left near bedroom B, 100 mm from the opening edge and upper edge at 1300 mm',()=>{
  const f=get('bed-c-entry-switch'),door=p.doors.find(d=>d.name==='卧室C门'),center=[(door.rect[0]+door.rect[2])/2,(door.rect[1]+door.rect[3])/2],delta=[f.cx-center[0],f.cy-center[1]],left=[door.o[1],-door.o[0]],outside=door.o.map(v=>-v);
  assert.ok(delta[0]*left[0]+delta[1]*left[1]>0);assert.ok(delta[0]*outside[0]+delta[1]*outside[1]>0);
  assert.equal(f.cy-f.w/2-door.rect[3],100);assert.equal(f.cx-f.d/2,p.walls[41][2]);assert.equal(f.rot,270);assert.equal(f.scanElevation+f.scanHeight,1300);
});
test('both circuits synchronize at all three two-gang switches while reading lamps remain independent and sockets/network stay always-on',()=>{
  const run=app(),passive=run("state.furniture.filter(f=>f.id.startsWith('bed-c-')&&['bedSocket','bedNetwork'].includes(f.type))"),switches=['bed-c-left-switch','bed-c-right-switch','bed-c-entry-switch'];
  for(const target of [0,1])for(const id of switches){assert.equal(run(`applyBedroomCSwitch(state,activePlan,'${id}',${target})`),true);for(const other of switches)assert.equal(run(`state.furniture.find(f=>f.id==='${other}').switchStates[${target}]`),run(target===0?'state.bedroomCMainOn':'state.bedroomCPassageOn'));}
  assert.equal(run('state.bedroomCMainOn'),false);assert.equal(run('state.bedroomCPassageOn'),false);assert.equal(run('state.bedroomBMainOn'),true);
  assert.equal(run("applyBedroomCSwitch(state,activePlan,'bed-c-left-reading-switch',0)"),true);assert.equal(run("state.furniture.find(f=>f.id==='bed-c-left-reading').powered"),true);assert.equal(run("state.furniture.find(f=>f.id==='bed-c-right-reading').powered"),false);
  run("applyBedroomCSwitch(state,activePlan,'bed-c-right-reading-switch',0)");assert.equal(run("state.furniture.find(f=>f.id==='bed-c-right-reading').powered"),true);assert.equal(run('state.bedroomCMainOn'),false);
  assert.deepEqual(run("state.furniture.filter(f=>f.id.startsWith('bed-c-')&&['bedSocket','bedNetwork'].includes(f.type))"),passive);assert.equal(run("applyBedroomCSwitch(state,activePlan,'bed-c-left-reading-switch',1)"),false);
  const fixture=p.bedroomCElectrical.passageFixture,door=p.doors.find(d=>d.name==='卧室C门');assert.equal(fixture.roomId,'BED_C');assert.equal(fixture.zoneId,'BED_C_PASSAGE');assert.equal(fixture.at[1],(door.rect[1]+door.rect[3])/2);assert.ok(run(`bedroomCFurnitureContains({cx:${fixture.at[0]},cy:${fixture.at[1]}},activePlan)`));
});
test('revision 31 adds all points once, preserves existing edits and persists both circuits and reading-light states across reloads',()=>{
  const run=app(),saved=run('state');saved.planRevision=31;saved.furniture=saved.furniture.filter(f=>!f.id.startsWith('bed-c-'));saved.furniture.find(f=>f.id==='source-furniture-01').cx+=17;saved.bedroomBMainOn=false;delete saved.bedroomCMainOn;delete saved.bedroomCPassageOn;
  const migrated=app(saved),actual=migrated('state');assert.equal(actual.furniture.length,doc.state.furniture.length);assert.equal(actual.furniture.find(f=>f.id==='source-furniture-01').cx,saved.furniture.find(f=>f.id==='source-furniture-01').cx);assert.equal(actual.bedroomBMainOn,false);
  assert.equal(migrated("applyBedroomCSwitch(state,activePlan,'bed-c-entry-switch',1)"),true);migrated("applyBedroomCSwitch(state,activePlan,'bed-c-left-reading-switch',0)");const edited=migrated('state');edited.furniture.find(f=>f.id==='bed-c-left-socket-1').cx+=12;
  assert.deepEqual(app(edited)('state'),edited);assert.equal(new Set(edited.furniture.map(f=>f.id)).size,edited.furniture.length);
});
test('3D ceiling circuits use separate main/passage states without switching the kitchen-side PASS_C room or bedroom B',async()=>{
  const THREE=require(require.resolve('three',{paths:[path.join(__dirname,'geometry-runtime')]})),lampG=new THREE.Group();
  for(const [room,zone] of [['BED_C',null],['BED_C','BED_C_PASSAGE'],['PASS_C',null],['BED_B',null]]){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(.2,.2,.02),new THREE.MeshStandardMaterial({emissive:'#fff2d6'})),light=new THREE.PointLight();for(const o of [mesh,light]){o.userData.room=room;if(zone)o.userData.lightingZone=zone;}lampG.add(mesh,light);}
  const state={bedroomCMainOn:false,bedroomCPassageOn:true,bedroomBMainOn:true},ctx=vm.createContext({THREE,lampG,state,activePlan:p,opt:{hour:10,night:true},sun:new THREE.DirectionalLight(),hemi:new THREE.HemisphereLight(),scene:{},ground:new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshStandardMaterial()),renderer:{},matCache:new Map(),envK:1,$:()=>({})}),start=html.indexOf('function applyLight(){'),end=html.indexOf('\n}',start)+2;vm.runInContext(html.slice(start,end),ctx);vm.runInContext('applyLight()',ctx);
  assert.equal(lampG.children[1].intensity,0);assert.equal(lampG.children[3].intensity,6);assert.equal(lampG.children[5].intensity,6);assert.equal(lampG.children[7].intensity,6);
  state.bedroomCMainOn=true;state.bedroomCPassageOn=false;vm.runInContext('applyLight()',ctx);assert.equal(lampG.children[1].intensity,6);assert.equal(lampG.children[3].intensity,0);assert.equal(lampG.children[5].intensity,6);
  lampG.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
});

test('revision 32 removes only the withdrawn left network module and preserves lighting states and all other points',()=>{
  const saved=app(doc.state)('state');saved.planRevision=32;saved.bedroomCMainOn=false;saved.bedroomCPassageOn=false;saved.furniture.find(f=>f.id==='bed-c-left-reading').powered=true;
  const removed={id:'bed-c-left-network',type:'bedNetwork',name:'左床头无线网络模块',cx:2404,cy:7230,w:86,d:12,rot:0,color:'#f5f3eb',scanHeight:86,scanElevation:764,electricalPoint:true},kept={...removed,id:'custom-network',name:'其他房间网络模块',cx:14000,cy:3500};saved.furniture.push(removed,kept);
  const actual=app(saved)('state');assert.equal(actual.furniture.some(f=>f.id===removed.id),false);assert.deepEqual(actual.furniture.find(f=>f.id===kept.id),kept);assert.equal(actual.bedroomCMainOn,false);assert.equal(actual.bedroomCPassageOn,false);assert.equal(actual.furniture.find(f=>f.id==='bed-c-left-reading').powered,true);assert.equal(actual.furniture.filter(f=>/^bed-c-(left|right)-socket-/.test(f.id)).length,4);assert.deepEqual(app(actual)('state'),actual);
});

test('three south-wall five-hole panels touch edge-to-edge at 370 mm upper height and leave exactly 100 mm to the window edge',()=>{
  const ids=['bed-c-south-socket-1','bed-c-south-socket-2','bed-c-south-socket-3'],row=ids.map(get).sort((a,b)=>a.cx-b.cx),window=p.windows.find(w=>w.id===p.bedroomCSouthSpec.windowId);
  assert.equal(window.a[0]-row.at(-1).cx-row.at(-1).w/2,100);assert.ok(row[0].cx-row[0].w/2>=p.walls[26][2]);
  for(let i=0;i<row.length;i++){const f=row[i];assert.equal(f.scanElevation+f.scanHeight,370);assert.equal(f.cy+f.d/2,p.walls[28][1]);assert.equal(f.rot,180);assert.equal(f.socketKind,'five-hole');assert.equal(f.holeCount,5);assert.equal(f.supply,'always-on');assert.ok(p.bedroomCElectrical.fixtureIds.includes(f.id));if(i)assert.equal(row[i-1].cx+row[i-1].w/2,f.cx-f.w/2);}
});
test('revision 33 inserts the south sockets once and retains later edits and socket removals',()=>{
  const saved=app(doc.state)('state');saved.planRevision=33;saved.furniture=saved.furniture.filter(f=>!f.id.startsWith('bed-c-south-socket-'));saved.bedroomCMainOn=false;saved.rooms.BED_C.mat='tile600';const actual=app(saved)('state');assert.equal(actual.furniture.length,doc.state.furniture.length);assert.equal(actual.furniture.filter(f=>f.id.startsWith('bed-c-south-socket-')).length,3);assert.equal(actual.bedroomCMainOn,false);assert.deepEqual(actual.rooms,saved.rooms);assert.deepEqual(app(actual)('state'),actual);
  actual.furniture.find(f=>f.id==='bed-c-south-socket-1').cx-=12;actual.furniture=actual.furniture.filter(f=>f.id!=='bed-c-south-socket-3');assert.deepEqual(app(actual)('state'),actual);
});

test('shared-wall low row is RJ45 plus two five-hole sockets at 370 mm, starting 100 mm from the passage lower face',()=>{
  const row=['bed-c-innerwall-data','bed-c-innerwall-socket-1','bed-c-innerwall-socket-2'].map(get),passage=p.walls[40][1];assert.deepEqual(row.map(f=>f.type),['bedData','bedSocket','bedSocket']);assert.equal(row[0].cy-row[0].w/2-passage,100);
  for(let i=0;i<row.length;i++){const f=row[i];assert.equal(f.cx+f.d/2,p.walls[30][0]);assert.equal(f.rot,90);assert.equal(f.scanElevation+f.scanHeight,370);assert.ok(f.cy-f.w/2>=p.walls[30][1]);assert.ok(f.cy+f.w/2<=p.walls[28][1]);if(i)assert.equal(row[i-1].cy+row[i-1].w/2,f.cy-f.w/2);}
  assert.equal(row[0].moduleKind,'ethernet-rj45');for(const f of row.slice(1)){assert.equal(f.holeCount,5);assert.equal(f.supply,'always-on');}
});
test('curtain socket upper edge is 2300 mm, 200 mm below provisional 2500 mm ceiling, and 100 mm from the 250 mm-deep box',()=>{
  const f=get('bed-c-curtain-socket'),s=p.bedroomCInnerWallElectrical,top=f.scanElevation+f.scanHeight;assert.equal(p.ceilingHeight,2.8);assert.equal(p.finishedCeilings.BED_C,2500);assert.equal(top,2300);assert.equal(2500-top,200);assert.equal(s.suspendedCeilingDrop,300);assert.equal(s.suspendedDropMeasured,false);assert.equal(p.walls[28][1]-s.curtainBoxInnerY,250);assert.equal(s.curtainBoxInnerY-f.cy-f.w/2,100);assert.equal(f.cx+f.d/2,p.walls[30][0]);assert.equal(f.rot,90);assert.equal(f.holeCount,5);assert.equal(f.supply,'always-on');
});
test('actual 3D ceiling planes and main/passage lamp heights use the finished bedroom C ceiling while other rooms retain 2800 mm',()=>{
  const THREE=require(require.resolve('three',{paths:[path.join(__dirname,'geometry-runtime')]})),material=new THREE.MeshStandardMaterial(),archFloor=new THREE.Group(),archUp=new THREE.Group(),lampG=new THREE.Group(),rooms=p.rooms.filter(r=>['BED_C','BED_B'].includes(r.id));
  const shapeOf=()=>{const shape=new THREE.Shape();shape.moveTo(0,0);shape.lineTo(1,0);shape.lineTo(1,1);shape.lineTo(0,1);return shape;};
  const ctx=vm.createContext({THREE,archFloor,archUp,lampG,ROOMS:rooms,WALLS:[],WINS:[],DOORS:[],SLIDES:[],doors:[],colliders:[],H:2.8,M:v=>v/1000,wx:v=>v/1000,wz:v=>v/1000,activePlan:{...p,pipes:[],floorLayout:null},state:{rooms:Object.fromEntries(rooms.map(r=>[r.id,{mat:r.mat}])),demolished:[]},opt:{cut:2.8},clearGroup:g=>g.clear(),floorMat:()=>material,mat:()=>material,shapeOf,applyLight(){},applyGrow(){}});
  const helper=html.indexOf('function roomFinishedCeilingHeight(');vm.runInContext(html.slice(helper,html.indexOf('\n',helper)),ctx);const start=html.indexOf('function buildArch(){'),end=html.indexOf('\n}',start)+2;vm.runInContext(html.slice(start,end),ctx);vm.runInContext('buildArch()',ctx);
  assert.deepEqual(archUp.children.map(o=>o.position.y),[2.5,2.8]);for(const light of lampG.children.filter(o=>o.isPointLight))assert.equal(light.position.y,light.userData.room==='BED_C'?2.25:2.55);assert.equal(lampG.children.filter(o=>o.userData.lightingZone==='BED_C_PASSAGE').length,2);for(const o of lampG.children.filter(o=>o.userData.lightingZone==='BED_C_PASSAGE'))assert.equal(o.userData.room,'BED_C');
  for(const group of [archFloor,archUp,lampG])group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
});
test('revision 34 adds only the shared-wall points once and retains later edits and light states',()=>{
  const saved=app(doc.state)('state');saved.planRevision=34;const ids=p.bedroomCInnerWallElectrical.fixtureIds;saved.furniture=saved.furniture.filter(f=>!ids.includes(f.id));saved.bedroomCMainOn=false;saved.bedroomCPassageOn=false;saved.furniture.find(f=>f.id==='bed-c-left-reading').powered=true;const actual=app(saved)('state');assert.equal(actual.furniture.length,doc.state.furniture.length);assert.equal(actual.bedroomCMainOn,false);assert.equal(actual.bedroomCPassageOn,false);assert.equal(actual.furniture.find(f=>f.id==='bed-c-left-reading').powered,true);assert.equal(actual.furniture.filter(f=>ids.includes(f.id)).length,4);assert.deepEqual(app(actual)('state'),actual);
});
