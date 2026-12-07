const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {JSDOM}=require('./geometry-runtime/node_modules/jsdom');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const scene=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
function app(storage={}){
  const dom=new JSDOM(html,{url:'http://localhost/',runScripts:'outside-only',pretendToBeVisual:true});
  const {window:w}=dom;
  w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  w.ResizeObserver=class {observe(){} disconnect(){}};
  w.confirm=()=>{throw Error('Browsing must not show destructive confirmation dialogs');};
  Object.defineProperty(w.HTMLElement.prototype,'clientWidth',{get:()=>1200});
  Object.defineProperty(w.HTMLElement.prototype,'clientHeight',{get:()=>800});
  Object.defineProperty(w.SVGElement.prototype,'clientWidth',{get:()=>1200});
  Object.defineProperty(w.SVGElement.prototype,'clientHeight',{get:()=>800});
  w.Element.prototype.getBoundingClientRect=()=>({left:0,top:0,right:1200,bottom:800,width:1200,height:800});
  // JSDOM has no SVG layout engine; gesture tests use a fixed viewport.
  w.SVGElement.prototype.getBBox=()=>({x:0,y:0,width:100,height:100});
  w.SVGElement.prototype.getComputedTextLength=()=>100;
  w.SVGElement.prototype.getScreenCTM=()=>({inverse:()=>({})});
  w.SVGElement.prototype.createSVGPoint=()=>({x:0,y:0,matrixTransform(){return{x:this.x,y:this.y};}});
  w.Element.prototype.setPointerCapture=()=>{};
  w.Element.prototype.releasePointerCapture=()=>{};
  for(const [k,v]of Object.entries(storage))w.localStorage.setItem(k,v);
  const ctx=dom.getInternalVMContext(),run=code=>vm.runInContext(code,ctx);
  run(classic);
  const click=id=>w.document.getElementById(id).click();
  const pointer=(target,type,x,y,pointerType='mouse')=>{
    const e=new w.MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0});
    Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:pointerType},isPrimary:{value:true}});target.dispatchEvent(e);
  };
  const key=(key,extra={})=>w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra}));
  const selected=()=>run('state.furniture[0].id');
  const tap=()=>{const node=w.document.querySelector('[data-fid="'+selected()+'"]');pointer(node,'pointerdown',200,200);pointer(w.document.getElementById('plan'),'pointerup',200,200);};
  const drag=(dx=80,dy=60,pointerType='mouse')=>{const node=w.document.querySelector('[data-fid="'+selected()+'"]'),svg=w.document.getElementById('plan');pointer(node,'pointerdown',200,200,pointerType);pointer(svg,'pointermove',200+dx,200+dy,pointerType);pointer(svg,'pointerup',200+dx,200+dy,pointerType);};
  return{dom,w,run,click,pointer,key,tap,drag,close:()=>w.close()};
}
test('fresh visits and furniture selection stay in browsing until explicit confirmation',t=>{
  const a=app();t.after(a.close);
  assert.equal(a.run('ui.editing'),false);
  assert.equal(a.w.document.body.classList.contains('browsing'),true);
  for(const id of ['tgLib','savePlan','finishEdit'])assert.equal(a.w.getComputedStyle(a.w.document.getElementById(id)).display,'none');
  const before=a.run('JSON.stringify(state)');a.tap();
  assert.equal(a.run('ui.sel.kind'),'furn');
  assert.equal(a.run('ui.editing'),false);
  assert.equal(a.run('JSON.stringify(state)'),before);
  assert.match(a.w.document.getElementById('confirmEdit').textContent,/确认编辑/);
  assert.equal(a.w.document.querySelectorAll('#panel input,#panel select,#panel textarea').length,0);
  assert.equal(a.w.document.querySelectorAll('#gSel [data-handle]').length,0);
  a.click('confirmEdit');
  assert.equal(a.run('ui.editing'),true);
  assert.equal(a.w.document.body.classList.contains('browsing'),false);
  assert.ok(a.w.document.getElementById('fX'));
  assert.ok(a.w.document.querySelector('#gSel [data-handle]'));
});
test('browsing drag pans the plan and cannot move furniture or run edit shortcuts',t=>{
  const a=app();t.after(a.close);a.tap();const before=a.run('JSON.stringify(state)'),x=a.run('view.x0');
  a.drag(80,60,'touch');assert.notEqual(a.run('view.x0'),x);
  for(const key of ['Delete','Backspace','r','ArrowRight','x'])a.key(key);
  a.key('d',{ctrlKey:true});a.key('z',{ctrlKey:true});a.key('y',{ctrlKey:true});
  a.click('clearAll');
  assert.equal(a.run('JSON.stringify(state)'),before);
  assert.equal(a.run('undoStack.length'),0);
  assert.equal(a.run('ui.tool'),'select');
});
test('confirmed editing supports move, undo and redo; finishing saves and locks the layout again',t=>{
  const a=app();t.after(a.close);a.tap();a.click('confirmEdit');
  const before=a.run('JSON.stringify(state.furniture[0])');a.drag();
  const moved=a.run('JSON.stringify(state.furniture[0])');assert.notEqual(moved,before);
  a.key('z',{ctrlKey:true});assert.equal(a.run('JSON.stringify(state.furniture[0])'),before);
  a.key('z',{ctrlKey:true,shiftKey:true});assert.equal(a.run('JSON.stringify(state.furniture[0])'),moved);
  a.click('finishEdit');assert.equal(a.run('ui.editing'),false);
  const saved=a.run('JSON.stringify(state)');a.tap();a.drag();a.key('Delete');a.key('z',{ctrlKey:true});
  assert.equal(a.run('JSON.stringify(state)'),saved);
  const storage=Object.fromEntries(Array.from({length:a.w.localStorage.length},(_,i)=>{const k=a.w.localStorage.key(i);return[k,a.w.localStorage.getItem(k)];}));
  const next=app(storage);t.after(next.close);
  assert.equal(next.run('ui.editing'),false);
  assert.equal(next.run('JSON.stringify(state.furniture[0])'),moved);
});
test('MEP and room details are read-only and changing layouts returns to browsing',async t=>{
  const a=app();t.after(a.close);
  a.run("select({kind:'room',id:ROOMS[0].id})");
  assert.equal(a.w.document.querySelectorAll('#panel input,#panel select').length,0);
  a.click('confirmEdit');assert.equal(a.run('ui.editing'),true);
  await a.run("switchPlan('home-renovation')");assert.equal(a.run('ui.editing'),false);
  a.run("state.mep.devices.push(createMepDevice('socket',0,0,activePlan,state.mep.devices,state.demolished,0))");
  a.run("select({kind:'mep',id:state.mep.devices[0].id})");
  const before=a.run('JSON.stringify(state)');a.key('ArrowRight');a.key('Delete');
  assert.equal(a.run('JSON.stringify(state)'),before);
  assert.equal(a.w.document.querySelectorAll('#panel input,#panel select').length,0);
});
test('3D selected furniture cannot start dragging in browsing but can after confirmation',t=>{
  const a=app();t.after(a.close);a.tap();
  a.run(`const hostHandlers={},canvasHandlers={};
    const cv={setPointerCapture(){},style:{},addEventListener(k,fn){canvasHandlers[k]=fn;}};
    const host={addEventListener(k,fn){hostHandlers[k]=fn;}},orbit={enabled:true},opt={mode:'orbit'};
    let anim=false,fly=null,finishFurnitureDrag=()=>{},pickCalls=0;
    const pick=()=>{pickCalls++;return{fid:ui.sel.id};},groundAt=(x,y)=>({x,y});
    const furnitureScene={node:()=>null};function placeFurniture(){}
  `);
  a.run(scene.slice(scene.indexOf('  let fdrag = null;'),scene.indexOf("  cv.addEventListener('pointerup', e => {",scene.indexOf('  let fdrag = null;'))));
  a.run("hostHandlers.pointerdown({target:cv,isPrimary:true,pointerId:1,clientX:200,clientY:200})");
  assert.equal(a.run('fdrag'),null);assert.equal(a.run('pickCalls'),0);
  a.click('confirmEdit');
  a.run("hostHandlers.pointerdown({target:cv,isPrimary:true,pointerId:1,clientX:200,clientY:200})");
  assert.equal(a.run('fdrag.id'),a.run('ui.sel.id'));assert.equal(a.run('orbit.enabled'),false);
});

