import {useState,useEffect,useRef,useCallback} from 'react'
import {API} from '../api'
import './Workspace.css'

function Directory({list,data,save,open,busy}){
 const [selected,pick]=useState('')
 const c=list.find(x=>x.id===selected)||list[0]
 const owner=c?.role==='Owner'
 const ids=new Set(list.flatMap(x=>x.projects||[]))
 const projects=data.filter(p=>p.id===6&&p.admin&&!ids.has(p.id))
 const roles=owner?['Member','Manager','Guest']:['Member','Guest']
 const act=(op,v={})=>save('companies',{id:c.id,revision:c.revision,op,...v})
 const submit=fn=>async e=>{
  e.preventDefault()
  const form=e.currentTarget
  const result=await fn(Object.fromEntries(new FormData(form)))
  if(result)form.reset()
 }
 return <div className="wh-directory">
  <aside>
   <form onSubmit={submit(async v=>{
    const res=await save('companies',{op:'create',...v})
    if(res)pick(res.find(x=>!list.some(y=>x.id===y.id))?.id)
    return res
   })}><input name="name" aria-label="Company name" required maxLength="90" placeholder="Company name"/><button disabled={busy}>Create company</button></form>
   {list.map(x=><button className="wh-choice" aria-pressed={c?.id===x.id} key={x.id} onClick={()=>pick(x.id)}>{x.name}<small>{x.pending?'Invitation':x.role} · {x.owner_email}</small></button>)}
  </aside>
  <div key={c?.id}>
   <h3>{c?.name||'Companies'}</h3>
   <p>Company roles manage this directory only. Project access is managed separately in Team. Removing someone here keeps their existing project access.</p>
   {c?.pending?<><p>Invited by {c.owner_email} as {c.role} until {new Date(c.expires).toLocaleDateString()}.</p>
    <button disabled={busy} onClick={()=>act('accept')}>Accept</button> <button disabled={busy} onClick={()=>act('decline')}>Decline</button></>:c&&<>
    <p>Owner · {c.owner_email}{c.role==='Guest'?' · Access until '+new Date(c.expires).toLocaleDateString():''}</p>
    {owner&&<form onSubmit={submit(v=>act('rename',v))}><input aria-label="New company name" name="name" required maxLength="90" placeholder="New company name"/><button disabled={busy}>Rename</button></form>}
    {c.people&&<>
     <h3>People</h3>
     <p>In-app invitations expire in 7 days. Guest directory access ends on the invitation expiry date.</p>
     <form onSubmit={submit(v=>act('invite',v))}><input name="email" type="email" required maxLength="254" placeholder="Account email" aria-label="Account email"/><select aria-label="Company role" name="role">{roles.map(x=><option key={x}>{x}</option>)}</select><button disabled={busy}>Invite</button></form>
     {c.people.map(u=><div className="wh-row" key={u.email}><div>{u.email}<small>{u.expired?'Expired':u.accepted?'Active':'Invited'} · {u.role}{u.role==='Guest'||!u.accepted?' · '+new Date(u.expires).toLocaleDateString():''}</small></div>
      {(owner||u.role!=='Manager')&&<>
       {u.accepted&&!u.expired&&<form key={u.role} onSubmit={submit(v=>act('role',{email:u.email,...v}))}><select name="role" aria-label={'Role for '+u.email} defaultValue={u.role}>{roles.map(x=><option key={x}>{x}</option>)}</select><button disabled={busy}>Save role</button></form>}
       <button disabled={busy} onClick={()=>window.confirm('Remove '+u.email+' from '+c.name+'? Project access is unchanged.')&&act('remove',{email:u.email})}>{u.accepted?'Remove':'Withdraw'}</button>
      </>}
     </div>)}
    </>}
    <h3>Linked projects</h3>
    {data.filter(p=>c.projects.includes(p.id)).map(p=><div className="wh-row" key={p.id}><button onClick={()=>open(p.id)}>{p.name}</button><button onClick={()=>open(p.id,'members')}>Team & permissions</button>{owner&&p.admin&&<button disabled={busy} onClick={()=>act('unlink',{project:p.id})}>Unlink</button>}</div>)}
    {owner&&projects.length>0&&<form onSubmit={submit(v=>act('link',{project:Number(v.project)}))}><select name="project" required aria-label="Project to link"><option value="">Choose a project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><button disabled={busy}>Link project</button></form>}
   </>}
  </div>
 </div>
}

