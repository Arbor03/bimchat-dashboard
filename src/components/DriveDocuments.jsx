import {useState,useEffect} from 'react'
import {API} from '../api'
import './DriveDocuments.css'

const fileName=path=>path.split('/').at(-1)
const parent=path=>path.slice(0,path.lastIndexOf('/'))
function encode(file){
 if(!file||file.size>24*1024*1024)throw Error('Choose a document up to 24 MB.')
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result.split(',')[1])
  reader.onerror=()=>reject(Error('Unable to read this file.'))
  reader.readAsDataURL(file)
 })
}
export default function DriveDocuments({projectId,token,refresh,onChanged}){
 const url=API+'/archive/projects/'+projectId+'/library'
 const [data,update]=useState(null),[busy,lock]=useState(false),[error,fail]=useState(''),[notice,note]=useState('')
 const [selected,select]=useState(''),[location,go]=useState('Drive Documents'),[trash,bin]=useState(false)
 const [op,action]=useState(''),[target,pick]=useState(''),[name,edit]=useState('')
 const [expected,expect]=useState(0)
 const [version,choose]=useState(''),[retry,pending]=useState(null)
 useEffect(()=>{
  if(projectId!==6)return
  const controller=new AbortController()
  fetch(url,{headers:{Authorization:'Bearer '+token},signal:controller.signal,cache:'no-store'}).then(async res=>{
   const next=res.ok?await res.json():null
   if(!controller.signal.aborted)update(next)
  }).catch(()=>{if(!controller.signal.aborted)fail('Could not refresh Drive documents.')})
  return ()=>controller.abort()
 },[url,token,refresh,projectId])
 if(!data)return null
 const active=data.items.filter(x=>!x.trash)
 const dirs=active.filter(x=>x.folder)
 const current=dirs.some(x=>x.path===location)?location:data.root
 const rows=trash?data.items.filter(x=>x.trash?.root===x.id):active.filter(x=>x.path!==data.root&&parent(x.path)===current)
 const item=rows.find(x=>x.id===selected)
 function reset(){action('');fail('');note('');pending(null);select('')}
 function start(type,x){
  reset();expect(data.revision);select(x?.id);action(type);pick(x?parent(x.path):current);edit(x?fileName(x.path):'');choose('')
 }
 async function send(body){
  lock(true);fail('');pending(null)
  try{
   const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)})
   const next=await response.json()
   if(!response.ok){
    fail(next.code==='STALE_LIBRARY'?'The folder changed. Refresh before trying again.':(next.code||'Request failed').replaceAll('_',' '))
    if(response.status>=500)pending(body)
    return
   }
   update(next);reset();note('Saved · R'+next.revision);onChanged()
  }catch{pending(body);fail('Connection interrupted. Retry to check the same operation.')}
  finally{lock(false)}
 }
 async function apply(e){
  e.preventDefault()
  const file=e.currentTarget.elements.namedItem('document')?.files[0]
  const body={op,requestId:crypto.randomUUID(),revision:expected,id:item?.id}
  if(['folder','move','rename','copy','restore'].includes(op))body.path=target+'/'+name
  if(op==='version')body.version=Number(version)
  if(op==='upload'){
   lock(true)
   try{body.path=item?.path||current+'/'+file.name;body.base=item?.versions.at(-1).hash;body.bytes=await encode(file)}
   catch(err){fail(err.message);lock(false);return}
  }
  await send(body)
 }
 const label={folder:'New folder',trash:'Move to trash',restore:'Restore',version:'Restore version',move:'Move',copy:'Copy',rename:'Rename',upload:item?'Upload version':'Upload file'}
 return <details className="drive53">
  <summary>Drive Documents · {active.filter(x=>!x.folder).length} files · Trash ({data.items.filter(x=>x.trash?.root===x.id).length})</summary>
  <p>Ordinary documents only · 24 MB per file. Revit models and support folders stay outside this area. Use Drive availability in the folder menu below to change sync settings.</p>
  <fieldset disabled={busy}>
  {!data.revision?<button onClick={()=>send({op:'start',requestId:crypto.randomUUID(),revision:0})}>Set up Drive Documents</button>:<>
   <div className="drive53-row">
    <button onClick={()=>{reset();bin(!trash)}}>{trash?'Back to files':'Trash'}</button>
    {!trash&&<><select aria-label="Current Drive folder" value={current} onChange={e=>{reset();go(e.target.value)}}>{dirs.map(x=><option key={x.id}>{x.path}</option>)}</select>
    <button onClick={()=>start('folder')}>New folder</button><button onClick={()=>start('upload')}>Upload file</button></>}
   </div>
   {rows.length===0&&<p>{trash?'Trash is empty.':'This folder is empty.'}</p>}
   {rows.map(x=><div className="drive53-row" key={x.id}>
    <strong>{trash?x.path:fileName(x.path)}</strong>
    <small>{x.folder?'Folder':'v'+x.versions.length+' · '+x.versions.at(-1).size+' bytes'}</small>
    {!trash&&x.folder&&<button onClick={()=>{reset();go(x.path)}}>Open</button>}
    {(trash?['restore']:['move','copy','rename',...(!x.folder?['upload',...(x.versions.length>1?['version']:[])]:[]),'trash']).map(k=><button key={k} onClick={()=>start(k,x)}>{k==='upload'?'Upload version':label[k]}</button>)}
   </div>)}
   {op&&expected!==data.revision&&<p role="alert">Drive changed. Select the action again.</p>}
   {op&&expected===data.revision&&(item||selected==null)&&<form onSubmit={apply} className="drive53-row">
    <strong>{label[op]} · {item?.path||current}</strong>
    {['move','copy','restore'].includes(op)&&<select aria-label="Destination folder" required value={target} onChange={e=>pick(e.target.value)}><option value="">Choose folder</option>{dirs.filter(x=>!item?.folder||x.path!==item.path&&!x.path.startsWith(item.path+'/')).map(x=><option key={x.id}>{x.path}</option>)}</select>}
    {['folder','copy','rename','restore'].includes(op)&&<input placeholder="Name" aria-label="Name" required maxLength={120} pattern="[^/\\\\]+" value={name} onChange={e=>edit(e.target.value)}/>}
    {op==='upload'&&<input name="document" aria-label="Document" type="file" required/>}
    {op==='version'&&<select required aria-label="Previous version" value={version} onChange={e=>choose(e.target.value)}><option value="">Choose a version to restore as new</option>{item.versions.slice(0,-1).map((v,i)=><option key={i} value={i+1}>v{i+1} · {new Date(v.at).toLocaleString()} · {v.size} bytes</option>)}</select>}
    {op==='trash'&&<span>Move {item.folder?'this folder and its contents':'this file'} to recoverable trash?</span>}
    <button type="submit" disabled={!!retry}>Confirm</button><button type="button" onClick={reset}>Cancel</button>
   </form>}
  </>}
  {error&&<p role="alert">{error}</p>}{retry&&<button onClick={()=>send(retry)}>Retry</button>}
  {notice&&<p role="status">{notice}</p>}
  </fieldset>
 </details>
}
