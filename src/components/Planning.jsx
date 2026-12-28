import {useEffect,useState} from 'react'
import {API} from '../api'
import {day,date,localDate,evaluatePlan,problem} from './planEngine.js'
import './Planning.css'

function timePath(p){
 const end=new Date(p.end+'T00:00:00')
 end.setDate(end.getDate()+1)
 return 'time?'+new URLSearchParams({from:+new Date(p.start+'T00:00:00')/1000,to:+end/1000,zone:Intl.DateTimeFormat().resolvedOptions().timeZone})
}
const short=s=>new Date(s+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'2-digit'})
const avg=(rows,key)=>rows.length&&rows.every(x=>x[key]!=null)?Math.round(rows.reduce((a,x)=>a+x[key],0)/rows.length)+'%':'—'
function Timeline({rows,phases,today,choose,active}){
 const all=[...phases,...rows]
 if(!all.length)return null
 const a=Math.min(...all.map(x=>day(x.start))),b=Math.max(...all.map(x=>day(x.end)))
 const span=b-a+1,n=Math.min(span,7)
 const ticks=Array.from({length:n},(_,i)=>a+Math.floor(i*span/n))
 function lane(x,phase){
  const milestone=x.kind==='Milestone'
  return <div className="plLane" style={{'--cols':n}}>
   {day(today)>=a&&day(today)<=b&&<i style={{left:100*(day(today)-a+.5)/span+'%'}}/>}
   <span className={phase?'phase':milestone?'diamond':x.late?'late':'bar'} title={x.start+' → '+x.end}
     style={{left:100*(day(x.start)-a+(milestone ? .5 : 0))/span+'%',width:milestone?12:100*(day(x.end)-day(x.start)+1)/span+'%'}}>
    {!phase&&!milestone&&<b style={{width:(x.actual||0)+'%'}}/>}
   </span>
  </div>
 }
 return <div className="plScroll"><div className="plChart">
  <div className="plRow plHead"><span>Work breakdown</span><span>Finish</span><span>Status</span><span>Done</span><div className="plTicks">{ticks.map(t=><span key={t}>{short(date(t))}</span>)}</div></div>
  {phases.map(p=><div key={p.start} className="plRow plPhase"><strong>{p.name}</strong><span>{short(p.end)}</span><span>Phase</span><span/>{lane(p,true)}</div>)}
  {rows.map(x=><button type="button" className="plRow" aria-pressed={active===x.key} key={x.key} onClick={()=>choose(x.key)}>
   <span><strong>{x.title}</strong><small>{x.kind}{x.after?' · After '+rows.find(y=>y.key===x.after)?.title:''}</small></span>
   <span>{short(x.end)}</span><span className={x.late?'plRed':''}>{x.state}{x.late&&x.blocked?' · Late':''}</span>
   <span>{x.actual==null?'—':x.actual+'%'}</span>{lane(x,false)}
  </button>)}
 </div></div>
}
export default function Planning({projectId,name,token,tasks,navigate}){
 const [data,set]=useState(null),[error,fail]=useState(''),[draft,edit]=useState(null),[selected,pick]=useState(''),[busy,save]=useState(false),[refresh,reload]=useState(0)
 const today=localDate()
 async function request(path,body,signal){
  const r=await fetch(API+'/projects/'+projectId+'/team-access/'+path,{signal,cache:'no-store',method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
  if(!r.ok)throw Error((await r.json().catch(()=>null))?.error||'Request failed. Refresh and check your access.')
  return r.json()
 }
 useEffect(()=>{
  const c=new AbortController()
  if(draft||busy)return
  let pending=false
  async function load(){
   if(pending)return
   pending=true
   try{
    const get=k=>request(k,null,c.signal)
    const cfg=await get('controls?planning=1')
    if(!Array.isArray(cfg.schedule))throw Error('Planning service is not available yet.')
    const docs=cfg.admin?(await get('documents')).items:[]
    const phases=cfg.phases||[]
    if(!c.signal.aborted){set({...cfg,docs,phases});fail('')}
    const actuals=[]
    for(const phase of cfg.phases||[]){
     if(c.signal.aborted)return
     const report=await get(timePath(phase)).catch(()=>null)
     actuals.push({...phase,actual:report?.scope==='Project'?report.rows.reduce((s,r)=>s+r.seconds,0)/3600:null})
    }
    if(!c.signal.aborted)set({...cfg,docs,phases:actuals})
   }catch(e){if(!c.signal.aborted){fail(e.message);set(null)}}finally{pending=false}
  }
  load()
  const timer=setInterval(()=>{if(!document.hidden)load()},60000)
  return ()=>{clearInterval(timer);c.abort()}
 },[projectId,token,draft,busy,refresh])
 if(!data)return <div role="status">{error||'Loading project plan…'} {error&&<button onClick={()=>reload(refresh+1)}>Retry</button>}</div>
 const {admin,schedule,docs,phases}=data
 const rows=evaluatePlan(schedule,tasks,docs,today,admin).sort((a,b)=>a.start.localeCompare(b.start))
 const current=rows.find(x=>x.key===selected)||rows[0]
 const update=patch=>edit({...draft,...patch})
 function add(kind){
  fail('')
  edit({key:crypto.randomUUID(),title:'',kind,start:today,end:today,task:'',document:'',after:'',owner:'',percent:0})
 }
 async function commit(remove=false){
  const issue=remove?schedule.some(y=>y.after===draft.key)&&'Remove the dependency from the successor first.':problem(schedule,draft)
  if(issue)return fail(issue)
  if(remove&&!window.confirm('Remove this item from the plan? Linked records will be kept.'))return
  const next=schedule.filter(x=>x.key!==draft.key)
  if(!remove)next.push({...draft,percent:draft.task||draft.document?0:draft.percent})
  save(true);fail('')
  try{
   const saved=await request('controls?planning=1',{schedule:next,revision:data.revision})
   if(!Array.isArray(saved.schedule))throw Error('Refresh to verify this change.')
   set({...data,...saved,phases});pick(remove?'':draft.key);edit(null)
  }catch(e){fail(e.message)}finally{save(false)}
 }
 const link=(key,label,options)=><label>{label}<select disabled={busy} value={draft[key]} onChange={e=>update({[key]:e.target.value})}>
  <option value="">None</option>{draft[key]&&!options.some(([id])=>String(id)===draft[key])&&<option value={draft[key]}>Unavailable · remove link</option>}
  {options.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 return <div className="planning">
  <div className="plActions"><strong>{name} · R{data.revision}</strong>
   {!draft&&<><button onClick={()=>reload(refresh+1)}>Refresh</button>{admin&&['Activity','Deliverable','Milestone'].map(k=><button key={k} onClick={()=>add(k)}>+ {k}</button>)}</>}
  </div>
  {error&&<p role="alert">{error}</p>}
  {draft&&<fieldset disabled={busy} className="plEdit">
   <legend>{draft.kind} · Visible on the project schedule</legend>
   <label>Name<input maxLength={120} value={draft.title} onChange={e=>update({title:e.target.value})}/></label>
   <label>Start<input type="date" value={draft.start} onChange={e=>update({start:e.target.value,...(draft.kind==='Milestone'?{end:e.target.value}:{})})}/></label>
   {draft.kind!=='Milestone'&&<label>Finish<input type="date" value={draft.end} onChange={e=>update({end:e.target.value})}/></label>}
   {link('owner','Responsible',data.people.map(x=>[x,x]))}
   {link('after','Predecessor',schedule.filter(x=>x.key!==draft.key).map(x=>[x.key,x.title+' · '+x.end]))}
   {link('task','Task',tasks.map(x=>[x.id,x.description+' · '+x.status]))}
   {link('document','Document',docs.map(x=>[x.id,x.code+' · '+x.title+' · '+x.status]))}
   {!draft.task&&!draft.document&&(draft.kind==='Milestone'?<label>Reached<input type="checkbox" checked={draft.percent===100} onChange={e=>update({percent:e.target.checked?100:0})}/></label>:<label>Completed (%)<input type="number" min="0" max="100" value={draft.percent} onChange={e=>update({percent:e.target.value===''?'':+e.target.value})}/></label>)}
   {phases.length>0&&<label>Use phase dates<select value="" onChange={e=>{const p=phases.find(x=>x.start===e.target.value);if(p)update({start:draft.kind==='Milestone'?p.end:p.start,end:p.end})}}><option value="">Custom dates</option>{phases.map(p=><option key={p.start} value={p.start}>{p.name}</option>)}</select></label>}
   <div className="plActions"><button className="primary" onClick={()=>commit()}>{busy?'Saving…':'Save item'}</button><button onClick={()=>{edit(null);fail('')}}>Cancel</button>
   {schedule.some(x=>x.key===draft.key)&&<button className="plRed" onClick={()=>commit(true)}>Remove</button>}</div>
  </fieldset>}
  <div className="plMetrics">{[['Planned by today',avg(rows,'planned')],...(admin?[['Actual progress',avg(rows,'actual')],['Overdue',rows.filter(x=>x.late).length]]:[]),['Deliverables',rows.filter(x=>x.kind==='Deliverable').length],['Milestones',rows.filter(x=>x.kind==='Milestone').length]].map(([k,v])=><div key={k}>{k}<strong>{v}</strong></div>)}</div>
  <div className="plBox"><h3>Gantt · {short(today)}</h3>
   <Timeline rows={rows} phases={phases} today={today} choose={pick} active={current?.key}/>
   {!rows.length&&<p>No activities scheduled yet.</p>}
   <small>Blue · scheduled &nbsp; Green · complete &nbsp; Diamond · milestone &nbsp; Vertical line · today</small>
  </div>
  {current&&<div className="plBox">
   <div className="plActions"><h3>{current.title}</h3>{admin&&!draft&&<button onClick={()=>edit({...schedule.find(x=>x.key===current.key)})}>Edit item</button>}</div>
   <p>{current.start} → {current.end} · {current.state} {current.owner&&' · '+current.owner}</p>
   {phases.filter(p=>p.start<=current.end&&p.end>=current.start).map(p=><small key={p.start}>Phase · {p.name}</small>)}
   {current.blocked&&<p>Predecessor incomplete. Verify sequence.</p>}
   {current.task&&<p>Task · {current.taskInfo?current.taskInfo.description+' · '+current.taskInfo.status:'Unavailable'}</p>}
   {current.document&&<p>Document · {current.docInfo?current.docInfo.code+' · '+current.docInfo.title+' · '+current.docInfo.status:'Unavailable'}</p>}
  </div>}
  {admin&&<div className="plBox"><h3>Phase hours</h3>
   {phases.map(p=><div key={p.start} className="plHours"><strong>{p.name}</strong><span>Due in phase · {avg(rows.filter(x=>p.start<=x.end&&p.end>=x.end),'actual')}</span><span>{p.start} → {p.end}</span><span className={p.actual>p.hours?'plRed':''}>{p.actual===undefined?'Loading…':p.actual===null?'Unavailable':p.actual.toFixed(2)+' / '+p.hours+' h'}</span></div>)}
   <small>Completion groups items by finish date. Project time within each phase, including external work. Manage dates and budgets in Project dashboard → Hours & labour.</small>
  </div>}
  <small>Planned progress uses inclusive calendar days and equal item weights. {admin?'Closed tasks and issued documents count equally within each linked item. Unlinked progress is manual.':'Read-only schedule. Linked records and hours are restricted to project administrators.'}</small>
  {!draft&&<div className="plActions">{[['tasks','Tasks'],['documentation','Documentation'],['time','Time tracking'],['controls','Project dashboard']].map(([k,v])=><button key={k} onClick={()=>navigate(k)}>{v} →</button>)}</div>}
 </div>
}
