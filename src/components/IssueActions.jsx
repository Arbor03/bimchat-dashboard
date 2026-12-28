import {useState,useEffect} from 'react'
import {API} from '../api'
export const samePair=(issue,h)=>issue.pair.every(a=>[h.left,h.right].some(b=>a.file===b.file&&a.guid===b.guid))
export async function issueRequest(project,token,cmd,signal){
 const response=await fetch(API+'/projects/'+project+'/team-access/clash-issues',{method:cmd?'POST':'GET',cache:'no-store',signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:cmd?JSON.stringify(cmd):undefined})
 const x=await response.json()
 if(!response.ok)throw Error(x.error||'Unable to load 3D issues')
 return x
}
export function IssueLinks({issues,task,open,files}){
 const i=issues.find(x=>x.task===task.id&&x.target===task.file_id)
 if(!i)return null
 function launch(latest){
  const models=i.pair.map(a=>({id:a.file,name:files.find(f=>f.id===a.file)?.file_name||'Model '+a.file,version:latest?null:a.version,issueId:i.id}))
  open(models)
 }
 return <div className="clTaskLinks"><button onClick={()=>launch(false)}>Open 3D viewpoint</button><button onClick={()=>launch(true)}>Check latest</button>{i.accepted&&<b>Accepted</b>}</div>
}
export function IssueActions({pair,files,info,me,issue,send,view,busy}){
 const sides=[pair.left,pair.right],models=sides.map(r=>info.models.find(m=>m.id===r.file))
 const [target,choose]=useState(models.find(m=>m?.edit)?.id),[title,name]=useState(''),[note,reason]=useState(''),[priority,level]=useState('Normal'),[assignee,assign]=useState(me),[expanded,toggle]=useState(false)
 useEffect(()=>reason(''),[issue?.id,issue?.revision])
 if(models.some(x=>!x)||sides.some(x=>!x.guid))return <small>A mapped element in each accessible model is required.</small>
 const members=models[0].members.filter(x=>models[1].members.includes(x))
 function create(){
  send({op:'create',camera:view.current.read(),volume:pair.volume,target,title:title.trim(),assignee,priority,pair:sides.map(r=>({file:r.file,version:Number(files.find(f=>f.id===r.file).version),guid:r.guid}))})
 }
 if(!issue)return <div className="clIssue">
 {!expanded?<button disabled={busy||!target} onClick={()=>toggle(true)}>Create 3D issue</button>:<fieldset disabled={busy} className="clBar">
 <label>Issue title<input value={title} maxLength={240} onChange={e=>name(e.target.value)}/></label>
 <label>Revit task model<select value={target} onChange={e=>choose(+e.target.value)}>{models.filter(m=>m.edit).map(m=><option key={m.id} value={m.id}>{m.name} · #{m.id}</option>)}</select></label>
 <label>Assign to<select value={assignee} onChange={e=>assign(e.target.value)}>{members.map(m=><option key={m}>{m}</option>)}</select></label>
 <label>Priority<select value={priority} onChange={e=>level(e.target.value)}>{['Low','Normal','High'].map(p=><option key={p}>{p}</option>)}</select></label>
 <button disabled={!title.trim()||!members.includes(assignee)} onClick={create} className="clRun">Save viewpoint & create task</button>
 <button onClick={()=>toggle(false)}>Cancel</button>
 <small>The task title is visible to members with access to the selected model. The viewpoint requires both models.</small>
 </fieldset>}</div>
 const targetModel=models.find(m=>m.id===issue.target)
 const act=(op,extra)=>send({op,id:issue.id,revision:issue.revision,...extra})
 const original=issue.pair.every(x=>files.some(f=>f.id===x.file&&Number(f.version)===x.version))
 return <div className="clIssue">
 <b>{issue.title}</b> · {issue.accepted?'Accepted':issue.taskStatus} · {issue.assignee}
 <small>{targetModel.name} · Revit ID {issue.pair.find(x=>x.file===issue.target).element} · Original {issue.volume==null?'BCF · unmeasured':issue.volume.toFixed(2)+' cm³'}</small>
 <div className="clBar"><button disabled={!issue.camera} onClick={()=>view.current.restore(issue.camera)}>Restore viewpoint</button>
 {targetModel.edit&&original&&<button disabled={busy} onClick={()=>act('viewpoint',{camera:view.current.read()})}>Update viewpoint</button>}
 <button onClick={()=>toggle(!expanded)}>{expanded?'Hide review':'Review & history'}</button></div>
 {expanded&&<>
 {models.every(m=>m.review)&&<div className="clBar">
 <input placeholder="Review reason" value={note} maxLength={300} onChange={e=>reason(e.target.value)}/>
 <button disabled={busy||!note.trim()} onClick={()=>act(issue.accepted?'reopen':'accept',{note:note.trim()})}>{issue.accepted?'Reopen issue':'Accept clash & close task'}</button></div>}
 {issue.history.slice().reverse().map((r,i)=><small key={i}>{new Date(r.at).toLocaleString()} · {r.by} · {r.action} {r.note}</small>)}</>}
 </div>
}