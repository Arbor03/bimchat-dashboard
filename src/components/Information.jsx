import {normalizeWorkbook} from './psetBook'
import {useMemo,useState} from 'react'
import {columns,fromMatrix,matrixFor,mergeRules,checkInformation,readAudit} from './requirements'
import {fromIds,toIds} from './idsExchange'
import {API} from '../api'
import './Information.css'
const unique=values=>[...new Set(values.filter(Boolean))].sort()
const findingHeader=['Element','Category','Property','Parameter','Reason','Value','Severity','Phase','Discipline']
async function excel(matrix,fileName){
 const {default:write}=await import('write-excel-file')
 await write(matrix.map(a=>a.map(v=>({value:String(v??''),type:String}))),{fileName,columns:matrix[0].map(()=>({width:25}))})
}
function report(rows,headers){
 return <div className="pcList"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>
}
export default function Information({cfg,change,source,rows,mode,name,projectId,token,me,tasks,request,dirty,saving}){
 const all=cfg.information
 const [phase,stage]=useState(''),[discipline,select]=useState(''),[index,pick]=useState(-1),[msg,tell]=useState(''),[audit,set]=useState(null),[pending,preview]=useState(null),[busy,work]=useState(false),[created,record]=useState([])
 const filtered=useMemo(()=>all.filter(r=>(!phase||!r.phase||phase===r.phase)&&(!discipline||!r.discipline||discipline===r.discipline)),[phase,discipline,all])
 const input=audit?.rows||rows,kind=audit?'Revit':mode
 const metrics=useMemo(()=>checkInformation(input,filtered,kind),[input,filtered,kind])
 const {passed,failed,unknown,findings,summary,unmatched}=metrics
 const current=all[index],locked=!cfg.admin||saving||busy
 function replace(next){change({information:next});tell('');preview(null)}
 function patch(values){replace(all.map((x,i)=>i===index?{...x,...values}:x))}
 function field(i,v){patch({fields:current.fields.map((x,j)=>j===i?v:x)})}
 async function run(fn){work(true);tell('');try{await fn()}catch(e){tell(e.message)}finally{work(false)}}
 async function read(file){
  preview(null)
  if(file.size>8000000)throw Error('Maximum file size: 8 MB.')
  const ids=/\.ids$/i.test(file.name)
  let incoming=ids?fromIds(await file.text()):fromMatrix(await (await import('read-excel-file')).default(new Blob([normalizeWorkbook(new Uint8Array(await file.arrayBuffer()))])))
  if(ids)incoming=incoming.map(x=>{
   const prev=all.find(r=>r.fields[0]===x.fields[0]&&r.fields[6]===x.fields[6]&&!r.phase&&!r.discipline)
   if(!prev)return x
   const fields=[...prev.fields]
   if(fields[3]!==x.fields[3])throw Error('Check scope: '+fields[1])
   for(const i of [7,8])fields[i]=x.fields[i]
   if(fields[5].toUpperCase().replaceAll(' ','')!==x.fields[5])throw Error('Check entity mapping: '+fields[1])
   return {...prev,fields}
  })
  const merged=mergeRules(all,incoming)
  preview({merged,incoming})
 }
 async function taskFor(key){
  const ids=unique(findings.filter(f=>f[2]===key&&f[6]!=='Unknown').map(f=>f[0]))
  const description='[Model check] '+key+' · '+ids.length+' affected · Revit IDs '+ids.slice(0,10).join(', ')+(ids.length>10?' …':'')
  const id=crypto.randomUUID()
  if(!confirm('Create one task assigned to you in '+name+' for '+key+'?'))return
  const res=await fetch(API+'/tasks',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id,project_name:name,file_id:audit.model,description,element_id:ids[0],assignee:me,status:'Open'})})
  if(!res.ok)throw Error('Task unavailable. Refresh Tasks before retrying.')
  record([...created,key]);tell('Task created · '+key)
 }
 function selectFilter(label,value,fn,items){return <select aria-label={label} value={value} onChange={e=>fn(e.target.value)}><option value="">All {label}</option>{unique(items).map(v=><option key={v}>{v}</option>)}</select>}
 const phaseNames=unique([...all.map(r=>r.phase),...(cfg.phases||[]).map(x=>x.name)])
 return <section className="ir51">
  <h3>BIM information requirements</h3>
  <p>Project rules · {filtered.length} of {all.length}. Blank phase or discipline applies to all. Filter to the scope being checked.</p>
  <div className="pcBar">
   {selectFilter('phases',phase,stage,phaseNames)}
   {selectFilter('disciplines',discipline,select,all.map(r=>r.discipline))}
   {cfg.admin&&<button disabled={locked} onClick={()=>{replace([...all,{fields:['','','Text','Instance','','','','Yes','','Identity Data',''],phase,discipline,prefix:'',severity:'Error'}]);pick(all.length)}}>+ Requirement</button>}
   {cfg.admin&&<label>Import Psets / IDS <input type="file" disabled={locked} accept=".xlsx,.ids" onChange={e=>{const f=e.target.files[0];e.target.value='';if(f)run(()=>read(f))}}/></label>}
  </div>
  <p>Use Project-Psets.xlsx from Parameter Manager. IDS exchange covers IFC4 entity names and simple text properties. Keep Excel for Revit mappings, phases and prefixes.</p>
  {msg&&<p role="status">{msg}</p>}
  {pending&&<div><strong>Review import · {pending.incoming.length} incoming · {pending.merged.length-all.length} new</strong>
   {report(pending.incoming.map(x=>[x.fields[0],x.fields[1],x.fields[3],x.fields[6],x.fields[7],x.fields[8]]),['Pset','Parameter','Scope','Property','Required','Allowed'])}
   <button disabled={locked} onClick={()=>{replace(pending.merged);pick(-1);stage('');select('')}}>Merge into draft</button><button onClick={()=>preview(null)}>Cancel import</button></div>}
  {report(filtered.map(r=>[r.fields[0],r.fields[1],r.fields[3],r.fields[4],r.fields[5],r.fields[6],r.fields[7],r.fields[8]||'—',r.phase||'All',r.discipline||'All',r.severity,<button onClick={()=>pick(all.indexOf(r))}>{cfg.admin?'Edit':'View'}</button>]),['Pset','Parameter','Scope','Categories','IFC entities','Property','Required','Allowed','Phase','Discipline','Severity','Details'])}
  {current&&<><fieldset className="irFields" disabled={locked}>{columns.map((k,j)=>{
   const opts={2:['Text','Integer','Yes/No','Number','Length','Area','Volume'],3:['Instance','Type'],7:['Yes','No']}[j]
   return <label key={k}>{k}{opts?<select value={current.fields[j]} onChange={e=>field(j,e.target.value)}>{opts.map(v=><option key={v}>{v}</option>)}</select>:<input value={current.fields[j]} placeholder={j===8?'A|B|C':j===10?'Optional':k} onChange={e=>field(j,e.target.value)}/>}</label>
  })}
  {['phase','discipline','prefix'].map(k=><label key={k}>{k==='prefix'?'Value prefix':k}<input list={k==='phase'?'irPhases':undefined} value={current[k]} onChange={e=>patch({[k]:e.target.value})}/></label>)}
  <datalist id="irPhases">{phaseNames.map(n=><option key={n}>{n}</option>)}</datalist>
  <label>Severity<select value={current.severity} onChange={e=>patch({severity:e.target.value})}><option>Error</option><option>Warning</option></select></label>
  </fieldset><button onClick={()=>pick(-1)}>Close details</button>{cfg.admin&&<button disabled={locked} onClick={()=>{replace(all.filter((_,i)=>i!==index));pick(-1)}}>Remove requirement</button>}</>}
  <div className="pcBar">
   {['Parameter Manager','Requirements'].map(k=><button key={k} disabled={!filtered.length||busy} onClick={()=>run(()=>excel(matrixFor(filtered,k==='Parameter Manager'),k==='Parameter Manager'?'Project-Psets.xlsx':'Requirements.xlsx'))}>{k} Excel</button>)}
   <button disabled={!filtered.length||busy} onClick={()=>run(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([toIds(filtered,name)],{type:'application/xml'}));a.download='Requirements.ids';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)})}>Export IDS</button>
  </div>
  <h3>{audit?'Parameter Manager · '+audit.title:source||'Choose an IFC or Revit snapshot above'}</h3>
  <div className="pcBar"><label>Parameter audit <input type="file" disabled={busy} accept=".json" onChange={e=>{
   const f=e.target.files[0];e.target.value='';if(f)run(async()=>{
    if(f.size>16000000)throw Error('Maximum 16 MB.')
    const x=readAudit(JSON.parse(await f.text()),projectId)
    const allowed=(await request('quantities')).models.some(m=>Number(m.id)===x.model&&m.name.replace(/\.rvt$/i,'')===x.title)
    if(!allowed)throw Error('Model is not linked to this project.')
    if(x.definitions?.length&&cfg.admin){
     const incoming=fromMatrix([columns,...x.definitions])
     const additions=incoming.filter(i=>!all.some(r=>r.fields[0]===i.fields[0]&&r.fields[6]===i.fields[6]))
     preview(additions.length?{incoming:additions,merged:mergeRules(all,additions)}:null)
    }
    set(x);record([])
   })
  }}/></label>{audit&&<button onClick={()=>set(null)}>Use model above</button>}</div>
  {input.length>0&&<><div className="irCounts">{[['Passed',passed],['Findings',failed],['Not exported',unknown],['Unmatched rules',unmatched],['Compliance',passed+failed?(100*passed/(passed+failed)).toFixed(1)+'%':'—']].map(([k,v])=><div key={k}>{k}<strong>{v}</strong></div>)}</div>
  <p>Compliance uses evaluated checks only. Unmatched rules and fields absent from quantity snapshots are excluded.</p>
  {report(summary.map(x=>[x.key,x.passed,x.failed,x.unknown,x.passed+x.failed+x.unknown?'Evaluated':'No matching elements']),['Property','Passed','Findings','Not exported','Coverage'])}
  <button disabled={busy||!filtered.length} onClick={()=>run(()=>excel([['Project',name],['Source',audit?.title||source],['Phase',phase||'All'],['Discipline',discipline||'All'],['Passed',passed],['Findings',failed],['Unknown',unknown],['Unmatched',unmatched],findingHeader,...findings],'Compliance.xlsx'))}>Compliance Excel</button>
  {audit&&cfg.admin&&unique(findings.filter(f=>f[6]!=='Unknown').map(f=>f[2])).map(key=><button key={key} disabled={dirty||busy||created.includes(key)||tasks.some(t=>Number(t.file_id)===audit.model&&t.status!=='Closed'&&t.description?.startsWith('[Model check] '+key+' ·'))} onClick={()=>run(()=>taskFor(key))}>Create task · {key}</button>)}
  {report(findings.slice(0,300),findingHeader)}{findings.length>300&&<small>Showing first 300 rows. Export for the full list.</small>}</>}
 </section>
}
