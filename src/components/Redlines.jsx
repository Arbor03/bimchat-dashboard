import {useEffect,useRef,useState} from 'react'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import './Redlines.css'

import {comparePixels} from './comparePixels'
async function renderSheet(url,token,id,pub,signal,el){
 const file=pub.entries.find(x=>x.ext==='pdf')
 const res=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({op:'sheetPdf',id,version:pub.version,sum:file.sum,name:file.name}),signal})
 if(!res.ok)throw Error()
 const bytes=atob((await res.json()).pdf)
 const pdf=await import('pdfjs-dist')
 signal.throwIfAborted()
 pdf.GlobalWorkerOptions.workerSrc=worker
 const task=pdf.getDocument({data:Uint8Array.from(bytes,c=>c.charCodeAt(0)),isEvalSupported:false})
 let render
 const cancel=()=>render?.cancel()
 signal.addEventListener('abort',cancel)
 try{
  const doc=await task.promise
  if(doc.numPages!==1)throw Error()
  const page=await doc.getPage(1)
  signal.throwIfAborted()
  const base=page.getViewport({scale:1})
  const viewport=page.getViewport({scale:2600/Math.max(base.width,base.height)})
  el.width=viewport.width;el.height=viewport.height
  render=page.render({canvasContext:el.getContext('2d'),viewport})
  await render.promise
  return base
 }finally{
  signal.removeEventListener('abort',cancel)
  await task.destroy()
 }
}

