import {useEffect,useRef,useState} from 'react'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import './Redlines.css'

function Overlay({m,n,ratio}){
 const x=m.x*1000,y=m.y*ratio,w=m.w*1000,h=m.h*ratio
 const a=m.left?x+w:x,b=m.up?y+h:y,c=m.left?x:x+w,d=m.up?y:y+h
 const color=m.resolved?'#08785e':'#c72e3b'
 let path='M'+x+' '+y
 for(const [dx,dy] of [[w,0],[0,h],[-w,0],[0,-h]]){
  const k=Math.max(1,Math.round(Math.hypot(dx,dy)/20))
  for(let j=0;j<k;j++)path+=' q '+(dx*.5+dy*.65)/k+' '+(dy*.5-dx*.65)/k+' '+dx/k+' '+dy/k
 }
 const arrow=m.shape==='Arrow',cx=Math.max(12,Math.min(988,arrow?a:x)),cy=Math.max(12,Math.min(ratio-12,arrow?b:y))
 return <svg aria-label={(m.shape||'Box')+' '+n} className="rl-overlay" viewBox={'0 0 1000 '+ratio} preserveAspectRatio="none">
 <g stroke={color} strokeWidth="2.4" fill="none" strokeDasharray={m.id?'':'5 3'}>
 {arrow?<><line x1={a} y1={b} x2={c} y2={d}/><path transform={'translate('+c+' '+d+') rotate('+Math.atan2(d-b,c-a)*180/Math.PI+')'} d="M0 0 L-14 -6 L-11 0 L-14 6 Z" fill={color}/></>:m.shape==='Cloud'?<path d={path+' Z'}/>:<rect x={x} y={y} width={w} height={h} fill={color} fillOpacity=".08"/>}
 </g><circle cx={cx} cy={cy} r="11" fill={color}/><text x={cx} y={cy+4} fontSize="12" fontWeight="bold" textAnchor="middle" fill="white">{n}</text></svg>
}
export default function Redlines({row,pub,busy,send,run,url,token}){
 const [shape,tool]=useState('Box'),[ratio,size]=useState(707)
 const canvas=useRef(),anchor=useRef(),[box,draw]=useState(null),[note,type]=useState(''),[state,set]=useState('Loading PDF…'),[zoom,scale]=useState(1)
 const file=pub.entries.find(x=>x.ext==='pdf'),version=pub.version,sum=file.sum
 const marks=(row.marks||[]).filter(m=>m.version===version&&m.sum===sum)
 const edit=row.actions.includes('Complete review')&&version===row.publications.length
 useEffect(()=>{
  const controller=new AbortController(),signal=controller.signal
  let task,render
  async function load(){
   const res=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({op:'sheetPdf',id:row.id,version,sum,name:file.name}),signal})
   if(!res.ok)throw Error()
   const bytes=atob((await res.json()).pdf)
   const pdf=await import('pdfjs-dist')
   if(signal.aborted)return
   pdf.GlobalWorkerOptions.workerSrc=worker
   task=pdf.getDocument({data:Uint8Array.from(bytes,c=>c.charCodeAt(0)),isEvalSupported:false})
   const doc=await task.promise
   if(doc.numPages!==1)throw Error()
   const page=await doc.getPage(1)
   if(signal.aborted)return
   const base=page.getViewport({scale:1})
   const viewport=page.getViewport({scale:2600/Math.max(base.width,base.height)})
   const el=canvas.current
   el.width=viewport.width;el.height=viewport.height
   render=page.render({canvasContext:el.getContext('2d'),viewport})
   await render.promise
   if(!signal.aborted){size(1000*el.height/el.width);set('')}
  }
  load().catch(()=>{if(!signal.aborted)set('Cannot display this sheet. Check download access and the single-page PDF.')})
  return()=>{controller.abort();render?.cancel();task?.destroy()}
 },[url,token,row.id,version,sum,file.name])
 const pos=e=>{
  const a=e.currentTarget.getBoundingClientRect(),clip=v=>Math.max(0,Math.min(v,1))
  return [clip((e.clientX-a.x)/a.width),clip((e.clientY-a.y)/a.height)]
 }
 function drag(e){
  if(!anchor.current)return
  const [a,b]=anchor.current,[x,y]=pos(e)
  draw({shape,left:x<a,up:y<b,x:Math.min(a,x),y:Math.min(b,y),w:Math.abs(x-a),h:Math.abs(y-b)})
 }
 function finish(e){
  if(!anchor.current)return
  const [x,y]=pos(e),[a,b]=anchor.current
  if(shape==='Arrow'){if(Math.hypot(x-a,y-b)<.01)draw(null);else drag(e)}
  else if(Math.abs(x-a)<.005||Math.abs(y-b)<.005)draw({shape,x:Math.max(0,Math.min(.9,x-.05)),y:Math.max(0,Math.min(.92,y-.04)),w:.1,h:.08})
  else drag(e)
  anchor.current=null
 }
 return <div className="rl">
 <div><header><strong>Sheet v{version} · {marks.filter(m=>!m.resolved).length} open</strong>
 <button onClick={()=>scale(zoom===1?2:1)}>{zoom===1?'Zoom in':'Fit sheet'}</button></header>
 {state&&<p role="status">{state}</p>}
 <div className="rl-scroll"><div className="rl-page" style={{width:zoom*100+'%',visibility:state?'hidden':'visible',cursor:edit?'crosshair':'default',touchAction:edit?'none':'auto'}}
 onPointerDown={e=>{if(edit&&!busy&&!state&&e.button===0){e.currentTarget.setPointerCapture(e.pointerId);anchor.current=pos(e);draw(null)}}}
 onPointerMove={drag} onPointerUp={finish} onPointerCancel={()=>{anchor.current=null;draw(null)}}>
 <canvas aria-label={'Sheet '+row.code} ref={canvas}/>
 {[...marks,...(box?[box]:[])].map((m,i)=><Overlay key={m.id||'draft'} m={m} n={i+1} ratio={ratio}/>)}
 </div></div></div>
 <div className="rl-notes"><strong>Graphic comments</strong>
 {edit&&<><div className="dr-line">{['Box','Arrow','Cloud'].map(s=><button key={s} aria-pressed={shape===s} className={shape===s?'dr-blue':''} onClick={()=>{tool(s);draw(null)}}>{s}</button>)}</div>
 <p>{shape==='Arrow'?'Drag from the note to the point of interest.':'Click or drag on the sheet to mark an area.'}</p>
 <label>Comment<input value={note} maxLength={500} onChange={e=>type(e.target.value)} placeholder="Describe the marked area"/></label>
 <button className="dr-blue" disabled={busy||!box||!note.trim()} onClick={async()=>{if(await run('mark',{version,sum,...box,note})){draw(null);type('')}}}>Add comment</button></>}
 {!marks.length&&<p>No comments yet.</p>}
 {marks.map((m,i)=><article key={m.id}><b>#{i+1} · {m.shape||'Box'} · {m.resolved?'Resolved':'Open'}</b><p>{m.note}</p><small>{m.email} · {new Date(m.at).toLocaleString()}</small>
 {m.resolved?<><p>{m.resolved.note}</p><small>{m.resolved.email} · {new Date(m.resolved.at).toLocaleString()}</small></>:edit&&<form onSubmit={e=>{e.preventDefault();run('resolve',{version,sum,mark:m.id,note:e.currentTarget.elements.resolution.value})}}>
 <label>Resolution<input name="resolution" required maxLength={500}/></label><button disabled={busy}>Resolve #{i+1}</button></form>}</article>)}
 </div></div>
}