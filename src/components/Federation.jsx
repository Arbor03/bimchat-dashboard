import Clashes from './Clashes'
import {useState} from 'react'
import './Federation.css'
import {Color} from 'three'

function storageKey(identity){return 'bimlink.federations.v1.'+JSON.stringify(identity)}
function read(identity){
 try{
  const sets=JSON.parse(localStorage.getItem(storageKey(identity))||'[]')
  return sets.filter(s=>typeof s.name==='string'&&Array.isArray(s.layers)&&s.layers.length&&s.layers.every(l=>Number.isSafeInteger(l.id)&&(!l.version||Number.isSafeInteger(l.version))))
 }catch{return []}
}
export function SavedSets({identity,files,open}){
 const [sets,update]=useState(()=>read(identity)),[note,message]=useState('')
 if(!sets.length)return null
 return <section className="fedSaved"><strong>Federated models</strong> · Saved in this browser
 {sets.map(s=>{
  const layers=s.layers.map(l=>{const f=files.find(x=>x.id===l.id&&x.frag_status==='ready');return f&&{...l,name:f.file_name}})
  const ok=layers.every(Boolean)
  return <div className="fedRow" key={s.name}>
   <button className="bc-button" disabled={!ok} onClick={()=>open(layers)}>{s.name}</button>
   <small>{ok?layers.map(l=>l.name+(l.version?' v'+l.version:' · latest')).join(' / '):'One or more models are unavailable'}</small>
   <button className="bc-button" onClick={()=>{
    if(!confirm('Remove this local set? The project models are kept.'))return
    const next=read(identity).filter(x=>x.name!==s.name)
    try{localStorage.setItem(storageKey(identity),JSON.stringify(next));update(next)}catch{message('Cannot update browser storage')}
   }}>Remove set</button>
  </div>
 })}{note}</section>
}

export default function Federation({token,identity,models,retry,versions,status,hidden,display,active,activate,fit,frags,close}){
 const [scan,review]=useState(!!models[0]?.issueId)
 const [busy,wait]=useState(false)
 const [title,name]=useState(''),[note,message]=useState(''),[pin,lock]=useState(true)
 const ready=models.filter(f=>status[f.id]==='ready'),shown=ready.filter(f=>!hidden.includes(f.id))
 function save(){
  const sets=read(identity),key=title.trim()
  if(sets.some(x=>x.name===key)&&!confirm('Update this local set?'))return
  const layers=models.map(f=>({id:f.id,version:pin?Number(versions.current[f.id]):null,hidden:hidden.includes(f.id)}))
  try{localStorage.setItem(storageKey(identity),JSON.stringify([{name:key,layers},...sets.filter(x=>x.name!==key)]));message('Saved in 3D Models on this browser.')}
  catch{message('Storage is unavailable.')}
 }
 async function tint(enabled){
  wait(true)
  try{
   await Promise.all(ready.map(async f=>{
    const m=frags.current.list.get('file-'+f.id)
    const color=palette[models.indexOf(f)%palette.length]
    if(enabled)await m.setColor(undefined,new Color(color))
    else await m.resetColor(undefined)
   }))
   await frags.current.core.update(true)
   message(enabled?'Temporary colors. Selection may restore original materials.':'Original colors restored.')
  }catch{message('Could not update colors. Reload the scene.')}finally{wait(false)}
 }
 const palette=['#0D9488','#5975BA','#D7994A','#B75D96','#935BC7','#668939']
 const boxes=ready.map(f=>frags.current?.list.get('file-'+f.id)?.box)
 return <section className="fedPanel" aria-label="Federated models">
  <div className="fedRow"><strong>Federated models</strong><button onClick={close}>Close</button></div>
  <div className="fedRow"><span>{shown.length} visible · {ready.length} loaded</span><button onClick={()=>{display([]);activate(null)}}>Show all</button><button disabled={!shown.length} onClick={()=>fit()}>Fit visible</button></div>
  <div className="fedRow"><button disabled={busy||!ready.length} onClick={()=>tint(true)}>Color by model</button><button disabled={busy||!ready.length} onClick={()=>tint(false)}>Original colors</button></div>
  <div className="fedRow"><button disabled={busy||ready.length<2||ready.length!==models.length} onClick={()=>review(true)}>Clash detection</button>{ready.length<2&&<small>Load two or more models</small>}</div>
  {scan&&ready.length===models.length&&<Clashes focus={models[0]?.issueId} token={token} project={identity[1]} me={identity[0]} models={models} versions={versions} frags={frags} close={()=>review(false)}/>}
  {models.some(f=>status[f.id]==='error')&&<button onClick={retry}>Retry failed models</button>}
  {models.map(f=>{
    const on=!hidden.includes(f.id),available=ready.includes(f),box=boxes[ready.indexOf(f)]
    const gap=box&&!box.isEmpty()&&boxes.length>1&&boxes.every(other=>other===box||!other||!other.intersectsBox(box))
    return <article key={f.id} className={active===f.id?'fedActive':''}>
     <div className="fedRow"><b><span style={{color:palette[models.indexOf(f)%palette.length]}}>●</span> {f.name}</b><small>#{f.id} · {available?'v'+versions.current[f.id]:status[f.id]||'Loading'}</small></div>
     {gap&&<p>Separate extents. Check placement and export coordinates.</p>}
     {available&&<div className="fedRow">
      <button disabled={on&&shown.length===1} aria-label={(on?'Hide ':'Show ')+f.name} onClick={()=>display(on?[...hidden,f.id]:hidden.filter(x=>x!==f.id))}>{on?'Hide':'Show'}</button>
      <button onClick={()=>display(models.filter(x=>x!==f).map(x=>x.id))}>Isolate</button>
      <button disabled={!on} onClick={()=>fit(f.id)}>Zoom</button>
      <button disabled={!on} onClick={()=>activate(active===f.id?null:f.id)}>{active===f.id?'Exit model':'Enter model'}</button>
     </div>}
     {box&&!box.isEmpty()&&<small>Scene bounds in metres · X / Y / Z<br/>{[box.min,box.max].map((p,i)=>[p.x,-(i?box.min:box.max).z,p.y].map(x=>x.toFixed(2)).join(' / ')).join(' → ')}</small>}
    </article>
  })}
  <div className="fedRow"><input value={title} onChange={e=>name(e.target.value)} placeholder="Federation name" maxLength={60}/><button disabled={!title.trim()||!shown.length||ready.length!==models.length||pin&&ready.some(f=>!versions.current[f.id])} onClick={save}>Save set</button></div>
  <label><input type="checkbox" checked={pin} onChange={e=>lock(e.target.checked)}/> Pin current versions</label>
  <p role="status">{note||'Local set · Files keep their published positions.'}</p>
 </section>
}
