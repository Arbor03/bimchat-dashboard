import Information from './Information'
import {useState,useEffect,useMemo,useRef} from 'react'
import {compute} from './estimateEngine'
function estimateSummary(b){
 const x=compute(b)
 return x.errors.length?'Review estimate errors':fmt(x.total)+' '+b.currency
}
import {API} from '../api'
import {checkModel,phaseReport} from './controlsEngine'
import Coordination from './Coordination'
import './ProjectControls.css'
const fmt=n=>Number(n).toLocaleString('en-GB',{maximumFractionDigits:2})
const distinct=a=>[...new Set(a)].sort()
const local=d=>new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
const today=local(new Date())
function period(a,b){
 const end=new Date(b+'T00:00:00');end.setDate(end.getDate()+1)
 return 'time?'+new URLSearchParams({from:+new Date(a+'T00:00:00')/1000,to:+end/1000,zone:Intl.DateTimeFormat().resolvedOptions().timeZone})
}
function Table({cols,rows}){
 return <div className="pcList"><table><thead><tr>{cols.map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((x,j)=><td key={j}>{x}</td>)}</tr>)}</tbody></table>{!rows.length&&<p>No rows</p>}</div>
}
export default function ProjectControls({projectId,name,token,tasks,me,navigate}){
 const [tab,open]=useState('Overview'),[data,put]=useState({}),[cfg,set]=useState(null),[dirty,mark]=useState(false),[error,fail]=useState(''),[saving,save]=useState(false)
 const [mode,setMode]=useState('Snapshot')
 const [model,choose]=useState(''),[rows,load]=useState([]),[source,label]=useState(''),[busy,working]=useState(false),[reports,report]=useState(null),[tick,refresh]=useState(0)
 const worker=useRef(null),rev=useRef(0)
 async function request(path,body){
  const r=await fetch(API+'/projects/'+projectId+'/team-access/'+path,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',method:body?'POST':'GET',body:body?JSON.stringify(body):undefined})
  if(!r.ok)throw Error(path.split('?')[0]+' · '+((await r.json().catch(()=>null))?.error||'Unavailable'))
  return r.json()
 }
 useEffect(()=>{
  let stop=false
  const month=period(today.slice(0,8)+'01',today)
  async function overview(){
   const entries=await Promise.all(['documents','clash-issues','warnings','quantities','estimates',month].map(async k=>{
    try{return [k.split('?')[0],await request(k)]}catch{return [k.split('?')[0],null]}
   }))
   const result=Object.fromEntries(entries)
   if(!stop)put(result)
   const stats=[]
   for(const m of result.warnings?.models||[]){
    if(stop)return
    try{
     const scan=m.id===result.warnings.model?result.warnings:await request('warnings?model='+m.id)
     if(scan.revision)stats.push([m.name,scan.revision,...[false,true].map(ok=>scan.rows.filter(r=>!!r.approval===ok).reduce((n,r)=>n+r.count,0))])
    }catch{stats.push([m.name,'—','Unavailable','—'])}
   }
   if(!stop)put({...result,stats})
  }
  request('controls?information=1').then(x=>{if(!stop)set(x)}).catch(e=>{if(!stop)fail(e.message)})
  overview()
  return ()=>{stop=true;worker.current?.terminate()}
 },[projectId,token,tick])
 useEffect(()=>{
  let stop=false
  if(!cfg?.admin||dirty)return
  ;(async()=>{
   const list=[]
   try{
    for(const phase of cfg.phases){
     if(stop)return
     const x=await request(period(phase.start,phase.end))
     if(x.scope!=='Project')throw Error('Project access required')
     list.push(phaseReport(phase,x.rows))
    }
    if(!stop)report(list)
   }catch(e){if(!stop)fail(e.message)}
  })()
  return ()=>{stop=true}
 },[cfg,dirty])
 useEffect(()=>{
  if(!dirty)return
  const warn=e=>{e.preventDefault();e.returnValue=''}
  window.addEventListener('beforeunload',warn)
  return ()=>window.removeEventListener('beforeunload',warn)
 },[dirty])
 const rules=cfg?.rules||[],phases=cfg?.phases||[]
 function change(patch){mark(true);set({...cfg,...patch});report(null)}
 function edit(group,i,k,value){change({[group]:cfg[group].map((x,j)=>i===j?{...x,[k]:value}:x)})}
 function remove(group,i){change({[group]:cfg[group].filter((_,j)=>j!==i)})}
 async function persist(){
  save(true);fail('')
  try{
   if(phases.some(p=>p.hours===''||p.rate===''))throw Error('Complete all amounts')
   const saved=await request('controls?information=1',cfg)
   set(saved);mark(false)
  }catch(e){fail(e.message)}finally{save(false)}
 }
 async function read(sourceFile){
  working(true);fail('');load([]);label('')
  const n=++rev.current
  try{
   if(sourceFile){
    if(sourceFile.size>134217728)throw Error('Maximum IFC size 128 MB')
    const w=new Worker(new URL('./quality.worker.js',import.meta.url),{type:'module'})
    worker.current=w
    const bytes=await sourceFile.arrayBuffer()
    try{
     const items=await new Promise((resolve,reject)=>{
      w.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data.rows)
      w.onerror=()=>reject(Error('Unable to parse IFC'))
      w.postMessage(bytes,[bytes])
     })
     if(n===rev.current){setMode('IFC');load(items);label(sourceFile.name)}
    }finally{w.terminate()}
   }else{
    const x=await request('quantities?model='+model)
    if(!x.snapshot)throw Error('Publish quantities from Revit first')
    setMode('Snapshot')
    load(x.snapshot.rows.map(r=>({category:r.category,id:r.id,typeValues:x.snapshot.typeVars[r.tid]||{},instanceValues:r.vals,values:{...x.snapshot.typeVars[r.tid],...r.vals,UniqueId:r.uid}})))
    label(x.models.find(m=>m.id===x.model).name+' · R'+x.revision)
   }
  }catch(e){fail(e.message)}finally{working(false)}
 }
 const metrics=useMemo(()=>checkModel(rows,rules),[rows,rules])
 const cats=useMemo(()=>distinct(rows.map(r=>r.category)),[rows])
 const fields=useMemo(()=>distinct(rows.flatMap(r=>Object.keys(r.values))),[rows])
 const docs=data.documents?.items,issues=data['clash-issues']?.issues,time=data.time?.rows
 const total=k=>reports.reduce((s,p)=>s+p[k],0)
 const tiles=[
  ['Tasks',tasks.filter(t=>t.status!=='Closed').length,'Open tasks','tasks'],
  ['Documentation',docs?.length,'Registered documents','documentation'],
  ['3D issues',issues?.filter(i=>!['Approved','Closed'].includes(i.management)).length,'Awaiting decisions','Coordination'],
  ['Model quality',source?metrics.count:null,source||'Select a source','Model checker'],
  ['Estimates',data.estimates?.list?.length,'Saved estimates','quantities'],
  ['Hours',time?fmt(time.reduce((s,x)=>s+x.seconds,0)/3600):null,'Month to date · '+(data.time?.scope||'—'),'time']]
 function input(group,i,k,type='text',list){
  return <input aria-label={k} type={type} list={list} min={type==='number'?0:undefined} value={cfg[group][i][k]} onChange={e=>edit(group,i,k,type==='number'&&e.target.value!==''?+e.target.value:e.target.value)}/>
 }
 return <section className="pc48"><div className="pcBar"><h2>{name}</h2>
 {['Overview','Model checker','Coordination',...(cfg?.admin?['Hours & labour']:[])].map(x=><button key={x} aria-pressed={tab===x} onClick={()=>open(x)}>{x}</button>)}
 <button disabled={saving||busy||dirty} onClick={()=>{fail('');report(null);refresh(tick+1)}}>Refresh</button>
 {cfg?.admin&&<button disabled={!dirty||saving} onClick={persist}>{saving?'Saving…':dirty?'Save project settings':'Saved · R'+cfg.revision}</button>}</div>
 {error&&<p role="alert">{error}</p>}
 {tab==='Overview'&&<><div className="pcTiles">{tiles.map(([title,value,hint,dest])=><button key={title} onClick={()=>dest.includes(' ')||dest==='Coordination'?open(dest):navigate(dest)}>{title}<b>{value??'—'}</b>{hint}</button>)}</div>
 <h3>Coordination • documented pairs</h3><Table cols={['Issue','Geometry','Decision','Assigned to']} rows={(issues||[]).map(i=>[i.title,i.geometry?.status,i.management,i.owner?.discipline||i.assignee])}/>
 <h3>Model health • latest warning scans</h3>
 <Table cols={['Model','Revision','Active','Approved']} rows={data.stats||[]}/>
 {data.estimates?.estimate&&<><h3>Estimate • {data.estimates.estimate.name} · R{data.estimates.revision}</h3><p>{estimateSummary(data.estimates.estimate)}</p></>}
 {reports?.length>0&&<p>Labour cost · {fmt(total('cost'))} / {fmt(total('planned'))} {cfg.currency} · {fmt(total('actual'))} / {fmt(total('hours'))} h</p>}
 <h3>Drawing register</h3><Table cols={['Status','Documents']} rows={distinct((docs||[]).map(x=>x.status||'Unassigned')).map(s=>[s,docs.filter(x=>(x.status||'Unassigned')===s).length])}/>
 <p>— indicates unavailable data or a check that has not run.</p></>}
 {tab==='Model checker'&&<><h3>Information requirements</h3>
 <div className="pcBar"><select aria-label="Published quantities" value={model} onChange={e=>choose(e.target.value)}><option value="">Revit quantity snapshot</option>{data.quantities?.models?.filter(x=>x.version).map(m=><option value={m.id} key={m.id}>{m.name} · R{m.version}</option>)}</select>
 <button disabled={!model||busy} onClick={()=>read()}>Check snapshot</button>
 <label>Local IFC <input type="file" disabled={busy} accept=".ifc" onChange={e=>{const f=e.target.files[0];if(f)read(f);e.target.value=''}}/></label></div>
 <p>Use * for all categories. IFC checks read element attributes and simple Pset values locally. Snapshots contain the exported Revit fields only.</p>
 {Array.isArray(cfg?.information)&&<Information {...{cfg,change,source,rows,mode,name,projectId,token,me,tasks,request,dirty,saving}}/>}
 <h3>General model rules</h3>
 <datalist id="cats48">{['*',...cats].map(x=><option key={x}>{x}</option>)}</datalist><datalist id="keys48">{fields.map(x=><option key={x}>{x}</option>)}</datalist>
 <fieldset disabled={!cfg?.admin||saving}><Table cols={['Category','Field / Pset.Property','Condition','Value','Severity','']} rows={rules.map((r,i)=>[input('rules',i,'category','text','cats48'),input('rules',i,'key','text','keys48'),...['op','value','severity'].map(k=>k==='value'?(r.op==='Required'?'—':input('rules',i,k)):<select value={r[k]} onChange={e=>edit('rules',i,k,e.target.value)}>{(k==='op'?['Required','Equals','Contains','Min','Max']:['Error','Warning']).map(v=><option key={v}>{v}</option>)}</select>),<button onClick={()=>remove('rules',i)}>Remove</button>])}/>
 <button onClick={()=>change({rules:[...rules,{category:'*',key:'Name',op:'Required',value:'',severity:'Error'}]})}>+ Rule</button></fieldset>
 <h3>{busy?'Reading model…':source||'No source loaded'}</h3>
 <p>{rows.length} elements · {metrics.checks} checks · {metrics.count} affected · {metrics.failures.length} findings · {metrics.unused.length} unmatched rules</p>
 <Table cols={['Category','Elements','Affected']} rows={cats.map(c=>[c,rows.filter(r=>r.category===c).length,new Set(metrics.failures.filter(r=>r[0]===c).map(r=>r[1])).size])}/>
 {metrics.unused.length>0&&<p>Unmatched: {metrics.unused.map(x=>x.category+' / '+x.key).join(', ')}</p>}
 <button disabled={!metrics.failures.length} onClick={async()=>{try{
  const {default:write}=await import('write-excel-file')
  await write([['Category','ID','Field','Expected','Observed','Severity'],...metrics.failures].map(row=>row.map(v=>({value:String(v),type:String}))),{fileName:'Quality.xlsx'})
 }catch(e){fail(e.message)}}}>Export all findings to Excel</button>
 <Table cols={['Category','ID','Field','Expected','Observed','Severity']} rows={metrics.failures.slice(0,500)}/>
 {metrics.failures.length>500&&<p>First 500 findings shown.</p>}</>}
 {tab==='Hours & labour'&&cfg?.admin&&<><h3>Project budget • non-overlapping phases</h3>
 <p>Actuals use recorded time within each phase, including external work. One blended hourly rate per phase. Dates are inclusive, in your local time zone. Days outside phases are excluded.</p>
 <fieldset disabled={saving}><label>Currency <input maxLength={3} value={cfg.currency} onChange={e=>change({currency:e.target.value.toUpperCase()})}/></label>
 <Table cols={['Phase','Start','End','Hours','Hourly rate','']} rows={phases.map((p,i)=>[...['name','start','end','hours','rate'].map((k,j)=>input('phases',i,k,j===0?'text':j<3?'date':'number')),<button onClick={()=>remove('phases',i)}>Remove</button>])}/>
 <button onClick={()=>change({phases:[...phases,{name:'Phase '+(phases.length+1),start:today,end:today,hours:0,rate:0}]})}>+ Phase</button></fieldset>
 {reports?.length>0&&<><h3>{fmt(total('actual'))} / {fmt(total('hours'))} h · {fmt(total('cost'))} / {fmt(total('planned'))} {cfg.currency}</h3>
 <Table cols={['Phase','Planned h','Actual h','Variance h','Budget','Labour cost','Cost variance','Team hours']} rows={reports.map(p=>[p.name,...[p.hours,p.actual,p.variance,p.planned,p.cost,p.cost-p.planned].map(fmt),p.people.map(([email,h])=>email+' '+fmt(h)).join(' · ')])}/></>}</>}
 {tab==='Coordination'&&<Coordination projectId={projectId} token={token} me={me} name={name}/>}
 </section>
}
