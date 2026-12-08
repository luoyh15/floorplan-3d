const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/home-renovation.json'),'utf8'));
function runtime(){const code=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1],ctx=vm.createContext({setTimeout,clearTimeout,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:{querySelector:()=>({})},matchMedia:()=>({matches:false}),window:{}});vm.runInContext(code.slice(0,code.indexOf('/* ======================= 颜色')),ctx);const run=s=>vm.runInContext(s,ctx);run('activatePlanData(RENOVATION_DOCUMENT.plan);state=copyData(RENOVATION_DOCUMENT.state)');return run;}
test('kitchen door dual independently controls kitchen and balcony and stays synchronized with existing switches',()=>{
 const run=runtime();run("const id='kitchen-dining-entry-dual-switch';applySocialSwitch(state,activePlan,id,0)");
 assert.equal(run("state.socialCircuits['kitchen-all']"),false);assert.equal(run('state.otherRoomLights.BAL_B'),true);
 assert.equal(run("state.furniture.find(f=>f.id==='social-kitchen-all').switchStates[0]"),false);
 run("applySocialSwitch(state,activePlan,id,1)");assert.equal(run('state.otherRoomLights.BAL_B'),false);
 assert.equal(run("state.furniture.find(f=>f.id==='balcony-b-entry-switch').switchStates[0]"),false);
 run("applyBalconyBSwitch(state,activePlan,'balcony-b-entry-switch',0)");
 assert.equal(run("state.furniture.find(f=>f.id===id).switchStates[1]"),true);
 run("const point=state.furniture.find(f=>f.id===id);const opposite=state.furniture.find(f=>f.id==='social-kitchen-all')");
 assert.equal(run('point.cx===opposite.cx'),true);assert.equal(run('14803-(point.cx+point.w/2)'),100);assert.equal(run('point.scanElevation+point.scanHeight'),1300);
});
test('revision 66 migration preserves edits, adds the kitchen point once and honors mirrored reading-first key order',()=>{
 const run=runtime();run("state.planRevision=66;state.furniture=state.furniture.filter(f=>f.id!=='kitchen-dining-entry-dual-switch');state.furniture.find(f=>f.id==='bed-b-entry-switch').cy=11600;state.furniture[0].cx+=17;const pose=state.furniture[0].cx;state=fixState(state)");
 assert.equal(run('state.furniture[0].cx===pose'),true);assert.equal(run("state.furniture.find(f=>f.id==='bed-b-entry-switch').cy"),11751);
 assert.equal(run("JSON.stringify(activePlan.bedroomCElectrical.switches.find(s=>s.id==='bed-c-left-switch').targets)"),'["passage","main"]');
 for(const room of ['A','B'])assert.equal(run(`activePlan.bedroom${room}Electrical.switches.find(s=>s.id==='bed-${room.toLowerCase()}-right-switch').targets[1]`),'main');
 run("state.furniture.find(f=>f.id==='kitchen-dining-entry-dual-switch').cx+=23;const once=JSON.stringify(state);state=fixState(state)");
 assert.equal(run('JSON.stringify(state)===once'),true);assert.equal(run("state.furniture.filter(f=>f.id==='kitchen-dining-entry-dual-switch').length"),1);
});
test('confirmed new points match their neighboring panel edges and top elevations',()=>{
 const p=doc.plan,get=id=>doc.state.furniture.find(f=>f.id===id),low=get('store-window-socket-2'),socket=get('store-ac-socket'),ac=get('hvac-bed-c'),sw=get('bed-c-hvac-main-passage-switch');
 assert.equal(socket.cx-socket.w/2,low.cx-low.w/2);assert.equal(socket.cx+socket.w/2,low.cx+low.w/2);assert.equal(socket.cy,low.cy);assert.equal(socket.scanElevation+socket.scanHeight,2400);assert.equal(socket.supply,'always-on');
 assert.equal(sw.cx-sw.w/2,ac.cx+ac.w/2);assert.equal(sw.cy,ac.cy);assert.equal(sw.scanElevation+sw.scanHeight,1300);assert.equal(sw.multiControl,true);
 assert.equal(p.storageDepthSpec.southFinishedFace-p.storageDepthSpec.northFinishedFace,2500);assert.equal(p.storageDepthSpec.dimensionVisible,false);assert.equal(low.cy+low.d/2,p.storageDepthSpec.southFinishedFace);
 const bed=get('store-bedside-switch');assert.equal(bed.cy-bed.w/2-p.storageDepthSpec.northFinishedFace,1000);
});
test('new two-gang multi-control synchronizes all four locations and leaves AC power and other rooms unchanged',()=>{
 const run=runtime();run("const savedSocket=JSON.stringify(state.furniture.find(f=>f.id==='store-ac-socket'));const other=state.bedroomBMainOn;applyBedroomCSwitch(state,activePlan,'bed-c-hvac-main-passage-switch',0)");
 assert.equal(run('state.bedroomCMainOn'),false);assert.equal(run('state.bedroomCPassageOn'),true);assert.equal(run("state.furniture.find(f=>f.id==='bed-c-left-switch').switchStates[1]"),false);
 run("applyBedroomCSwitch(state,activePlan,'bed-c-hvac-main-passage-switch',1)");assert.equal(run('state.bedroomCPassageOn'),false);assert.equal(run("state.furniture.find(f=>f.id==='bed-c-entry-switch').switchStates[1]"),false);
 run("applyBedroomCSwitch(state,activePlan,'bed-c-right-switch',0)");assert.equal(run("state.furniture.find(f=>f.id==='bed-c-hvac-main-passage-switch').switchStates[0]"),true);assert.equal(run('state.bedroomBMainOn===other'),true);assert.equal(run("JSON.stringify(state.furniture.find(f=>f.id==='store-ac-socket'))===savedSocket"),true);
 assert.equal(run("applyBedroomCSwitch(state,activePlan,'bed-c-hvac-main-passage-switch',2)"),false);
});
test('revision 65 saves upgrade once, preserve local poses and switch state, and retain later edits',()=>{
 const run=runtime();run("state.planRevision=65;state.furniture=state.furniture.filter(f=>!['store-ac-socket','bed-c-hvac-main-passage-switch'].includes(f.id));for(const m of activePlan.pointDrawingSync66.fixtureMoves)state.furniture.find(f=>f.id===m.id).cy=m.beforeCy;state.furniture[0].cx+=123;const other=state.furniture[0].cx;state.furniture.find(f=>f.id==='store-window-socket-2').cx+=15;state.furniture.find(f=>f.id==='hvac-bed-c').cx+=20;state.bedroomCMainOn=false;state.bedroomCPassageOn=false;state=fixState(state)");
 assert.equal(run('state.planRevision'),67);assert.equal(run('state.furniture[0].cx===other'),true);assert.equal(run("state.furniture.find(f=>f.id==='store-ac-socket').cx===state.furniture.find(f=>f.id==='store-window-socket-2').cx"),true);assert.equal(run("state.furniture.find(f=>f.id==='bed-c-hvac-main-passage-switch').cx-state.furniture.find(f=>f.id==='hvac-bed-c').cx"),86);assert.equal(run("state.furniture.find(f=>f.id==='bed-c-hvac-main-passage-switch').switchStates.every(v=>v===false)"),true);
 run("state.furniture.find(f=>f.id==='store-ac-socket').scanElevation+=10;state.furniture.find(f=>f.id==='bed-c-hvac-main-passage-switch').cx+=10;const once=JSON.stringify(state);state=fixState(state)");assert.equal(run('JSON.stringify(state)===once'),true);
});
