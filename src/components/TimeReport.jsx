import {createPortal} from 'react-dom'
import './TimePrint.css'
import {useEffect,useState} from 'react'
import {API} from '../api'
const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const fmt=s=>[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(x=>String(x).padStart(2,'0')).join(':')
const sum=rows=>rows.reduce((a,b)=>a+b.seconds,0)
const box={padding:14,border:'1px solid #dae3ef',background:'white',borderRadius:10}
const flex={display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}
export default function TimeReport({projectId,token,projectName}){
 const [from,start]=useState(iso(new Date(Date.now()-6*86400000))),[to,end]=useState(iso(new Date()))
 const [data,set]=useState(null),[error,fail]=useState(''),[f,filter]=useState({}),[by,group]=useState('email'),[refresh,reload]=useState(0)
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
 useEffect(()=>{
  const c=new AbortController()
  set(null);fail('')
  const a=new Date(from+'T00:00:00'),b=new Date(to+'T00:00:00');b.setDate(b.getDate()+1)
  if(!(a<b&&b-a<=367*86400000)){fail('Choose a valid range up to one year.');return}
  async function load(){
   try{
    const r=await fetch(API+'/projects/'+projectId+'/team-access/time?'+new URLSearchParams({from:a/1000,to:b/1000,zone}),{headers:{Authorization:'Bearer '+token},signal:c.signal,cache:'no-store'})
    if(!r.ok)throw Error()
    const result=await r.json()
    if(!c.signal.aborted){set(result);fail('')}
   }catch{if(!c.signal.aborted){set(null);fail('Report unavailable. Check access and refresh.')}}
  }
  load();const timer=setInterval(load,60000);return ()=>{clearInterval(timer);c.abort()}
 },[projectId,token,from,to,refresh,zone])
 const all=data?.rows||[],teams=data?.teams||[]
 const labels={email:'Member',name:'Model',activity:'Activity',day:'Day'}
 const model=r=>r.model?r.name+' · #'+r.model:r.name
 const value=(r,k)=>k==='name'?model(r):r[k]
 const rows=all.filter(r=>Object.keys(f).every(k=>!f[k]||(k==='team'?teams.some(t=>t.name===f[k]&&t.people.includes(r.email)):value(r,k)===f[k])))
 const total=sum(rows)
 const stats=Array.from(new Set(rows.map(r=>value(r,by)))).map(label=>({label,s:sum(rows.filter(r=>value(r,by)===label))})).sort((a,b)=>by==='day'?b.label.localeCompare(a.label):b.s-a.s)
 function download(){
  const quote=x=>'"'+String(x).replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"'
  const text=[['Date','Member','Model','Activity','Seconds','Time'],...rows.map(r=>[r.day,r.email,model(r),r.activity,r.seconds,fmt(r.seconds)])].map(a=>a.map(quote).join(',')).join('\r\n')
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/csv'}));link.download='Time-'+projectId+'-'+from+'-'+to+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
 }
 return <section style={{...box,display:'grid',gap:18,color:'#203557'}}>
 <div style={flex}><strong>Time report · {data?.scope||'…'}</strong><span>{zone}</span>
 <label>From <input type="date" value={from} onChange={e=>start(e.target.value)}/></label><label>To <input type="date" value={to} onChange={e=>end(e.target.value)}/></label>
 <button onClick={()=>reload(refresh+1)}>Refresh</button><button disabled={!rows.length} onClick={download}>Export CSV</button><button disabled={!data||!rows.length} onClick={()=>window.print()}>Print / PDF</button></div>
 {error?<p role="alert">{error}</p>:!data?<p>Loading time entries…</p>:<>
 <div style={flex}>{['team','email','name','activity'].map(k=><select key={k} aria-label={labels[k]||'Team'} style={{...box,padding:8,maxWidth:300}} value={f[k]||''} onChange={e=>filter({...f,[k]:e.target.value})}><option value="">All · {labels[k]||'Team'}</option>{[...new Set(k==='team'?teams.map(t=>t.name):all.map(r=>value(r,k)))].sort().map(a=><option key={a}>{a}</option>)}</select>)}<button onClick={()=>filter({})}>Reset</button></div>
 <div style={flex}>{['Total','Revit','Consultation','External','Processing'].map(k=><div key={k} style={{...box,flex:1}}>{k}<div style={{fontSize:23,fontWeight:650,marginTop:6}}>{fmt(k==='Total'?total:sum(rows.filter(r=>r.activity===k)))}</div></div>)}</div>
 <div style={flex}>Group by {Object.entries(labels).map(([k,v])=><button key={k} style={{...box,padding:8,background:k===by?'#2058b5':'white',color:k===by?'white':'#203557'}} onClick={()=>group(k)}>{v}</button>)}</div>
 {!rows.length?<p>No synced time for this selection.</p>:stats.map(({label,s})=><div key={label}><div style={{...flex,justifyContent:'space-between'}}><span>{label}</span><b>{fmt(s)}</b></div><div style={{marginTop:6,height:6,borderRadius:4,background:'#e6edf7'}}><div style={{height:6,borderRadius:4,background:'#2871cf',width:100*s/total+'%'}}/></div></div>)}
 {createPortal(<article className="timePrint">
  <header><strong>BIM LINK &nbsp; / &nbsp; TIME REPORT</strong><span>{data.scope} · {zone}</span></header>
  <h1>{projectName||'Project #'+projectId}</h1>
  <p>{from} — {to} · Inclusive dates</p>
  {Object.values(f).some(Boolean)&&<p className="tpFilters">{Object.entries(f).filter(([,v])=>v).map(([k,v])=>(labels[k]||'Team')+': '+v).join(' · ')}</p>}
  <div className="tpSummary">{['Total','Revit','Consultation','External','Processing'].map(k=><div key={k}>{k}<strong>{fmt(k==='Total'?total:sum(rows.filter(r=>r.activity===k)))}</strong></div>)}</div>
  <table><thead><tr><th>{labels[by]}</th><th>Time (h:m:s)</th><th>Share</th></tr></thead>
  <tbody>{stats.map(({label,s})=><tr key={label}><td>{label}</td><td>{fmt(s)}</td><td>{(total?100*s/total:0).toFixed(1)}%</td></tr>)}
  <tr className="tpTotal"><td>Total</td><td>{fmt(total)}</td><td>{total?'100%':'—'}</td></tr></tbody></table>
  <footer>Synced working time only. Idle and paused time excluded. Team membership reflects current permissions.</footer>
 </article>,document.body)}
 <small>Synced working time · hours:minutes:seconds. Idle and paused time excluded. Team membership reflects current permissions.</small></>}
 </section>
}
