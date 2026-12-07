const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=process.env.FLOORPLAN_TEST_ROOT || path.join(__dirname,'..');
const doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/demolition-preview.json'))),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
function app(saved){const data=new Map([['huxing-active-plan-v1',doc.plan.id]]);if(saved)data.set('huxing-design-'+doc.plan.id+'-v1',JSON.stringify(saved));const ctx=vm.createContext({setTimeout,clearTimeout,matchMedia:()=>({matches:false}),window:{},document:{querySelector:()=>({})},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];vm.runInContext(script.slice(0,script.indexOf('/* ======================= 颜色')),ctx);return expr=>JSON.parse(vm.runInContext('JSON.stringify('+expr+')',ctx));}
test('bedroom C measured wall faces give 5200 mm width, a 630 mm south offset and the 2150/1000/850 mm vertical chain',()=>{
  const p=doc.plan;
  assert.equal(p.walls[30][0]-p.walls[26][2],5200);
  assert.equal(p.walls[28][1]-p.walls[40][1],630);
  assert.equal(p.walls[28][1]-p.walls[27][1],2150);
  assert.equal(p.walls[27][1]-p.walls[26][3],1000);
  assert.equal(p.walls[26][3]-p.walls[23][3],850);
  assert.equal(p.walls[28][1]-p.walls[23][3],4000);
  const f=doc.state.furniture.find(f=>f.id==='fmw3afwyh98');assert.equal(f.w,2250);assert.equal(f.cy-f.w/2,p.walls[23][3]);
  const d=p.doors.find(d=>d.name==='卫生间B门');assert.equal(d.rect[1],p.walls[35][1]);assert.equal(d.rect[3],p.walls[35][3]);assert.equal(d.rect[3],p.corridorBSpec.top);
  for(const i of [24,25])assert.equal(p.walls[i][3],p.walls[23][3]);
  assert.equal(p.walls[36][1],p.walls[37][1]);assert.equal(p.walls[38][1],p.walls[37][1]);
  assert.deepEqual(app()('activePlan'),p);
});
test('all sixteen bedroom C dimension labels remain unique, match their endpoints and follow wardrobe edits',()=>{
  const run=app(),a=run("measuredDimensionAnnotations(activePlan,state.furniture).filter(a=>a.id.startsWith('bed-c-'))");
  assert.equal(a.length,16);assert.equal(new Set(a.map(d=>d.id)).size,16);
  for(const d of a)assert.equal(Math.round(Math.hypot(d.b[0]-d.a[0],d.b[1]-d.a[1])),Number(d.label.match(/\d+$/)[0]));
  run("(state.furniture.find(f=>f.id==='fmw3afwyh98').w=2200)");
  assert.equal(run("measuredDimensionAnnotations(activePlan,state.furniture).find(a=>a.id==='bed-c-wardrobe-length').label"),'衣柜长 2200');
});
test('bedroom C south opening faces and passage joint are flush while preserving the measured room size',()=>{
  const p=doc.plan,w=p.windows.find(w=>w.id===p.bedroomCSouthSpec.windowId),room=p.rooms.find(r=>r.id==='BED_C');
  for(const wall of [p.walls[28],p.walls[29]]){assert.equal(w.a[1]-w.t/2,wall[1]);assert.equal(w.a[1]+w.t/2,wall[3]);assert.equal(wall[3]-wall[1],250);}
  assert.equal(w.a[1],w.b[1]);assert.equal(p.walls[40][0],p.walls[30][0]);assert.equal(p.walls[30][1],p.walls[40][1]);
  assert.ok(room.poly.some(([x,y])=>x===p.walls[30][0]&&y===p.walls[40][1]));
  assert.equal(room.poly.some(([x,y])=>y===10626&&(x===6791||x===6917)),false);
  const {intersectionArea}=require('./helpers/polygon-intersection.cjs');
  for(const i of [28,29,30,40]){const a=p.walls[i],poly=[[a[0],a[1]],[a[2],a[1]],[a[2],a[3]],[a[0],a[3]]];for(const r of p.rooms)assert.ok(intersectionArea(r.poly,poly)<.01,r.id+' overlaps wall '+i);}
  assert.equal(p.bedroomCSpec.passageSouthWallClearance,630);assert.equal(p.bedroomCSpec.westLowerStraightWall,2150);assert.equal(p.bedroomCSpec.depth,4000);
});
test('revision 22 saves follow the approved linked walls once while applying the later measured bed clearance and retaining light states',()=>{
  const saved=app(doc.state)('state');saved.planRevision=22;
  for(const m of doc.plan.bedroomCSpec.furnitureMoves){const f=saved.furniture.find(f=>f.id===m.id);if(f)Object.assign(f,m.before);}
  saved.furniture.find(f=>f.id==='source-furniture-01').cx+=37;saved.bedroomBMainOn=false;
  const actual=app(saved)('state');
  for(const f of saved.furniture){const m=doc.plan.bedroomCSpec.furnitureMoves.find(m=>m.id===f.id);assert.deepEqual(actual.furniture.find(g=>g.id===f.id),m?(f.id==='source-furniture-01'?{...doc.state.furniture.find(g=>g.id===f.id),cy:f.cy}:doc.state.furniture.find(g=>g.id===f.id)):f,f.id);}
  assert.equal(actual.bedroomBMainOn,false);assert.deepEqual(app(actual)('state'),actual);
});

function clippedArea(poly,rect){let points=poly;for(const [axis,bound,sign] of [[0,rect[0],1],[0,rect[2],-1],[1,rect[1],1],[1,rect[3],-1]]){const out=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],ia=(a[axis]-bound)*sign>=0,ib=(b[axis]-bound)*sign>=0;if(ia)out.push(a);if(ia!==ib){const t=(bound-a[axis])/(b[axis]-a[axis]);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}}points=out;}return Math.abs(points.reduce((s,p,i)=>{const q=points[(i+1)%points.length];return s+p[0]*q[1]-q[0]*p[1];},0)/2);}
function polygonIntersectionArea(points,clip){
  const sign=Math.sign(clip.reduce((sum,p,i)=>{const q=clip[(i+1)%clip.length];return sum+p[0]*q[1]-q[0]*p[1];},0));
  for(let j=0;j<clip.length;j++){
    const a=clip[j],b=clip[(j+1)%clip.length],side=p=>sign*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])),out=[];
    for(let i=0;i<points.length;i++){const p=points[i],q=points[(i+1)%points.length],sp=side(p),sq=side(q);if(sp>=0)out.push(p);if((sp>=0)!==(sq>=0)){const t=sp/(sp-sq);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);}}
    points=out;
  }
  return Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0)/2);
}
test('south wall chain is 600/3300/700/600 mm and the new triangular balcony has 1900 by 1200 mm clear legs with a 250 mm enclosure',()=>{
  const p=doc.plan,s=p.bedroomCSouthSpec,w=p.windows.find(w=>w.id===s.windowId),d=p.doors.find(d=>d.name===s.doorName);
  const edges=[p.walls[26][2],w.a[0],w.b[0],d.rect[2],p.walls[30][0]];
  assert.deepEqual(edges.slice(1).map((v,i)=>v-edges[i]),[600,3300,700,600]);
  assert.equal(d.len,700);assert.equal(p.walls[28][3]-p.walls[28][1],250);assert.equal(p.walls[29][3]-p.walls[29][1],250);
  const room=p.rooms.find(r=>r.id==='BAL_C'),[a,b,c]=room.poly;
  assert.equal(b[0]-a[0],1900);assert.equal(c[1]-b[1],1200);assert.equal(d.rect[0]-a[0],600);
  assert.equal(clippedArea(room.poly,[-1e6,-1e6,1e6,1e6]),1140000);
  const wall=p.walls[Number(s.balcony.diagonalWallId.slice(1))],line=[c[0]-a[0],c[1]-a[1]],length=Math.hypot(...line);
  for(const q of wall[5].slice(2))assert.ok(Math.abs(Math.abs(line[0]*(q[1]-a[1])-line[1]*(q[0]-a[0]))/length-250)<.000001);
  for(const r of p.rooms)assert.ok(polygonIntersectionArea(r.poly,wall[5])<.01,'new enclosure intersects '+r.id);
  assert.equal(p.walls[30][0],6791);assert.equal(p.walls[30][2],7043);
});
test('removed bedroom C storage cabinets leave the 900 mm route and balcony opening clear',()=>{
  const p=doc.plan;
  for(const id of ['fmw3f5w4g59','fmw3f0iyi76'])assert.equal(doc.state.furniture.some(f=>f.id===id),false);
  const c=p.doors.find(d=>d.name==='卧室C门'),b=p.doors.find(d=>d.name==='卫生间B门');assert.equal(c.len,900);assert.equal(c.rect[0]-b.rect[2],1700);
  const door=p.doors.find(d=>d.name===p.bedroomCSouthSpec.doorName);
  for(const item of doc.state.furniture){const angle=item.rot*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),poly=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[item.cx+u*item.w/2*c-v*item.d/2*s,item.cy+u*item.w/2*s+v*item.d/2*c]);assert.ok(clippedArea(poly,door.rect)<.01,item.id+' blocks balcony door');}
});
test('triangular balcony outer parapet renders at one meter while the shared bedroom B wall remains full height',()=>{
  const p=doc.plan,s=p.bedroomCSouthSpec.balcony,i=Number(s.diagonalWallId.slice(1)),heights=[],group={clear(){}};
  assert.equal(s.wallHeightApproximate,true);assert.equal(s.wallHeight,1000);assert.equal(p.walls[i][6],1);assert.equal(p.walls[30][6],undefined);
  const ctx=vm.createContext({archFloor:group,archUp:group,lampG:group,doors:[],colliders:[],ROOMS:[],DOORS:[],SLIDES:[],WINS:[],WALLS:p.walls,H:p.ceilingHeight,activePlan:{pipes:[],annotations:[],lintels:[]},state:{demolished:[]},opt:{cut:2.8},clearGroup(){},wallBox:(w,base,top)=>heights.push([w,base,top]),wallPoly:w=>w[5]||[[w[0],w[1]],[w[2],w[1]],[w[2],w[3]],[w[0],w[3]]],wx:x=>x/1000,wz:y=>y/1000,applyLight(){},applyGrow(){}});
  const start=html.indexOf('function buildArch(){');vm.runInContext(html.slice(start,html.indexOf('\n}',start)+2),ctx);vm.runInContext('buildArch()',ctx);
  assert.equal(heights.find(([w])=>w===p.walls[i])[2],1);assert.equal(heights.find(([w])=>w===p.walls[30])[2],2.8);
});
test('all built-in bedroom wardrobes are 600 mm deep with preserved fronts and rear-wall thickness corrections',()=>{
  const p=doc.plan,get=id=>doc.state.furniture.find(f=>f.id===id),a=get('fmw3b6z61111'),b=get('fmw3b6q15110'),c=get('fmw3afwyh98');
  for(const f of [a,b,c]){assert.equal(f.d,600);assert.equal(f.builtIn,true);}
  assert.equal(a.cy+a.d/2,11394);assert.equal(b.cx-b.d/2,11643);assert.equal(c.cx-c.d/2,5891);
  assert.equal(b.cx+b.d/2,p.walls[45][0]);assert.equal(c.cx+c.d/2,p.walls[33][0]);
  assert.equal(p.walls[45][2]-p.walls[45][0],260);assert.equal(p.walls[33][2]-p.walls[33][0],224);
  assert.equal(p.walls[45][2],12503);assert.equal(p.walls[33][2],6715);
  assert.equal(b.cx-b.d/2-p.bedroomBSpec.right,1100);
  assert.equal(p.bedroomBSpec.width,3500);assert.equal(p.bedroomBSpec.depth,3250);
});
test('revision 23 saves receive the new balcony room and measured built-in cabinets without losing personal edits',()=>{
  const p=doc.plan,saved=app(doc.state)('state');saved.planRevision=23;delete saved.rooms.BAL_C;
  for(const m of [...p.bedroomCSouthSpec.furnitureMoves,...p.builtInWardrobeSpec.furnitureMoves]){const f=saved.furniture.find(f=>f.id===m.id);if(f)Object.assign(f,m.before);}
  const bed=saved.furniture.find(f=>f.id==='source-furniture-01');bed.cx+=37;bed.scanHeight=777;saved.bedroomBMainOn=false;
  const actual=app(saved)('state');
  for(const f of actual.furniture)assert.deepEqual(f,f.id===bed.id?{...doc.state.furniture.find(g=>g.id===f.id),scanHeight:777}:doc.state.furniture.find(g=>g.id===f.id),f.id);
  assert.deepEqual(actual.rooms.BAL_C,{name:'三角阳台',mat:'tile600'});assert.equal(actual.bedroomBMainOn,false);
  assert.deepEqual(app(actual)('state'),actual);
});
