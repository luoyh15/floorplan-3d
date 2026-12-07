const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json')));
const classic=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
function app(saved){
  const data=new Map([['huxing-active-plan-v1',doc.plan.id]]),nodes=new Map();
  if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));
  const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:k=>{if(!nodes.has(k))nodes.set(k,{});return nodes.get(k);},querySelectorAll:()=>[]},
    localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});
  vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);
  return source=>JSON.parse(vm.runInContext('JSON.stringify('+source+')',ctx));
}
test('both bedsides have two sockets, one two-gang switch with upper edge at 850 mm and one reading light with upper edge at 1600 mm',()=>{
  const {plan,state}=doc,bed=state.furniture.find(f=>f.id==='source-furniture-02');
  assert.equal(plan.bedroomBElectrical.fixtureIds.length,12);
  for(const [side,sign,nightstandId] of [['left',-1,'source-furniture-06'],['right',1,'source-furniture-07']]){
    const f=state.furniture.filter(f=>f.id.startsWith('bed-b-'+side+'-'));
    const sw=f.find(f=>f.type==='bedSwitch2'),lamp=f.find(f=>f.type==='bedReading'),sockets=f.filter(f=>f.type==='bedSocket');
    assert.equal(sockets.length,2);assert.ok(sw && lamp);
    for(const panel of [sw,...sockets]) assert.equal(panel.scanElevation+panel.scanHeight,850);
    assert.equal(lamp.scanElevation+lamp.scanHeight,1600);
    assert.equal(Math.abs(sw.cx-bed.cx)-bed.w/2-sw.w/2,100);
    assert.equal(lamp.cx,state.furniture.find(f=>f.id===nightstandId).cx);
    for(const panel of [sw,...sockets]){assert.equal(panel.cy-panel.d/2,plan.walls[40][3]);assert.equal(panel.rot,0);}
    for(const socket of sockets){assert.ok((socket.cx-sw.cx)*sign>0);assert.equal(socket.supply,'always-on');}
  }
});
test('the entrance main-light switch is outside, on the right-hand wall when facing into bedroom B',()=>{
  const sw=doc.state.furniture.find(f=>f.id==='bed-b-entry-switch'),door=doc.plan.doors.find(d=>d.name==='卧室B门');
  const center=[(door.rect[0]+door.rect[2])/2,(door.rect[1]+door.rect[3])/2],relative=[sw.cx-center[0],sw.cy-center[1]];
  const right=[-door.o[1],door.o[0]],outside=door.o.map(v=>-v);
  assert.ok(relative[0]*right[0]+relative[1]*right[1]>0);
  assert.ok(relative[0]*outside[0]+relative[1]*outside[1]>0);
  assert.equal(sw.cx-sw.d/2,doc.plan.walls[41][2]);assert.equal(sw.rot,270);
  assert.equal(sw.scanElevation+sw.scanHeight,1300);assert.equal(sw.heightProvisional,false);
});
test('three switches control the same main light; reading lights are independent and sockets stay unchanged',()=>{
  const run=app();
  const before=run('state.furniture.filter(f=>f.type===\'bedSocket\')');
  assert.equal(run("applyBedroomBSwitch(state,activePlan,'bed-b-left-switch',0)"),true);
  assert.equal(run('state.bedroomBMainOn'),false);
  assert.equal(run("applyBedroomBSwitch(state,activePlan,'bed-b-entry-switch',0)"),true);
  assert.equal(run('state.bedroomBMainOn'),true);
  run("applyBedroomBSwitch(state,activePlan,'bed-b-right-switch',0)");assert.equal(run('state.bedroomBMainOn'),false);
  run("applyBedroomBSwitch(state,activePlan,'bed-b-left-switch',1)");
  assert.equal(run("state.furniture.find(f=>f.id==='bed-b-left-reading').powered"),true);
  assert.equal(run("state.furniture.find(f=>f.id==='bed-b-right-reading').powered"),false);
  assert.equal(run('state.bedroomBMainOn'),false);
  run("applyBedroomBSwitch(state,activePlan,'bed-b-right-switch',1)");
  assert.equal(run("state.furniture.find(f=>f.id==='bed-b-right-reading').powered"),true);
  assert.deepEqual(run("state.furniture.filter(f=>f.type==='bedSocket')"),before);
  assert.equal(run("applyBedroomBSwitch(state,activePlan,'bed-b-entry-switch',1)"),false);
});
test('old saves gain twelve electrical fixtures once without losing edited furniture or socket supply',()=>{
  const old=structuredClone(doc.state);old.planRevision=8;delete old.bedroomBMainOn;
  old.furniture=old.furniture.filter(f=>!f.electricalPoint);old.furniture[0].cx=12345;
  const run=app(old),saved=run('state');
  assert.equal(saved.furniture.length,doc.state.furniture.length);assert.equal(saved.furniture[0].cx,12345);
  assert.equal(saved.furniture.filter(f=>doc.plan.bedroomBElectrical.fixtureIds.includes(f.id)).length,12);assert.equal(saved.planRevision,doc.plan.revision);
  assert.deepEqual(app(saved)('state'),saved);
});

