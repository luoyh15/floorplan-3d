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
  assert.equal(plan.bedroomBElectrical.fixtureIds.length,9);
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
test('old saves gain nine electrical fixtures once without losing edited furniture or socket supply',()=>{
  const old=structuredClone(doc.state);old.planRevision=8;delete old.bedroomBMainOn;
  old.furniture=old.furniture.filter(f=>!f.electricalPoint);old.furniture[0].cx=12345;
  const run=app(old),saved=run('state');
  assert.equal(saved.furniture.length,81);assert.equal(saved.furniture[0].cx,12345);
  assert.equal(saved.furniture.filter(f=>f.electricalPoint).length,9);assert.equal(saved.planRevision,9);
  assert.deepEqual(app(saved)('state'),saved);
});
