const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT||path.join(__dirname,'..'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),p=doc.plan,html=fs.readFileSync(path.join(root,'index.html'),'utf8'),get=id=>doc.state.furniture.find(f=>f.id===id);
function app(saved){const data=new Map([['huxing-active-plan-v1',p.id]]);if(saved)data.set('huxing-design-'+p.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}}),script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expr=>JSON.parse(vm.runInContext('JSON.stringify('+expr+')',ctx));}
test('bedroom A measured bed is 1500 by 2100 mm against the west wall and 900 mm south of the doorway, with two 550 by 400 mm nightstands',()=>{
  const bed=get('source-furniture-03'),door=p.doors.find(d=>d.name==='卧室A门'),face=p.walls[45][2];
  assert.deepEqual([bed.w,bed.d,bed.rot],[1500,2100,270]);assert.equal(bed.cx-bed.d/2,face);assert.equal(bed.cy-bed.w/2-door.rect[3],900);
  for(const [side,sign] of [['left',1],['right',-1]]){const f=get('bed-a-'+side+'-nightstand');assert.deepEqual([f.w,f.d,f.rot],[550,400,270]);assert.equal(f.cx-f.d/2,face);assert.equal(f.cy-sign*f.w/2,bed.cy+sign*bed.w/2);}
  const {intersectionArea}=require('./helpers/polygon-intersection.cjs');
  for(const f of [bed,get('bed-a-left-nightstand'),get('bed-a-right-nightstand')]){const rect=[[f.cx-f.d/2,f.cy-f.w/2],[f.cx+f.d/2,f.cy-f.w/2],[f.cx+f.d/2,f.cy+f.w/2],[f.cx-f.d/2,f.cy+f.w/2]];for(let i=0;i<p.walls.length;i++){const w=p.walls[i],poly=w[5]||[[w[0],w[1]],[w[2],w[1]],[w[2],w[3]],[w[0],w[3]]];assert.ok(intersectionArea(rect,poly)<.01,f.id+' overlaps wall '+i);}}
});
test('bedroom A bedside panels touch with 100 mm clearances, upper edges at 850 mm, and independent reading lights at 1600 mm',()=>{
  const bed=get('source-furniture-03'),face=p.walls[45][2];assert.equal(p.bedroomAElectrical.fixtureIds.length,16);
  for(const [side,sign] of [['left',1],['right',-1]]){
    const row=['switch','socket-1','socket-2'].map(suffix=>get('bed-a-'+side+'-'+suffix)),sw=row[0],lamp=get('bed-a-'+side+'-reading');
    assert.equal(sign*(sw.cy-sign*sw.w/2-(bed.cy+sign*bed.w/2)),100);
    for(let i=0;i<row.length;i++){const f=row[i];assert.equal(f.cx-f.d/2,face);assert.equal(f.scanElevation+f.scanHeight,850);if(i){assert.equal(sign*(f.cy-row[i-1].cy),86);assert.equal(f.holeCount,5);assert.equal(f.supply,'always-on');}}
    assert.equal(lamp.scanElevation+lamp.scanHeight,1600);assert.equal(lamp.cy,get('bed-a-'+side+'-nightstand').cy);
  }
  const entry=get('bed-a-entry-switch'),door=p.doors.find(d=>d.name==='卧室A门');assert.equal(entry.cy-entry.w/2-door.rect[3],100);assert.equal(entry.cx-entry.d/2,face);assert.equal(entry.scanElevation+entry.scanHeight,1300);
});
test('A low sockets use the confirmed wall center and 250 mm wardrobe-front reference; A/B curtain sockets remain at 2300 mm without suspended ceilings',()=>{
  const south=p.bedroomASpec.curveMeasuredPoints.at(-1)[1],middle=(south+p.walls[52][3])/2,front=get('fmw3b6z61111').cy+300;
  const row=[1,2,3].map(i=>get('bed-a-balcony-socket-'+i));assert.equal(row[1].cy,middle);
  for(let i=0;i<3;i++){assert.equal(row[i].cx+row[i].d/2,p.walls[53][0]);assert.equal(row[i].scanElevation+row[i].scanHeight,370);if(i)assert.equal(row[i].cy-row[i-1].cy,86);}
  const data=get('bed-a-livingwall-data'),socket1=get('bed-a-livingwall-socket-1'),socket2=get('bed-a-livingwall-socket-2');assert.equal(data.cy-data.w/2-front,250);assert.equal(data.moduleKind,'ethernet-rj45');assert.equal(socket1.cy-data.cy,86);assert.equal(socket2.cy-socket1.cy,86);
  for(const f of [data,socket1,socket2]){assert.equal(f.cx+f.d/2,p.walls[49][0]);assert.equal(f.scanElevation+f.scanHeight,370);}
  assert.equal(p.finishedCeilings.BED_A,undefined);assert.equal(p.finishedCeilings.BED_B,undefined);assert.equal(p.bedroomAElectrical.hasSuspendedCeiling,false);assert.equal(p.supplementalElectrical.bedroomBCurtain.hasSuspendedCeiling,false);
  const run=app();for(const id of ['BED_A','BED_B'])assert.equal(run(`roomFinishedCeilingHeight(activePlan,'${id}')`),2800);
  for(const [id,face,windowY,sign] of [['bed-a-curtain-socket',p.walls[53][0],south,-1],['bed-b-curtain-socket',p.bedroomBSpec.left,p.bedroomBSpec.bottom,1]]){const f=get(id);assert.equal(f.scanElevation+f.scanHeight,2300);assert.equal(f.cx-sign*f.d/2,face);assert.equal(windowY-250-f.cy-f.w/2,100);assert.equal(f.holeCount,5);}
});
test('A main light is controlled from all three locations; both reading circuits and other bedrooms stay independent',()=>{
  const run=app(),before=run("state.furniture.filter(f=>f.type==='bedSocket')");
  for(const id of ['bed-a-left-switch','bed-a-right-switch','bed-a-entry-switch']){assert.equal(run(`applyBedroomASwitch(state,activePlan,'${id}',0)`),true);for(const other of ['bed-a-left-switch','bed-a-right-switch','bed-a-entry-switch'])assert.equal(run(`state.furniture.find(f=>f.id==='${other}').switchStates[0]`),run('state.bedroomAMainOn'));}
  run("applyBedroomASwitch(state,activePlan,'bed-a-left-switch',1)");assert.equal(run("state.furniture.find(f=>f.id==='bed-a-left-reading').powered"),true);assert.equal(run("state.furniture.find(f=>f.id==='bed-a-right-reading').powered"),false);assert.equal(run('state.bedroomBMainOn'),true);assert.equal(run('state.bedroomCMainOn'),true);assert.deepEqual(run("state.furniture.filter(f=>f.type==='bedSocket')"),before);assert.equal(run("applyBedroomASwitch(state,activePlan,'bed-a-entry-switch',1)"),false);
});
test('actual 3D ceiling lights obey bedroom A switching without changing B or C lighting',()=>{
  const THREE=require(require.resolve('three',{paths:[path.join(__dirname,'geometry-runtime')]})),lampG=new THREE.Group();
  for(const room of ['BED_A','BED_B','BED_C']){const mesh=new THREE.Mesh(new THREE.BoxGeometry(.1,.01,.1),new THREE.MeshStandardMaterial()),light=new THREE.PointLight();mesh.userData.room=light.userData.room=room;lampG.add(mesh,light);}
  const state={bedroomAMainOn:false,bedroomBMainOn:true,bedroomCMainOn:true},ctx=vm.createContext({THREE,lampG,state,activePlan:p,opt:{hour:10,night:true},sun:new THREE.DirectionalLight(),hemi:new THREE.HemisphereLight(),scene:{},ground:new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshStandardMaterial()),renderer:{},matCache:new Map(),envK:1,$:()=>({})}),start=html.indexOf('function applyLight(){');vm.runInContext(html.slice(start,html.indexOf('\n}',start)+2),ctx);vm.runInContext('applyLight()',ctx);
  assert.equal(lampG.children[1].intensity,0);assert.equal(lampG.children[3].intensity,6);assert.equal(lampG.children[5].intensity,6);state.bedroomAMainOn=true;vm.runInContext('applyLight()',ctx);assert.equal(lampG.children[1].intensity,6);
});
test('revision 39 receives the measured A layout once, preserving other furniture edits, lamp states and later A changes',()=>{
  const saved=app(doc.state)('state'),added=new Set([...p.bedroomAElectrical.fixtureIds,'bed-b-curtain-socket','bed-a-left-nightstand','bed-a-right-nightstand']);saved.planRevision=39;saved.furniture=saved.furniture.filter(f=>!added.has(f.id));delete saved.bedroomAMainOn;
  Object.assign(saved.furniture.find(f=>f.id==='source-furniture-03'),{cx:14883,cy:12429,w:1530,d:2040,rot:90,scanHeight:777});saved.bedroomBMainOn=false;saved.bedroomCMainOn=false;saved.furniture.find(f=>f.id==='bed-b-left-reading').powered=true;saved.furniture[0].cx+=17;
  for(const sw of p.bedroomCElectrical.switches){const f=saved.furniture.find(f=>f.id===sw.id);f.switchStates=sw.targets.map(t=>t==='main'?false:t==='passage'?true:saved.furniture.find(f=>f.id===t)?.powered===true);}
  const actual=app(saved)('state');for(const f of saved.furniture)assert.deepEqual(actual.furniture.find(g=>g.id===f.id),f.id==='source-furniture-03'?{...get(f.id),scanHeight:777}:f);assert.equal(actual.furniture.length,saved.furniture.length+19);assert.equal(actual.bedroomBMainOn,false);assert.equal(actual.bedroomCMainOn,false);assert.deepEqual(app(actual)('state'),actual);
  actual.furniture.find(f=>f.id==='source-furniture-03').cy+=17;actual.furniture=actual.furniture.filter(f=>f.id!=='bed-a-curtain-socket');assert.deepEqual(app(actual)('state'),actual);
});