test('failed saves keep the editor open and preserve the current in-memory layout',t=>{
  const a=app();t.after(a.close);a.tap();a.click('confirmEdit');a.drag();
  const before=a.run('JSON.stringify(state)');
  Object.defineProperty(a.w.Storage.prototype,'setItem',{value(){throw Error('Storage unavailable');}});
  a.click('finishEdit');
  assert.equal(a.run('ui.editing'),true);
  assert.equal(a.run('JSON.stringify(state)'),before);
  assert.match(a.w.document.getElementById('toast').textContent,/保存失败/);
});

test('confirmation buttons have readable contrast before hover for layouts and components',t=>{
  const a=app();t.after(a.close);
  // JSDOM does not resolve custom properties in background shorthands.
  // Resolve tokens in the existing stylesheet while preserving its cascade.
  const rootStyle=a.w.getComputedStyle(a.w.document.documentElement);
  for(const style of a.w.document.querySelectorAll('style'))style.textContent=style.textContent.replace(/var\((--[\w-]+)\)/g,(_,name)=>rootStyle.getPropertyValue(name).trim());
  const rgb=value=>{
    if(value.startsWith('var('))value=a.w.getComputedStyle(a.w.document.documentElement).getPropertyValue(value.slice(4,-1)).trim();
    if(value.startsWith('#')){let hex=value.slice(1);if(hex.length===3)hex=[...hex].map(x=>x+x).join('');return[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));}
    const channels=value.match(/[\d.]+/g)?.map(Number);assert.ok(channels&&channels.length>=3,'Expected an opaque button color: '+value);
    assert.notEqual(channels[3],0,'A primary button cannot have a transparent background');return channels.slice(0,3);
  };
  const luminance=color=>rgb(color).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
  const check=()=>{const css=a.w.getComputedStyle(a.w.document.getElementById('confirmEdit'));const l=[luminance(css.color),luminance(css.backgroundColor)].sort((x,y)=>x-y);assert.ok((l[1]+.05)/(l[0]+.05)>=4.5);};
  a.click('editLayout');check();a.tap();check();
});
test('bedside devices are offered in MEP groups and existing fixtures keep their saved positions and controls',async t=>{
  const a=app();t.after(a.close);await a.run("switchPlan('home-renovation')");a.click('editLayout');a.click('confirmEdit');
  assert.doesNotMatch(a.w.document.getElementById('lib').textContent,/床头电气|床头五孔插座|空调控制面板/);
  a.w.document.querySelector('[data-library="mep"]').click();
  for(const [type,system]of [['bedSwitch1','power'],['bedSwitch2','power'],['bedSwitch3','power'],['bedSocket','power'],['bedReading','power'],['powerTrack','power'],['sensorNightLight','power'],['bedData','data'],['bedNetwork','data'],['hvacControl','hvac'],['hvacVent','hvac']]){
    const card=a.w.document.querySelector('#mepLibrary [data-service-type="'+type+'"]');assert.ok(card,type+' should be in MEP');assert.equal(card.dataset.serviceSystem,system);
  }
  a.run("getF('bed-b-left-socket-1').cx+=123;getF('bed-b-left-socket-1').scanElevation+=20;save()");
  const expected=a.run("JSON.stringify(serviceFurniture().map(f=>[f.id,f.cx,f.cy,f.w,f.d,f.scanHeight,f.scanElevation]))"),lighting=a.run("JSON.stringify(activePlan.bedroomBElectrical.switches)");
  a.click('mepList');assert.ok(a.w.document.querySelector('[data-service-select="bed-b-left-socket-1"]'));
  a.w.document.querySelector('[data-service-select="bed-b-left-socket-1"]').click();assert.equal(a.run('ui.libraryMode'),'mep');assert.match(a.w.document.getElementById('panel').textContent,/水电暖通设备/);
  const storage=Object.fromEntries(Array.from({length:a.w.localStorage.length},(_,i)=>{const k=a.w.localStorage.key(i);return[k,a.w.localStorage.getItem(k)];}));
  const next=app(storage);t.after(next.close);
  assert.equal(next.run("JSON.stringify(serviceFurniture().map(f=>[f.id,f.cx,f.cy,f.w,f.d,f.scanHeight,f.scanElevation]))"),expected);
  assert.equal(next.run("JSON.stringify(activePlan.bedroomBElectrical.switches)"),lighting);
});
test('MEP filtering and locking apply to bedside fixtures without hiding ordinary furniture',async t=>{
  const a=app();t.after(a.close);await a.run("switchPlan('home-renovation')");a.click('editLayout');a.click('confirmEdit');
  a.run("select({kind:'furn',id:'bed-b-left-socket-1'})");
  const before=a.run("JSON.stringify(getF('bed-b-left-socket-1'))");
  a.w.document.querySelector('[data-mep-layer="power"]').click();
  assert.equal(a.w.document.querySelector('#gFurn [data-fid="bed-b-left-socket-1"]'),null);
  assert.ok(a.w.document.querySelector('#gFurn [data-fid="source-furniture-02"]'));
  a.w.document.querySelector('[data-mep-layer="power"]').click();
  a.run("ui.layers.furn=false;renderAll()");
  assert.ok(a.w.document.querySelector('#gFurn [data-fid="bed-b-left-socket-1"]'));
  assert.equal(a.w.document.querySelector('#gFurn [data-fid="source-furniture-02"]'),null);
  a.run("ui.layers.furn=true;select({kind:'furn',id:'bed-b-left-socket-1'});renderAll()");
  const lock=a.w.document.getElementById('mepLock');lock.checked=true;lock.dispatchEvent(new a.w.Event('change',{bubbles:true}));
  const node=a.w.document.querySelector('#gFurn [data-fid="bed-b-left-socket-1"]'),svg=a.w.document.getElementById('plan');
  a.pointer(node,'pointerdown',200,200);a.pointer(svg,'pointermove',400,400);a.pointer(svg,'pointerup',400,400);a.key('ArrowRight');a.key('r');a.key('Delete');a.key('d',{ctrlKey:true});
  assert.equal(a.run("JSON.stringify(getF('bed-b-left-socket-1'))"),before);
  assert.equal(a.w.document.getElementById('fX').closest('fieldset').disabled,true);
});
test('clearing furniture keeps MEP fixtures and undo restores the ordinary layout',async t=>{
  const a=app();t.after(a.close);await a.run("switchPlan('home-renovation')");a.click('editLayout');a.click('confirmEdit');a.w.confirm=()=>true;
  const before=a.run('JSON.stringify(state)'),points=a.run('JSON.stringify(serviceFurniture())');a.click('clearAll');
  assert.equal(a.run('JSON.stringify(state.furniture)'),points);a.key('z',{ctrlKey:true});assert.equal(a.run('JSON.stringify(state)'),before);
});
test('3D furniture visibility keeps MEP fixtures independent of the ordinary furniture toggle',async t=>{
  const a=app();t.after(a.close);await a.run("switchPlan('home-renovation')");
  a.run("const nodes=new Map(state.furniture.map(f=>[f.id,{visible:true}])),opt={furn:false},furnG={visible:false},furnitureScene={node:id=>nodes.get(id)}");
  a.run(scene.slice(scene.indexOf('function applyFurnitureVisibility(){'),scene.indexOf('function buildFurn(){')));
  a.run('applyFurnitureVisibility()');assert.equal(a.run("nodes.get('source-furniture-02').visible"),false);assert.equal(a.run("nodes.get('bed-b-left-socket-1').visible"),true);
  a.run('ui.mepVisible.power=false;applyFurnitureVisibility()');assert.equal(a.run("nodes.get('bed-b-left-socket-1').visible"),false);
});