test('window-corner chest has its 1100 mm edge against the left inner wall and sockets line that wall beside the window',()=>{
  const {plan,state}=doc,{left,bottom}=plan.bedroomBSpec,cab=state.furniture.find(f=>f.id==='bed-b-window-chest');
  assert.deepEqual([cab.w,cab.d,cab.scanHeight,cab.rot],[1100,550,930,270]);
  assert.equal(cab.cx-cab.d/2,left);assert.equal(cab.cy+cab.w/2,bottom);assert.equal(cab.scanElevation,0);assert.equal(cab.drawerOnly,true);
  const win=plan.windows.find(w=>w.id==='W11_BED_B_SOUTH');assert.equal(win.sill,.88);assert.equal(cab.scanHeight-win.sill*1000,50);
  const sockets=state.furniture.filter(f=>f.id.startsWith('bed-b-corner-socket-')).sort((a,b)=>a.cy-b.cy);
  assert.equal(sockets.length,3);
  for(const socket of sockets){assert.equal(socket.rot,270);assert.equal(socket.cx-socket.d/2,left);assert.equal(socket.scanElevation+socket.scanHeight,370);assert.equal(socket.heightReference,'top');assert.equal(socket.holeCount,5);assert.equal(socket.supply,'always-on');}
  for(let i=1;i<sockets.length;i++)assert.equal(sockets[i-1].cy+sockets[i-1].w/2,sockets[i].cy-sockets[i].w/2);
  assert.equal(sockets.at(-1).cy+sockets.at(-1).w/2,bottom);
});
test('revision 10 saves gain the corner layout once and later cabinet edits and removal persist',()=>{
  const old=structuredClone(doc.state);old.planRevision=10;old.furniture=old.furniture.filter(f=>f.id!=='bed-b-window-chest' && !f.id.startsWith('bed-b-corner-socket-'));
  old.furniture[0].cx+=123;old.bedroomBMainOn=false;
  const saved=app(old)('state');assert.equal(saved.furniture.length,doc.state.furniture.length);assert.equal(saved.planRevision,doc.plan.revision);assert.equal(saved.furniture[0].cx,old.furniture[0].cx);assert.equal(saved.bedroomBMainOn,false);
  assert.deepEqual(app(saved)('state'),saved);
  saved.furniture.find(f=>f.id==='bed-b-window-chest').cx+=50;
  assert.deepEqual(app(saved)('state'),saved);
  saved.furniture=saved.furniture.filter(f=>f.id!=='bed-b-window-chest');assert.deepEqual(app(saved)('state'),saved);
});

