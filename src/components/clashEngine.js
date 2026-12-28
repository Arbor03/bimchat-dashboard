// Only retry rejected solids. Weld coincident IFC seams within 0.01 mm.
function weld(points,faces){
 const eps=.00001,cells=new Map(),indices=[],out=[],tri=[]
 for(let i=0;i<points.length;i+=3){
  const x=points[i],y=points[i+1],z=points[i+2],a=Math.floor(x/eps),b=Math.floor(y/eps),c=Math.floor(z/eps)
  let index
  search:for(let u=a-1;u<=a+1;u++)for(let v=b-1;v<=b+1;v++)for(let w=c-1;w<=c+1;w++){
   const list=cells.get([u,v,w].join('/'))
   if(list)for(const t of list)if(Math.hypot(out[t]-x,out[t+1]-y,out[t+2]-z)<=eps){index=t;break search}
  }
  if(index===undefined){
   const key=[a,b,c].join('/')
   if(!cells.has(key))cells.set(key,[])
   index=out.length;cells.get(key).push(index);out.push(x,y,z)
  }
  indices.push(index/3)
 }
 for(let i=0;i<faces.length;i+=3){
  const a=indices[faces[i]],b=indices[faces[i+1]],c=indices[faces[i+2]]
  if(a!==b&&b!==c&&c!==a)tri.push(a,b,c)
 }
 // Split unmatched edges only at existing collinear boundary vertices.
 // This fixes T-junctions without capping holes or inventing surfaces.
 const edges=new Map(),boundary=new Set()
 const key=(a,b)=>Math.min(a,b)+'/'+Math.max(a,b)
 for(let i=0;i<tri.length;i+=3)for(let j=0;j<3;j++){
  const a=tri[i+j],b=tri[i+(j+1)%3],k=key(a,b)
  edges.set(k,(edges.get(k)||0)+(a<b?1:-1))
 }
 for(const [k,n] of edges)if(n)k.split('/').forEach(x=>boundary.add(+x))
 if(!boundary.size||boundary.size>512)return new MeshInput(out,tri)
 const fixed=[]
 let budget=1000000
 function split(a,b,c,depth){
  if(depth>64)throw Error('Excessive boundary splits')
  for(let side=0;side<3;side++){
   if(edges.get(key(a,b))){
    const x=out[3*a],y=out[3*a+1],z=out[3*a+2]
    const dx=out[3*b]-x,dy=out[3*b+1]-y,dz=out[3*b+2]-z,len=dx*dx+dy*dy+dz*dz
    for(const p of boundary){
     if(--budget<0)throw Error('Boundary limit')
     if(p===a||p===b||p===c)continue
     const u=out[p*3]-x,v=out[p*3+1]-y,w=out[p*3+2]-z,t=(u*dx+v*dy+w*dz)/len
     if(t<=0||t>=1||Math.hypot(u-t*dx,v-t*dy,w-t*dz)>eps)continue
     edges.set(key(a,p),1);edges.set(key(p,b),1)
     split(a,p,c,depth+1);split(p,b,c,depth+1)
     return
    }
   }
   const next=a;a=b;b=c;c=next
  }
  fixed.push(a,b,c)
 }
 for(let i=0;i<tri.length;i+=3)split(tri[i],tri[i+1],tri[i+2],0)
 return new MeshInput(out,fixed)
}
class MeshInput{
 constructor(vertices,faces){this.numProp=3;this.vertProperties=Float32Array.from(vertices);this.triVerts=Uint32Array.from(faces)}
}
// World coordinates are metres. Keep full precision until the final mesh conversion.
export function scan(lib,items,threshold=0,progress=()=>{}){
 const {Mesh,Manifold}=lib
 if(!Number.isFinite(threshold)||threshold<0)throw Error('Invalid volume threshold')
 const repaired=new Set(),reason={},solids=new Map(),errors=new Set(),hits=[],pairs=[]
 function solid(row){
  if(solids.has(row.key))return solids.get(row.key)
  const parts=[]
  let result=null
  try{
   for(const p of row.meshes){
    if(!p.points.length)continue
    const verts=Float32Array.from(p.points)
    const triangles=p.indices?.length?Uint32Array.from(p.indices):Uint32Array.from({length:verts.length/3},(_,i)=>i)
    if(!triangles.length||triangles.length%3||verts.length%3||triangles.some(i=>i>=verts.length/3)||!verts.every(Number.isFinite))throw Error('Invalid triangles')
    let body
    const create=()=>{
     const mesh=new Mesh({numProp:3,vertProperties:verts,triVerts:triangles})
     mesh.merge()
     body=new Manifold(mesh)
     if(body.status()!=='NoError'){body.delete();body=null;throw Error('Open solid')}
    }
    function build(){
     try{create()}catch(e){
      if(verts.length>600000)throw e
      const merged=weld(verts,triangles)
      body=new Manifold(new Mesh(merged))
      if(body.status()!=='NoError'){body.delete();body=null;throw Error('Invalid seam')}
      repaired.add(row.key)
     }
    }
    build()
    if(body.volume()<0){
     body.delete();body=null
     for(let i=0;i<triangles.length;i+=3){const t=triangles[i];triangles[i]=triangles[i+1];triangles[i+1]=t}
     build()
    }
    if(!body||body.volume()<=0){body?.delete();throw Error('Degenerate geometry')}
    parts.push(body)
   }
   if(!parts.length)throw Error('No geometry')
   result=parts.length===1?parts.pop():Manifold.union(parts)
   if(result.status()!=='NoError'||!(result.volume()>0))throw Error('Invalid solid')
  }catch(e){reason[row.key]=(e.message||String(e)).slice(0,80)+' · '+row.meshes.map(m=>m.points.length/3+' vertices').slice(0,5).join(', ');result?.delete();result=null;errors.add(row.key)}
  finally{parts.forEach(x=>x.delete())}
  solids.set(row.key,result)
  return result
 }
 const sorted=items.slice().sort((a,b)=>a.min[0]-b.min[0])
 let checks=0
 for(let i=0;i<sorted.length;i++){
  const a=sorted[i]
  for(let j=i+1;j<sorted.length&&sorted[j].min[0]<a.max[0];j++){
   if(++checks>5000000)throw Error('Too many candidates. Narrow the categories.')
   const b=sorted[j]
   if(a.file===b.file||a.side&&a.side===b.side)continue
   if([0,1,2].some(k=>Math.min(a.max[k],b.max[k])-Math.max(a.min[k],b.min[k])<=1e-5))continue
   pairs.push(a.side===2?[b,a]:[a,b])
   if(pairs.length>20000)throw Error('More than 20,000 candidate pairs. Narrow the scope.')
  }
 }
 let skipped=0,vertices=0
 try{
  for(let i=0;i<pairs.length;i++){
   if(i%20===0)progress(i,pairs.length)
   const [a,b]=pairs[i],one=solid(a),two=solid(b)
   if(!one||!two){skipped++;continue}
   let hit
   try{
    hit=one.intersect(two)
    const volume=hit.volume()*1e6
    if(hit.status()!=='NoError'||!Number.isFinite(volume)||volume< -0.001){errors.add(a.key);errors.add(b.key);skipped++;continue}
    if(volume<=Math.max(.001,threshold))continue
    const mesh=hit.getMesh(),bounds=hit.boundingBox()
    vertices+=mesh.vertProperties.length
    if(vertices>6000000||hits.length>=5000)throw Error('Result limit reached. Narrow the scope.')
    hits.push({a:a.key,b:b.key,volume,min:bounds.min,max:bounds.max,points:mesh.vertProperties.slice(),indices:mesh.triVerts.slice()})
   }finally{hit?.delete()}
  }
  hits.sort((x,y)=>y.volume-x.volume)
  return {hits,reason,repaired:[...repaired].filter(k=>!errors.has(k)),candidates:pairs.length,skipped,errors:[...errors]}
 }finally{for(const s of solids.values())s?.delete()}
}
