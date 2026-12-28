import React,{useEffect,useState,useMemo,useRef} from 'react'
import {API} from '../api'
import {evaluate,field,fresh} from './quantityEngine'
import './Quantities.css'

const num=x=>x==null?'—':x.toLocaleString('en-GB',{maximumFractionDigits:5})
const names=['Schedules','Formulas & Rules','Price Lists','Cost Estimate','Version Comparison']
function run(d,index){
 const s=d?.book?.sets[index]
 if(!s)return {rows:[],lines:[],total:0,errors:0}
 const rows=[],lines=s.fields.map((f,i)=>{
  const price=f.code&&d.prices.find(p=>p.code===f.code&&p.unit===f.unit&&p.currency===s.currency)
  return {...f,i,qty:0,rate:price?+price.rate:+f.rate,missing:!!f.code&&!price}
 }).filter(f=>f.kind==='Component')
 for(const row of d.snapshot.rows){
  if(!s.ids.includes(row.cid))continue
  try{
   const a=evaluate(row,s,d.snapshot.typeVars)
   if(!a)continue
   for(const f of lines)f.qty+=a.values[f.i]
   rows.push(a)
  }catch(e){rows.push({row,issues:[e.message],error:true,values:[]})}
 }
 return {s,rows,lines,errors:rows.filter(r=>r.error).length+lines.filter(l=>l.missing).length,total:lines.reduce((t,f)=>t+f.qty*f.rate,0)}
}
function Grid({cols,rows}){
 return <div className="qtGrid"><table><thead><tr>{cols.map((v,i)=><th key={i}>{v}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table>{!rows.length&&<p>No matching rows.</p>}</div>
}
import {ImportPrices} from './CostTools'
import Estimates from './Estimates'
export default function Quantities(props){
 const [mode,set]=useState(0)
 return <div style={{display:'flex',flexDirection:'column',minHeight:0,minWidth:0,flex:1}}>
 <div className="qtSwitch">{['Project estimates','Model schedules'].map((x,i)=><button key={i} aria-pressed={mode===i} onClick={()=>set(i)}>{x}</button>)}</div>
 <div style={{display:mode?'none':'flex',flex:1,minHeight:0}}><Estimates key={props.projectId} {...props} run={run}/></div>
 <div style={{display:mode?'flex':'none',flex:1,minHeight:0}}><ModelQuantities {...props}/></div>
 </div>
}
function ModelQuantities({projectId,token,go3d}){
 const [data,set]=useState(null),[idx,choose]=useState(0),[tab,page]=useState(0),[dirty,mark]=useState(''),[error,fail]=useState(''),[busy,wait]=useState(false),[prev,compare]=useState(null),[query,search]=useState(''),[extra,combine]=useState([]),[issues,only]=useState(false)
 const sequence=useRef(0)
 const path=API+'/projects/'+projectId+'/team-access/quantities'
 async function fetchData(model,version,cmd){
  const url=path+'?model='+(model||'')+(version?'&version='+version:'')
  const r=await fetch(model?url:path,{method:cmd?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',body:cmd?JSON.stringify(cmd):undefined})
  if(!r.ok)throw Error(r.status===409?'A newer version exists. Reload before saving.':'Cannot access this version. Check model access and connection.')
  return r.json()
 }
 async function load(model,cmd){
  const id=++sequence.current;wait(true);fail('')
  try{
   let x=await fetchData(model,0,cmd)
   if(!model&&!x.book&&x.models.some(m=>m.version))x=await fetchData(x.models.find(m=>m.version).id)
   if(id!==sequence.current)return
   set(x);compare(null);combine([]);mark('');search('');only(false)
   if(!cmd){choose(0);page(0)}
  }catch(e){if(id===sequence.current)fail(e.message)}
  finally{if(id===sequence.current)wait(false)}
 }
 useEffect(()=>{load();return()=>{sequence.current++}},[projectId,token])
 useEffect(()=>{
  if(!data?.model||dirty||busy)return
  let stop=false
  const timer=setInterval(async()=>{
   if(document.hidden)return
   try{const x=await fetchData(data.model);if(!stop&&x.revision>data.revision){set(x);compare(null);combine([]);if(!x.book.sets[idx])choose(0)}}catch{if(!stop)fail('Live refresh unavailable. Check connection and model access.')}
  },30000)
  return()=>{stop=true;clearInterval(timer)}
 },[data,dirty,busy,idx])
 const rights=data?.models.find(m=>m.id===data.model)
 const {s,rows,lines,total,errors}=useMemo(()=>run(data,idx),[data,idx])
 const other=useMemo(()=>run(prev,prev?.book.sets.findIndex(q=>q.name===s?.name)),[prev,s])
 const combined=extra.map(x=>({x,...run(x,x.book.sets.findIndex(q=>q.name===s?.name))}))
 function update(op,fn){const d={...data,book:structuredClone(data.book),prices:structuredClone(data.prices)};fn(d.book.sets[idx],d);set(d);mark(op);fail('');combine([])}
 function save(){
  if(data.prices.some(p=>!p.code.trim()||String(p.rate).trim()===''||!Number.isFinite(+p.rate)||+p.rate<0))return fail('Enter a price code and a non-negative unit price.')
  if(data.book.sets.some((x,i)=>!x.fields.length||!x.ids.length||!x.name.trim()||run(data,i).errors))return fail('Resolve calculation, source or price errors in every schedule first.')
  load(data.model,{op:dirty,revision:data.revision,model:data.model,...(dirty==='prices'?{prices:data.prices.map(p=>({...p,rate:Number(p.rate)}))}:{book:data.book})})
 }
 const canEdit=rights?.publish&&!busy&&dirty!=='prices'
 function edit(obj,key,change,options,disabled=false){
  const props={value:obj[key]??'',disabled,onChange:e=>change(e.target.value),'aria-label':key}
  return options?<select {...props}>{options.map(x=><option value={x} key={x}>{x||'Manual'}</option>)}</select>:<input className={['expr','left','right'].includes(key)?'qtExpr':''} {...props}/>
 }
 const inp=(o,k,opts)=>edit(o,k,v=>update('rules',a=>{const group=s.fields.includes(o)?'fields':'rules';if(o===s)a[k]=v;else a[group][s[group].indexOf(o)][k]=v}),opts,!canEdit)
 const available=useMemo(()=>Array.from(new Set((data?.snapshot?.rows||[]).filter(r=>s?.ids.includes(r.cid)).flatMap(r=>[...Object.keys(r.vals),...Object.keys(data.snapshot.typeVars[r.tid]||{})]))).sort(),[data?.snapshot,s?.ids])
 const shown=rows.filter(a=>(!issues||a.issues.length)&&[a.row.id,a.row.category,a.row.type,a.row.level,a.row.name].join(' ').toLowerCase().includes(query.toLowerCase()))
 async function history(v){
  if(!v)return compare(null)
  wait(true);fail('');try{compare(await fetchData(data.model,v))}catch(e){fail(e.message)}finally{wait(false)}
 }
 async function toggle(m,checked){
  if(!checked)return combine(extra.filter(x=>x.model!==m.id))
  wait(true);fail('')
  try{const x=await fetchData(m.id);if(!x.book.sets.some(a=>a.name===s.name&&a.currency===s.currency))throw Error('Use the same schedule name and currency in both models.');combine([...extra,x])}catch(e){fail(e.message)}finally{wait(false)}
 }
 return <div className="qt">
  <div className="qtBar"><strong>Quantities &amp; Cost</strong>
  <select aria-label="Model" disabled={busy||!!dirty} value={data?.model||''} onChange={e=>load(+e.target.value)}>{data?.models.map(m=><option key={m.id} value={m.id}>{m.name} · #{m.id} · v{m.version}</option>)}</select>
  {s&&<select aria-label="Schedule" value={idx} onChange={e=>{choose(+e.target.value);combine([]);compare(null);search('')}}>{data.book.sets.map((a,i)=><option key={i} value={i}>{a.name}</option>)}</select>}
  <button disabled={busy} onClick={()=>{if(!dirty||confirm('Discard unsaved edits?'))load(data?.model)}}>{dirty?'Discard edits':'Refresh'}</button>
  {dirty&&<button className="qtSave" disabled={busy} onClick={save}>Save version</button>}</div>
  {error&&<p role="alert">{error}</p>}
  {busy&&<p>Updating…</p>}
  {!s&&!busy&&!error&&<p>Open Quantities in Revit, save your schedules and select Publish to Web.</p>}
  {s&&<>
  <small>Revit snapshot · {new Date(data.publishedAt).toLocaleString()} · Web v{data.revision} {dirty?' · Unsaved edits':''}</small>
  <div className="qtStats">{[['Elements',rows.length],['With issues',rows.filter(a=>a.issues.length).length],['Calculation / price errors',errors],['Estimate · '+s.currency,errors?'Incomplete':num(total)]].map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</div>
  <div className="qtBar">{names.map((n,i)=><button key={n} className={tab===i?'qtSave':''} onClick={()=>page(i)}>{n}</button>)}</div>
  {tab===0&&<>
  <div className="qtBar"><input placeholder="Element, type, level…" value={query} onChange={e=>search(e.target.value)}/><label><input type="checkbox" checked={issues} onChange={e=>only(e.target.checked)}/> Issues only</label><small>Select an element ID to locate it in a published 3D model.</small></div>
  <Grid cols={['Element','Category','Name','Checks',...lines.map(l=>l.name+' · '+l.unit)]} rows={shown.map(a=>[<button onClick={()=>{if(!go3d(data.model,a.row.id))fail('Publish the 3D model from Revit first.')}}>#{a.row.id}</button>,a.row.category,a.row.name,a.issues.length?<span className="qtIssue">{a.issues.join(' / ')}</span>:'Pass',...lines.map(l=>num(a.values[l.i]))])}/>
  </>}
  {tab===1&&<>
   <div className="qtBar"><label>Name {inp(s,'name')}</label><label>Include when {inp(s,'filter')}</label>
   <button disabled={!canEdit} onClick={()=>{update('rules',(_,d)=>{const a=fresh();a.ids=s.ids.slice();a.name='Schedule '+(d.book.sets.length+1);d.book.sets.push(a)});choose(data.book.sets.length)}}>+ Schedule</button>
   {data.snapshot.categories.map(c=><label key={c.id}><input type="checkbox" checked={s.ids.includes(c.id)} disabled={!canEdit} onChange={e=>update('rules',a=>a.ids=e.target.checked?[...a.ids,c.id]:a.ids.filter(id=>id!==c.id))}/>{c.name}</label>)}</div>
   <details><summary>Available numeric inputs · use [Instance.Length] or earlier references</summary>{available.map(k=><code key={k}>{k.includes('.')?'['+k+']':k} </code>)}</details>
   <h3>Calculated fields</h3>
   <Grid cols={['Kind','Ref','Name','Expression','Unit','Rate','Price code','']} rows={s.fields.map((f,i)=>[inp(f,'kind',['Variable','Component']),inp(f,'ref'),inp(f,'name'),inp(f,'expr'),inp(f,'unit'),inp(f,'rate'),inp(f,'code',['',...data.prices.filter(p=>p.unit===f.unit&&p.currency===s.currency).map(p=>p.code)]),<button disabled={!canEdit} onClick={()=>update('rules',a=>a.fields.splice(i,1))}>Remove</button>])}/>
   <button disabled={!canEdit} onClick={()=>update('rules',a=>{let n=1;while(a.fields.some(f=>f.ref==='Q'+n))n++;a.fields.push(field('Q'+n,'Count','1'))})}>+ Field</button>
   <h3>Validation rules</h3>
   <Grid cols={['Name','Expression','Operator','Reference','Tolerance','Severity','']} rows={s.rules.map((r,i)=>[inp(r,'name'),inp(r,'left'),inp(r,'op',['=','!=','<','<=','>','>=']),inp(r,'right'),inp(r,'tol'),inp(r,'severity',['Info','Warning','Error']),<button disabled={!canEdit} onClick={()=>update('rules',a=>a.rules.splice(i,1))}>Remove</button>])}/>
   <button disabled={!canEdit} onClick={()=>update('rules',a=>a.rules.push({name:'Check',left:'Count',op:'>=',right:'1',tol:'0',severity:'Warning'}))}>+ Rule</button>
   <p>Save a version, then choose Check Web and Apply Web in Revit. New categories must first be published from Revit.</p>
  </>}
  {tab===2&&<>
   <ImportPrices disabled={!rights.manage||dirty==='rules'||busy} apply={rows=>update('prices',(_,d)=>{d.prices=[...new Map([...d.prices,...rows].map(x=>[x.code,x])).values()]})}/>
   <p>Model price list · assign a code in Formulas & Rules. Unit and currency must match. Manage access required to edit catalogue prices.</p>
   <Grid cols={['Code','Description','Edition','Unit','Currency','Price']} rows={data.prices.map((p,i)=>['code','name','edition','unit','currency','rate'].map(k=>edit(p,k,v=>update('prices',(_,d)=>d.prices[i][k]=v),null,!rights.manage||dirty==='rules'||busy)))}/>
   <button disabled={!rights.manage||dirty==='rules'||busy} onClick={()=>update('prices',(_,d)=>d.prices.push({code:'',name:'',edition:'',unit:'pcs',currency:s.currency,rate:0}))}>+ Price</button>
  </>}
  {tab===3&&<>
   <div className="qtBar">Include same schedule from {data.models.filter(m=>m.version&&m.id!==data.model).map(m=><label key={m.id}><input type="checkbox" disabled={busy||!!dirty} checked={extra.some(x=>x.model===m.id)} onChange={e=>toggle(m,e.target.checked)}/>{m.name} #{m.id}</label>)}</div>
   <Grid cols={['Model','Code','Component','Quantity','Unit','Rate','Amount · '+s.currency]} rows={[{x:data,lines},...combined].flatMap(a=>a.lines.map(l=>[a.x.snapshot.title+' #'+a.x.model,l.code||'—',l.name,num(l.qty),l.unit,l.missing?'Missing':num(l.rate),l.missing?'—':num(l.qty*l.rate)]))}/>
   <h3>Combined · {errors||combined.some(a=>a.errors)?'Incomplete':num(total+combined.reduce((v,a)=>v+a.total,0))+' '+s.currency}</h3>
  </>}
  {tab===4&&<>
   <div className="qtBar">Compare with<select value={prev?.revision||''} disabled={busy} onChange={e=>history(+e.target.value)}><option value="">Select a version</option>{data.history.slice(1).map(v=><option key={v.revision} value={v.revision}>v{v.revision} · {v.event.op} · {new Date(v.event.at).toLocaleString()}</option>)}</select></div>
   {prev&&(!other.s?<p>This schedule name was not present in that version.</p>:<Grid cols={['Reference','Component','Previous','Current','Change','Unit','Cost change']} rows={Array.from(new Set([...other.lines,...lines].map(l=>l.ref+' / '+l.unit))).map(key=>{
    const get=ls=>ls.find(l=>l.ref+' / '+l.unit===key),a=get(other.lines),b=get(lines),l=b||a
    return [l.ref,l.name,num(a?.qty),num(b?.qty),num((b?.qty||0)-(a?.qty||0)),l.unit,other.s.currency===s.currency&&!errors&&!other.errors?num((b?b.qty*b.rate:0)-(a?a.qty*a.rate:0)):'—']
   })}/>)}
  </>}
  </>}
 </div>
}