export default function Workspace(props){return props.enabled?<Home {...props}/>:props.children([])}
function Home({projects,token,open,children}){
 const [tab,show]=useState('Projects'),[data,set]=useState([]),[companies,directory]=useState([])
 const [error,fail]=useState(''),[busy,lock]=useState(false),[scope,filter]=useState(''),[search,find]=useState(''),[status,choose]=useState('Open')
 const [company,selectCompany]=useState('')
 const [refresh,reload]=useState(0),[ready,done]=useState(false),serial=useRef(0)
 const request=useCallback(async (path,body,signal)=>{
  const res=await fetch(API+'/workspace/'+path,{signal,cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined})
  const value=await res.json()
  if(!res.ok)throw Error(value.error||'Request unavailable')
  return value
 },[token])
 useEffect(()=>{
  const controller=new AbortController()
  let running=false
  async function sync(){
   if(running||document.hidden||busy)return
   running=true
   const seq=++serial.current,queue=[...projects],next=[]
   let errors=0,orgs=[]
   const get=path=>request(path,null,AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]))
   async function worker(){
    while(queue.length&&!controller.signal.aborted){
     const p=queue.shift()
     try{next.push(await get('projects/'+p.id))}catch{errors++}
    }
   }
   await Promise.all([get('companies').then(x=>{orgs=x}).catch(()=>{errors++}),worker(),worker(),worker()])
   if(!controller.signal.aborted&&seq===serial.current){
    set(next.sort((a,b)=>a.name.localeCompare(b.name)));directory(orgs);done(true)
    if(errors)fail('Some workspace data is unavailable. Totals include only loaded projects. Refresh to retry.')
   }
   running=false
  }
  if(!busy)sync()
  const timer=setInterval(sync,60000)
  document.addEventListener('visibilitychange',sync)
  return ()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',sync)}
 },[projects,request,refresh,busy])
 async function save(path,body){
  if(busy)return
  serial.current++;lock(true);fail('')
  try{
   const result=await request(path,body,AbortSignal.timeout(20000))
   if(path==='companies')directory(result)
   else set(old=>old.map(p=>p.id===result.id?result:p))
   return result
  }catch(e){fail(e.message);return null}finally{lock(false)}
 }
 const today=new Date().toISOString().slice(0,10)
 const group=companies.find(c=>c.id===company&&!c.pending)
 const list=data.filter(p=>(!group||group.projects.includes(p.id))&&(!scope||String(p.id)===scope))
 const collect=k=>list.flatMap(p=>p[k].map(v=>({...v,project:p.id,name:p.name})))
 const tasks=collect('tasks').sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
 const late=t=>t.due&&t.due<today&&t.status!=='Closed'
 const reviews=collect('reviews'),events=collect('events').sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
 const unread=events.filter(x=>!x.read)
 const match=x=>[x.title,x.code,x.name,x.kind].join(' ').toLowerCase().includes(search.toLowerCase())
 const options=['Projects','My Tasks','Reviews','Notifications','Activity','Companies']
 const items=(tab==='My Tasks'?tasks.filter(t=>status==='All'||(status==='Overdue'?late(t):status==='Open'?t.status!=='Closed':t.status==='Closed')):tab==='Reviews'?reviews:tab==='Notifications'?events.filter(x=>!x.own):events).filter(match)
 const mark=(id,keys)=>save('projects/'+id,{op:'read',keys})
 return <section>
 <div className="wh">
 {tab!=="Companies"&&companies.some(c=>!c.pending)&&<div className="wh-tools"><select aria-label="Filter by company" value={group?.id||""} onChange={e=>{selectCompany(e.target.value);filter("")}}><option value="">All companies</option>{companies.filter(c=>!c.pending).map(c=><option value={c.id} key={c.id}>{c.name} · {c.owner_email}</option>)}</select></div>}<div className="wh-metrics">{[['Projects',list.length],['My Tasks',tasks.filter(t=>t.status!=='Closed').length],['Overdue',tasks.filter(late).length],['Reviews',reviews.length],['Unread',unread.length]].map(([name,count])=><button key={name} onClick={()=>{find('');if(name==='Projects')filter('');choose(name==='Overdue'?name:'Open');show(name==='Overdue'?'My Tasks':name==='Unread'?'Notifications':name)}}><small>{name==='My Tasks'?'My open tasks':name}</small><strong>{ready?count:'…'}</strong></button>)}</div>
 <div className="wh-tabs">{options.map(x=><button key={x} aria-pressed={tab===x} onClick={()=>{show(x);find('');choose('Open');if(['Projects','Companies'].includes(x))filter('')}}>{x}{x==='Companies'&&companies.some(c=>c.pending)?' •':''}</button>)}<button disabled={busy} onClick={()=>{fail("");reload(x=>x+1)}}>Refresh</button></div>
 {error&&<p role="alert">{error}</p>}
 {tab==='Companies'?<Directory list={companies} data={data} open={open} save={save} busy={busy}/>:tab!=='Projects'&&<>
 <div className="wh-tools"><select aria-label="Filter by project" value={scope} onChange={e=>filter(e.target.value)}><option value="">All projects</option>{data.filter(p=>!group||group.projects.includes(p.id)).map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select>
 <input type="search" placeholder="Search" aria-label="Search workspace" value={search} onChange={e=>find(e.target.value)}/>
 {tab==='My Tasks'&&<select aria-label="Task status" value={status} onChange={e=>choose(e.target.value)}>{['Open','Overdue','Closed','All'].map(x=><option key={x}>{x}</option>)}</select>}
 </div>
 {tab==='My Tasks'?<p>Due dates use the earliest linked activity you can access. Deadlines use UTC.</p>:tab!=='Reviews'&&<p>Latest 250 events per project. Notifications exclude your own activity.</p>}
 {tab==='Notifications'&&list.filter(p=>p.id===6).map(p=>{const keys=items.filter(x=>x.project===p.id&&!x.read).map(x=>x.key);return keys.length?<button key={p.id} disabled={busy} onClick={()=>mark(p.id,keys)}>Mark {p.name} as read ({keys.length})</button>:null})}
 {!items.length&&<p>{ready?'No matching items.':'Loading…'}</p>}
 {items.map(t=><div className="wh-row" key={t.project+':'+(t.key||t.id||t.code)}>
 <button className="wh-title" onClick={()=>open(t.project,t.tab||(tab==='Reviews'?'documentation':'tasks'),t.task||t.id)}><small>{t.name} · {t.kind||t.status}{t.mine?' · Assigned to you':''}</small>{t.code&&t.code+' · '}{t.title}</button>
 {t.at?<small>{new Date(t.at).toLocaleString()}</small>:<span className={late(t)?'wh-late':''}>{late(t)?'Overdue · ':''}{t.due||'No due date'}</span>}
 {t.key&&t.project===6&&!t.read&&<button disabled={busy} onClick={()=>mark(t.project,[t.key])}>Mark read</button>}
 </div>)}
 </>}
 </div>
 {tab==='Projects'&&children(data,group?.projects)}
 </section>
}
