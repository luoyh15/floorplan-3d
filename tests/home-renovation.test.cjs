const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
function app(initial={}){
  const storage=new Map(Object.entries(initial)),nodes=new Map(),notices=[];
  let storageFails=false;
  const ctx=vm.createContext({
    setTimeout,clearTimeout,
    localStorage:{getItem:k=>storage.get(k)||null,removeItem:k=>storage.delete(k),setItem:(k,v)=>{if(storageFails) throw Error('Storage full');storage.set(k,v);}},
    document:{querySelector:k=>{if(!nodes.has(k)) nodes.set(k,{});return nodes.get(k);}},
    matchMedia:()=>({matches:false}),window:{View3D:{resetPlan(){}}},
    notices,
  });
  vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);
  vm.runInContext(`let switching=false,viewMode='2d',drag=null,libDrag=null; const touches=new Map();
    const is3D=()=>viewMode==='3d'; async function setView(m){viewMode=m;}
    function toast(s){notices.push(s);} function renderPlanOptions(){} function renderOpenings(){}
    function renderDims(){} function fitView(){} function renderAll(){} function setTool(t){ui.tool=t;}
  `,ctx);
  vm.runInContext(classic.slice(classic.indexOf('function save(){'),classic.indexOf('const snap =')),ctx);
  vm.runInContext(classic.slice(classic.indexOf('async function switchPlan('),classic.indexOf("$('#planSelect').onchange")),ctx);
  const run=source=>vm.runInContext(source,ctx);
  return{run,storage,notices,failStorage:()=>{storageFails=true;}};
}


const renovation=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/home-renovation.json'),'utf8'));
const previous=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/demolition-preview.json'),'utf8'));
const read=(run,expression)=>JSON.parse(run('JSON.stringify('+expression+')'));

test('renovation is an additional named layout and preserves the complete branch arrangement',async()=>{
  const {run}=app();
  assert.equal(run('BUILTIN_PLANS.length'),6);
  assert.equal(run("findPlan('home-renovation').name"),'我家-装修版');
  assert.equal(run("validPlan(findPlan('home-renovation'))"),true);
  assert.deepEqual(read(run,"findPlan('home-renovation')"),renovation.plan);
  assert.deepEqual(read(run,"findPlan('"+previous.plan.id+"')"),previous.plan);
  await run("switchPlan('home-renovation')");
  const actual=read(run,'exportPlanDocument()');
  for(const key of Object.keys(renovation.state))assert.deepEqual(actual.state[key],renovation.state[key],key);
  assert.equal(actual.state.furniture.length,144);
  assert.equal(actual.plan.sourceCommit,'61db92b76db112b97e9e0178f870680eafde691e');
  assert.ok(actual.plan.airOutletSpec);
  assert.ok(actual.plan.socialElectrical);
});

test('renovation and previous layout save separately and survive reopening and JSON import',async()=>{
  const {run,storage}=app();
  await run("switchPlan('"+previous.plan.id+"')");
  run('state.furniture[0].cx=4321;save()');
  await run("switchPlan('home-renovation')");
  run("state.furniture[0].cx=8765;state.socialCircuits['living-main-1']=false;save()");
  const exported=read(run,'exportPlanDocument()');
  await run("switchPlan('"+previous.plan.id+"')");
  assert.equal(run('state.furniture[0].cx'),4321);
  await run("switchPlan('home-renovation')");
  const reopened=app(Object.fromEntries(storage));
  assert.equal(reopened.run('PLAN_ID'),'home-renovation');
  assert.equal(reopened.run('state.furniture[0].cx'),8765);
  assert.equal(reopened.run("state.socialCircuits['living-main-1']"),false);
  await reopened.run('importPlanDocument('+JSON.stringify(exported)+')');
  assert.equal(reopened.run('PLAN_ID'),'home-renovation');
  assert.equal(reopened.run('BUILTIN_PLANS.length'),6);
  assert.equal(reopened.run('state.furniture[0].cx'),8765);
  assert.ok(storage.has('huxing-design-home-renovation-v1'));
  assert.ok(storage.has('huxing-design-'+previous.plan.id+'-v1'));
});

test('renovation reset and refreshed defaults never change the previous layout',async()=>{
  const {run}=app();
  await run("switchPlan('home-renovation')");
  run('state.furniture[0].cx=1;state=defaultState()');
  assert.deepEqual(read(run,'state.furniture'),renovation.state.furniture);
  await run("switchPlan('"+previous.plan.id+"')");
  assert.deepEqual(read(run,'state.furniture'),previous.state.furniture);
  assert.equal(run('activePlan.revision'),previous.plan.revision);
});

const phoneLayout=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/home-renovation-furniture-layout.json'),'utf8'));

