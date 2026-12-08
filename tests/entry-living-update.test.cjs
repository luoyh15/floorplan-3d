const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/home-renovation.json'))),p=doc.plan;
const area=poly=>Math.abs(poly.reduce((s,a,i)=>{const b=poly[(i+1)%poly.length];return s+a[0]*b[1]-b[0]*a[1];},0)/2);
test('entry floor is merged into living without changing total usable area or duplicating the shared edge',()=>{
 const living=p.rooms.find(r=>r.id==='LIVING'),spec=p.entryLivingMergeSpec;
 assert.equal(p.rooms.some(r=>r.id==='ENTRY'),false);assert.equal(doc.state.rooms.ENTRY,undefined);
 assert.ok(Math.abs(area(living.poly)-area(spec.livingBefore)-area(spec.entryBefore))<.01);
 assert.equal(living.poly.some(([x,y])=>x===17971&&y===7833),false);
 assert.equal(p.rooms.find(r=>r.id==='PASS_C').name,'过道A');assert.equal(doc.state.rooms.PASS_C.name,'过道A');
 assert.equal(p.doors.filter(d=>d.name.startsWith('过道A')).length,2);assert.equal(p.doors.some(d=>d.name.startsWith('过道C')),false);
 assert.equal(doc.state.furniture.some(f=>f.roomId==='ENTRY'||f.electricalRoom==='ENTRY'),false);
});
test('revision 57 saves migrate room names and bindings once while preserving local layout and lighting',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1],nodes=new Map(),ctx=vm.createContext({setTimeout,clearTimeout,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:{querySelector:k=>{if(!nodes.has(k))nodes.set(k,{});return nodes.get(k);}},matchMedia:()=>({matches:false}),window:{}});vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);const run=s=>vm.runInContext(s,ctx);
 run("activatePlanData(RENOVATION_DOCUMENT.plan);state=copyData(RENOVATION_DOCUMENT.state);state.planRevision=57;for(const c of activePlan.roomNamingSpec.renames)state.rooms[c.id].name=c.before[0];state.furniture=state.furniture.filter(f=>f.id!=='balcony-b-water-heater'&&!activePlan.storageElectrical.fixtureIds.includes(f.id));state.rooms.BED_B.name='房间二';state.rooms.ENTRY={name:'过道A / 入户',mat:'tile800'};state.rooms.PASS_C.name='过道C';state.rooms.LIVING.mat='marble';state.furniture.find(f=>f.id==='social-entry-master').electricalRoom='ENTRY';state.furniture[0].cx+=123;state.socialCircuits['living-main-1']=false;const poses=JSON.stringify(state.furniture.map(({id,cx,cy,w,d,rot})=>({id,cx,cy,w,d,rot})));state=fixState(state)");
 assert.equal(run('state.planRevision'),65);assert.equal(run('state.rooms.ENTRY'),undefined);assert.equal(run('state.rooms.PASS_C.name'),'过道A');assert.equal(run('state.rooms.LIVING.mat'),'marble');assert.equal(run('state.rooms.BED_C.name'),'主卧');assert.equal(run('state.rooms.BED_B.name'),'房间二');assert.equal(run('state.rooms.WC_C.name'),'客卫B');assert.equal(run("state.furniture.filter(f=>f.id==='balcony-b-water-heater').length"),1);assert.equal(run("state.furniture.find(f=>f.id==='social-entry-master').electricalRoom"),'LIVING');assert.equal(run("state.socialCircuits['living-main-1']"),false);assert.equal(run("JSON.stringify(state.furniture.filter(f=>f.id!=='balcony-b-water-heater'&&!activePlan.storageElectrical.fixtureIds.includes(f.id)).map(({id,cx,cy,w,d,rot})=>({id,cx,cy,w,d,rot})))===poses"),true);
 run("state.rooms.PASS_C.name='设备通道';const once=JSON.stringify(state);state=fixState(state)");assert.equal(run('JSON.stringify(state)===once'),true);
});

test('new room names keep stable IDs and bathroom columns lose only their dimension labels',()=>{
 const names={BED_C:'主卧',BED_B:'次卧',BED_A:'多功能房',BATH_B:'主卫',BATH_A:'客卫A',WC_C:'客卫B'};for(const [id,name]of Object.entries(names)){assert.equal(p.rooms.find(r=>r.id===id).name,name);assert.equal(doc.state.rooms[id].name,name);}
 for(const c of p.bathroomLayoutSpec.columns){assert.equal(p.annotations.some(a=>a.id===c.id+'-label'),false);assert.deepEqual(p.walls[c.wallIndex].slice(0,4),c.rect);}
});
test('wall-mounted water heater faces into balcony B on the solid east wall, clear of both windows and laundry appliances',()=>{
 const f=doc.state.furniture.find(f=>f.id==='balcony-b-water-heater');assert.equal(f.type,'waterheater');assert.equal(f.name,'热水器');assert.equal(f.wallMounted,true);assert.equal(f.roomId,'BAL_B');assert.equal(f.rot,90);assert.equal(f.dimensionsMeasured,false);
 const wall=p.walls[21];assert.equal(f.cx+f.d/2,wall[0]);assert.ok(f.cy-f.w/2>=wall[1]&&f.cy+f.w/2<=wall[3]);
 const north=p.windows.find(w=>w.id==='W04_KITCHEN_BALCONY_B'),south=p.windows.find(w=>w.id==='W05_DINING_BALCONY_B');assert.ok(f.cy-f.w/2>north.b[1]);assert.ok(f.cy+f.w/2<south.a[1]);for(const id of ['fmw38ma0665','fmw38puxz67']){const appliance=doc.state.furniture.find(f=>f.id===id);assert.ok(f.cy+f.w/2<appliance.cy-appliance.d/2);}
});