test('2D fitted appliances stay above counters without changing stored layout order',async t=>{
  const a=app();t.after(a.close);await a.run("switchPlan('home-renovation')");
  const check=()=>{const ids=Array.from(a.w.document.querySelectorAll('#gFurn > [data-fid]'),n=>n.dataset.fid),counterIds=JSON.parse(a.run("JSON.stringify(state.furniture.filter(f=>f.type==='counter').map(f=>f.id))"));for(const id of ['source-furniture-19','fmw392nr875','fmw38shgv70'])for(const c of counterIds)assert.ok(ids.indexOf(id)>ids.indexOf(c),id+' is painted above '+c);};
  const before=a.run('JSON.stringify(state.furniture)');a.run('renderFurn()');check();assert.equal(a.run('JSON.stringify(state.furniture)'),before);
  a.run('state.furniture.reverse()');const reversed=a.run('JSON.stringify(state.furniture)');a.run('renderFurn()');check();assert.equal(a.run('JSON.stringify(state.furniture)'),reversed);
  const sink=a.w.document.querySelector('#gFurn [data-fid="source-furniture-19"] [data-furn-shape]');assert.ok(sink.childElementCount>0);a.pointer(sink,'pointerdown',200,200);a.pointer(a.w.document.getElementById('plan'),'pointerup',200,200);assert.equal(a.run('ui.sel.id'),'source-furniture-19');assert.equal(a.run('ui.editing'),false);
});