test('phone-exported furniture layout is an independent exact built-in and keeps renovation dimensions',async()=>{
  const {run,storage}=app();
  const phone=read(run,"findPlan('home-renovation-phone-furniture')");
  assert.equal(phone.name,'我家-装修版（客餐厅家具布置）');
  assert.deepEqual(phone,phoneLayout.plan);
  for(const key of ['walls','windows','doors','rooms','dimensions','annotations'])assert.deepEqual(phone[key],renovation.plan[key],key);
  await run("switchPlan('home-renovation-phone-furniture')");
  const exported=read(run,'exportPlanDocument()');
  assert.deepEqual(exported,phoneLayout);
  assert.equal(exported.state.furniture.length,151);
  assert.deepEqual(exported.state.furniture.find(f=>f.type==='desk'),phoneLayout.state.furniture.find(f=>f.type==='desk'));
  const moved=exported.state.furniture.find(f=>f.name==='三人沙发');
  assert.deepEqual([moved.cx,moved.cy,moved.rot,moved.w,moved.d],[19720,11850,90,2350,1100]);
  run('state.furniture[0].cx=1456;save()');
  await run("switchPlan('home-renovation')");
  assert.deepEqual(read(run,'state.furniture'),renovation.state.furniture);
  await run("switchPlan('home-renovation-phone-furniture')");
  assert.equal(run('state.furniture[0].cx'),1456);
  assert.ok(storage.has('huxing-design-home-renovation-phone-furniture-v1'));
});

test('previous erroneous layout selection redirects to the corrected phone layout',()=>{
  const {run}=app({'huxing-active-plan-v1':'home-renovation-furniture-layout'});
  assert.equal(run('PLAN_ID'),'home-renovation-phone-furniture');
});

test('all three sofas look toward the TV and clear coffee table, column controls, wall outlets and radiator',()=>{
  const f=phoneLayout.state.furniture;
  const byId=id=>f.find(item=>item.id===id);
  const main=byId('fmxva9v8r135'),double=byId('fmxvaborg136');
  const single=byId('fmxvadjoi137'),coffee=byId('fmxvag41t138');
  const tv=[16103,11000];
  const rect=f=>{
    const a=f.rot*Math.PI/180;
    const hw=(Math.abs(Math.cos(a))*f.w+Math.abs(Math.sin(a))*f.d)/2;
    const hd=(Math.abs(Math.sin(a))*f.w+Math.abs(Math.cos(a))*f.d)/2;
    return{x0:f.cx-hw,x1:f.cx+hw,y0:f.cy-hd,y1:f.cy+hd};
  };
  for(const sofa of [main,double,single]){
    // In plan coordinates the sofas face toward their local +Y, rotated clockwise.
    const angle=sofa.rot*Math.PI/180,front=[-Math.sin(angle),Math.cos(angle)];
    const towards=[tv[0]-sofa.cx,tv[1]-sofa.cy];
    const cos=(front[0]*towards[0]+front[1]*towards[1])/Math.hypot(...towards);
    assert.ok(cos>.9,sofa.name+' must face the TV');
  }
  assert.ok(rect(main).x0-rect(coffee).x1>=400);
  assert.ok(rect(coffee).y0-rect(double).y1>=400);
  assert.ok(rect(single).y0-rect(coffee).y1>=400);
  assert.ok(rect(main).y0>byId('living-rightwall-socket-1').cy+43+250);
  assert.ok(rect(main).y1<byId('social-column-main').cy-43-250);
  assert.ok(rect(single).x0>rect(byId('living-balcony-radiator')).x1+500);
  assert.ok(20003-rect(single).x1>1100,'keep an accessible path to balcony A and lower column switches');
  assert.ok(14720-rect(single).y1>400,'do not block the balcony opening');
  assert.equal(byId('fmxvakp1p139').cx,13850);
  assert.equal(byId('fmxvakp1p139').cy,14600);
});

test('previously saved default sofa positions upgrade to revision 68 without changing custom poses',async()=>{
  const prior=JSON.parse(JSON.stringify(phoneLayout.state));
  prior.planRevision=67;
  const byId=id=>prior.furniture.find(f=>f.id===id);
  Object.assign(byId('fmxva9v8r135'),{cx:19580,cy:10900,rot:90});
  Object.assign(byId('fmxvaborg136'),{cx:17950,cy:9120,rot:0});
  Object.assign(byId('fmxvadjoi137'),{cx:17950,cy:12750,rot:180});
  Object.assign(byId('fmxvag41t138'),{cx:18200,cy:10900,rot:90});
  byId('fmxvaborg136').cy=9200; // A user edit must survive the automatic migration.
  const key='huxing-design-home-renovation-phone-furniture-v1';
  const {run}=app({[key]:JSON.stringify(prior),'huxing-active-plan-v1':'home-renovation-phone-furniture'});
  assert.equal(run('state.planRevision'),68);
  const result=read(run,'state.furniture');
  const get=id=>result.find(f=>f.id===id);
  assert.deepEqual([get('fmxva9v8r135').cx,get('fmxva9v8r135').cy],[19720,11850]);
  assert.equal(get('fmxvaborg136').cy,9200);
  assert.deepEqual([get('fmxvadjoi137').cx,get('fmxvadjoi137').cy,get('fmxvadjoi137').rot],[17750,13400,150]);
  assert.deepEqual([get('fmxvag41t138').cx,get('fmxvag41t138').cy],[18310,11340]);
  assert.equal(get('fmxvakp1p139').cx,13850);
});

test('the original file-menu JSON import remains without an added duplicate toolbar control',()=>{
  assert.match(html,/<button class="btn edit-only" id="importJson"/);
  assert.doesNotMatch(html,/id="importJsonMenu"|class="btn import-plan-btn"/);
  assert.match(html,/if\(!file \|\| !ui\.editing\) return;/);
});