test('ceiling is 2800 mm and bedside switch/socket panels touch edge-to-edge without changing installation heights',()=>{
  const run=app();assert.equal(doc.plan.ceilingHeight,2.8);assert.equal(run('CEILING_HEIGHT'),2.8);assert.equal(run('validPlan(activePlan)'),true);
  for(const side of ['left','right']){
    const row=doc.state.furniture.filter(f=>f.id.startsWith('bed-b-'+side+'-') && ['bedSwitch2','bedSocket'].includes(f.type)).sort((a,b)=>a.cx-b.cx);
    assert.equal(row.length,3);
    for(let i=1;i<row.length;i++) assert.equal(row[i].cx-row[i].w/2,row[i-1].cx+row[i-1].w/2);
    assert.equal(row.at(-1).cx+row.at(-1).w/2-row[0].cx+row[0].w/2,258);
    for(const f of row) assert.equal(f.scanElevation+f.scanHeight,850);
  }
});
test('revision 9 closes panel gaps while preserving light state, switch position and all heights',()=>{
  const old=structuredClone(doc.state);old.planRevision=9;old.bedroomBMainOn=false;
  old.furniture.find(f=>f.id==='bed-b-left-reading').powered=true;
  for(const [side,sign] of [['left',-1],['right',1]]){
    const sw=old.furniture.find(f=>f.id==='bed-b-'+side+'-switch');
    for(let i=1;i<=2;i++)old.furniture.find(f=>f.id==='bed-b-'+side+'-socket-'+i).cx=sw.cx+sign*116*i;
  }
  const saved=app(old)('state');assert.equal(saved.planRevision,doc.plan.revision);assert.equal(saved.bedroomBMainOn,false);
  assert.equal(saved.furniture.find(f=>f.id==='bed-b-left-reading').powered,true);
  for(const f of saved.furniture){
    const expected=doc.state.furniture.find(n=>n.id===f.id);
    assert.equal(f.cx,expected.cx);assert.equal(f.cy,expected.cy);assert.equal(f.scanElevation,expected.scanElevation);
  }
  assert.deepEqual(app(saved)('state'),saved);
});

test('all bedroom B sockets are five-hole and switch visual state follows the assigned lights',()=>{
  const sockets=doc.state.furniture.filter(f=>f.id.startsWith('bed-b-')&&f.type==='bedSocket');
  assert.equal(sockets.length,8);
  for(const f of sockets){assert.equal(f.socketKind,'five-hole');assert.equal(f.holeCount,5);assert.match(f.name,/五孔/);assert.equal(f.scanElevation+f.scanHeight,f.id==='bed-b-curtain-socket'?2300:f.id.startsWith('bed-b-corner-')?370:850);}
  const run=app();run("applyBedroomBSwitch(state,activePlan,'bed-b-left-switch',0)");
  for(const id of ['bed-b-left-switch','bed-b-right-switch','bed-b-entry-switch'])assert.equal(run(`state.furniture.find(f=>f.id==='${id}').switchStates[0]`),false);
  run("applyBedroomBSwitch(state,activePlan,'bed-b-left-switch',1)");
  assert.deepEqual(run("state.furniture.find(f=>f.id==='bed-b-left-switch').switchStates"),[false,true]);
  assert.deepEqual(run("state.furniture.find(f=>f.id==='bed-b-right-switch').switchStates"),[false,false]);
});

test('3D picking identifies the specific switch key and respects wall occlusion',()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),ctx=vm.createContext({});
  vm.runInContext(`const scene={},camera={},glassMat={},furnG={},mepG={},archUp={},archFloor={},opt={furn:true};
    const renderer={domElement:{getBoundingClientRect:()=>({left:0,top:0,width:600,height:600})}};
    let hits=[];const ptr={set(){}},ray={setFromCamera(){},intersectObjects:()=>hits};
    const key={isMesh:true,visible:true,material:{},userData:{bedSwitchId:'bed-b-left-switch',bedSwitchKey:1}};
    const wall={isMesh:true,visible:true,material:{},userData:{}};
    ${html.slice(html.indexOf('function visibleMesh('),html.indexOf('// 屏幕点 → 地面'))}`,ctx);
  vm.runInContext('hits=[{object:key,distance:1}];',ctx);
  assert.equal(vm.runInContext('pick().bedSwitch.key',ctx),1);
  assert.equal(vm.runInContext('pick().bedSwitch.id',ctx),'bed-b-left-switch');
  vm.runInContext('hits=[{object:wall,distance:.5},{object:key,distance:1}];',ctx);
  assert.equal(vm.runInContext('pick()',ctx),null);
  assert.match(html,/window\.toggleBedroomBControl\(h\.bedSwitch\.id,h\.bedSwitch\.key\)/);
});
