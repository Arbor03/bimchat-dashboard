import {useEffect,useState} from 'react'
import * as THREE from 'three'
import {API} from '../api'
import './SceneViews.css'

export default function SceneViews({pinned,world,models,token,identity,active,activate,loaded,status,reload}){
 const storage='bimlink.camera.1.'+identity
 const [views,set]=useState(()=>{try{const rows=JSON.parse(localStorage.getItem(storage));return Array.isArray(rows)?rows:[]}catch{return []}})
 const [title,name]=useState(''),[notice,note]=useState(''),[remote,show]=useState({})
 const ids=models.map(f=>f.id).join(',')
 const [prompt,ask]=useState(false)
 const [tick,check]=useState(0)
 useEffect(()=>{
  const ac=new AbortController()
  let running=false
  async function refresh(){
   if(running||document.hidden)return
   running=true
   const rows=await Promise.all(ids.split(',').filter(Boolean).map(async id=>{
    try{
     const res=await fetch(API+'/web-export/'+id+'/status',{headers:{Authorization:'Bearer '+token},signal:ac.signal,cache:'no-store'})
     if(res.ok)return [id,await res.json()]
     return [id,{status:res.status===403?'access denied':'unavailable'}]
    }catch{return [id,{status:'offline'}]}
   }))
   if(!ac.signal.aborted)show(Object.fromEntries(rows))
   running=false
  }
  refresh()
  const timer=setInterval(refresh,60000)
  window.addEventListener('focus',refresh)
  return ()=>{ac.abort();clearInterval(timer);window.removeEventListener('focus',refresh)}
 },[ids,token,tick])
 const changed=f=>status[f.id]==='ready'&&remote[f.id]?.status==='ready'&&remote[f.id].ifcUploadedAt&&remote[f.id].ifcUploadedAt!==loaded.current[f.id]
 const fresh=models.some(changed)
 const ready=models.length&&models.every(f=>status[f.id]==='ready')
 const version=models.map(f=>f.id+'@'+loaded.current[f.id]).sort().join(',')
 function store(rows){
  try{localStorage.setItem(storage,JSON.stringify(rows));set(rows);note('');name('')}
  catch{note('This browser cannot save views.')}
 }
 function save(e){
  e.preventDefault()
  const c=world.current?.camera.controls
  if(!c||!ready||!title.trim())return
  try{
   const pose=[...c.getPosition(new THREE.Vector3()).toArray(),...c.getTarget(new THREE.Vector3()).toArray()]
   if(!pose.every(Number.isFinite))throw Error()
   store([{id:crypto.randomUUID(),name:title.trim(),pose,active,version},...views])
  }catch{note('Could not read camera position.')}
 }
 async function restore(v){
  try{
   if(v.pose.length!==6||!v.pose.every(Number.isFinite))throw Error()
   activate(models.some(x=>x.id===v.active)?v.active:null)
   await world.current.camera.controls.setLookAt(...v.pose,true)
   note(v.version!==version?'View restored on a different publication.':'View restored.')
  }catch{note('This view could not be restored.')}
 }
 return <details className="bl-views"><summary className="bc-button">{fresh?'New 3D version':'Views'} · {views.length}</summary>
 <section><h3>3D publications</h3>
 {models.map(f=><p key={f.id}><strong>{f.name}</strong><br/>{pinned[f.id]?'Viewing v'+pinned[f.id]+' · Latest published':changed(f)?'New version available':remote[f.id]?.status||status[f.id]||'Checking…'} {remote[f.id]?.ifcUploadedAt&&new Date(remote[f.id].ifcUploadedAt).toLocaleString()}</p>)}
 <div><button onClick={()=>check(x=>x+1)}>Check versions</button><button onClick={()=>ask(true)}>Reload 3D</button></div>
 {prompt&&<section role="alert"><p>Return to the latest published models? Unsaved drafts, selections and cuts will close.</p><button onClick={()=>ask(false)}>Cancel</button> <button onClick={reload}>Reload models</button></section>}
 <h3>Saved views</h3><p>Camera and active model in this browser for this model set.</p>
 <form onSubmit={save}><input aria-label="View name" placeholder="View name" maxLength={60} value={title} onChange={e=>name(e.target.value)}/><button disabled={!ready||!title.trim()}>Save view</button></form>
 <p role="status">{notice}</p>
 {views.map(v=><div key={v.id}><button disabled={!ready} onClick={()=>restore(v)}>{v.name}{v.version!==version?' · earlier publication':''}</button><button aria-label={'Remove '+v.name} onClick={()=>store(views.filter(x=>x.id!==v.id))}>Remove</button></div>)}
 </section></details>
}