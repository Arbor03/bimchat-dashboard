import {createPortal} from 'react-dom'
import {useState,useEffect,useRef} from 'react'
import {issueRequest} from './IssueActions'
import {register} from './issueRegister'
import {bcf,parseBCF,reportRows} from './coordinationIO'
import {API} from '../api'
export function editing(host){
 const s=host?.shadowRoot
 return s&&(s.activeElement?.matches('input,select,textarea')||[...s.querySelectorAll('article input')].some(x=>x.value)||[...s.querySelectorAll('article select')].some(x=>x.selectedIndex>0))
}
export default function Coordination({projectId,token,me,name}){
 const [data,set]=useState(null),[msg,say]=useState(''),[busy,lock]=useState(false),[topics,preview]=useState([]),[pick,choose]=useState(['',''])
 const [selection,selectRows]=useState(null)
 const host=useRef(null)
 async function submit(cmd){
  if(busy)return
  lock(true);say('')
  try{set(await issueRequest(projectId,token,cmd));return true}
  catch(e){say(e.message);return false}finally{lock(false)}
 }
 useEffect(()=>{submit()},[])
 useEffect(()=>{
  if(!data||busy)return
  const el=host.current
  register(el,data,submit,undefined,issues=>selectRows({source:data,issues}))
  let stop=false
  const t=setInterval(async()=>{
   if(document.hidden||editing(el))return
   try{
    const x=await issueRequest(projectId,token)
    if(!stop&&!editing(el)&&JSON.stringify(x)!==JSON.stringify(data))set(x)
   }catch{if(!stop)say('Refresh failed. Check connection and access.')}
  },15000)
  return ()=>{stop=true;clearInterval(t)}
 },[data,busy])
 async function apply(t,match){
  try{
   let cmd
   if(match)cmd={op:'bcfNote',id:match.id,revision:match.revision,note:t.note}
   else{
    const pair=await Promise.all(pick.map(async(file,j)=>{
     const r=await fetch(API+'/web-export/'+file+'/versions',{headers:{Authorization:'Bearer '+token}})
     if(!r.ok)throw Error('Check model access')
     const version=(await r.json()).items.find(v=>v.latest)?.version
     if(!version)throw Error('Publish both models first')
     return {file:+file,version,guid:t.guids[j]}
    }))
    cmd={op:'bcf',title:t.title,note:t.note,pair,assignee:me,target:pair[0].file}
   }
   if(await submit(cmd))preview(topics.filter(x=>x!==t))
  }catch(e){say(e.message)}
 }
 async function run(fn){try{say('');await fn()}catch(e){say(e.message)}}
 const visible=selection?.source===data?selection.issues:[]
 const rows=data?reportRows({...data,issues:visible}):[]
 const disabled=busy||!visible.length
 return <div><div className="pcBar">
 <button disabled={disabled} onClick={()=>run(()=>{
  const a=document.createElement('a');a.download='Coordination.bcfzip';a.href=URL.createObjectURL(new Blob([bcf(visible)],{type:'application/zip'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 })}>Export BCF 2.1</button>
 <label>Import BCF 2.1 <input type="file" accept=".bcfzip,.bcf,.zip" onChange={e=>{const file=e.target.files[0];e.target.value='';preview([]);if(file)run(async()=>preview(parseBCF(new Uint8Array(await file.arrayBuffer()))))}}/></label>
 <button disabled={disabled} onClick={()=>run(async()=>{const {default:write}=await import('write-excel-file');await write(rows.map(r=>r.map(v=>({value:String(v),type:String,wrap:true}))),{fileName:'Coordination.xlsx',columns:rows[0].map((_,i)=>({width:i===10?70:24}))})})}>Excel</button>
 <button disabled={disabled} onClick={()=>window.print()}>Print / Save PDF</button></div>
 <p>Export selection: {visible.length} of {data?.issues.length??0} documented pairs. BCF exchanges selected elements and topic history. Imported decisions require review.</p>
 {msg&&<p role="alert">{msg}</p>}
 {topics.length>0&&data&&<><p>Match IFC GUIDs to current models in order. A new topic creates a task assigned to you. Existing pairs receive a note only.</p>
 {pick.map((v,i)=><select key={i} value={v} onChange={e=>choose(pick.map((a,j)=>i===j?e.target.value:a))}><option value="">Model {i+1}</option>{data.models.filter(m=>m.edit).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>)}
 {topics.map((t,i)=>{
  const matches=data.issues.filter(x=>t.guids.length===2&&x.pair.every(a=>t.guids.includes(a.guid)))
  const match=matches.length===1?matches[0]:null
  return <p key={i}>{t.title} · {t.guids.join(' / ')} · {t.note} <button disabled={busy||matches.length>1||t.guids.length!==2||(!match&&(!pick[0]||!pick[1]||pick[0]===pick[1]))} onClick={()=>apply(t,match)}>{t.guids.length!==2?'Requires two components':matches.length>1?'Ambiguous pair':match?'Append note':'Create issue'}</button></p>
 })}</>}
 <div inert={busy?true:undefined} ref={host}/>
 {createPortal(<div className="pcPrint"><h2>{name} · Coordination · {visible.length} of {data?.issues.length??0} · {new Date().toLocaleDateString()}</h2>{rows.slice(1).map((row,i)=><section key={i}><h3>{row[0]}</h3>{row.slice(1).map((x,j)=><div key={j}><strong>{rows[0][j+1]} </strong>{x}</div>)}</section>)}</div>,document.body)}
 </div>
}
