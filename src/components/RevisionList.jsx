import {useState} from 'react'
export default function RevisionList({file,items,size}){
 const [base,pick]=useState('')
 const older=items.filter(x=>Number(x.version)<Number(file.current_version)).sort((a,b)=>b.version-a.version)
 const previous=older.find(x=>String(x.version)===base)
 const delta=file.file_size!=null&&previous?.file_size!=null?Number(file.file_size)-Number(previous.file_size):null
 return <>
 {older.length>0&&<label>Compare file size with v{file.current_version}
 <select className="bc-button" value={base} onChange={e=>pick(e.target.value)}><option value="">Select earlier version</option>{older.map(v=><option value={v.version} key={v.version}>Version {v.version}</option>)}</select></label>}
 {previous&&<p role="status">v{base} → v{file.current_version} · {delta===null?'Size unavailable':delta===0?'Same size':(delta>0?'+':'−')+size(Math.abs(delta))+' ('+delta.toLocaleString()+' bytes)'}</p>}
 <ul className="bc-version-list">{[{...file,version:file.current_version,current:true},...older].map(v=><li key={v.version}><strong>Version {v.version}{v.current?' · Latest':''}</strong>
 <span>{v.current?'Updated':'Archived'} {(v.current?v.last_modified||v.uploaded_at:v.uploaded_at||v.created_at)?new Date(v.current?v.last_modified||v.uploaded_at:v.uploaded_at||v.created_at).toLocaleString():'—'}</span>
 <span>{v.file_size==null?'—':size(v.file_size)} · {v.uploaded_by||'Unknown author'}</span>{v.comment&&<span>{v.comment}</span>}</li>)}</ul>
 <small>History shows recorded metadata. Download retrieves the latest file only.</small></>
}