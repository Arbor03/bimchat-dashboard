import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {FragmentsModels} from '@thatopen/fragments'
import worker from '@thatopen/fragments/worker?url'
import {shape,compare,palette} from './compareGeometry'
import './Compare3D.css'

async function extract(core,file,v,token,signal){
 const resp=await fetch('/local-3d/'+file.id+'/fragment?version='+v,{headers:{Authorization:'Bearer '+token},signal,cache:'no-store'})
 if(!resp.ok||resp.headers.get('content-type')?.includes('html'))throw Error('Version unavailable. Check access or refresh history.')
 const model=await core.load(await resp.arrayBuffer(),{modelId:'compare-'+v})
 signal.throwIfAborted()
 model.object.updateMatrixWorld(true)
 const ids=await model.getItemsIdsWithGeometry(),result=[]
 const categories=new Map(),levels=new Map()
 for(const [category,group] of Object.entries(await model.getItemsOfCategories([/.*/])))
  for(const id of group)categories.set(id,category)
 const tree=await model.getSpatialStructure()
 async function walk(node,level,parent){
  if(!node)return
  if(node.localId!=null&&[node.category,categories.get(node.localId),parent].some(c=>c?.toUpperCase()==='IFCBUILDINGSTOREY')){
   const [data]=await model.getItemsData([node.localId])
   level=data?.Name?.value||'Storey '+node.localId
  }
  if(level&&node.localId!=null)levels.set(node.localId,level)
  for(const child of node.children||[])await walk(child,level,node.localId==null?node.category:null)
 }
 await walk(tree)
 for(let i=0;i<ids.length;i+=100){
  signal.throwIfAborted()
  const group=ids.slice(i,i+100)
  const [guids,data,geometry]=await Promise.all([model.getGuidsByLocalIds(group),model.getItemsData(group),model.getItemsGeometry(group)])
  group.forEach((id,j)=>{
   const geo=shape(geometry[j],model.object.matrixWorld)
   if(!geo)throw Error('Incomplete model geometry. Try another publication.')
   const meta=data[j],name=meta?.Name?.value||'Item '+id
   result.push({...geo,guid:guids[j],name,category:categories.get(id)||'Other',level:levels.get(id)||'Unassigned',type:meta?.ObjectType?.value||String(name).replace(/:\d+$/,''),version:v})
  })
 }
 return result
}
function Scene({rows,visible,selected,pick,ghost,section}){
 const root=useRef(),view=useRef()
 useEffect(()=>{
  const host=root.current,scene=new T.Scene(),renderer=new T.WebGLRenderer({antialias:true})
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio))
  renderer.setClearColor(0xf1f5fa)
  host.append(renderer.domElement)
  const camera=new T.PerspectiveCamera(38,1,.01,100000),controls=new OrbitControls(camera,renderer.domElement)
  scene.add(new T.HemisphereLight(0xffffff,0xd5e0ef,2.1))
  const light=new T.DirectionalLight(0xffffff,1.8)
  light.position.set(5,8,3);scene.add(light)
  const materials={},items=[],resources=[],ray=new T.Raycaster()
  const all=new T.Box3()
  for(const row of rows){
   all.union(row.bounds)
   if(row.old)all.union(row.old.bounds)
  }
  const origin=all.getCenter(new T.Vector3())
  function add(row,previous){
   const label=previous?'ghost'+row.kind:row.kind,gray=label==='Unchanged'
   const mat=materials[label]??=previous?new T.LineBasicMaterial({color:palette[row.kind],transparent:true,opacity:.55}):
    new T.MeshStandardMaterial({color:palette[label],side:T.DoubleSide,flatShading:true,roughness:1,transparent:gray,opacity:gray?.22:1,depthWrite:!gray})
   for(const part of (previous?row.old:row).meshes){
    const geo=new T.BufferGeometry()
    const pts=new Float32Array(part.points.length)
    for(let i=0;i<pts.length;i+=3){
     pts[i]=part.points[i]-origin.x;pts[i+1]=part.points[i+1]-origin.y;pts[i+2]=part.points[i+2]-origin.z
    }
    geo.setAttribute('position',new T.BufferAttribute(pts,3))
    if(part.indices?.length)geo.setIndex(new T.BufferAttribute(part.indices,1))
    const object=previous?new T.LineSegments(new T.EdgesGeometry(geo,20),mat):new T.Mesh(geo,mat)
    resources.push(geo,object.geometry)
    object.userData={row,previous};items.push(object);scene.add(object)
   }
  }
  for(const row of rows){add(row,false);if(['Moved','Modified'].includes(row.kind))add(row,true)}
  const outline=new T.Box3Helper(new T.Box3(),0x132c4a)
  outline.visible=false;scene.add(outline)
  function draw(){renderer.render(scene,camera)}
  function fit(box){
   if(box.isEmpty())return
   const target=box.getCenter(new T.Vector3()).sub(origin)
   const r=Math.max(.05,box.getSize(new T.Vector3()).length()/2)
   camera.near=r/2000;camera.far=r*3000;camera.updateProjectionMatrix()
   camera.position.copy(target).addScaledVector(new T.Vector3(1,1.2,1.45).normalize(),r*3.45/Math.min(1,camera.aspect))
   controls.target.copy(target);controls.update();draw()
  }
  const resize=new ResizeObserver(()=>{
   const w=host.clientWidth,h=host.clientHeight
   if(!w||!h)return
   renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();fit(all)
  })
  resize.observe(host);controls.addEventListener('change',draw)
  let down
  renderer.domElement.onpointerdown=e=>{down=[e.clientX,e.clientY]}
  renderer.domElement.onpointerup=e=>{
   if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>4)return
   const rect=host.getBoundingClientRect()
   ray.setFromCamera(new T.Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),camera)
   pick(ray.intersectObjects(items.filter(x=>x.visible&&!x.userData.previous),false).find(hit=>renderer.clippingPlanes.every(plane=>plane.distanceToPoint(hit.point)>=0))?.object.userData.row||null)
  }
  view.current={items,fit,draw,outline,origin,renderer}
  return()=>{resize.disconnect();controls.dispose();outline.dispose();resources.forEach(g=>g.dispose());Object.values(materials).forEach(m=>m.dispose());renderer.dispose();renderer.domElement.remove()}
 },[rows,pick])
 useEffect(()=>{
  const {items,draw,outline,origin,renderer}=view.current
  for(const obj of items)obj.visible=visible.has(obj.userData.row)&&(!obj.userData.previous||ghost)
  outline.visible=!!selected&&visible.has(selected)
  if(outline.visible)outline.box.copy(selected.bounds).translate(origin.clone().negate())
  renderer.clippingPlanes=[]
  if(section&&outline.visible){
   const box=outline.box.clone().expandByScalar(.5)
   for(const axis of ['x','y','z']){
    const n=new T.Vector3();n[axis]=1
    renderer.clippingPlanes.push(new T.Plane(n,-box.min[axis]),new T.Plane(n.clone().negate(),box.max[axis]))
   }
  }
  draw()
 },[visible,selected,ghost,section])
 return <div className="cmp-view"><div className="cmp-stage" ref={root}/>
 <button disabled={!visible.size} onClick={()=>{
  const bounds=new T.Box3()
  for(const r of visible)if(!selected||selected===r){bounds.union(r.bounds);if(ghost&&r.old)bounds.union(r.old.bounds)}
  view.current.fit(bounds)
 }}>{selected?'Zoom to selection':'Fit visible'}</button>
 <small>Drag to orbit · Right-drag to pan · Scroll to zoom</small></div>
}
function Results({rows}){
 const [section,clip]=useState(false),[selected,pick]=useState(null),[filters,set]=useState({}),[kinds,show]=useState(Object.keys(palette)),[ghost,trace]=useState(true),[solo,isolate]=useState(false)
 const pool=rows.filter(row=>Object.entries(filters).every(([k,v])=>!v||row[k]===v))
 const visible=new Set(pool.filter(r=>kinds.includes(r.kind)&&(!solo||!selected||r===selected)))
 const choose=selected&&visible.has(selected)?selected:null
 function reset(){pick(null);isolate(false);clip(false)}
 const dimensions=r=>r.bounds.getSize(new T.Vector3()).toArray().map(n=>Math.round(n*1000)).join(' × ')+' mm'
 return <div className="cmp-grid">
 <Scene {...{rows,visible,selected:choose,pick,ghost,section}}/>
 <aside>
 <div><strong>{visible.size} of {rows.length} visible</strong></div>
 <div><button onClick={()=>{reset();show(Object.keys(palette).filter(x=>x!=='Unchanged'))}}>Changes only</button>
 <button onClick={()=>{reset();show(Object.keys(palette));set({})}}>Show all</button></div>
 {Object.entries(palette).map(([kind,color])=><button className="cmp-kind" key={kind} aria-pressed={kinds.includes(kind)} onClick={()=>{reset();show(kinds.includes(kind)?kinds.filter(x=>x!==kind):[...kinds,kind])}}>
 <i style={{background:color}}/>{kind}<b>{pool.filter(r=>r.kind===kind).length}</b></button>)}
 <label><input type="checkbox" checked={ghost} onChange={e=>trace(e.target.checked)}/> Previous outlines</label>
 {['category','level','type'].map(k=><label key={k}>{k[0].toUpperCase()+k.slice(1)}
 <select value={filters[k]||''} onChange={e=>{reset();set({...filters,[k]:e.target.value})}}><option value="">All</option>
 {[...new Set(rows.map(x=>x[k]))].sort().map(v=><option key={v}>{v}</option>)}</select></label>)}
 {choose&&<section><strong>{choose.kind} · {choose.name}</strong>
 <p>{choose.category} · {choose.level}</p><small>{choose.guid||'Missing IFC GlobalId'}</small>
 {choose.kind==='Moved'&&<p>Displacement {Math.round(choose.delta.length()*1000)} mm</p>}
 {choose.kind==='Modified'&&<p>Width × height × depth<br/>{dimensions(choose.old)} → {dimensions(choose)}</p>}
 <button onClick={()=>isolate(!solo)}>{solo?'Exit isolation':'Isolate'}</button><button aria-pressed={section} onClick={()=>clip(!section)}>{section?'Clear section':'Section box'}</button><button onClick={reset}>Clear selection</button></section>}
 <details><summary>Visible elements</summary>{[...visible].slice(0,200).map((r,i)=><button className="cmp-kind" key={i} onClick={()=>pick(r)}><i style={{background:palette[r.kind]}}/>{r.name}</button>)}{visible.size>200&&'First 200 shown'}</details>
 <small>IFC geometry · 1 mm precision. Unmatched items have missing or duplicate IDs.</small>
 </aside></div>
}
export default function Compare3D({file,items,token,close}){
 const [from,start]=useState(items[1].version),[to,end]=useState(items[0].version)
 const [rows,result]=useState(null),[state,note]=useState('Loading models…')
 const dialog=useRef()
 useEffect(()=>{const el=dialog.current;el.showModal();return()=>el.close()},[])
 useEffect(()=>{
  const ac=new AbortController(),signal=ac.signal
  async function run(){
   note('Reading v'+from+'…')
   const core=new FragmentsModels(worker)
   try{
    const before=await extract(core,file,from,token,signal)
    signal.throwIfAborted();note('Reading v'+to+'…')
    const after=await extract(core,file,to,token,signal)
    signal.throwIfAborted()
    const changes=compare(before,after)
    for(const item of [...before,...after,...changes])delete item.signature
    if(!changes.length){note('Neither version contains visible geometry.');return}
    result(changes)
   }finally{await core.dispose()}
  }
  run().catch(e=>{if(!signal.aborted){console.warn('3D comparison',e.message);note('Unable to compare these versions. Check access and the published geometry.')}})
  return()=>ac.abort()
 },[file.id,token,from,to])
 return createPortal(<dialog ref={dialog} className="cmp" aria-label="Compare 3D" onCancel={close}>
 <header><strong>Compare 3D</strong><span>{file.name}</span>
 <label>From <select value={from} onChange={e=>{result(null);start(+e.target.value)}}>{items.filter(i=>i.version<to).map(i=><option key={i.version} value={i.version}>v{i.version}</option>)}</select></label>
 <label>To <select value={to} onChange={e=>{result(null);end(+e.target.value)}}>{items.filter(i=>i.version>from).map(i=><option key={i.version} value={i.version}>v{i.version}</option>)}</select></label>
 <button onClick={close}>Close comparison</button></header>
 {rows?<Results rows={rows}/>:<p role="status">{state}</p>}
 </dialog>,document.body)
}
