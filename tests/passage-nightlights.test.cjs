const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.FLOORPLAN_TEST_ROOT||path.join(__dirname,'..'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),p=doc.plan,html=fs.readFileSync(path.join(root,'index.html'),'utf8');
function app(saved){const data=new Map([['huxing-active-plan-v1',p.id]]);if(saved)data.set('huxing-design-'+p.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}}),script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expr=>JSON.parse(vm.runInContext('JSON.stringify('+expr+')',ctx));}
test('passage nightlights attach to the named north walls with 200 mm doorway-edge clearances and 370 mm upper edges',()=>{
  for(const [id,index,name,sign,room] of [['pass-b-nightlight',39,'卫生间A门',1,'PASS_B'],['bed-c-passage-nightlight',35,'卫生间B门',-1,'BED_C']]){
    const f=doc.state.furniture.find(f=>f.id===id),d=p.doors.find(d=>d.name===name),edge=sign>0?d.rect[2]:d.rect[0];
    assert.equal(f.type,'sensorNightLight');assert.equal(f.electricalRoom,room);assert.equal(f.scanElevation+f.scanHeight,370);assert.equal(f.cy-f.d/2,p.walls[index][3]);assert.equal(sign*(f.cx-sign*f.w/2-edge),200);assert.equal(f.sensorMode,'motion-and-darkness');
    assert.ok(f.cx-f.w/2>=p.walls[index][0]);assert.ok(f.cx+f.w/2<=p.walls[index][2]);
  }
});
test('revision 38 adds missing nightlights once while keeping furniture edits, lighting and geometry state',()=>{
  const saved=app(doc.state)('state');saved.planRevision=38;saved.furniture=saved.furniture.filter(f=>!p.supplementalElectrical.nightlightIds.includes(f.id));saved.furniture[0].cx+=17;saved.bedroomBMainOn=false;
  const actual=app(saved)('state');assert.deepEqual(actual.furniture.slice(0,saved.furniture.length),saved.furniture);assert.equal(actual.furniture.length,saved.furniture.length+2);assert.equal(actual.bedroomBMainOn,false);assert.deepEqual(app(actual)('state'),actual);
});