test('browsing panel operates all linked switch groups and saves lighting while keeping layout locked',async t=>{
  const a=app();t.after(a.close);await a.run("switchPlan('home-renovation')");a.run('ui.mepLocked=true');
  const geometry=()=>a.run('JSON.stringify({f:state.furniture.map(f=>[f.id,f.cx,f.cy,f.w,f.d,f.rot,f.scanHeight,f.scanElevation]),rooms:state.rooms,demolished:state.demolished,mep:state.mep})'),before=geometry();
  for(const id of ['bed-b-left-switch','bed-a-entry-switch','bed-c-entry-switch','social-kitchen-all']){
    a.run('select({kind:"furn",id:'+JSON.stringify(id)+'})');const old=a.run('getF('+JSON.stringify(id)+').switchStates[0]');const b=a.w.document.querySelector('#panel [data-preview-light="'+id+'"][data-preview-light-key="0"]');assert.ok(b,id+' gets usable controls');assert.equal(b.disabled,false);b.click();assert.equal(a.run('getF('+JSON.stringify(id)+').switchStates[0]'),!old);assert.equal(a.w.document.querySelector('#panel [data-preview-light-key="0"]').getAttribute('aria-pressed'),String(!old));
  }
  a.run("select({kind:'furn',id:'bed-b-entry-switch'})");assert.equal(a.w.document.querySelector('#panel [data-preview-light-key="0"]').getAttribute('aria-pressed'),String(a.run('state.bedroomBMainOn')));
  const cssRoot=a.w.getComputedStyle(a.w.document.documentElement);for(const style of a.w.document.querySelectorAll('style'))style.textContent=style.textContent.replace(/var\((--[\w-]+)\)/g,(_,n)=>cssRoot.getPropertyValue(n).trim());
  a.w.document.querySelector('#panel [data-preview-light-key="0"]').click();const on=a.w.document.querySelector('#panel [aria-pressed="true"]'),css=a.w.getComputedStyle(on);assert.notEqual(css.backgroundColor,css.color);assert.notEqual(css.backgroundColor,'rgba(0, 0, 0, 0)');
  assert.equal(geometry(),before);assert.equal(a.run('ui.editing'),false);assert.equal(a.run('undoStack.length'),0);assert.equal(a.w.document.querySelectorAll('#panel input,#panel select').length,0);const saved=JSON.parse(a.w.localStorage.getItem('huxing-design-home-renovation-v1'));assert.equal(saved.bedroomBMainOn,a.run('state.bedroomBMainOn'));
  a.key('ArrowRight');a.key('Delete');assert.equal(geometry(),before);
});

