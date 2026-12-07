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
  for(const key of ['Delete','Backspace','r','ArrowRight','m','x'])a.key(key);
  a.key('d',{ctrlKey:true});a.key('z',{ctrlKey:true});a.key('y',{ctrlKey:true});
  a.click('clearAll');a.click('reset');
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
