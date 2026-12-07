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


const addedDocument=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/demolition-preview.json'),'utf8'));
const addedID=addedDocument.plan.id;
const plain=value=>JSON.parse(JSON.stringify(value));

test('additional built-in preserves the uploaded geometry and complete saved arrangement',async()=>{
  const {run}=app();
  assert.equal(run(`validPlan(findPlan('${addedID}'))`),true);
  assert.deepEqual(JSON.parse(run(`JSON.stringify(findPlan('${addedID}'))`)),addedDocument.plan);
  assert.equal(await run(`switchPlan('${addedID}')`),true);
  const saved=JSON.parse(run('JSON.stringify(exportPlanDocument().state)'));
  for(const key of Object.keys(addedDocument.state)) assert.deepEqual(saved[key],plain(addedDocument.state[key]));
  assert.equal(saved.demolished.length,3);
  assert.equal(run('state.rooms.BATH_B.mat'),'tile800x400');
  assert.equal(run('state.rooms.KITCHEN.mat'),'tile800');
  assert.equal(run('CEILING_HEIGHT'),2.8);
});

test('additional layout saves independently, restores edits, and keeps an immutable reset baseline',async()=>{
  const first=app();first.run('state.furniture[0].cx=12345;');
  await first.run(`switchPlan('${addedID}')`);
  first.run("state.furniture[0].cx=9876;state.demolished.pop();state.rooms.BATH_B.mat='marble';save();");
  await first.run("switchPlan('img-0914')");
  assert.equal(first.run('state.furniture[0].cx'),12345);
  await first.run(`switchPlan('${addedID}')`);
  const reopened=app(Object.fromEntries(first.storage));
  assert.equal(reopened.run('PLAN_ID'),addedID);
  assert.equal(reopened.run('state.furniture[0].cx'),9876);
  assert.equal(reopened.run('state.demolished.length'),2);
  assert.equal(reopened.run('state.rooms.BATH_B.mat'),'marble');
  const defaults=JSON.parse(reopened.run('JSON.stringify(defaultState())'));
  for(const key of Object.keys(addedDocument.state)) assert.deepEqual(defaults[key],plain(addedDocument.state[key]));
  reopened.run('state=defaultState();state.furniture[0].cx=3333;state.demolished.length=0;');
  assert.equal(reopened.run('defaultState().demolished.length'),3);
  assert.equal(reopened.run('defaultState().furniture[0].cx'),addedDocument.state.furniture[0].cx);
});

test('an already-imported copy remains a single selectable layout with its existing edits',()=>{
  const key='huxing-design-'+addedID+'-v1',saved=structuredClone(addedDocument.state);
  saved.furniture[0].cx=5432;
  const {run}=app({'huxing-custom-plans-v1':JSON.stringify([addedDocument.plan]),
    'huxing-active-plan-v1':addedID,[key]:JSON.stringify(saved)});
  assert.equal(run(`allPlans().filter(p=>p.id==='${addedID}').length`),1);
  assert.equal(run('state.furniture[0].cx'),5432);
});

test('the three-bedroom proposal round-trips independently of the demolition preview',async()=>{
  const {run,storage}=app();
  const proposal=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/living-flow-proposal.json'),'utf8'));
  const id=proposal.plan.id;
  assert.equal(run('PLAN_ID'),'img-0914');
  assert.equal(run(`validPlan(findPlan('${id}'))`),true);
  await run(`switchPlan('${id}')`);
  assert.deepEqual(plain(run('exportPlanDocument()')),proposal);
  assert.deepEqual(proposal.plan.slides,[{rect:[12243,5620,12390,6620],v:true,open:true}]);
  assert.equal(proposal.plan.windows.some(w=>w.id==='W05_DINING_BALCONY_B'),false);
  assert.deepEqual(proposal.state.demolished,[]);
  assert.equal(proposal.plan.walls.filter(w=>w[4]==='u').length,36);
  assert.equal(proposal.state.furniture.find(f=>f.type==='dryer').scanElevation,880);
  assert.equal(proposal.state.rooms.BED_C.name,'西侧主卧（卧室C）');
  assert.equal(proposal.state.rooms.BATH_B.name,'主卫（卫生间B）');
  assert.equal(proposal.state.rooms.BED_A.name,'卧室A');

  run(`state.furniture[0].cx+=20;save();`);
  await run(`switchPlan('${addedID}')`);
  assert.deepEqual(plain(run('state.demolished')),addedDocument.state.demolished);
  const reopened=app(Object.fromEntries(storage));
  await reopened.run(`switchPlan('${id}')`);
  assert.equal(reopened.run('state.furniture[0].cx'),proposal.state.furniture[0].cx+20);
  assert.equal(await reopened.run(`importPlanDocument(${JSON.stringify(proposal)})`),true);
  assert.equal(reopened.run(`allPlans().filter(p=>p.id==='${id}').length`),1);
  assert.deepEqual(plain(reopened.run('exportPlanDocument()')),proposal);
});

