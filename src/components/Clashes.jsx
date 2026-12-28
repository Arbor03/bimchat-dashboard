import {useState,useEffect,useRef,useMemo} from 'react'
import {createPortal} from 'react-dom'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {IssueActions,issueRequest,samePair} from './IssueActions'
import './Clashes.css'
import {editing} from './Coordination'
import {register} from './issueRegister'

const fmt=x=>x.toLocaleString('en-GB',{maximumFractionDigits:2})
const modelLabel=f=>f.name+' · #'+f.id+' · v'+f.version
const describe=r=>r.category+' · '+r.name
function frameMeshes(parts,frame){
 const box=new T.Box3(),meshes=[],v=new T.Vector3()
 for(const {positions,indices,transform} of parts){
  if(!positions?.length)continue
  const m=new T.Matrix4().multiplyMatrices(frame,new T.Matrix4().fromArray(transform.elements||transform))
  const points=new Float64Array(positions.length)
  for(let i=0;i<positions.length;i+=3){
   v.fromArray(positions,i).applyMatrix4(m);box.expandByPoint(v);v.toArray(points,i)
  }
  meshes.push({points,indices})
 }
 return {meshes,min:box.min.toArray(),max:box.max.toArray()}
}

function Preview({pair,viewpoint,initial}){
 const host=useRef(),view=useRef()
 useEffect(()=>{
  const el=host.current,scene=new T.Scene(),renderer=new T.WebGLRenderer({antialias:true})
  renderer.setClearColor(0xf2f6fa);renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  el.append(renderer.domElement)
  const camera=new T.PerspectiveCamera(36,1,.001,1000),controls=new OrbitControls(camera,renderer.domElement)
  scene.add(new T.HemisphereLight(0xffffff,0xe4edf4,2))
  const sun=new T.DirectionalLight(0xffffff,1.6);sun.position.set(3,6,5);scene.add(sun)
  const origin=new T.Vector3().fromArray(pair.min).lerp(new T.Vector3().fromArray(pair.max),.5)
  const all=new T.Box3(),zone=new T.Box3(),resources=[]
  function add(part,color,focus){
   const geo=new T.BufferGeometry(),pts=new Float32Array(part.points.length)
   for(let i=0;i<pts.length;i+=3){pts[i]=part.points[i]-origin.x;pts[i+1]=part.points[i+1]-origin.y;pts[i+2]=part.points[i+2]-origin.z}
   geo.setAttribute('position',new T.BufferAttribute(pts,3))
   if(part.indices?.length)geo.setIndex(new T.BufferAttribute(Uint32Array.from(part.indices),1))
   geo.computeBoundingBox();all.union(geo.boundingBox);if(focus)zone.union(geo.boundingBox)
   const material=new T.MeshStandardMaterial({color,side:T.DoubleSide,flatShading:true,transparent:!focus,opacity:focus?1:.24,depthWrite:focus})
   const mesh=new T.Mesh(geo,material);scene.add(mesh);resources.push(material,geo)
   if(pts.length<250000){
    const lines=new T.EdgesGeometry(geo,30),ink=new T.LineBasicMaterial({color:focus?0x971929:color,transparent:true,opacity:.72})
    scene.add(new T.LineSegments(lines,ink));resources.push(lines,ink)
   }
  }
  for(const p of pair.left.meshes)add(p,0x2860bd,false)
  for(const p of pair.right.meshes)add(p,0x008274,false)
  add(pair,0xee3344,true)
  function draw(){renderer.render(scene,camera)}
  function zoom(full){
   const box=full?all:zone,r=Math.max(.04,box.getSize(new T.Vector3()).length()*.5)
   const c=box.getCenter(new T.Vector3())
   controls.target.copy(c)
   camera.position.copy(c).addScaledVector(new T.Vector3(1,.8,1.3).normalize(),r*(full?2.65:5)/Math.min(1,camera.aspect))
   camera.near=r/2000;camera.far=Math.max(all.getSize(new T.Vector3()).length()*12,100)
   camera.updateProjectionMatrix();controls.update();draw()
  }
  view.current=zoom
  viewpoint.current={read:()=>({eye:camera.position.toArray(),target:controls.target.toArray()}),restore:s=>{
    camera.position.fromArray(s.eye);controls.target.fromArray(s.target);controls.update();draw()
  }}
  let started=false
  const resize=new ResizeObserver(()=>{
   if(!el.clientHeight||!el.clientWidth)return
   renderer.setSize(el.clientWidth,el.clientHeight);camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix()
   if(!started){started=true;zoom(false);if(initial)viewpoint.current.restore(initial)}else draw()
  })
  resize.observe(el);controls.addEventListener('change',draw)
  return ()=>{resize.disconnect();controls.dispose();resources.forEach(x=>x.dispose());renderer.dispose();renderer.domElement.remove()}
 },[pair])
 return <><div className="clCanvas" ref={host}/><div className="clBar"><button onClick={()=>view.current(false)}>Zoom to clash</button><button onClick={()=>view.current(true)}>Fit elements</button><span>Drag to orbit · Scroll to zoom</span></div></>
}

