import {useState} from 'react'
export default function Transmittals({data,send,busy}){
 const [ids,pick]=useState([]),[number,code]=useState(''),[reason,note]=useState(''),[recipient,to]=useState(''),[confirm,review]=useState(false)
 const rows=data.items.filter(r=>r.issuer&&r.downloadable&&r.status==='Issued'&&r.issues?.length)
 const chosen=rows.filter(r=>ids.includes(r.id))
 const people=chosen.map(r=>data.folders.find(f=>f.id===r.folder)?.recipients||[]).reduce((a,b)=>a.filter(x=>b.includes(x)),chosen.length?data.folders.find(f=>f.id===chosen[0].folder)?.recipients||[]:[])
 const valid=chosen.length&&chosen.length===ids.length&&chosen.length<=100&&people.includes(recipient)&&/^[A-Z0-9][A-Z0-9_.-]{0,47}$/.test(number)&&reason.trim()
 const sendNow=async()=>{
  const parts=chosen.map(r=>{const {label,version,run}=r.issues.at(-1);return {id:r.id,revision:r.revision,label,version,run}})
  if(await send({op:'transmit',number,recipient,purpose:reason,parts})){pick([]);code('');note('');to('');review(false)}
 }
 return <>
 <p>Deliver issued revisions to a project member inside BIM Link. No email is sent.</p>
 {rows.length>0&&<fieldset disabled={busy||confirm}>
 <label>Transmittal number<input maxLength={48} value={number} onChange={e=>code(e.target.value.toUpperCase())}/></label>
 <label>Purpose<input maxLength={240} value={reason} onChange={e=>note(e.target.value)}/></label>
 {rows.map(r=>{const i=r.issues.at(-1);return <label key={r.id}><input style={{width:18}} type="checkbox" checked={ids.includes(r.id)} onChange={e=>{pick(e.target.checked?[...ids,r.id]:ids.filter(x=>x!==r.id));to('')}}/> {i.code} · {i.label} · v{i.version} · {i.title}</label>})}
 <label>Recipient<select value={recipient} onChange={e=>to(e.target.value)}><option value="">Select sheets and recipient</option>{people.map(x=><option key={x}>{x}</option>)}</select></label>
 </fieldset>}
 {rows.length>0&&(confirm?<><p>Record {number} for {recipient} with {chosen.length} issued sheets? This record is permanent.</p>
 <button disabled={busy} onClick={()=>review(false)}>Back</button><button className="dr-blue" disabled={!valid||busy} onClick={sendNow}>Deliver in BIM Link</button></>:<button className="dr-blue" disabled={!valid||busy} onClick={()=>review(true)}>Review transmittal</button>)}
 <h3>Delivery register</h3>
 {!data.transmittals?.length&&<p>No deliveries yet.</p>}
 {data.transmittals?.map(t=><article className="dr-pub" key={t.id}>
 <strong>{t.number} · {t.note}</strong><p>{t.email} → {t.recipient} · {new Date(t.at).toLocaleString()}</p>
 {t.parts.map(p=><section key={p.id}><b>{p.code} · {p.label} · v{p.version}</b>
 {p.entries.map(f=><details key={f.name}><summary>{f.name}</summary><small>SHA-256 {f.sum}</small><button disabled={busy} onClick={()=>send({op:'getOutput',id:p.id,version:p.version,sum:f.sum,name:f.name})}>Download issued file</button></details>)}</section>)}
 {t.receipt?<p>Received by {t.receipt.email} · {new Date(t.receipt.at).toLocaleString()}</p>:t.recipient===data.email?<button disabled={busy} onClick={()=>send({op:'acknowledge',delivery:t.id})}>Acknowledge receipt</button>:<p>Awaiting receipt</p>}
 </article>)}</>
}
