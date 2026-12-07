const path=require('node:path');
const THREE=require(require.resolve('three',{paths:[path.join(__dirname,'../geometry-runtime')]}));
const signedArea=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1];},0)/2;
const triangles=p=>THREE.ShapeUtils.triangulateShape(p.map(a=>new THREE.Vector2(...a)),[]).map(t=>t.map(i=>p[i]));
function convexIntersection(points,clip){const sign=Math.sign(signedArea(clip));for(let j=0;j<clip.length;j++){const a=clip[j],b=clip[(j+1)%clip.length],side=p=>sign*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])),out=[];for(let i=0;i<points.length;i++){const p=points[i],q=points[(i+1)%points.length],sp=side(p),sq=side(q);if(sp>=0)out.push(p);if((sp>=0)!==(sq>=0)){const t=sp/(sp-sq);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);}}points=out;}return Math.abs(signedArea(points));}
function intersectionArea(a,b){const clips=triangles(b);return triangles(a).reduce((sum,t)=>sum+clips.reduce((s,c)=>s+convexIntersection(t,c),0),0);}
module.exports={intersectionArea,triangles,signedArea};
