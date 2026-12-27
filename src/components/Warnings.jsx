import {useEffect,useMemo,useState,useRef} from 'react'
import {API} from '../api'
import './Warnings.css'

const count=a=>a.reduce((n,r)=>n+r.count,0)
const levels=['Low','Normal','High','Critical']
const cats=r=>[...new Set([...r.failing,...r.additional].map(e=>e.category))]
const csv=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"'
const keyset=a=>a.map(x=>x.key+':'+x.count).sort().join('|')
export default function Warnings({projectId,token,live,send}){
 const [data,set]=useState(null),[model,choose]=useState(live?.model||0),[error,fail]=useState(''),[wait,busy]=useState(false)
 const [q,search]=useState(''),[cat,category]=useState(''),[level,severity]=useState(''),[tab,page]=useState('Active'),[selection,pick]=useState([]),[dialog,ask]=useState(null),[note,write]=useState(''),[priority,rate]=useState('Normal'),[notice,say]=useState('')
 const seq=useRef(0),lock=useRef(false)
 async function load(cmd){
  if(lock.current)return
  lock.current=true
  const i=++seq.current;busy(true);fail('')
  try{
   const url=API+'/projects/'+projectId+'/team-access/warnings'+(model?'?model='+model:'')
   const res=await fetch(url,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',method:cmd?'POST':'GET',body:cmd?JSON.stringify({...cmd,model,revision:data.revision}):undefined})
   if(!res.ok)throw Error()
   const d=await res.json()
   if(seq.current!==i)return
   set(d);choose(d.model||0);pick([]);ask(null);write('')
   if(cmd){say(cmd.op==='publish'?'Published scan '+d.scan:'Decision recorded');if(live&&cmd.op==='publish')send({op:'published',stamp:live.stamp})}
  }catch{fail('Server unavailable or review changed. Refresh and check your permissions.');if(!cmd)set(null)}
  finally{if(i===seq.current){busy(false);lock.current=false}}
 }
 useEffect(()=>{load();return()=>{seq.current++;lock.current=false}},[model,projectId,token])
 useEffect(()=>{pick([]);ask(null);say('')},[live?.stamp,tab,q,cat,level])
 const rights=data?.models?.find(m=>m.id===model),saved=data?.rows||[],source=live?.rows||saved
 const synced=data?.scan&&keyset(saved)===keyset(source)&&!source.some(r=>r.invalidated)
 const rows=useMemo(()=>{
  const old=new Map(saved.map(r=>[r.key,r]))
  return source.map(r=>{
   const o=old.get(r.key),same=o&&o.count===r.count&&!r.invalidated
   return {...r,status:same?o.status:o?'Reopened':'New',approval:same?o.approval:null,level:data?.rules?.[r.kind]||'Normal',cats:cats(r)}
  })
 },[live,data])
 const options=[...new Set(rows.flatMap(r=>r.cats))].sort()
 const approved=rows.filter(r=>r.approval)
 const visible=rows.filter(r=>(tab==='Approved'?!!r.approval:!r.approval)&&(!cat||r.cats.includes(cat))&&(!level||level===r.level)&&[r.desc,...r.cats,...r.failing.map(e=>e.id),...r.additional.map(e=>e.id)].join(' ').toLowerCase().includes(q.toLowerCase()))
 const selected=visible.filter(r=>selection.includes(r.key))
 const groups=new Map()
 for(const r of visible)for(const c of (cat?[cat]:r.cats.length?r.cats:['Uncategorized'])){
  if(!groups.has(c))groups.set(c,new Map())
  const group=groups.get(c);if(!group.has(r.kind))group.set(r.kind,[]);group.get(r.kind).push(r)
 }
 const toggle=rs=>{const keys=rs.map(r=>r.key);pick(keys.every(k=>selection.includes(k))?selection.filter(k=>!keys.includes(k)):[...new Set([...selection,...keys])])}
 const action=(op,rs=selected,element)=>send({op,keys:rs.map(r=>r.key),element,stamp:live.stamp})
 const begin=op=>{write('');ask({op,revision:data.revision,stamp:live?.stamp,keys:selected.map(r=>r.key)})}
 function commit(){
  if(dialog.stamp!==live?.stamp||dialog.revision!==data.revision)return
  const cmd=dialog.op==='publish'?{op:'publish',rows:source}:{op:dialog.op,keys:dialog.keys,note:note.trim(),level:priority}
  if(live)send({op:'check',stamp:live.stamp},()=>load(cmd))
  else load(cmd)
 }
 function exportRows(){
  const table=[['Model','Category','Severity','Status','Description','Count','Failing IDs','Additional IDs','Approved by','Reason'],...visible.map(r=>[rights?.name||live?.title,r.cats.join(', '),r.level,r.approval?'Approved':r.status,r.desc,r.count,r.failing.map(e=>e.id).join(', '),r.additional.map(e=>e.id).join(', '),r.approval?.who,r.approval?.note])]
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',table.map(r=>r.map(csv).join(',')).join('\r\n')],{type:'text/csv'}));a.download='Warnings-'+model+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 const ids=(r,list)=>list.length?list.map(e=>live&&e.uid?<button key={e.id} onClick={()=>action('select',[r],e.uid)}>{e.id}</button>:<span key={e.id}>{e.id} </span>):'—'
 return <section className="wm">
 <div className="wm-row"><strong>{live?'Warning Manager':'Model health'}</strong>
 {live?<span>{live.project} / {live.title}</span>:<select aria-label="Model" disabled={wait} value={model} onChange={e=>{set(null);choose(+e.target.value);category('');search('');page('Active')}}>{data?.models?.map(m=><option key={m.id} value={m.id}>{m.name} · #{m.id}</option>)}</select>}
 <span className="wm-grow"/><button disabled={wait} onClick={()=>{if(live)action('refresh',[]);load()}}>Refresh</button>
 {live&&rights?.publish&&<button className="wm-main" disabled={wait||!!synced} onClick={()=>begin('publish')}>Publish scan</button>}</div>
 <p role="status">{error||notice||(live?(synced?'Matches published scan '+data.scan:'Live model · Publish changes before review'):data?.scan?'Latest published scan '+data.scan:wait?'Loading…':'No published scans yet.')}</p>
 <div className="wm-stats">{[['Total',count(rows)],['Active',count(rows)-count(approved)],['Approved',count(approved)],['New',count(rows.filter(r=>r.status==='New'))],['Reopened',count(rows.filter(r=>r.status==='Reopened'))],['Resolved',count(data?.history?.find(h=>h.event.op==='publish')?.event.resolved||[])]].map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</div>
 <div className="wm-row">{['Active','Approved','History'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>page(t)}>{t}</button>)}
 {tab!=='History'&&<><input placeholder="Search warning or ID" value={q} onChange={e=>search(e.target.value)}/><select aria-label="Category" value={cat} onChange={e=>category(e.target.value)}><option value="">All categories</option>{options.map(x=><option key={x}>{x}</option>)}</select><select aria-label="Severity" value={level} onChange={e=>severity(e.target.value)}><option value="">All severities</option>{levels.map(x=><option key={x}>{x}</option>)}</select><button disabled={!visible.length} onClick={exportRows}>Export CSV</button></>}</div>
 {tab==='History'?<><p>Latest 100 changes · published scans and review decisions</p>{data?.history.map(({revision,event:e})=><article key={revision}><b>Scan {e.scan} · {e.op} {e.level} · {e.active} active / {e.total} total</b><p>{e.who} · {new Date(e.at).toLocaleString()} · {e.note}</p>{e.descriptions?.join(' · ')}{e.resolved?.map(r=><p key={r.key}>Resolved ×{r.count} · {r.desc}</p>)}</article>)}</>:<>
 <div className="wm-row"><button disabled={!visible.length} onClick={()=>toggle(visible)}>Select all</button><span>{count(selected)} selected</span>
 {live&&<>{['Select','Zoom','Isolate','New task'].map(op=><button key={op} disabled={!selected.length} onClick={()=>action(op.toLowerCase())}>{op}</button>)}<button onClick={()=>action('reset',[])}>Reset isolation</button></>}
 <span className="wm-grow"/>{rights?.manage&&<button disabled={!synced||!selected.length||wait} onClick={()=>begin('severity')}>Set severity</button>}
 {rights?.review&&<button className="wm-main" disabled={!synced||!selected.length||wait} onClick={()=>begin(tab==='Active'?'approve':'revoke')}>{tab==='Active'?'Approve':'Revoke'}</button>}</div>
 {!visible.length&&<article>{rows.length?'No matching warnings.':live?'No warnings in this model.':data?.scan?'No warnings in the published scan.':'Waiting for a scan from Revit.'}</article>}
 {[...groups].map(([c,g])=><details open key={c}><summary>{c} · {count([...g.values()].flat())}</summary>
 {[...g].map(([kind,rs])=><details open key={kind}><summary><input type="checkbox" checked={rs.every(r=>selection.includes(r.key))} onChange={()=>toggle(rs)}/>{rs[0].desc.split('\n')[0].slice(0,100)} · {count(rs)}</summary>
 <table><thead><tr><th>Count</th><th>Warning</th><th>Failing IDs</th><th>Additional IDs</th><th>Severity</th><th>Review</th></tr></thead><tbody>
 {rs.map(r=><tr key={r.key}><td><input type="checkbox" checked={selection.includes(r.key)} onChange={()=>toggle([r])}/> ×{r.count}</td><td>{r.desc}</td><td>{ids(r,r.failing)}</td><td>{ids(r,r.additional)}</td><td>{r.level}</td><td>{r.approval?r.approval.who+' · '+r.approval.note:r.status}</td></tr>)}</tbody></table></details>)}</details>)}
 <p>Warnings involving several categories appear in each group. Totals count each occurrence once. Approval does not remove Revit warnings.</p></>}
 {dialog&&<div className="wm-cover"><article role="dialog"><h3>{dialog.op==='publish'?'Publish scan · '+count(rows)+' warnings':dialog.op==='severity'?'Set severity for all occurrences of the selected types':(dialog.op==='approve'?'Approve':'Revoke approval for')+' · '+count(selected)+' warnings'}</h3>
 <p>{rights?.name} · {live?.project}</p>
 {dialog.op==='publish'?<p>Share descriptions, categories and referenced element IDs with authorized model members. Missing warnings will be recorded as resolved.</p>:<>
 {dialog.op==='severity'&&<select value={priority} onChange={e=>rate(e.target.value)}>{levels.map(l=><option key={l}>{l}</option>)}</select>}
 <textarea autoFocus maxLength={500} placeholder="Reason required" value={note} onChange={e=>write(e.target.value)}/></>}
 <p>{error}</p><button disabled={wait} onClick={()=>ask(null)}>Cancel</button> <button className="wm-main" disabled={wait||(dialog.op!=='publish'&&!note.trim())} onClick={commit}>Confirm</button></article></div>}
 </section>
}
