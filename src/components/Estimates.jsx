import React,{useState,useEffect,useRef} from 'react'
import {CostTools} from './CostTools'
import {API} from '../api'
import {blank,line,compute,columns,reports,pdfBlob,excel,format} from './estimateEngine'
import './Estimates.css'
const read=file=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)})
function Input({obj,k,set,type='text',opts,label,disabled=false,...attrs}){
 const props={'aria-label':label||k,disabled,value:obj[k]??'',onChange:e=>set({[k]:type==='number'&&e.target.value!==''?+e.target.value:e.target.value})}
 return opts?<select {...props}>{opts.map(x=><option key={x}>{x}</option>)}</select>:<input {...props} type={type} step={type==='number'?'any':undefined} {...attrs}/>
}
export default function Estimates({token,projectId,run}){
 const [d,data]=useState(null),[b,edit]=useState(blank),[dirty,mark]=useState(false),[msg,notify]=useState(''),[busy,wait]=useState(false),[design,panel]=useState(false),[model,pick]=useState(null),[idx,index]=useState(0),[template,name]=useState(''),[code,doc]=useState('')
 const drag=useRef(null),base=API+'/projects/'+projectId+'/team-access/'
 const s=b.settings,{rows,total,errors}=compute(b),revision=d?.revision||0,version=dirty||!revision?'Draft':'R'+revision
 const locked=busy||!d?.manage||revision<(d?.versions[0]?.revision||0)
 function change(v){edit({...b,...v});mark(true);notify('')}
 const style=v=>change({settings:{...s,...v}})
 const modify=(i,v)=>change({rows:b.rows.map((x,j)=>j===i?{...x,...v}:x)})
 async function request(path,body){
  const res=await fetch(base+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',body:body?JSON.stringify(body):undefined})
  const x=await res.json()
  if(!res.ok)throw Error(x.error||'Unable to load project')
  return x
 }
 async function task(fn){
  wait(true);notify('')
  try{await fn()}catch(e){notify(e.message||String(e))}finally{wait(false)}
 }
 function load(id='',v='',cmd){
  if(!cmd&&dirty&&!confirm('Discard unsaved changes?'))return
  task(async()=>{
   const x=await request('estimates?id='+id+'&version='+v,cmd)
   if(cmd?.op==='template')data({...d,templates:x.templates})
   else{data(x);edit(x.estimate||blank());mark(false);if(x.id!==d?.id)doc('')}
   notify(x.notice||'')
  })
 }
 useEffect(()=>{load()},[])
 useEffect(()=>{if(!dirty)return;const warn=e=>{e.preventDefault();e.returnValue=true};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty])
 function add(kind,v={}){change({rows:[...b.rows,{...line(b.rows,kind),...v}]})}
 function move(i,j){
  if(locked||i===null||i===j||j<0||j>=rows.length)return
  const a=b.rows.slice()
  a.splice(j,0,...a.splice(i,1));change({rows:a})
 }
 function choose(id){
  task(async()=>{
   let m=await request('quantities'+(id?'?model='+id:''))
   if(!id&&!m.book&&m.models.some(x=>x.version))m=await request('quantities?model='+m.models.find(x=>x.version).id)
   if(!m.book)throw Error('No published schedules in this project')
   pick(m);index(0)
  })
 }
 function refresh(){
  task(async()=>{
   const cache={},changes=[],next=[]
   for(const r of b.rows){
    if(!r.source){next.push(r);continue}
    const a=r.source,m=cache[a.model]??=await request('quantities?model='+a.model)
    const sets=m.book.sets.filter(x=>x.name===a.schedule)
    const result=run(m,m.book.sets.indexOf(sets[0])),f=result.lines.find(x=>x.ref===a.ref)
    if(sets.length!==1||result.errors||!f||f.unit!==r.unit||f.name!==a.field)throw Error('Check source for '+r.ref+'. No quantities changed.')
    if(m.revision!==a.version||f.qty!==r.qty)changes.push(r.ref+'   '+r.qty+' → '+f.qty+' '+r.unit+'   v'+a.version+' → v'+m.revision)
    next.push({...r,qty:f.qty,source:{...a,version:m.revision}})
   }
   if(!changes.length)notify('Quantities are up to date')
   else if(confirm(changes.join('\n')+'\nUpdate quantities only and keep estimate rates?'))change({rows:next})
  })
 }
 function output(mode){
  task(async()=>{
   if(mode==='Excel')return excel(b,d.project,version)
   const blob=await pdfBlob(b,d.project,version)
   if(mode==='Publish'){
    const pdf=(await read(blob)).split(',')[1]
    const x=await request('estimates',{id:d.id,revision,op:'publish',code,pdf})
    notify(x.notice);return
   }
   const url=URL.createObjectURL(blob),a=document.createElement('a')
   a.href=url
   if(mode==='PDF')a.download=b.name+' - '+s.report+'.pdf'
   else {a.target='_blank';a.rel='noopener'}
   a.click();setTimeout(()=>URL.revokeObjectURL(url),120000)
  })
 }
 if(!d)return <div className="qt">{msg||'Loading estimates…'} {msg&&<button onClick={()=>load()}>Retry</button>}</div>
 const source=run(model,idx),canPrint=d.download&&!busy&&!errors.length&&rows.length>0
 const field=(obj,set,k,label,opts,type)=><label key={k}>{label}<Input {...{obj,k,label,set,opts,type}}/></label>
 return <div className="qt est">
 <div className="qtBar"><strong>Project estimates</strong>
 <select aria-label="Estimate" disabled={busy} value={d.id||''} onChange={e=>load(e.target.value)}><option value="" disabled>Choose estimate</option>{d.list.map(x=><option key={x.id} value={x.id}>{x.name} · R{x.revision}</option>)}</select>
 {d.id&&<select aria-label="Revision" disabled={busy} value={revision} onChange={e=>load(d.id,e.target.value)}>{d.versions.map(x=><option value={x.revision} key={x.revision}>R{x.revision} · {new Date(x.at).toLocaleDateString()} · {x.author}</option>)}</select>}
 <button disabled={busy||!d.manage} onClick={()=>{if(dirty&&!confirm('Discard unsaved changes?'))return;data({...d,id:null,revision:0,versions:[]});edit(blank());mark(false);doc('');notify('');panel(false)}}>New estimate</button>
 <button disabled={busy} onClick={()=>load(d.id||'')}>Reload</button>
 <button className="primary" disabled={locked||!dirty||!!errors.length||!b.name.trim()||!/^[A-Z]{3}$/.test(b.currency)} onClick={()=>load('', '',{op:'save',id:d.id,revision,estimate:b})}>Save version</button></div>
 <div className="qtBar"><button aria-pressed={!design} onClick={()=>panel(false)}>Items</button><button aria-pressed={design} onClick={()=>panel(true)}>Report designer</button>
 <span>{version} · {rows.filter(x=>x.kind!=='Chapter').length} items</span><strong>{errors.length?'Check items':format(total,'Amount',s)+' '+b.currency}</strong>
 {['Print preview','PDF','Excel'].map(m=><button key={m} disabled={!canPrint} onClick={()=>output(m)}>{m}</button>)}</div>
 {msg&&<p role="status">{msg}</p>}
 {errors.length>0&&<p role="alert">{errors.slice(0,3).join('  /  ')}</p>}
 <CostTools key={d.id+'-'+revision} d={d} b={b} request={request} locked={locked} change={({code,name,unit,rate})=>add('Manual',{code,name,unit,rate})}/>
 <fieldset disabled={locked}>
 <div className="qtBar">{field(b,change,'name','Estimate name')}{field(b,change,'currency','Currency')}{field(b,change,'client','Client')}{field(b,change,'author','Prepared by')}</div>
 {design?<><div className="qtBar">
 <select aria-label="Load template" value="" onChange={e=>{const t=d.templates[+e.target.value];style(t.settings);name(t.name)}}><option value="" disabled>Load {d.company?'company':'project'} template</option>{d.templates.map((t,i)=><option key={i} value={i}>{t.name}</option>)}</select>
 {d.templateAdmin&&<><input placeholder="Template name" value={template} onChange={e=>name(e.target.value)}/><button disabled={!template.trim()} onClick={()=>{if(!d.templates.some(t=>t.name===template.trim())||confirm('Replace this shared template?'))load('','',{op:'template',id:d.id,name:template,settings:s})}}>Save {d.company?'company':'project'} template</button></>}</div>
 <div className="estDesign">
 {field(s,style,'report','Report type',reports)}
 {Object.entries({title:'Custom title',company:'Company',header:'Header',footer:'Footer'}).map(([k,l])=>field(s,style,k,l))}
 {field(s,style,'paper','Paper',['A4','A3'])}{field(s,style,'orientation','Orientation',['portrait','landscape'])}
 {field(s,style,'color','Accent',null,'color')}
 {['font','decimals'].map((k,i)=><label key={k}>{i?'Quantity decimals':'Font size'}<select value={s[k]} onChange={e=>style({[k]:+e.target.value})}>{Array.from({length:i?7:8},(_,j)=><option key={j}>{i?j:j+7}</option>)}</select></label>)}
 {field(b,change,'notes','Priced report notes')}
 <label>Logo<input type="file" accept="image/jpeg,image/png" onChange={e=>{const file=e.target.files[0];if(file)task(async()=>{if(file.size>500000||!['image/jpeg','image/png'].includes(file.type))throw Error('Choose a PNG or JPEG below 500 KB');const bitmap=await createImageBitmap(file);bitmap.close();style({logo:await read(file)})})}}/></label>
 {s.logo&&<label><img src={s.logo} height="40"/><button onClick={()=>style({logo:''})}>Remove logo</button></label>}
 </div>
 <div className="qtBar">{['cover','sign'].map((k,i)=><label key={k}><input type="checkbox" checked={s[k]} onChange={()=>style({[k]:!s[k]})}/>{i?'Signatures':'Cover page'}</label>)}</div>
 <div className="qtBar">Columns {columns.map(c=><label key={c}><input type="checkbox" disabled={c==='Description'} checked={s.columns.includes(c)} onChange={e=>style({columns:e.target.checked?[...s.columns,c]:s.columns.filter(x=>x!==c)})}/>{c}</label>)}</div>
 <small>Report type determines which columns apply. Unpriced and takeoff reports omit prices and notes. Shared templates include the logo and report settings.</small>
 </>:<>
 <div className="qtBar">{['Chapter','Manual','Lump sum','Calculated','Percentage','Composite'].map(k=><button key={k} onClick={()=>add(k)}>+ {k}</button>)}
 {d.admin&&<button onClick={()=>model?pick(null):choose()}>Revit schedules</button>}
 {rows.some(r=>r.source)&&<button onClick={refresh}>Check source quantities</button>}</div>
 {model&&<div className="qtBar"><select aria-label="Source model" value={model.model} onChange={e=>choose(e.target.value)}>{model.models.filter(x=>x.version).map(x=><option key={x.id} value={x.id}>{x.name} · v{x.version}</option>)}</select>
 <select aria-label="Schedule" value={idx} onChange={e=>index(+e.target.value)}>{model.book.sets.map((x,i)=><option key={i} value={i}>{x.name} · {x.currency}</option>)}</select>
 {source.errors>0?'Fix schedule errors first':source.s?.currency!==b.currency?'Select a matching currency':source.lines.map(f=><button key={f.ref} onClick={()=>add('Model',{qty:f.qty,rate:f.rate,name:f.name,unit:f.unit,code:f.code||'',source:{model:model.model,file:model.models.find(x=>x.id===model.model).name,version:model.revision,schedule:source.s.name,ref:f.ref,field:f.name}})}>+ {f.name} · {format(f.qty,'Quantity',s)} {f.unit}</button>)}</div>}
 <small>Drag rows to reorder. Formulas can reference earlier quantities (Q1), amounts (Cost_Q1) and Subtotal. Percentage uses the basis × quantity / 100.</small>
 <div className="qtGrid"><table><thead><tr>{['No.','Item','Code','Description','Unit','Quantity','Rate','Amount',''].map(c=><th key={c}>{c}</th>)}</tr></thead>
 <tbody>{rows.map((r,i)=>{
 const a=b.rows[i],update=v=>modify(i,v),chapter=r.kind==='Chapter'
 const cell=(k,type='text')=><Input obj={a} k={k} set={update} label={r.ref+' '+k} type={type}/>
 return <React.Fragment key={r.ref}><tr className={chapter?'estGroup':''} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(drag.current,i);drag.current=null}}>
 <td draggable={!locked} onDragStart={e=>{drag.current=i;e.dataTransfer.setData('text/plain',r.ref)}} onDragEnd={()=>drag.current=null} style={{cursor:'grab'}}>⠿ {r.no}</td>
 <td>{r.ref} · {r.kind}</td><td>{cell('code')}</td><td>{cell('name')}</td>
 {chapter?<td colSpan={3}><select aria-label="Chapter level" value={r.level} onChange={e=>update({level:+e.target.value})}>{[1,2,3].map(n=><option key={n} value={n}>Level {n}</option>)}</select></td>:<>
 <td>{['Model','Lump sum','Percentage'].includes(r.kind)?r.unit:cell('unit')}</td>
 <td>{['Model','Calculated','Lump sum'].includes(r.kind)?format(r.qty,'Quantity',s):cell('qty','number')}</td>
 <td>{['Composite','Percentage'].includes(r.kind)?format(r.rate,'Rate',s):cell('rate','number')}</td></>}
 <td><b>{format(r.amount,'Amount',s)}</b></td><td><button aria-label={'Remove '+r.ref} onClick={()=>change({rows:b.rows.filter(x=>x.ref!==r.ref)})}>×</button></td></tr>
 {['Calculated','Percentage'].includes(r.kind)&&<tr><td colSpan={9}><label>{r.kind==='Percentage'?'Cost basis':'Quantity formula'} {cell('expr')}</label></td></tr>}
 {r.source&&<tr><td colSpan={9}><small>{r.source.file} / {r.source.schedule} / {r.source.ref} · v{r.source.version}</small></td></tr>}
 {r.kind==='Composite'&&<tr><td colSpan={9}>{r.parts.map((p,j)=><div className="qtBar" key={j}>{['name','unit','qty','rate'].map((k,h)=>field(p,v=>update({parts:r.parts.map((x,n)=>n===j?{...x,...v}:x)}),k,['Resource','Unit','Usage','Price'][h],null,h>1?'number':'text'))}<button onClick={()=>update({parts:r.parts.filter((x,n)=>n!==j)})}>Remove</button></div>)}<button onClick={()=>update({parts:[...r.parts,{name:'',unit:'h',qty:1,rate:0}]})}>+ Resource per unit</button></td></tr>}
 </React.Fragment>})}</tbody></table>{!rows.length&&<p>Start with a manual item or import a published quantity. No model required.</p>}</div></>}
 </fieldset>
 {d.manage&&<div className="qtBar"><input placeholder="Document code" value={code} onChange={e=>doc(e.target.value)}/><button disabled={!canPrint||locked||dirty||!revision||!code.trim()} onClick={()=>output('Publish')}>Publish to Documentation</button><small>{s.report} · {version} · Save changes before publishing for review.</small></div>}
 </div>
}
