import {useState,useEffect} from 'react'
import './TeamAccess.css'

const labels={invite:'Invite member',cancelInvite:'Withdraw invitation',accept:'Invitation accepted',decline:'Invitation declined',shareVersion:'Share version',unshare:'Withdraw version',team:'Create team',removeTeam:'Remove team',rename:'Rename team',assign:'Save team role',remove:'Remove member',grant:'Grant access',revoke:'Remove grant',role:'Set direct role',restrict:'Change inheritance',admin:'Change project administration'}
function folderName(f,all){
 const parent=all.find(x=>x.id===f.parent)
 return parent?folderName(parent,all)+' / '+f.name:f.name
}
function Select({name,label,items,value}){
 return <label>{label}<select name={name} defaultValue={value} required>{items.map(x=>Array.isArray(x)?<option key={x[0]} value={x[0]}>{x[1]}</option>:<option key={x}>{x}</option>)}</select></label>
}
export default function TeamAccess({endpoint,token}){
 const [p,set]=useState(null),[tab,show]=useState('Teams'),[tid,pick]=useState(''),[fid,focus]=useState('')
 const [pending,review]=useState(null),[error,fail]=useState(''),[busy,lock]=useState(false),[notice,note]=useState('')
 async function request(cmd,signal){
  const res=await fetch(endpoint,{method:cmd?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},cache:'no-store',body:cmd?JSON.stringify(cmd):undefined,signal})
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Access service unavailable')
  const result=await res.json()
  if(!res.ok)throw Error(result.error||'Access denied')
  return result
 }
 useEffect(()=>{
  const ac=new AbortController()
  request(null,ac.signal).then(result=>{if(!ac.signal.aborted){set(result);show(result.me.admin?'Teams':result.me.owner?'People':'Folders')}}).catch(e=>{if(!ac.signal.aborted)fail(e.message)})
  return ()=>ac.abort()
 },[endpoint,token])
 async function act(cmd){
  if(busy)return
  lock(true);fail('');note('')
  try{
   const body=cmd?{revision:p.revision,...cmd}:null
   const result=await request(body)
   if(result.preview)review({body, ...result})
   else{review(null);set(result);note(cmd?'Access updated':'Refreshed')}
  }catch(e){review(null);fail(e.message);if(!cmd)set(null)}
  finally{lock(false)}
 }
 if(!p)return <div className="ta" role="status">{error||'Loading project access…'} {error&&<button onClick={()=>act(null)}>Retry</button>}</div>
 const {me,members,teams,folders,grants}=p
 const team=teams.find(x=>x.id===tid)||teams[0],folder=folders.find(x=>x.id===fid)||folders[0]
 const emails=members.map(x=>x.email)
 const submit=handler=>e=>{e.preventDefault();handler(Object.fromEntries(new FormData(e.currentTarget)))}
 const tabs=me.admin?['Teams','Folders','People','Activity']:me.owner?['People','Folders']:['Folders','Teams']
 tabs.splice(1,0,'Coordination')
 const name=f=>folderName(f,folders)
 const title=me.admin?'Project Admin':me.owner?'Organization Owner':me.role
 const teamName=id=>teams.find(t=>t.id===id)?.name
 return <section className="ta">
 <header><div><small>{p.name} / PROJECT ACCESS</small><h2>Teams & permissions</h2></div><div><b>{title}</b><button onClick={()=>act(null)}>Refresh</button></div></header>
 <nav>{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>{show(t);note('')}}>{t}</button>)}</nav>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <fieldset disabled={busy||!!pending} key={p.revision}>
 {tab==='Teams'&&<div className="ta-grid">
 <aside>{me.admin&&<form onSubmit={submit(v=>act({op:'team',name:v.name}))}><label>New team<input required name="name" placeholder="Team name" maxLength={80}/></label><button className="primary">Create</button></form>}
 {teams.map(t=><button key={t.id} aria-pressed={t===team} onClick={()=>pick(t.id)}>{t.name}{me.admin&&<span>{t.people.length}</span>}</button>)}</aside>
 <article key={team?.id}>{team?<><h3>{team.name}</h3><p>Roles apply only to this team's folders. Choose Folders to grant access.</p>
 {me.admin&&<form onSubmit={submit(v=>act({op:'assign',team:team.id,...v}))}><Select label="Project member" name="email" items={emails}/><Select label="Team role" name="role" items={p.roles}/><button className="primary">Add or update</button></form>}
 {team.people.map(u=><div className="ta-row" key={u.email}><strong>{u.email}</strong><b>{u.role}</b>{me.admin&&<button onClick={()=>act({op:'remove',team:team.id,email:u.email})}>Remove</button>}</div>)}
 {me.admin&&<form onSubmit={submit(v=>act({op:'rename',team:team.id,...v}))}><label>Team name<input name="name" defaultValue={team.name} required maxLength={80}/></label><button>Rename</button><button type="button" className="danger" onClick={()=>act({op:'removeTeam',team:team.id})}>Remove team</button></form>}</>:<p>No teams assigned.</p>}</article></div>}
 {tab==='People'&&<article>{me.admin&&<><h3>Invite a registered user</h3><p>The invitation appears in their project list for seven days. After acceptance, assign folder permissions or a team.</p>
 <form onSubmit={submit(v=>act({op:'invite',...v}))}><label>Account email<input type="email" name="email" required maxLength={254}/></label><Select name="role" label="Direct role" items={p.roles}/><button className="primary">Review invitation</button></form>
 {p.invites?.map(i=><div key={i.id} className="ta-row"><strong>{i.email}</strong><span>{i.role} · expires {new Date(i.expires).toLocaleDateString()}</span><button onClick={()=>act({op:'cancelInvite',id:i.id})}>Withdraw</button></div>)}</>}
 <h3>Project members</h3><p>Direct roles limit individual grants. Team roles apply separately. Organization ownership alone grants no model access.</p>
 {members.map(u=><div className="ta-row" key={u.email}><strong>{u.email}</strong>{u.admin?<b>Project Admin</b>:me.admin&&<form onSubmit={submit(v=>act({op:'role',email:u.email,...v}))}><Select name="role" label="Direct role" value={u.role} items={p.roles}/><button>Save</button></form>}
 {me.owner&&u.email!==me.email&&!u.bootstrap&&<button onClick={()=>act({op:'admin',email:u.email,enabled:!u.admin})}>{u.admin?'Remove admin':'Make project admin'}</button>}</div>)}</article>}
 {tab==='Folders'&&<div className="ta-grid"><aside>{folders.map(f=><button key={f.id} aria-pressed={f===folder} onClick={()=>focus(f.id)}>{name(f)}<span>{f.level}</span></button>)}</aside>
 <article key={folder?.id}>{!folder?<p>No folders shared with you.</p>:<>
 <h3>{name(folder)}</h3><p>{folder.restricted?'Restricted · parent permissions stop here':folder.parent?'Inherits parent permissions':'Top-level access'} · {folder.download?'Download enabled':'Downloads disabled'}</p>
 <b>{folder.level}</b> {folder.via.join(' + ')}
 {me.admin&&folder.parent&&<button onClick={()=>act({op:'restrict',folder:folder.id,restricted:!folder.restricted})}>{folder.restricted?'Inherit access':'Stop inheritance'}</button>}
 {folder.level==='Manage'&&<>
 <form onSubmit={submit(v=>act({op:'grant',folder:folder.id,...(v.target.startsWith('t:')?{team:v.target.slice(2)}:{email:v.target.slice(2)}),level:v.level,download:!!v.download}))}>
 <Select name="target" label="Share with" items={[...teams.map(t=>['t:'+t.id,t.name]),...(me.admin?emails.map(e=>['u:'+e,e]):[])]}/>
 <Select name="level" label="Access" items={me.admin?p.levels:['View','Review']}/>
 {me.admin&&<label><span><input name="download" type="checkbox"/> Download / export</span></label>}<button className="primary">Share</button></form>
 <h4>{me.admin?'Direct grants':'Your shares'}</h4>{grants.filter(g=>g.folder===folder.id).map(g=><div className="ta-row" key={g.id}><strong>{g.email||teamName(g.team)}</strong><b>{g.level}{g.download?' + download':''}</b><button onClick={()=>act({op:'revoke',id:g.id})}>Revoke</button></div>)}</>}
 </>}</article></div>}
 {tab==='Coordination'&&<article><h3>Shared versions</h3><p>Each share is pinned to a specific version. Later saves stay in the working folder. A share does not include source download rights.</p>
 {p.files.map(f=><form key={f.id} onSubmit={submit(v=>act({op:'shareVersion',file:f.id,...v,version:Number(v.version)}))}>
 <Select name="version" label={name(folders.find(x=>x.id===f.folder))+' · '+f.name} items={f.versions.map(v=>[v,'Version '+v])}/>
 <Select name="team" label="Share with team" items={teams.map(t=>[t.id,t.name])}/><Select name="level" label="Access" items={['View','Review']}/>
 <button className="primary">Share version</button></form>)}
 {!p.shares.length&&<p>No versions shared yet.</p>}
 {p.shares.map(s=><div className="ta-row" key={s.id}><strong>{s.name} · v{s.version}</strong><span>{teamName(s.team)}</span><b>{s.level}</b>{s.manage&&(me.admin||s.by===me.email)&&<button onClick={()=>act({op:'unshare',id:s.id})}>Withdraw</button>}</div>)}</article>}
 {tab==='Activity'&&<article><h3>Recent permission changes</h3>{!p.audit.length&&<p>No changes yet.</p>}{p.audit.map((a,i)=><div className="ta-row" key={i}><strong>{labels[a.op]}</strong><span>{a.detail}</span><small>{a.actor} · {new Date(a.at).toLocaleString()}</small></div>)}</article>}
 </fieldset>
 {pending&&<dialog open aria-label="Review changes"><h3>{labels[pending.body.op]}</h3>
 <p>{pending.summary}</p><h4>Effective access after this change</h4>
 {!pending.changes.length&&<p>No further access changes visible to you.</p>}
 {pending.changes.map((x,i)=><div key={i} className="ta-impact"><strong>{x.email?x.email+' · ':''}{x.folder}</strong><div>{x.before} → {x.after}{x.download?' + download':''}</div><small>{x.via.join(' + ')}</small></div>)}
 <footer><button disabled={busy} onClick={()=>review(null)}>Cancel</button><button className="primary" disabled={busy} onClick={()=>act({...pending.body,confirm:pending.preview})}>Confirm change</button></footer></dialog>}
 </section>
}
