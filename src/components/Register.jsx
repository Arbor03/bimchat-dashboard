import {useState,useEffect,useRef} from 'react'
import {API} from '../api'
import Icon from './Icon'
import './Register.css'
import Redlines from './Redlines'
import Transmittals from './Transmittals'
const columns={code:'Code',title:'Title',kind:'Type',discipline:'Discipline',pack:'Package',assignee:'Assigned to',reviewer:'Reviewer',due:'Due date'}
const header=Object.values(columns)
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
const late=r=>r.due&&r.due<today()&&!['Reviewed','Issued'].includes(r.status)
const states=['Planned','In progress','Ready for review','In review','Changes requested','Reviewed','Issued']
const badge=r=><span className={'dr-pill dr-s'+states.indexOf(r.status)}>{r.status}</span>
const unique=a=>[...new Set(a.filter(Boolean))].sort()
const options=a=>a.map(x=><option key={x}>{x}</option>)
async function excel(rows,template){
 const write=(await import('write-excel-file')).default
 const cols=template?columns:{...columns,status:'Status'}
 const cell=value=>({type:String,value:String(value||'')})
 await write([Object.values(cols).map(x=>({...cell(x),fontWeight:'bold',backgroundColor:'#164571',color:'#FFFFFF'})),...rows.map(r=>Object.keys(cols).map(k=>cell(r[k])))],{columns:[17,40,16,18,20,32,32,18,24].slice(0,Object.keys(cols).length).map(width=>({width})),stickyRowsCount:1,fileName:template?'BIM-Link-template.xlsx':'BIM-Link-register.xlsx'})
}
function Panel({children,close,title}){
 const ref=useRef()
 useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close()},[])
 return <dialog className="dr-panel" ref={ref} onCancel={e=>{e.preventDefault();close()}} aria-label={title}><header><h3>{title}</h3><button aria-label="Close" onClick={close}><Icon name="close"/></button></header>{children}</dialog>
}
function PackageIssue({items,send,busy}){
 const [selected,pick]=useState([]),[label,code]=useState(''),[purpose,type]=useState(''),[confirm,review]=useState(false)
 const ready=items.filter(r=>r.status==='Reviewed'&&r.issuer&&r.publications?.at(-1)?.run===r.reviewedRun&&r.reviewedRun&&r.publications.at(-1).entries.some(f=>f.ext==='pdf')&&r.publications.at(-1).code===r.code)
 const chosen=ready.filter(r=>selected.includes(r.id))
 const model=chosen[0]?.binding.model
 const conflict=chosen.some(r=>r.issues?.some(i=>i.label===label)||label&&r.publications.at(-1).stamp!==label)
 const parts=chosen.map(r=>({id:r.id,revision:r.revision,version:r.publications.at(-1).version,sum:r.publications.at(-1).entries.find(f=>f.ext==='pdf').sum}))
 const packages=new Map()
 for(const r of items)for(const i of r.issues||[])if(i.packId){
  if(!packages.has(i.packId))packages.set(i.packId,[])
  packages.get(i.packId).push(i)
 }
 return <>
 <h3>Issue reviewed sheets</h3>
 <p>Choose 2–100 reviewed PDF sheets from one model. The package locks all selected versions together.</p>
 {!ready.length&&<p>No reviewed sheets available.</p>}
 {ready.filter(r=>!confirm||selected.includes(r.id)).map(r=><label key={r.id} style={{display:'flex',alignItems:'center',gap:8}}>
 <input style={{width:16,margin:0}} disabled={busy||confirm||!!model&&r.binding.model!==model} type="checkbox" checked={selected.includes(r.id)} onChange={e=>pick(e.target.checked?[...selected,r.id]:selected.filter(x=>x!==r.id))}/>
 {r.code} · {r.title} · {r.publications.at(-1).stamp||'Re-export required'} · v{r.publications.at(-1).version} · Model #{r.binding.model}</label>)}
 {ready.length>0&&<><label>Revision code<input disabled={confirm} maxLength={24} value={label} onChange={e=>code(e.target.value.toUpperCase())}/></label>
 <label>Purpose<input maxLength={140} disabled={confirm} value={purpose} onChange={e=>type(e.target.value)}/></label>
 {conflict&&<p role="alert">Use the same unused Revit revision code on all selected sheets.</p>}
 {confirm?<><p>Lock {chosen.length} sheets as {label} for {purpose}? Issued records cannot be edited. No external distribution.</p>
 <button disabled={busy} onClick={()=>review(false)}>Back</button> <button className="dr-blue" disabled={busy} onClick={async()=>{if(await send({op:'issuePackage',label,purpose,parts})){review(false);pick([]);code('');type('')}}}>Issue package</button></>:<button className="dr-blue" disabled={busy||conflict||chosen.length<2||chosen.length>100||!purpose.trim()||!/^[A-Z0-9][A-Z0-9._-]*$/.test(label)} onClick={()=>review(true)}>Review package</button>}</>}
 <hr/><h3>Issued packages</h3>
 {!packages.size&&<p>No packages issued yet.</p>}
 {[...packages].reverse().map(([key,list])=><article key={key}><strong>{list[0].label} · {list[0].note}</strong>
 <p>{list[0].email} · {new Date(list[0].at).toLocaleString()}</p><small>Package {key}</small>
 {list.map(i=><p key={i.uid}>{i.code} · {i.title} · v{i.version}</p>)}</article>)}
 </>
}
export default function Register({projectId,token,tasks,refreshTasks,jump}){
 const [data,set]=useState(null),[error,fail]=useState(''),[busy,lock]=useState(false)
 const [filter,change]=useState('All'),[query,search]=useState(''),[disc,discipline]=useState(''),[pack,bundle]=useState(''),[state,status]=useState('')
 const [mode,open]=useState(''),[id,select]=useState(''),[folder,choose]=useState(''),[tab,page]=useState('Progress')
 const [confirmed,confirm]=useState(null)
 const [version,pick]=useState(0)
 const [batch,preview]=useState([]),[note,comment]=useState('')
 const url=API+'/projects/'+projectId+'/team-access/documents'
 async function send(cmd,signal){
  lock(true);fail('')
  try{
   const res=await fetch(url,{method:cmd?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:cmd?JSON.stringify(cmd):undefined,signal})
   if(!res.ok)throw Error(cmd?'Could not save. Check permissions, duplicate codes and the latest record. Refresh before retrying.':'Register unavailable. Check project access and retry.')
   const result=await res.json()
   if(signal?.aborted)return
   if(cmd?.op==='getOutput'){
    const a=document.createElement('a')
    if(new URL(result.url).protocol!=='https:')throw Error('Invalid download URL')
    a.href=result.url;a.download=cmd.name;a.referrerPolicy='no-referrer';a.click();return
   }
   set(result)
   if(cmd?.op==='createTask')refreshTasks()
   if(!cmd&&jump?.revit&&!data){
    const r=result.items.find(x=>x.id===jump.id)
    if(r){select(r.id);choose(r.folder);pick(jump.version||0);page(jump.tab||'Progress');open('record')}
    else fail('Sheet unavailable.')
   }else if(!cmd&&jump&&!data){
    const r=result.items.find(x=>x.id===jump.id&&x.downloadable&&x.binding?.model===jump.model)
    const m=r?.marks.filter(x=>x.id===jump.mark&&x.task===jump.task).sort((a,b)=>b.version-a.version)[0]
    if(m){select(r.id);pick(m.version);page('Markups');open('record')}
    else fail('This markup is no longer available.')
   }
   if(cmd&&!['issuePackage','transmit','acknowledge'].includes(cmd.op)){open(cmd.op==='create'?'':'record');comment('');preview([])}
   return true
  }catch(e){if(!signal?.aborted)fail(e.message)}
  finally{if(!signal?.aborted)lock(false)}
 }
 useEffect(()=>{const ac=new AbortController();send(null,ac.signal);return()=>ac.abort()},[url,token])
 const close=()=>{if(!busy){confirm(null);open('');fail('');preview([]);comment('')}}
 const warning=error&&<p className="dr-alert" role="alert">{error}</p>
 if(!data)return <div className="dr">{warning||'Loading register…'}{error&&<button onClick={()=>send()}>Retry</button>}</div>
 const {items,folders,email,files,kinds}=data
 const managers=folders.filter(f=>f.manage&&!f.name.split(' / ').some(part=>/_backup$/i.test(part)))
 const current=items.find(r=>r.id===id)
 const latest=current?.publications?.at(-1),pdf=latest?.entries.find(f=>f.ext==='pdf')
 const unresolved=current?.marks?.filter(m=>m.version===latest?.version&&m.blocking&&!m.resolved).length||0
 const active=current?.publications?.find(p=>p.version===version)||latest
 const area=folders.find(f=>f.id===folder)
 const selected=mode==='edit'?current:null
 const visible=items.filter(r=>(!disc||r.discipline===disc)&&(!pack||r.pack===pack)&&(!state||r.status===state)&&
  (filter==='All'||filter==='My work'&&r.assignee===email||filter==='My reviews'&&r.reviewer===email&&['In review','Ready for review'].includes(r.status)||filter==='Overdue'&&late(r))&&
  Object.keys(columns).some(k=>r[k]?.toLowerCase().includes(query.trim().toLowerCase())))
 const start=m=>{choose(managers[0]?.id);fail('');open(m)}
 const save=e=>{
  e.preventDefault()
  const item=Object.fromEntries(new FormData(e.currentTarget))
  if(items.some(r=>r.id!==selected?.id&&r.code.toUpperCase()===item.code.trim().toUpperCase()))return fail('Code already in use.')
  send(selected?{op:'edit',id,revision:current.revision,item}:{op:'create',items:[item],folder})
 }
 async function read(file){
  if(!file)return
  preview([]);fail('');lock(true)
  try{
   if(file.size>3000000)throw Error('Workbook exceeds 3 MB.')
   const reader=(await import('read-excel-file')).default
   const [titles,...rows]=await reader(file)
   if(!titles||header.some((x,i)=>titles[i]!==x))throw Error('Use the template headings in their original order.')
   if(!rows.length||rows.length>500)throw Error('Choose 1–500 rows.')
   preview(rows.map(row=>Object.fromEntries(Object.keys(columns).map((k,i)=>[k,row[i] instanceof Date?row[i].toISOString().slice(0,10):String(row[i]??'').trim()]))))
  }catch(e){fail(e.message)}finally{lock(false)}
 }
 const seen=new Set(items.map(r=>r.code.toUpperCase()))
 const errors=batch.map(r=>{
  const duplicate=seen.has(r.code.toUpperCase());seen.add(r.code.toUpperCase())
  if(!r.code||!r.title)return 'Missing code or title'
  if(r.code.length>80||r.title.length>220||r.pack.length>100||r.discipline.length>50)return 'Field too long'
  if(duplicate)return 'Duplicate code'
  if(r.kind&&!kinds.includes(r.kind))return 'Unknown type'
  if(r.due&&(!/^\d{4}-\d\d-\d\d$/.test(r.due)||!Number.isFinite(Date.parse(r.due))||new Date(r.due).toISOString().slice(0,10)!==r.due))return 'Use YYYY-MM-DD'
  if(r.assignee&&!area?.authors.includes(r.assignee.toLowerCase()))return 'Check author access'
  if(r.reviewer&&!area?.reviewers.includes(r.reviewer.toLowerCase()))return 'Check reviewer access'
  return ''
 })
 const folderMenu=<label>Access folder<select disabled={!!selected} value={folder} onChange={e=>choose(e.target.value)}>{managers.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
 const run=(op,extra={})=>send({op,id,revision:current.revision,...extra})
 const download=template=>excel(template?[]:visible,template).catch(()=>fail('Unable to export workbook.'))
 return <section className="dr">
 <header><div><h2>Document register</h2><small>{items.length} deliverables · {items.filter(r=>r.status==='Reviewed').length} reviewed</small></div>
 <div className="dr-line"><button onClick={()=>send()} disabled={busy}>Refresh</button><button onClick={()=>open('packages')}>Revision packages</button><button onClick={()=>open('deliveries')}>Transmittals</button><button disabled={!visible.length} onClick={()=>download(false)}>Export Excel</button>
 {managers.length>0&&<><button onClick={()=>start('import')}>Import Excel</button><button className="dr-blue" onClick={()=>start('new')}>+ New deliverable</button></>}</div></header>
 {!mode&&warning}
 <div className="dr-tabs">{['All','My work','My reviews','Overdue'].map(x=><button key={x} aria-pressed={filter===x} onClick={()=>change(x)}>{x}</button>)}</div>
 <div className="dr-line dr-search"><input type="search" aria-label="Search register" placeholder="Search code, title or person" value={query} onChange={e=>search(e.target.value)}/>
 {[[disc,discipline,'All disciplines',unique(items.map(r=>r.discipline))],[pack,bundle,'All packages',unique(items.map(r=>r.pack))],[state,status,'All statuses',states]].map(([value,fn,label,list])=><select key={label} aria-label={label} value={value} onChange={e=>fn(e.target.value)}><option value="">{label}</option>{options(list)}</select>)}</div>
 <div className="dr-scroll"><table><thead><tr>{header.map(h=><th key={h}>{h}</th>)}<th>Status</th><th>Last issue</th></tr></thead>
 <tbody>{visible.map(r=><tr key={r.id} onClick={()=>{pick(0);select(r.id);choose(r.folder);open('record');page('Progress');fail('')}}>{Object.keys(columns).map(k=><td key={k} className={k==='due'&&late(r)?'dr-late':''}>{k==='code'?<button>{r.code}</button>:r[k]||'—'}</td>)}<td>{badge(r)}</td><td>{r.issues?.at(-1)?.label||"—"}</td></tr>)}</tbody></table></div>
 {!visible.length&&<div className="dr-empty"><Icon name="document" size={30}/><h3>{items.length?'No matches':'No deliverables yet'}</h3>{items.length?'Adjust your filters.':managers.length?'Plan a drawing, report or model before its files are ready.':'Your assigned documents will appear here.'}</div>}
 <footer>Showing {visible.length} of {items.length}</footer>
 {mode==='deliveries'&&<Panel close={close} title="Transmittals">{warning}<Transmittals {...{data,busy,send}}/></Panel>}
 {mode==='packages'&&<Panel close={close} title="Revision packages">{warning}<PackageIssue items={items} send={send} busy={busy}/></Panel>}
 {['new','edit'].includes(mode)&&<Panel close={close} title={selected?'Edit deliverable':'New deliverable'}>
 <form onSubmit={save}>{folderMenu}
 <div className="dr-grid" key={folder}>{Object.entries(columns).map(([k,label])=><label key={k}>{label}
 {['assignee','reviewer','kind'].includes(k)?<select name={k} defaultValue={selected?.[k]||''}>
 {k!=='kind'&&<option value="">Unassigned</option>}{options(k==='kind'?kinds:k==='assignee'?area.authors:area.reviewers)}</select>:
 <input name={k} type={k==='due'?'date':'text'} defaultValue={selected?.[k]} maxLength={{code:80,title:220,pack:100,discipline:50}[k]} required={['code','title'].includes(k)}/>}</label>)}</div>
 {warning}<footer><button type="button" onClick={close}>Cancel</button><button className="dr-blue" disabled={busy}>{selected?'Save changes':'Create deliverable'}</button></footer></form></Panel>}
 {mode==='import'&&<Panel title="Import Excel" close={close}>
 <p>Use the first worksheet. Code and title are required. Use account emails and YYYY-MM-DD dates. Import adds new records only.</p>
 <button onClick={()=>download(true)}>Download template</button>{folderMenu}
 <label>Workbook<input type="file" accept=".xlsx" disabled={busy} onChange={e=>read(e.target.files[0])}/></label>
 {batch.length>0&&<div className="dr-scroll"><table><thead><tr><th>Row</th><th>Code</th><th>Title</th><th>Check</th></tr></thead><tbody>{batch.map((r,i)=><tr key={i}><td>{i+2}</td><td>{r.code}</td><td>{r.title}</td><td className={errors[i]?'dr-late':''}>{errors[i]||'Ready'}</td></tr>)}</tbody></table></div>}
 {warning}<footer><button onClick={close}>Cancel</button><button className="dr-blue" disabled={busy||!batch.length||errors.some(Boolean)} onClick={()=>send({op:'create',folder,items:batch})}>Import {batch.length} rows</button></footer></Panel>}
 {mode==='record'&&current&&<Panel close={close} title={current.code+' · '+current.title}>
 <header>{badge(current)}{current.editable&&<button onClick={()=>open('edit')}>Edit details</button>}</header>
 <div className="dr-tabs">{['Progress','Inputs','Outputs',...(pdf?['Markups']:[]),...(current.downloadable&&current.publications.filter(p=>p.entries.some(f=>f.ext==='pdf')).length>1?['Compare Sheets']:[]),'Revisions','History'].map(x=><button key={x} aria-pressed={tab===x} onClick={()=>{pick(x==='Compare Sheets'?current.publications.filter(p=>p.entries.some(e=>e.ext==='pdf')).at(-1).version:0);page(x)}}>{x}</button>)}</div>
 {tab==='Progress'&&<>
 <div className="dr-grid">{Object.entries(columns).slice(2).map(([k,label])=><div key={k}><small>{label}</small><p>{current[k]||'—'}</p></div>)}</div>
 <p>Access folder · {area?.name}</p>
 {latest&&<p>Current publication · v{latest.version} · {(current.marks||[]).filter(m=>m.version===latest.version&&!m.resolved&&m.visibility!=='Personal').length} open shared comments · {unresolved} blocking</p>}
 <details><summary>Review decisions</summary>{current.history.filter(h=>['Complete review','Request changes','Reopen','Submit for review','Start review'].includes(h.action)).reverse().map((e,k)=><p key={k}>{e.action==='Complete review'?'Approved':e.action} {e.version?'· v'+e.version:''} · {e.email} · {new Date(e.at).toLocaleString()} {e.note}</p>)}</details>
 {current.status==='Changes requested'&&<p className="dr-alert">{current.history.filter(e=>e.action==='Request changes').at(-1)?.note}</p>}
 {current.actions.includes('Submit for review')&&<p>A reviewer and a current output are required for review.</p>}
 {current.status==='Reviewed'&&<p>Review complete. Open Revisions to issue the reviewed sheet.</p>}
 {current.status==='Issued'&&<p>Issued {current.issues.at(-1).label} · Locked. Start the next revision to publish a new version.</p>}
 {unresolved>0&&<p className="dr-alert">{unresolved} blocking {unresolved===1?'comment':'comments'} on v{latest.version}. Resolve them in Markups before completing review.</p>}
 {current.actions.length>0&&<><label>Note<input value={note} maxLength={500} placeholder="Required when requesting changes" onChange={e=>comment(e.target.value)}/></label>
 <footer>{current.actions.map(op=><button className={op==='Request changes'?'':'dr-blue'} disabled={busy||op==='Complete review'&&unresolved>0||op==='Request changes'&&!note.trim()||op==='Submit for review'&&(!current.reviewer||!current.publications?.length&&!current.links.some(l=>l.kind==='Output'&&l.version&&l.version===l.latest))} key={op} onClick={()=>run(op,{note})}>{op==='Complete review'?'Approve':op}</button>)}</footer></>}</>}
 {(tab==='Markups'||tab==='Compare Sheets')&&active&&current.downloadable&&active.entries.some(e=>e.ext==='pdf')&&<Redlines compare={tab==='Compare Sheets'} pick={pick} tasks={tasks} email={data.email} focus={jump?.id===current.id?jump.mark:null} key={[current.id,tab,active.version].join(':')} row={current} pub={active} busy={busy} run={run} url={url} token={token}/>}
 {tab==='Markups'&&!current.downloadable&&<p>Download permission is required for PDF review.</p>}
 {tab==='Revisions'&&<>
 {current.status==='Reviewed'&&pdf&&!latest.stamp&&<p>Prepare the revision in Revit and republish with Publisher TEST9 before issuing.</p>}
 {current.status==='Reviewed'&&current.issuer&&pdf&&latest.stamp&&current.reviewedRun===latest.run&&<form onChange={()=>confirm(null)} onSubmit={e=>{
   e.preventDefault()
   const {label,purpose}=Object.fromEntries(new FormData(e.currentTarget))
   confirm({label:label.trim().toUpperCase(),purpose:purpose.trim(),id,revision:current.revision})
 }}>
 <h3>Issue reviewed sheet · v{latest.version}</h3><p>Locks the reviewed files and records the issuer. No external distribution.</p>
 <label>Revision code<input name="label" value={latest.stamp} readOnly required maxLength={24} pattern="[A-Za-z0-9][A-Za-z0-9._\-]*" placeholder="P01"/></label>
 <label>Purpose<input name="purpose" required maxLength={140} placeholder="For coordination"/></label>
 <button className="dr-blue" disabled={busy||unresolved>0}>Review issue</button></form>}
 {confirmed?.id===id&&confirmed.revision===current.revision&&current.status==='Reviewed'&&<article className="dr-alert">
 <strong>Lock {current.code} · v{latest.version} as {confirmed.label}?</strong><p>{confirmed.purpose} · The issued record cannot be edited.</p>
 <button disabled={busy} onClick={()=>confirm(null)}>Cancel</button> <button className="dr-blue" disabled={busy} onClick={()=>{run('issue',{label:confirmed.label,purpose:confirmed.purpose,version:latest.version,sum:pdf.sum});confirm(null)}}>Issue revision</button></article>}
 {!current.issues?.length&&<p>No revisions issued yet.</p>}
 {[...(current.issues||[])].reverse().map(i=><article key={i.label}><strong>{i.label} · {i.code} · {i.title}</strong>
 {!i.stamp&&<p className="dr-alert">Legacy export · Revit revision was not verified. Check the title block before use.</p>}{i.packId&&<small>Package {i.packId}</small>}<p>{i.note} · Publisher v{i.version} · Model #{i.model}</p><p>Reviewed by {i.reviewer}</p><small>Issued by {i.email} · {new Date(i.at).toLocaleString()}</small>
 {i.entries.map(f=><div key={f.name}><button disabled={!current.downloadable||busy} onClick={()=>send({op:'getOutput',id,version:i.version,name:f.name,sum:f.sum})}>{f.name}</button><details><summary>SHA-256</summary>{f.sum}</details></div>)}
 {current.downloadable&&<button onClick={()=>{pick(i.version);page('Markups')}}>View review v{i.version}</button>}</article>)}
 </>}
 {['Inputs','Outputs'].includes(tab)&&<div key={tab}>
 <p>Link a specific Drive version. New uploads do not replace this reference.</p>
 {current.linkable&&<form key={current.revision} onSubmit={e=>{e.preventDefault();const f=files.find(x=>String(x.id)===e.currentTarget.elements.asset.value);if(f)run('link',{kind:tab.slice(0,-1),file:f.id,version:f.version})}}>
 <label>Project file<select name="asset" required defaultValue=""><option value="">Select a file</option>{files.map(f=><option key={f.id} value={f.id} disabled={current.links.some(l=>l.file===f.id&&l.version===f.version&&l.kind+'s'===tab)}>{f.path} · v{f.version}</option>)}</select></label>
 <button className="dr-blue" disabled={busy||!files.length}>Link {tab==='Inputs'?'input':'output'}</button></form>}
 {tab==='Outputs'&&[...(current.publications||[])].reverse().map(p=><article className="dr-pub" key={p.version}>
 {current.downloadable&&p.entries.some(e=>e.ext==='pdf')&&<p><button onClick={()=>{pick(p.version);page('Markups')}}>View markups v{p.version}</button></p>}
 <strong>Publisher · v{p.version} · Revit {p.stamp||'unverified'} · {p.code} — {p.title}</strong>
 <p>Revit model #{current.binding.model} · {new Date(p.at).toLocaleString()} · {p.email}</p>
 {p.entries.map(f=><div key={f.name}><button disabled={busy||!current.downloadable} onClick={()=>send({op:'getOutput',id,version:p.version,sum:f.sum,name:f.name})}>{f.name}</button><small>{Math.ceil(f.size/1024)} KB</small></div>)}
 {!current.downloadable&&<small>Download permission required</small>}
 </article>)}
 {!(tab==='Outputs'&&current.publications?.length)&&!current.links.some(l=>l.kind+'s'===tab)&&<p>No {tab.toLowerCase()} linked.</p>}
 {current.links.filter(l=>l.kind+'s'===tab).map((l,i,list)=><article key={i}><b>{l.path}</b> {l.version&&' · v'+l.version}
 {l.latest>l.version&&!list.slice(i+1).some(k=>k.file===l.file)&&<p className="dr-alert">v{l.latest} available · Review the impact</p>}</article>)}</div>}
 {tab==='History'&&[...current.history].reverse().map((e,i)=><article key={i}><strong>{e.action}</strong><p>{e.note||e.path}{e.version&&' · v'+e.version}</p><small>{e.email} · {new Date(e.at).toLocaleString()}</small></article>)}
 {warning}</Panel>}
 </section>
}