function Overlay({m,n,ratio}){
 const x=m.x*1000,y=m.y*ratio,w=m.w*1000,h=m.h*ratio
 const a=m.left?x+w:x,b=m.up?y+h:y,c=m.left?x:x+w,d=m.up?y:y+h
 const color=m.resolved?'#08785e':m.visibility==='Personal'?'#7042c6':m.blocking?'#c72e3b':'#0758aa'
 let path='M'+x+' '+y
 for(const [dx,dy] of [[w,0],[0,h],[-w,0],[0,-h]]){
  const k=Math.max(1,Math.round(Math.hypot(dx,dy)/20))
  for(let j=0;j<k;j++)path+=' q '+(dx*.5+dy*.65)/k+' '+(dy*.5-dx*.65)/k+' '+dx/k+' '+dy/k
 }
 const arrow=m.shape==='Arrow',cx=Math.max(12,Math.min(988,arrow?a:x)),cy=Math.max(12,Math.min(ratio-12,arrow?b:y))
 return <svg aria-label={(m.shape||'Box')+' '+n} className="rl-overlay" viewBox={'0 0 1000 '+ratio} preserveAspectRatio="none">
 <g stroke={color} strokeWidth="2.4" fill="none" strokeDasharray={m.id?'':'5 3'}>
 {m.shape==='Freehand'?<polyline points={m.points.map(([x,y])=>[x*1000,y*ratio].join(',')).join(' ')}/>:m.shape==='Text'?<text x={x+14} y={y+6} fontSize="16" stroke="none" fill={color}>{m.note||'Text'}</text>:arrow?<><line x1={a} y1={b} x2={c} y2={d}/><path transform={'translate('+c+' '+d+') rotate('+Math.atan2(d-b,c-a)*180/Math.PI+')'} d="M0 0 L-14 -6 L-11 0 L-14 6 Z" fill={color}/></>:m.shape==='Cloud'?<path d={path+' Z'}/>:<rect x={x} y={y} width={w} height={h} fill={color} fillOpacity=".08"/>}
 </g><circle cx={cx} cy={cy} r="11" fill={color}/><text x={cx} y={cy+4} fontSize="12" fontWeight="bold" textAnchor="middle" fill="white">{n}</text></svg>
}
function SheetTask({m,row,tasks,email,act,busy,edit}){
 const [mode,setMode]=useState('')
 const available=tasks.filter(t=>t.file_id===row.binding?.model)
 const linked=available.find(t=>t.id===m.task)
 const members=row.taskMembers||[]
 const box=useRef()
 useEffect(()=>{if(mode)box.current?.scrollIntoView({block:'nearest'})},[mode])
 if(m.visibility==='Personal')return null
 if(m.task)return <div className="rl-task" role="status"><b>Linked task</b>
  {linked?<><p>{linked.description}</p><strong>{linked.status==='InProgress'?'In progress':linked.status}</strong> · {linked.priority||'Normal'}
  <div>{linked.assignee||'Unassigned'} {linked.due_date?.slice(0,10)}</div></>:<p>Task unavailable or loading</p>}</div>
 if(!edit||!members.length||m.status==='Closed')return null
 if(!mode)return <div className="dr-line">
 {!m.resolved&&<button className="dr-blue" disabled={busy} onClick={()=>setMode('createTask')}>Create task</button>}
 <button disabled={busy} onClick={()=>setMode('task')}>Link existing task</button></div>
 const create=mode==='createTask'
 return <form className="rl-task" ref={box} onSubmit={async e=>{
   e.preventDefault()
   const fields=Object.fromEntries(new FormData(e.currentTarget))
   if(await act(mode,fields))setMode('')
 }}>
 <b>{create?'New task':'Existing task'} · {row.code} · v{m.version}</b>
 {create?<><label>Task description<input name="description" required maxLength={500} defaultValue={m.note}/></label>
 <label>Assign to<select name="assignee" required defaultValue={members.includes(m.assignee)?m.assignee:email}>{members.map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Task priority<select name="priority" defaultValue={m.priority||'Normal'}><option>Low</option><option>Normal</option><option>High</option></select></label>
 <label>Task due date<input name="due" type="date" defaultValue={m.due||''}/></label>
 <small>Visible to users with access to this model. Closing a task does not resolve the markup.</small></>:
 <label>Model task<select name="task" required defaultValue=""><option value="">{available.length?'Choose a task':'No tasks available'}</option>{available.map(t=><option key={t.id} value={t.id}>{t.description} · {t.status} · {t.assignee}</option>)}</select></label>}
 <div className="dr-line"><button type="submit" className="dr-blue" disabled={busy||!create&&!available.length}>{create?'Create and link':'Link task'}</button>
 <button type="button" disabled={busy} onClick={()=>setMode('')}>Cancel</button></div></form>
}
export default function Redlines({row,pub,busy,run,url,token,email,tasks,focus,compare,pick}){
 const [shape,tool]=useState('Box'),[ratio,size]=useState(707)
 const canvas=useRef(),anchor=useRef(),[box,draw]=useState(null),[note,type]=useState(''),[state,set]=useState('Loading PDF…'),[zoom,scale]=useState(1)
 const file=pub.entries.find(x=>x.ext==='pdf'),version=pub.version,sum=file.sum
 const marks=(row.marks||[]).filter(m=>m.version===version&&m.sum===sum)
 const [visibility,scope]=useState('Shared'),[blocking,block]=useState(false),[hidden,hide]=useState(false),[details,update]=useState({}),ink=useRef([])
 const edit=row.annotate&&version===row.publications.length
 const candidates=row.publications.filter(p=>p.version<version&&p.entries.some(e=>e.ext==='pdf'))
 const [from,choose]=useState(candidates.at(-1)?.version),[mode,display]=useState('Overlay')
 const previous=compare&&candidates.find(p=>p.version===from)
 const source=useRef(),base=useRef(),layer=useRef()
 const [ready,show]=useState(null),[message,report]=useState('')
 const oldFile=previous?.entries.find(e=>e.ext==='pdf')
 const key=JSON.stringify([row.id,version,sum,from,oldFile?.sum])
 useEffect(()=>{
  const controller=new AbortController()
  const page=document.createElement('canvas')
  renderSheet(url,token,row.id,pub,controller.signal,page).then(view=>{
   if(controller.signal.aborted)return
   const el=canvas.current
   el.width=page.width;el.height=page.height
   el.getContext('2d').drawImage(page,0,0)
   base.current=view;size(1000*el.height/el.width);set('')
  }).catch(()=>{if(!controller.signal.aborted)set('Cannot display this sheet. Check download access and the single-page PDF.')})
  return()=>controller.abort()
 },[url,token,row.id,version,sum,file.name])
 useEffect(()=>{
  if(state||!previous)return
  const controller=new AbortController()
  const el=document.createElement('canvas')
  renderSheet(url,token,row.id,previous,controller.signal,el).then(view=>{
   if(controller.signal.aborted)return
   const a=canvas.current,b=base.current
   if(Math.abs(view.width-b.width)>.5||Math.abs(view.height-b.height)>.5||a.width!==el.width||a.height!==el.height){
    report('Paper sizes differ. Only the newer sheet is shown.');return
   }
   source.current=el;show(key)
  }).catch(()=>{if(!controller.signal.aborted)report('Cannot compare these PDFs. Check access or select another version.')})
  return()=>controller.abort()
 },[state,url,token,key,oldFile?.name])
 const comparing=previous&&ready===key&&mode!=='Newer'
 const [identical,same]=useState(false)
 useEffect(()=>{
  if(!comparing)return
  const el=layer.current,a=canvas.current
  el.width=a.width;el.height=a.height
  const pixels=c=>c.getContext('2d').getImageData(0,0,a.width,a.height)
  const result=pixels(a),old=pixels(source.current)
  const counts=comparePixels(old.data,result.data,mode==='Changes only')
  same(!counts.added&&!counts.removed&&!counts.recolored)
  el.getContext('2d').putImageData(result,0,0)
 },[comparing,mode,key])

 const selected=useRef()
 useEffect(()=>{
  if(!state&&focus&&selected.current){
   selected.current.scrollIntoView({block:'nearest'})
   selected.current.querySelector('[data-zoom]')?.click()
  }
 },[state,focus])
 const pos=e=>{
  const a=e.currentTarget.getBoundingClientRect(),clip=v=>Math.max(0,Math.min(v,1))
  return [clip((e.clientX-a.x)/a.width),clip((e.clientY-a.y)/a.height)]
 }
 function drag(e){
  if(!anchor.current)return
  const [a,b]=anchor.current,[x,y]=pos(e)
  if(shape==='Freehand'){
   let points=ink.current
   if(points.length<256)points.push([x,y])
   const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),l=Math.min(...xs),t=Math.min(...ys)
   draw({shape,points:[...points],x:l,y:t,w:Math.max(...xs)-l,h:Math.max(...ys)-t});return
  }
  draw({shape,left:x<a,up:y<b,x:Math.min(a,x),y:Math.min(b,y),w:Math.abs(x-a),h:Math.abs(y-b)})
 }
 function finish(e){
  if(!anchor.current)return
  const [x,y]=pos(e),[a,b]=anchor.current
  if(shape==='Arrow'||shape==='Freehand'){if(Math.hypot(x-a,y-b)<.01)draw(null);else drag(e)}
  else if(Math.abs(x-a)<.005||Math.abs(y-b)<.005)draw({shape,x:Math.max(0,Math.min(.9,x-.05)),y:Math.max(0,Math.min(.92,y-.04)),w:.1,h:.08})
  else drag(e)
  anchor.current=null
 }
 return <div className="rl">
 <div><header><strong>Sheet v{version} · {marks.filter(m=>!m.resolved).length} open</strong>
 <button onClick={()=>hide(!hidden)}>{hidden?'Show comments':'Hide comments'}</button><button onClick={()=>scale(zoom===1?2:1)}>{zoom===1?'Zoom in':'Fit sheet'}</button></header>
 {compare&&<div className="rl-compare">
 <div className="dr-line">
 <label>From <select aria-label="Older version" value={from} onChange={e=>{show(null);report('');choose(+e.target.value)}}>
 {candidates.map(p=><option key={p.version} value={p.version}>v{p.version}</option>)}</select></label>
 <label>To <select aria-label="Newer version" value={version} onChange={e=>{if(!(note||box)||confirm('Discard this draft comment and switch versions?'))pick(+e.target.value)}}>
 {row.publications.filter(p=>p.entries.some(e=>e.ext==='pdf')).slice(1).map(p=><option key={p.version} value={p.version}>v{p.version}</option>)}</select></label>
 {['Overlay','Changes only','Newer'].map(v=><button key={v} aria-pressed={mode===v} onClick={()=>display(v)}>{v}</button>)}
 </div>
 <div role="status">{message||(!ready?'Loading comparison…':comparing?<><b>+ Added</b> <b>− Removed</b> <b>◆ Recolored</b> {identical?'No visible changes detected.':'Aligned by page edges.'}</>:'Original PDF')} · {edit?'Markups on':'Viewing'} v{version}</div>
 </div>}
 {state&&<p role="status">{state}</p>}
 <div className="rl-scroll"><div className="rl-page" style={{width:zoom*100+'%',visibility:state?'hidden':'visible',cursor:edit?'crosshair':'default',touchAction:edit?'none':'auto'}}
 onPointerDown={e=>{if(edit&&!busy&&!state&&e.button===0){e.currentTarget.setPointerCapture(e.pointerId);anchor.current=pos(e);ink.current=[anchor.current];draw(null)}}}
 onPointerMove={drag} onPointerUp={finish} onPointerCancel={()=>{anchor.current=null;draw(null)}}>
 <canvas aria-label={'Sheet '+row.code} ref={canvas}/>
 {comparing&&<canvas className="rl-layer" aria-label="Sheet differences" ref={layer}/>}
 {!hidden&&[...marks,...(box?[box]:[])].map((m,i)=><Overlay key={m.id||'draft'} m={m} n={i+1} ratio={ratio}/>)}
 </div></div></div>
 <div className="rl-notes"><strong>Graphic comments</strong>
 {edit&&<><div className="dr-line">{['Box','Arrow','Cloud','Text','Freehand'].map(s=><button key={s} aria-pressed={shape===s} className={shape===s?'dr-blue':''} onClick={()=>{hide(false);tool(s);draw(null)}}>{s}</button>)}</div>
 <p>{shape==='Arrow'?'Drag from the note to the point of interest.':'Click or drag on the sheet to mark an area.'}</p>
 <div className="dr-line"><select aria-label="Visibility" value={visibility} onChange={e=>{scope(e.target.value);block(false)}}><option>Shared</option><option>Personal</option></select>
 {row.controller&&visibility==='Shared'?<select aria-label="Review impact" value={String(blocking)} onChange={e=>block(e.target.value==='true')}><option value="false">Non-blocking</option><option value="true">Blocking</option></select>:<small>Non-blocking</small>}</div>
 <details><summary>Assignment &amp; priority</summary>{['assignee','due','category','priority'].filter(k=>visibility==='Shared'||k!=='assignee').map(k=><label key={k}>{k}{k==='priority'?<select onChange={e=>update({...details,priority:e.target.value})}><option>Normal</option><option>Low</option><option>High</option></select>:<input type={k==='due'?'date':'text'} placeholder={k==='assignee'?'Member email':''} value={details[k]||''} onChange={e=>update({...details,[k]:e.target.value})}/>}</label>)}</details>
 <label>Comment<input value={note} maxLength={500} onChange={e=>type(e.target.value)} placeholder="Describe the marked area"/></label>
 <button className="dr-blue" disabled={busy||!box||!note.trim()} onClick={async()=>{if(await run('mark',{version,sum,...box,note,...details,assignee:visibility==="Shared"?details.assignee:"",visibility,blocking})){draw(null);type('');block(false)}}}>Add comment</button></>}
 {pub.clouds?.map(c=><p key={c.uid}>Revit revision cloud · {c.label}</p>)}
 {!marks.length&&<p>No comments yet.</p>}
 {marks.map((m,i)=>{
 const personal=m.visibility==='Personal',act=(op,args)=>run(op,{version,sum,mark:m.id,...args})
 return <article key={m.id} ref={focus===m.id?selected:null} className={focus===m.id?"rl-selected":""}>
 <b>#{i+1} · {m.shape||'Box'} · {m.status||(m.resolved?'Resolved':'Open')}</b>
 <div className={m.blocking&&!m.resolved?'impact':''}>{m.visibility||'Shared'} · {m.blocking?'Blocking':'Non-blocking'}</div>
 {m.carriedFrom&&<small>Carried from v{m.carriedFrom} · Original v{m.originVersion}</small>}
 {m.verify&&<p className="impact">Position needs verification</p>}
 <p>{m.note}</p><small>{m.email} · {new Date(m.at).toLocaleString()}</small>
 <p>{[m.assignee,m.priority,m.due,m.category].filter(Boolean).join(' · ')}</p>
 {m.events?.map((a,j)=><p key={j}><small>{a.email} · {a.action} · {new Date(a.at).toLocaleString()}</small> {a.note}</p>)}
 {!m.events&&m.resolved&&<p>{m.resolved.note}</p>}
 <button data-zoom="true" onClick={()=>{hide(false);scale(2);requestAnimationFrame(()=>{const el=canvas.current.parentNode;el.parentNode.scrollTo(el.offsetWidth*(m.x+m.w/2)-el.parentNode.clientWidth/2,el.offsetHeight*(m.y+m.h/2)-el.parentNode.clientHeight/2)})}}>Go to markup</button>
 <SheetTask {...{row,m,tasks,email,act,busy,edit}}/>
 {edit&&m.status!=='Closed'&&<fieldset disabled={busy}>
 {personal&&<button onClick={()=>{if(confirm('Share this comment and its replies with the team?'))act('share')}}>Share</button>}
 {m.verify&&<button onClick={()=>act('verify')}>Confirm position</button>}
 {row.controller&&!personal&&!m.resolved&&<button onClick={()=>act('flag',{blocking:!m.blocking})}>{m.blocking?'Make non-blocking':'Make blocking'}</button>}
 {!m.resolved&&m.status!=='In Progress'&&<button onClick={()=>act('progress')}>Start work</button>}
 {m.resolved&&<button onClick={()=>act('close')}>Close comment</button>}

 <form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await act(e.nativeEvent.submitter.value,{note:f.elements.response.value}))f.reset()}}>
 <input name="response" aria-label="Reply or resolution" placeholder="Reply or resolution" required maxLength={500}/><button value="reply">Reply</button>{!m.resolved&&<button value="resolve">Resolve #{i+1}</button>}</form></fieldset>}</article>})}
 </div></div>
}