test('actual 3D orbit and walk tap handlers operate switches while browsing and reject camera drags',async t=>{
  const a=app();t.after(a.close);await a.run("switchPlan('home-renovation')");a.run(`const lightHandlers={},cv={addEventListener(k,fn){lightHandlers[k]=fn;}},opt={mode:'orbit'};let downAt=[200,200],look=null,anim=false;const pick=()=>({bedSwitch:{id:'bed-b-left-switch',key:1},dist:2});function toggleDoor(){throw Error('Wrong target');}`);
  const start=scene.indexOf("  cv.addEventListener('pointerup', e => {");a.run(scene.slice(start,scene.indexOf('  new ResizeObserver',start)));
  const pos=a.run("JSON.stringify(getF('bed-b-left-switch'))");const old=a.run("getF('bed-b-left-reading').powered");a.run('lightHandlers.pointerup({clientX:200,clientY:200,pointerId:1})');assert.equal(a.run("getF('bed-b-left-reading').powered"),!old);assert.equal(a.run('ui.editing'),false);
  a.run("look={id:1};opt.mode='walk';lightHandlers.pointerup({clientX:200,clientY:200,pointerId:1})");assert.equal(a.run("getF('bed-b-left-reading').powered"),old);a.run("opt.mode='orbit';lightHandlers.pointerup({clientX:280,clientY:260,pointerId:1})");assert.equal(a.run("getF('bed-b-left-reading').powered"),old);assert.equal(a.run("JSON.stringify(getF('bed-b-left-switch'))"),pos);
});

