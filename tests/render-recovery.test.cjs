const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const helpers=html.slice(html.indexOf('function renderPixelRatio('),html.indexOf('/* ======================= 初始化',html.indexOf('function renderPixelRatio(')));
test('large high-DPI viewports stay within drawing-buffer budget',()=>{
 const ctx=vm.createContext({});vm.runInContext(helpers,ctx);
 for(const [w,h,dpr] of [[1440,900,2],[3840,2160,3],[390,844,3]]){
  const r=vm.runInContext(`renderPixelRatio(${w},${h},${dpr})`,ctx);
  assert.ok(w*h*r*r<=1500001);assert.ok(r<=1.25&&r<=dpr);
 }
});
test('64 downlights use at most eight active lights and leave room for distinct circuits',()=>{
 const lights=Array.from({length:64},(_,i)=>({isPointLight:true,intensity:i<4?0:1,uuid:String(i),userData:{socialCircuit:'c'+(i%8)}}));
 const ctx=vm.createContext({scene:{traverse:fn=>lights.forEach(fn)}});vm.runInContext(helpers,ctx);
 vm.runInContext('updatePointLightBudget()',ctx);
 assert.equal(lights.filter(l=>l.visible).length,8);
 assert.equal(new Set(lights.filter(l=>l.visible).map(l=>l.userData.socialCircuit)).size,8);
 assert.ok(lights.slice(0,4).every(l=>!l.visible));
 lights.forEach(l=>l.intensity=0);vm.runInContext('updatePointLightBudget()',ctx);
 assert.ok(lights.every(l=>!l.visible));
});
test('lost context cancels rendering and resolves transitions; restoration resumes in reduced mode',()=>{
 let prevented=0,cancelled=0,resolved=0,started=0,synced=0;
 const ctx=vm.createContext({contextLost:false,active:true,raf:7,fly:{},anim:{res:()=>resolved++},event:{preventDefault:()=>prevented++},cancelAnimationFrame:()=>cancelled++,stage:{classList:{remove(){}}},walkCtl:{isLocked:false},labelRenderer:{domElement:{style:{}}},$:()=>({}),tr:s=>s,renderer:{setPixelRatio(){},shadowMap:{enabled:true}},SW:()=>1440,SH:()=>900,devicePixelRatio:2,sync:()=>synced++,applyGrow(){},HINT_ORBIT:'orbit',opt:{mode:'orbit'},orbit:{},startLoop:()=>started++});
 vm.runInContext(helpers,ctx);vm.runInContext('handleContextLost(event)',ctx);
 assert.equal(prevented,1);assert.equal(cancelled,1);assert.equal(resolved,1);assert.equal(ctx.raf,0);assert.equal(ctx.contextLost,true);
 vm.runInContext('handleContextRestored()',ctx);
 assert.equal(ctx.contextLost,false);assert.equal(ctx.renderer.shadowMap.enabled,false);assert.equal(started,1);assert.equal(synced,1);
});
