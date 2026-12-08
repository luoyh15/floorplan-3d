const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),doc=JSON.parse(fs.readFileSync(path.join(root,'floorplans/home-renovation.json'))),p=doc.plan;
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+' vs '+b),get=id=>doc.state.furniture.find(f=>f.id===id),bounds=f=>{const r=f.rot*Math.PI/180,dx=Math.abs(Math.cos(r))*f.w/2+Math.abs(Math.sin(r))*f.d/2,dy=Math.abs(Math.sin(r))*f.w/2+Math.abs(Math.cos(r))*f.d/2;return[f.cx-dx,f.cy-dy,f.cx+dx,f.cy+dy];};
function clippedArea(poly,rect){let points=poly;for(const [axis,bound,sign]of [[0,rect[0],1],[0,rect[2],-1],[1,rect[1],1],[1,rect[3],-1]]){const out=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],ia=(a[axis]-bound)*sign>=0,ib=(b[axis]-bound)*sign>=0;if(ia)out.push(a);if(ia!==ib){const t=(bound-a[axis])/(b[axis]-a[axis]);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}}points=out;}return Math.abs(points.reduce((sum,a,i)=>{const b=points[(i+1)%points.length];return sum+a[0]*b[1]-b[0]*a[1];},0)/2);}
const wallPoly=w=>w[5]||[[w[0],w[1]],[w[2],w[1]],[w[2],w[3]],[w[0],w[3]]];

test('balcony B has 1300 mm clear spans and aligned 200 mm east wall and glazing bands',()=>{
  const west=p.windows.find(w=>w.id==='W03_BALCONY_B_WEST'),left=west.a[0]+west.t/2,right=p.walls[22][0];near(right-left,1300);near(left,11003);
  for(const i of [7,20,21,22]){near(p.walls[i][0],right);near(p.walls[i][2],right+200);}
  for(const id of ['W04_KITCHEN_BALCONY_B','W05_DINING_BALCONY_B']){const w=p.windows.find(w=>w.id===id);near(w.t,200);near(w.a[0]-w.t/2,right);near(w.a[0]+w.t/2,right+200);}
  const room=p.rooms.find(r=>r.id==='BAL_B');for(const y of [4500,5500,6500,6925]){const cuts=[];for(let i=0;i<room.poly.length;i++){const a=room.poly[i],b=room.poly[(i+1)%room.poly.length];if((a[1]>y)!==(b[1]>y))cuts.push(a[0]+(y-a[1])/(b[1]-a[1])*(b[0]-a[0]));}cuts.sort((a,b)=>a-b);near(cuts.at(-1)-cuts[0],1300);}
  near(p.walls[10][2],left);near(p.walls[11][2],left);
});

test('washer and dryer use 600 by 800 footprints with 100 mm total spare width and no wall overlaps',()=>{
  const washer=get('fmw38ma0665'),dryer=get('fmw38puxz67');assert.equal(washer.type,'washer');assert.equal(dryer.type,'dryer');const a=bounds(washer),b=bounds(dryer);
  for(const f of [washer,dryer]){assert.equal(f.w,600);assert.equal(f.d,800);near(bounds(f)[3],6944);for(const w of p.walls)near(clippedArea(wallPoly(w),bounds(f)),0);}
  near(a[0]-p.balconyBSpec.left,25);near(b[0]-a[2],50);near(p.balconyBSpec.right-b[2],25);near(1300-washer.w-dryer.w,100);
});

test('moving west piers preserves the confirmed bathroom A window opening',()=>{
  const w=p.windows.find(w=>w.id==='W07_BATH_A_NORTH');assert.deepEqual(w.a,[10965,7084]);assert.deepEqual(w.b,[11469,7084]);near(w.t,280);near(clippedArea(wallPoly(p.walls[11]),[w.a[0],w.a[1]-w.t/2,w.b[0],w.a[1]+w.t/2]),0);
});

test('revision 55 saved layouts update only the two laundry appliances and later edits remain movable',()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),classic=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1],nodes=new Map(),ctx=vm.createContext({setTimeout,clearTimeout,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},document:{querySelector:k=>{if(!nodes.has(k))nodes.set(k,{});return nodes.get(k);}},matchMedia:()=>({matches:false}),window:{}});vm.runInContext(classic.slice(0,classic.indexOf('/* ======================= 颜色')),ctx);const run=s=>vm.runInContext(s,ctx);
  run("activatePlanData(RENOVATION_DOCUMENT.plan);state=copyData(RENOVATION_DOCUMENT.state);state.planRevision=55;Object.assign(state.furniture.find(f=>f.id==='fmw38ma0665'),{type:'dryer',w:600,d:600,cx:11136,cy:6644});Object.assign(state.furniture.find(f=>f.id==='fmw38puxz67'),{d:600,cx:11896.5,cy:6644});state.furniture[0].cx+=123;state.measures=[{a:{x:0,y:0},b:{x:10,y:20}}];const before=JSON.stringify(state.furniture.filter(f=>!['fmw38ma0665','fmw38puxz67'].includes(f.id)));state=fixState(state)");
  assert.equal(run('state.planRevision'),65);assert.equal(run("state.furniture.find(f=>f.id==='fmw38ma0665').type"),'washer');assert.equal(run("state.furniture.find(f=>f.id==='fmw38ma0665').d"),800);assert.equal(run("JSON.stringify(state.furniture.filter(f=>!['fmw38ma0665','fmw38puxz67'].includes(f.id)))===before"),true);assert.equal(run('state.measures.length'),1);run("state.furniture.find(f=>f.id==='fmw38ma0665').cx+=10;const edited=JSON.stringify(state);state=fixState(state)");assert.equal(run('JSON.stringify(state)===edited'),true);
});