test('failed browsing light saves restore prior state and editing light changes remain undoable',async t=>{
  const a=app();t.after(a.close);await a.run("switchPlan('home-renovation')");a.run("select({kind:'furn',id:'bed-b-left-switch'})");const before=a.run('JSON.stringify(state)');Object.defineProperty(a.w.Storage.prototype,'setItem',{configurable:true,value(){throw Error('Storage unavailable');}});a.w.document.querySelector('#panel [data-preview-light-key="0"]').click();assert.equal(a.run('JSON.stringify(state)'),before);assert.match(a.w.document.getElementById('toast').textContent,/保存失败/);assert.equal(a.run('ui.editing'),false);
  const b=app();t.after(b.close);await b.run("switchPlan('home-renovation')");b.click('editLayout');b.click('confirmEdit');const old=b.run('state.bedroomBMainOn');b.run("toggleBedroomBControl('bed-b-left-switch',0)");assert.equal(b.run('state.bedroomBMainOn'),!old);b.key('z',{ctrlKey:true});assert.equal(b.run('state.bedroomBMainOn'),old);
});

test('2D door display identifies upper-half glazing and leaves dining to corridor B without a door leaf',async t=>{
  const a=app();t.after(a.close);await a.run("switchPlan('home-renovation')");const glass=a.w.document.querySelector('#gOpen [data-door-glazing="upper-half"]');assert.ok(glass);assert.match(glass.querySelector('title').textContent,/上半玻璃/);assert.equal(a.w.document.querySelector('#gOpen [data-door-name="过道B—餐厅门"]'),null);const solid=a.w.document.querySelector('#gOpen [data-door-glazing="solid"]');assert.notEqual(glass.getAttribute('fill'),solid.getAttribute('fill'));
});

