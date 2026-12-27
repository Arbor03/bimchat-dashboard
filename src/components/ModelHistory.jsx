import {useEffect,useState} from 'react'
import Compare3D from './Compare3D'
import {API} from '../api'
import './ModelHistory.css'

export default function ModelHistory({models,token,chosen,change,loaded,status}){
 const [pair,compare]=useState(null)
 const [pending,ask]=useState(null)
 const [open,toggle]=useState(false),[items,update]=useState(null),[error,fail]=useState(false)
 const [id,select]=useState(models[0]?.id),[tick,reload]=useState(0)
 const file=models.find(m=>m.id===id)||models[0]
 const fid=file?.id
 useEffect(()=>{
  if(!open||!fid)return
  const controller=new AbortController()
  update(null);fail(false)
  fetch(API+'/web-export/'+fid+'/versions',{headers:{Authorization:'Bearer '+token},signal:controller.signal,cache:'no-store'})
   .then(r=>{if(!r.ok)throw Error();return r.json()})
   .then(data=>{if(!Array.isArray(data.items))throw Error();if(!controller.signal.aborted)update(data.items)})
   .catch(()=>{if(!controller.signal.aborted)fail(true)})
  return()=>controller.abort()
 },[fid,open,token,tick])
 if(!file)return null
 const pinned=models.filter(f=>chosen[f.id])
 function go(v){
  if(pending?.fid!==fid)return
  const next={...chosen}
  if(v)next[fid]=v
  else delete next[fid]
  change(next)
 }
 return <div className="mv-root">
 <button className="bc-button" aria-expanded={open} onClick={()=>{ask(null);toggle(!open)}}>Version history{pinned.length?' · '+pinned.map(f=>'v'+chosen[f.id]).join(', '):''}</button>
 {pair&&<Compare3D {...pair} token={token} close={()=>compare(null)}/>}
 {open&&<section className="mv-card" aria-label="Model version history">
 <header><strong>Model version history</strong><button onClick={()=>toggle(false)} aria-label="Close history">✕</button></header>
 <select aria-label="Model history file" value={fid} onChange={e=>{ask(null);update(null);select(models.find(x=>String(x.id)===e.target.value).id)}}>
 {models.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
 <div className="mv-row"><button onClick={()=>reload(tick+1)}>Refresh</button>
 {chosen[fid]&&<button onClick={()=>ask({fid,v:null})}>Return to latest</button>}</div>
 {items?.length>1&&!pending&&<button onClick={()=>compare({file,items})}>Compare 3D</button>}
 {pending?.fid===fid?<article role="alert">
 <strong>Open {pending.v?'v'+pending.v:'the latest version'}?</strong>
 <p>Reloading the workspace closes unsaved drafts, cuts and selections.</p>
 <button onClick={()=>ask(null)}>Cancel</button>
 <button onClick={()=>go(pending.v)}>Reload workspace</button>
 </article>:error?<p role="alert">Unable to load history. Check access and refresh.</p>:!items?<p>Loading versions…</p>:!items.length?<p>No published versions yet.</p>:items.map(v=>{
 const active=status[fid]==='ready'&&v.version===loaded.current[fid]
 return <article key={v.version} className={active?'mv-active':''}>
 <div className="mv-row"><strong>v{v.version}{v.latest?' · Latest':''}</strong>
 {active?<b>Viewing</b>:<button onClick={()=>ask({fid,v:v.version})}>Open v{v.version}</button>}</div>
 <p>{v.publishedAt?new Date(v.publishedAt).toLocaleString():'Unknown date'}</p>
 <p>{v.publisher||'Existing publication'} · {v.mapped.toLocaleString()} mapped elements</p>
 </article>})}
 <small>Opening a version changes this view only. It does not restore the Revit file.</small>
 </section>}</div>
}