function csv(result){
 const quote=v=>{const s=String(v);return '"'+(/^[=+@\-\t\r]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'}
 const row=r=>[r.model,r.category,r.name,r.guid||'',r.id]
 const hdr=['Model','Category','Element','IFC GUID','Local ID']
 const rows=[['Clash',...hdr.map(x=>x+' A'),...hdr.map(x=>x+' B'),'Overlap cm3'],...result.map(h=>[h.number,...row(h.left),...row(h.right),h.volume.toFixed(3)])]
 const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.download='BIM-Link-Clashes.csv';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
}
export default function Clashes({models,versions,frags,close,project,me,token,focus}){
 const [files]=useState(()=>models.map(f=>({...f,version:versions.current[f.id],model:frags.current.list.get('file-'+f.id)})))
 const [catalog,setCatalog]=useState(null),[scope,configure]=useState({first:'',second:'',a:'',b:'',min:'0'}),[busy,wait]=useState('Reading model categories…'),[result,save]=useState(null),[query,search]=useState(''),[choice,pick]=useState(null),[error,fail]=useState('')
 const [info,link]=useState(null),[notice,say]=useState(''),[posting,post]=useState(false),[verification,verify]=useState('')
 const registerHost=useRef(null)
 const [listed,toggleRegister]=useState(false)
 useEffect(()=>{
  if(listed&&info&&registerHost.current){
   const host=registerHost.current
   register(host,info,cmd=>{if(!posting)send(cmd)},i=>{
    if(i.pair.every(a=>files.some(f=>f.id===a.file))&&catalog&&!busy){toggleRegister(false);run(i)}
    else say('Load both models in the federation before inspecting this issue.')
   })
  }
 },[listed,info,catalog,busy,posting])
 const viewpoint=useRef(),automatic=useRef(false)
 async function send(cmd){
  post(true);say('')
  try{
   const x=await issueRequest(project,token,cmd)
   link(x);say(cmd?.op==='create'?'Issue, viewpoint and linked task saved.':cmd?'Issue updated.':'')
  }catch(e){say(e.message)}
  finally{post(false)}
 }
 useEffect(()=>{send()},[])
 useEffect(()=>{
  if(!listed||busy||posting||!info)return
  let stop=false
  const timer=setInterval(async()=>{
   if(document.hidden||editing(registerHost.current))return
   try{
    const x=await issueRequest(project,token)
    if(!stop&&!editing(registerHost.current)&&JSON.stringify(x)!==JSON.stringify(info))link(x)
   }catch{if(!stop)say('Refresh failed. Check connection and access.')}
  },15000)
  return ()=>{stop=true;clearInterval(timer)}
 },[listed,busy,posting,info,project,token])
 const available=info?.issues.filter(i=>i.pair.every(a=>files.some(f=>f.id===a.file)))||[]
 useEffect(()=>{
  if(!automatic.current&&catalog&&info&&!busy){
   automatic.current=true
   const item=available.find(i=>i.id===focus)
   if(item)run(item)
   else if(focus)say('Issue unavailable for the loaded models.')
   else if(available.length)toggleRegister(true)
  }
 },[catalog,info,busy])
 const job=useRef(null),dialog=useRef()
 function cancel(){job.current?.worker?.terminate();job.current=null;wait('')}
 useEffect(()=>{
  let live=true
  const node=dialog.current
  node.showModal()
  Promise.all(files.map(async f=>{
   const ids=await f.model.getItemsIdsWithGeometry(),cats=new Map()
   for(const [cat,list] of Object.entries(await f.model.getItemsOfCategories([/.*/])))for(const id of list)cats.set(id,cat.toUpperCase())
   const elements=ids.map(id=>({id,category:cats.get(id)||'OTHER'})).filter(x=>!['IFCSPACE','IFCOPENINGELEMENT','IFCANNOTATION','IFCVIRTUAL ELEMENT','IFCVIRTUALELEMENT','IFCZONE','IFCSITE'].includes(x.category))
   return {...f,elements,categories:[...new Set(elements.map(x=>x.category))].sort()}
  })).then(x=>{if(live)setCatalog(x)}).catch(()=>{if(live)fail('Cannot read the loaded models. Reopen the federation.')}).finally(()=>{if(live)wait('')})
  return ()=>{live=false;job.current?.worker?.terminate();job.current=null;node.close()}
 },[])
 function update(v){verify("");configure({...scope,...v});save(null);pick(null);fail('');search('')}
 const pairMode=!!scope.first
 function inputs(k,category,label){
  const file=catalog?.find(f=>String(f.id)===scope[k])
  return <><label>{label}<select value={scope[k]} onChange={e=>{
   const id=e.target.value
   if(k==='first')update({first:id,second:id?String(files.find(x=>String(x.id)!==id).id):'',a:'',b:''})
   else update({second:id,b:''})
  }}>{k==='first'&&<option value="">All model pairs</option>}{files.filter(f=>k==='first'||String(f.id)!==scope.first).map(f=><option key={f.id} value={f.id}>{modelLabel(f)}</option>)}</select></label>
  {file&&<label>Category {label.slice(-1)}<select value={scope[category]} onChange={e=>update({[category]:e.target.value})}><option value="">All physical categories</option>{file.categories.map(c=><option key={c}>{c}</option>)}</select></label>}</>
 }
 async function run(focusIssue){
  verify('');say('')
  const settings=focusIssue?{first:String(focusIssue.pair[0].file),second:String(focusIssue.pair[1].file),a:'',b:'',min:'0'}:scope
  if(focusIssue)configure(settings)
  const current={};job.current=current;fail('');save(null);pick(null);search('');wait('Preparing geometry…')
  const rows=[],lookup=new Map(),missing=[]
  let floats=0
  try{
   for(const f of catalog){
    const side=!settings.first?0:String(f.id)===settings.first?1:String(f.id)===settings.second?2:-1
    if(side<0)continue
    const category=side===1?settings.a:settings.b
    let list=f.elements.filter(r=>!category||category===r.category)
    if(focusIssue){
     const ref=focusIssue.pair.find(x=>x.file===f.id)
     const ids=await f.model.getLocalIdsByGuids([ref.guid])
     if(job.current!==current)return
     list=list.filter(r=>r.id===ids[0])
     if(list.length!==1)throw Error('Element missing in '+f.name+'. Manual review needed. Task unchanged.')
    }
    if(!list.length)throw Error('No physical geometry for '+f.name)
    if(list.length+rows.length>15000)throw Error('Select fewer than 15,000 elements.')
    f.model.object.updateWorldMatrix(true,false)
    const frame=f.model.object.matrixWorld.clone()
    for(let i=0;i<list.length;i+=48){
     wait('Reading '+f.name+' · '+(i+1)+' / '+list.length)
     const batch=list.slice(i,i+48),ids=batch.map(x=>x.id)
     const [parts,meta,guids]=await Promise.all([f.model.getItemsGeometry(ids),f.model.getItemsData(ids),f.model.getGuidsByLocalIds(ids)])
     if(job.current!==current)return
     batch.forEach(({id,category},j)=>{
      const key=f.id+'-'+id,name=meta[j]?.Name?.value||'Item '+id
      const geometry=frameMeshes(parts[j]||[],frame)
      if(!geometry.meshes.length){missing.push(f.name+' / '+name);return}
      for(const m of geometry.meshes)floats+=m.points.length
      if(floats>18000000)throw Error('Geometry limit reached. Select fewer categories.')
      if(focusIssue&&guids[j]!==focusIssue.pair.find(a=>a.file===f.id).guid)throw Error('Identity changed. Review required.')
      const row={key,id,file:f.id,side,model:modelLabel(f),name,category,guid:guids[j],...geometry}
      lookup.set(key,row);rows.push(row)
     })
    }
   }
   if(new Set(rows.map(x=>x.file)).size<2)throw Error('At least two models with geometry are required.')
   wait('Checking solid intersections…')
   const worker=current.worker=new Worker(new URL('./clashWorker.js',import.meta.url),{type:'module'})
   worker.onerror=()=>{if(job.current===current){fail('Geometry engine unavailable. Reload and retry.');cancel()}}
   worker.onmessage=({data})=>{
    if(job.current!==current)return
    if(data.progress){wait(data.progress);return}
    cancel()
    if(data.error){fail(data.error);return}
    const o=data.output,hits=o.hits.map((h,i)=>({...h,number:i+1,left:lookup.get(h.a),right:lookup.get(h.b)}))
    save({...o,hits,count:rows.length,missing:[...missing,...o.errors.map(k=>lookup.get(k).model+' / '+lookup.get(k).name+' · '+(o.reason[k]||'Boolean operation failed'))]})
    pick(hits[0]?.number)
    if(focusIssue){
     const state=o.skipped||missing.length?'Unchecked':hits.length?'Still intersecting':'No overlap detected · confirm before closing the task'
     verify(focusIssue.title+' · '+state+' · '+rows.map(x=>x.model).join(' / '))
    }else if(!settings.first&&Number(settings.min)===0&&available.length){
     const states=available.map(i=>{
      const pair=i.pair.map(a=>rows.filter(x=>x.file===a.file&&x.guid===a.guid))
      const status=hits.some(h=>samePair(i,h))?'Still intersecting':pair.some(a=>a.length!==1||o.errors.includes(a[0].key))?'Review needed':'No overlap detected'
      return i.title+' · '+status
     })
     verify(states.join('  /  '))
    }
   }
   worker.postMessage({rows,minimum:Number(settings.min)})
  }catch(e){if(job.current===current){fail(e.message);cancel()}}
 }
 const filtered=useMemo(()=>result?.hits.filter(h=>[h.left,h.right].some(r=>[r.model,r.category,r.name,r.guid].join(' ').toLowerCase().includes(query.trim().toLowerCase())))||[],[query,result])
 const selected=filtered.find(x=>x.number===choice)||filtered[0]
 const issue=selected&&available.find(i=>samePair(i,selected))
 return createPortal(<dialog ref={dialog} className="clDialog" aria-label="Clash detection" onCancel={close}>
 <div className="clBar"><h2>Clash detection</h2><span>Hard clashes · Published geometry</span><button onClick={close}>Back to federation</button></div>
 <fieldset disabled={!!busy} className="clBar">
 {inputs('first','a','Model A')}{pairMode&&inputs('second','b','Model B')}
 <label>Minimum overlap (cm³)<input type="number" min="0" step="any" value={scope.min} onChange={e=>update({min:e.target.value})}/></label>
 <button className="clRun" onClick={()=>run()} disabled={!catalog||!scope.min||!Number.isFinite(+scope.min)||+scope.min<0}>Run check</button></fieldset>
 <div className="clBar">
 <select aria-label="Saved 3D issues" value="" disabled={posting||!!busy||!catalog} onChange={e=>{const i=available.find(x=>x.id===e.target.value);if(i)run(i)}}>
 <option disabled value="">3D Issues ({available.length}) · Check loaded versions</option>{available.map(i=><option key={i.id} value={i.id}>{i.title} · {i.accepted?'Accepted':i.taskStatus}</option>)}</select>
 <button disabled={!info||!!busy||posting} onClick={()=>toggleRegister(!listed)}>{listed?'Hide register':'Clash register'}</button>
 <button disabled={posting||!!busy} onClick={()=>send()}>Refresh issues</button>
 <span role="status">{notice||verification}</span></div>
 {listed&&<div ref={registerHost} style={{flexShrink:0}}/>}
 {error&&<p role="alert">{error}</p>}
 {busy&&<div className="clBar" role="status">{busy}{catalog&&<button onClick={cancel}>Cancel check</button>}</div>}
 {!result&&!busy&&catalog&&<div className="clIntro"><h3>Models in scope</h3>
 {catalog.filter(f=>!pairMode||[scope.first,scope.second].includes(String(f.id))).map(f=><p key={f.id}>{modelLabel(f)} · {f.elements.length} elements before category filters</p>)}
 <p>Checks include hidden elements and models. Spaces, openings and touching faces are excluded. Numerical cutoff · 0.01 mm per axis and 0.001 cm³. Results refer to the loaded versions.</p></div>}
 {result&&<>
 <div className="clBar"><strong>{result.hits.length} clashes</strong><span>{result.count} elements · {result.candidates} candidate pairs · {result.skipped} unchecked pairs</span>
 <input placeholder="Find element, model or GUID" value={query} onChange={e=>search(e.target.value)}/><button disabled={!filtered.length} onClick={()=>csv(filtered)}>Export CSV ({filtered.length})</button></div>
 {!!result.repaired.length&&<small>Mesh seams aligned on {result.repaired.length} element(s) within 0.01 mm.</small>}
 {!!result.missing.length&&<details role="alert"><summary>Incomplete check · Missing or invalid solids ({result.missing.length})</summary>{result.missing.map((x,i)=><div key={i}>{x}</div>)}</details>}
 {selected?<div className="clBody"><div className="clTable"><table><thead><tr><th>#</th><th>Element A</th><th>Element B</th><th>cm³</th></tr></thead>
 <tbody>{filtered.map(h=><tr key={h.number} onClick={()=>pick(h.number)} aria-selected={selected===h}><td><button aria-label={'Clash '+h.number}>{h.number}</button></td>
 {[h.left,h.right].map(r=><td key={r.key}>{r.name}<small>{r.model}</small></td>)}<td>{fmt(h.volume)}</td></tr>)}</tbody></table></div>
 <div className="clReview"><div className="clBar"><b>Clash {selected.number}</b><strong>Overlap · {fmt(selected.volume)} cm³</strong></div>
 <Preview pair={selected} viewpoint={viewpoint} initial={issue?.camera}/>
 {[selected.left,selected.right].map((r,i)=><div key={r.key} className={'clItem cl'+i}><b>{r.model}</b> · {describe(r)}<small>IFC GUID · {r.guid||'Unavailable'} · Local ID {r.id}</small></div>)}
 {info&&<IssueActions key={selected.a+"|"+selected.b} pair={selected} files={files} info={info} me={me} issue={issue} send={send} view={viewpoint} busy={posting}/>}
 </div></div>:<div className="clIntro">{query?'No matches':result.missing.length?'No confirmed clashes. Review unchecked geometry.':'No solid overlap above the threshold.'}</div>}</>}
 </dialog>,document.body)
}