test('the west master bedroom label migrates only unchanged defaults in saved proposals',()=>{
  const proposal=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/living-flow-proposal.json'),'utf8'));
  const id=proposal.plan.id;
  const saved=structuredClone(proposal.state);
  saved.planRevision=1;
  saved.rooms.BED_C={name:'卧室C',mat:'tile800'};
  saved.rooms.BATH_B.name='套内卫浴（卫生间B）';
  saved.rooms.BED_A.name='弧窗书房';
  const westBed=saved.furniture.find(f=>f.id==='flow-bed-c-01');
  westBed.name='卧室C双人床';
  westBed.cx+=100;
  const eastBed=saved.furniture.find(f=>f.id==='flow-bed-a-02');
  eastBed.name='自选双人床';
  const eastWardrobe=saved.furniture.find(f=>f.id==='flow-bed-a-01');
  eastWardrobe.name='主卧衣柜';
  saved.furniture.push({...eastWardrobe,id:'custom-wardrobe'});
  const key='huxing-design-'+id+'-v1';
  const {run,storage}=app({'huxing-active-plan-v1':id,[key]:JSON.stringify(saved)});
  assert.equal(run('PLAN_ID'),id);
  assert.equal(run('state.planRevision'),2);
  assert.deepEqual(plain(run('state.rooms.BED_C')),{name:'西侧主卧（卧室C）',mat:'tile800'});
  assert.equal(run('state.rooms.BATH_B.name'),'主卫（卫生间B）');
  assert.equal(run('state.rooms.BED_A.name'),'弧窗书房');
  assert.deepEqual(plain(run("state.furniture.find(f=>f.id==='flow-bed-c-01')")),{...westBed,name:'主卧双人床'});
  assert.equal(run("state.furniture.find(f=>f.id==='flow-bed-a-02').name"),'自选双人床');
  assert.equal(run("state.furniture.find(f=>f.id==='flow-bed-a-01').name"),'卧室A衣柜');
  assert.equal(run("state.furniture.find(f=>f.id==='custom-wardrobe').name"),'主卧衣柜');

  run("state.rooms.BED_C.name='卧室C';save();");
  assert.equal(app(Object.fromEntries(storage)).run('state.rooms.BED_C.name'),'卧室C');
});

test('the open entry proposal preserves the three-bedroom layout and saves its changes separately',async()=>{
  const {run,storage}=app();
  const original=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/living-flow-proposal.json'),'utf8'));
  const open=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/living-flow-open-entry.json'),'utf8'));
  const id=open.plan.id;
  assert.equal(run(`validPlan(findPlan('${id}'))`),true);
  await run(`switchPlan('${id}')`);
  assert.deepEqual(plain(run('exportPlanDocument()')),open);
  assert.deepEqual(open.plan.walls.slice(56,58),[[18228,5460,18396,6400,'u'],[18228,7620,18396,7812,'u']]);
  assert.deepEqual(open.plan.walls.at(-1),[12243,3276,12390,4179,'u']);
  assert.deepEqual(open.plan.windows,original.plan.windows);
  assert.deepEqual(open.plan.slides,original.plan.slides);
  assert.deepEqual(open.plan.doors,original.plan.doors.filter(door=>!door.name.startsWith('入户内门')));
  assert.equal(open.state.rooms.BED_C.name,'西侧主卧（卧室C）');
  assert.deepEqual(open.state.demolished,[]);

  run('state.furniture[0].cx+=20;save();');
  await run(`switchPlan('${original.plan.id}')`);
  assert.deepEqual(plain(run('exportPlanDocument()')),original);
  const reopened=app(Object.fromEntries(storage));
  await reopened.run(`switchPlan('${id}')`);
  assert.equal(reopened.run('state.furniture[0].cx'),open.state.furniture[0].cx+20);
  assert.equal(await reopened.run(`importPlanDocument(${JSON.stringify(open)})`),true);
  assert.equal(reopened.run(`allPlans().filter(p=>p.id==='${id}').length`),1);
  assert.deepEqual(plain(reopened.run('exportPlanDocument()')),open);
});

test('the family redesign imports and restores its own layout without changing earlier proposals',async()=>{
  const {run,storage}=app();
  const previous=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/living-flow-open-entry.json'),'utf8'));
  const family=JSON.parse(fs.readFileSync(path.join(__dirname,'../floorplans/family-living-redesign.json'),'utf8'));
  const id=family.plan.id;
  assert.equal(run(`validPlan(findPlan('${id}'))`),true);
  assert.equal(await run(`switchPlan('${id}')`),true);
  assert.deepEqual(plain(run('exportPlanDocument()')),family);
  assert.equal(family.plan.walls.length,previous.plan.walls.length-2);
  assert.deepEqual(family.plan.slides,[
    ...previous.plan.slides,{rect:[14650,5460,15850,5607],v:false,open:true},
    {rect:[9639,1134,9765,1932],v:true,open:true}
  ]);
  assert.equal(family.plan.doors.some(d=>['厨房—餐厅门','过道C—厨房门','卫C门'].includes(d.name)),false);
  assert.equal(family.state.rooms.BED_C.name,'西侧主卧（卧室C）');
  assert.equal(family.state.furniture.filter(f=>f.id.startsWith('flow-dining-') && f.type==='chair').length,6);
  assert.equal(family.state.furniture.find(f=>f.id==='flow-kitchen-04').topOnly,true);

  run('state.furniture[0].cx+=30;save();');
  await run(`switchPlan('${previous.plan.id}')`);
  assert.deepEqual(plain(run('exportPlanDocument()')),previous);
  const reopened=app(Object.fromEntries(storage));
  await reopened.run(`switchPlan('${id}')`);
  assert.equal(reopened.run('state.furniture[0].cx'),family.state.furniture[0].cx+30);
  assert.equal(await reopened.run(`importPlanDocument(${JSON.stringify(family)})`),true);
  assert.equal(reopened.run(`allPlans().filter(p=>p.id==='${id}').length`),1);
  assert.deepEqual(plain(reopened.run('exportPlanDocument()')),family);
});
