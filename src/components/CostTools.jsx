import {useState,useEffect} from 'react'
import {compare,prices} from './controlsEngine'
export function ImportPrices({apply,disabled}){
 const [msg,set]=useState('')
 return <label>Import Excel <input type="file" disabled={disabled} accept=".xlsx" onChange={async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  try{
   if(file.size>8000000)throw Error('Maximum 8 MB')
   const {default:read}=await import('read-excel-file')
   const rows=prices(await read(file))
   if(confirm('Merge '+rows.length+' prices by code? Matching codes will be updated. Review before saving.')){apply(rows);set('Imported '+rows.length)}
  }catch(err){set(err.message)}
 }}/><small>{msg||'Code • Description • Edition • Unit • Currency • Price'}</small></label>
}
export function CostTools({d,b,request,change,locked}){
 const [original,baseline]=useState(null),[rows,list]=useState([]),[base,select]=useState(''),[msg,note]=useState('')
 useEffect(()=>{
  if(!original){list([]);return}
  try{list(compare(original,b));note('')}catch(e){list([]);note(e.message)}
 },[original,b])
 const fmt=n=>n.toFixed(2)
 const sum=k=>fmt(rows.reduce((total,r)=>total+r[k],0))
 const [catalog,set]=useState([]),[query,find]=useState('')
 return <details><summary>Revision analysis & price library</summary>
 <div className="qtBar"><select value={base} onChange={e=>{select(e.target.value);baseline(null)}}><option value="">Baseline</option>{d.versions?.map(v=><option key={v.revision} value={v.revision}>R{v.revision}</option>)}</select>
 <button disabled={!base} onClick={async()=>{try{const x=await request('estimates?id='+d.id+'&version='+base);baseline(x.estimate);note('')}catch(e){list([]);note(e.message)}}}>Compare with current</button>
 <button disabled={locked} onClick={async()=>{try{const x=await request('quantities');set((await Promise.all(x.models.filter(m=>m.version).map(async m=>(await request('quantities?model='+m.id)).prices.map(p=>({...p,model:m.name}))))).flat());note('')}catch(e){note(e.message)}}}>Load model price lists</button>
 <ImportPrices disabled={locked} apply={set}/></div>
 {msg&&<p role="alert">{msg}</p>}
 {rows.length>0&&<><p>{b.currency} · Baseline {sum('previous')} → Current {sum('current')} · Quantity impact {sum('qty')} · Rate & rounding {sum('rate')} · Net {sum('delta')} · Compared by reference</p>
 <div className="qtGrid"><table><thead><tr>{['Ref','Status','Item','Unit','Before','After','Quantity Δ','Rate Δ','Net Δ'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{rows.filter(r=>r.state!=='Same').map((r,i)=><tr key={i}>{[r.ref,r.state,r.name,r.unit,...[r.previous,r.current,r.qty,r.rate,r.delta].map(fmt)].map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div></>}
 {catalog.length>0&&<><input placeholder="Filter price library" value={query} onChange={e=>find(e.target.value)}/><div style={{maxHeight:180,overflow:'auto'}}>{catalog.filter(p=>(p.code+' '+p.name).toLowerCase().includes(query.toLowerCase())).map((p,i)=><div key={i}>{p.model} {p.edition} · {p.code} {p.name} · {p.rate} {p.currency}/{p.unit} <button disabled={locked||b.currency!==p.currency} onClick={()=>change(p)}>Add item</button></div>)}</div></>}
 </details>
}