test('3D loads only on demand, blocks duplicate switches and recovers after download failure',async t=>{
  const a=app();t.after(a.close);const before=a.run('JSON.stringify(state)');let requests=0,ready;a.w.loadView3D=()=>{requests++;return new Promise(resolve=>{ready=resolve;});};
  assert.equal(requests,0);const pending=a.run("setView('3d')");assert.equal(requests,1);assert.equal(a.run('switching'),true);await a.run("setView('3d')");assert.equal(requests,1);assert.equal(a.run('viewMode'),'2d');let enters=0,exits=0;a.w.View3D={enter:async()=>{enters++;},exit:async()=>{exits++;}};ready(a.w.View3D);await pending;assert.equal(a.run('viewMode'),'3d');assert.equal(a.run('switching'),false);assert.equal(enters,1);await a.run("setView('2d')");assert.equal(exits,1);assert.equal(a.run('JSON.stringify(state)'),before);
  const b=app();t.after(b.close);b.w.loadView3D=async()=>{throw Error('Download failed');};await b.run("setView('3d')");assert.equal(b.run('viewMode'),'2d');assert.equal(b.run('switching'),false);assert.equal(b.w.document.body.classList.contains('busy'),false);assert.match(b.w.document.getElementById('toast').textContent,/加载失败/);b.w.loadView3D=async()=>{b.w.View3D={enter:async()=>{},exit:async()=>{}};return b.w.View3D;};await b.run("setView('3d')");assert.equal(b.run('viewMode'),'3d');
});

const storageEntries=a=>Object.fromEntries(Array.from({length:a.w.localStorage.length},(_,i)=>{const k=a.w.localStorage.key(i);return[k,a.w.localStorage.getItem(k)];}));

test('saved changes can restore the website layout after reload and recover the old layout after another reload',async t=>{
  const a=app({'huxing-active-plan-v1':'home-renovation'});t.after(a.close);
  const original=a.run('JSON.stringify(state)');a.tap();a.click('confirmEdit');a.drag();a.click('savePlan');a.click('finishEdit');
  const moved=a.run('JSON.stringify(state)');assert.notEqual(moved,original);
  const b=app(storageEntries(a));t.after(b.close);assert.equal(b.run('undoStack.length'),0);assert.equal(b.run('ui.editing'),false);
  assert.notEqual(b.w.getComputedStyle(b.w.document.getElementById('reset')).display,'none');assert.match(b.w.document.getElementById('reset').textContent,/恢复线上版本/);
  b.w.confirm=()=>true;b.click('reset');assert.equal(b.run('JSON.stringify(state)'),original);assert.equal(b.run('ui.editing'),false);
  const recoveryKey=b.run('layoutRecoveryKey(PLAN_ID)'),store=b.run('STORE'),snapshotKey=b.run('planSnapshotKey(PLAN_ID)');
  assert.equal(b.w.localStorage.getItem(recoveryKey),moved);assert.equal(b.w.localStorage.getItem(store),original);assert.deepEqual(JSON.parse(b.w.localStorage.getItem(snapshotKey)).state,JSON.parse(original));
  assert.equal(b.w.document.getElementById('recoverLayout').hidden,false);
  const restoredStorage=storageEntries(b),restoredHistory=b.run('undoStack.length');b.click('reset');assert.deepEqual(storageEntries(b),restoredStorage);assert.equal(b.run('undoStack.length'),restoredHistory);assert.equal(b.w.localStorage.getItem(recoveryKey),moved);
  await b.run("switchPlan('original')");assert.equal(b.w.document.getElementById('recoverLayout').hidden,true);
  await b.run("switchPlan('home-renovation')");assert.equal(b.w.document.getElementById('recoverLayout').hidden,false);
  const c=app(storageEntries(b));t.after(c.close);c.w.confirm=()=>true;c.click('recoverLayout');assert.equal(c.run('JSON.stringify(state)'),moved);assert.equal(c.run('ui.editing'),false);
  assert.equal(c.w.localStorage.getItem(recoveryKey),moved);c.run('enterEditMode()');c.click('undo');assert.equal(c.run('JSON.stringify(state)'),original);
});

test('canceling a website restore leaves state, storage and history untouched',t=>{
  const a=app({'huxing-active-plan-v1':'home-renovation'});t.after(a.close);a.run('state.furniture[0].cx+=50;saveCurrentPlan()');
  const state=a.run('JSON.stringify(state)'),storage=storageEntries(a);let confirmations=0;a.w.confirm=()=>{confirmations++;return false;};a.click('reset');
  assert.equal(confirmations,1);assert.equal(a.run('JSON.stringify(state)'),state);assert.deepEqual(storageEntries(a),storage);assert.equal(a.run('undoStack.length'),0);assert.equal(a.w.document.getElementById('recoverLayout').hidden,true);
});

test('a failed restore rolls back all saved keys and retains the edited layout',t=>{
  const a=app({'huxing-active-plan-v1':'home-renovation'});t.after(a.close);a.run('state.furniture[0].cx+=50;saveCurrentPlan()');
  const state=a.run('JSON.stringify(state)'),storage=storageEntries(a),snapshot=a.run('planSnapshotKey(PLAN_ID)'),prototype=Object.getPrototypeOf(a.w.localStorage),set=prototype.setItem;let fail=true;
  prototype.setItem=function(key,value){if(fail&&key===snapshot){fail=false;throw new a.w.DOMException('Quota exceeded','QuotaExceededError');}return set.call(this,key,value);};
  a.w.confirm=()=>true;a.click('reset');assert.equal(fail,false);assert.equal(a.run('JSON.stringify(state)'),state);assert.deepEqual(storageEntries(a),storage);assert.equal(a.run('undoStack.length'),0);assert.equal(a.w.document.getElementById('recoverLayout').hidden,true);
});


test('browsing measures two points and touch drags without unlocking furniture, and measurements survive reload',t=>{
  const a=app({'huxing-active-plan-v1':'home-renovation'});t.after(a.close);const svg=a.w.document.getElementById('plan');
  assert.notEqual(a.w.getComputedStyle(a.w.document.querySelector('[data-tool="measure"]')).display,'none');
  assert.equal(a.w.getComputedStyle(a.w.document.querySelector('[data-tool="demolish"]')).display,'none');
  const furniture=a.run('JSON.stringify(state.furniture)'),walls=a.run('JSON.stringify(state.demolished)');a.key('m');assert.equal(a.run('ui.tool'),'measure');assert.equal(a.run('ui.editing'),false);
  a.run('view={x0:100000,y0:100000,s:.5}');
  a.pointer(svg,'pointerdown',100,100);a.pointer(svg,'pointerup',100,100);a.pointer(svg,'pointerdown',750,100);a.pointer(svg,'pointerup',750,100);
  assert.equal(a.run('state.measures.length'),1);assert.equal(a.run('Math.hypot(state.measures[0].b.x-state.measures[0].a.x,state.measures[0].b.y-state.measures[0].a.y)'),650);assert.match(a.w.document.getElementById('gMeasure').textContent,/650 mm/);
  a.drag(100,0,'touch');assert.equal(a.run('state.measures.length'),2);assert.equal(a.run('JSON.stringify(state.furniture)'),furniture);assert.equal(a.run('JSON.stringify(state.demolished)'),walls);assert.equal(a.run('undoStack.length'),0);
  for(const key of ['Delete','r','ArrowRight','x'])a.key(key);assert.equal(a.run('JSON.stringify(state.furniture)'),furniture);assert.equal(a.run('ui.editing'),false);
  const b=app(storageEntries(a));t.after(b.close);assert.equal(b.run('state.measures.length'),2);assert.equal(b.run('ui.editing'),false);b.click('clearMeasurements');assert.equal(b.run('state.measures.length'),0);assert.equal(b.run('JSON.stringify(state.furniture)'),furniture);
  a.key('v');assert.equal(a.run('ui.tool'),'select');assert.equal(a.run('ui.editing'),false);
});
