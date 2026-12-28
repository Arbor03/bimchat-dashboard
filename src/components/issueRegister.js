// Shared by the Web and Revit clash windows. Render untrusted values as text only.
export function register(host,data,submit,inspect,onVisible){
 const root=host.shadowRoot||host.attachShadow({mode:'open'})
 const previous=root.querySelector('form')
 const state=previous?Object.fromEntries(new FormData(previous)):{}
 root.innerHTML=`<style>
 :host{display:block;font:13px/1.45 system-ui;color:#18344e}
 *{box-sizing:border-box}section{background:white;border:1px solid #d6e1ee;border-radius:10px;padding:14px}
 form,nav,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:7px;margin-bottom:10px}
 select,button,input{color:inherit;background:white;border:1px solid #ccd8e5;font:inherit;border-radius:6px;padding:7px;max-width:260px}
 button{cursor:pointer;color:#16559a}button:hover,[aria-current=true]{background:#eaf3ff}
 button:disabled{opacity:.55;cursor:default}strong{font-size:15px}small{color:#576f86;display:block}
 .list{max-height:280px;overflow:auto}table{width:100%;border-collapse:collapse;text-align:left}
 th{position:sticky;top:0;background:#eef4fb}td,th{padding:8px;border-bottom:1px solid #e8edf4;vertical-align:top}
 td:first-child{min-width:160px}td button{text-align:left}article{margin-top:12px}
 .warn{color:#a8431b}.ok{color:#007059}.log{overflow:auto;max-height:158px}
 .log div{padding:5px 8px;border-left:3px solid #487ab3;margin-bottom:5px;background:#f4f8fc;overflow-wrap:anywhere}
 </style><section><nav><strong>Clash register</strong></nav><form></form><div class="list"><table><thead><tr><th>Documented issue</th><th>Versions checked</th><th>Geometry</th><th>Management</th><th>Responsibility</th></tr></thead><tbody></tbody></table></div><article></article></section>`
 const q=s=>root.querySelector(s)
 const el=(parent,tag,text,cls='')=>{const n=document.createElement(tag);n.textContent=text??'';n.className=cls;parent.append(n);return n}
 const button=(p,label,fn)=>{const n=el(p,'button',label);n.type='button';n.onclick=fn;return n}
 const model=id=>data.models.find(m=>m.id===id)
 const name=id=>model(id)?.name||'Restricted model'
 const issues=data.issues
 const form=q('form')
 const select=(p,label,opts,key)=>{
  const e=el(p,'select');e.setAttribute('aria-label',label)
  e.add(new Option(label,''))
  for(const [id,v] of opts)e.add(new Option(v,id))
  if(key){e.name=key;e.value=state[key]||''}
  return e
 }
 const choices=k=>[...new Set(issues.map(k).filter(Boolean))].sort().map(v=>[v,v])
 const geo=i=>i.geometry?.status||'Unverified',status=i=>i.management||(i.accepted?'Approved':i.taskStatus)
 const owner=i=>i.owner?.model||i.target
 const who=i=>i.owner?(i.owner.assignee||'Team'):i.assignee
 const stats=['Present','Resolved','Reappeared','Unverified'].map(s=>s+' '+issues.filter(i=>geo(i)===s).length)
 for(const k of ['Approved','Transferred'])stats.push(k+' '+issues.filter(i=>status(i)===k).length)
 el(q('nav'),'span',stats.join(' · '));button(q('nav'),'Refresh',()=>submit(null))
 const a=select(form,'All models',data.models.map(m=>[m.id,m.name]),'model')
 const b=select(form,'All disciplines',choices(i=>i.owner?.discipline),'discipline')
 const c=select(form,'All assignees',choices(who),'person')
 const d=select(form,'All geometry',choices(geo),'geometry')
 const e=select(form,'All decisions',choices(status),'decision')
 const f=select(form,'All versions',issues.flatMap(i=>i.history.flatMap(h=>(h.versions||h.geometry?.versions||[]).map((v,j)=>[i.pair[j].file+':'+v,name(i.pair[j].file)+' v'+v]))).filter(([k],j,x)=>x.findIndex(t=>t[0]===k)===j),'version')
 const search=el(form,'input');search.placeholder='Find issue or Revit ID';search.name='search';search.value=state.search||''
 form.onsubmit=ev=>ev.preventDefault()
 function open(i){
  root.activeIssue=i.id
  const p=q('article');p.replaceChildren()
  el(p,'strong',i.title)
  el(p,'small','Task '+i.task+' · '+i.taskStatus+' · '+(i.assignee||'Unassigned')+' · Original '+i.pair.map(x=>name(x.file)+' v'+x.version+' #'+x.element).join(' × '))
  const actions=el(p,'div','','actions')
  if(inspect)button(actions,'Inspect pair',()=>inspect(i))
  const review=i.pair.every(x=>model(x.file)?.review)
  if(review&&data.registerVersion){
   const note=el(actions,'input');note.placeholder='Decision or transfer reason';note.maxLength=300
   const submitAction=(op,fields={})=>{
    if(!note.value.trim()){note.focus();note.placeholder='Reason required';return}
    submit({id:i.id,revision:i.revision,op,note:note.value.trim(),...fields})
   }
   if(i.accepted||i.management==='Closed')button(actions,'Reopen',()=>submitAction('reopen'))
   else{
    button(actions,'In progress',()=>submitAction('progress'))
    button(actions,'Approve clash',()=>submitAction('accept'))
    if(geo(i)==='Resolved')button(actions,'Verify & close',()=>submitAction('close'))
    if(model(i.target)?.manage){
     const row=el(p,'div','','actions')
     const dest=select(row,'Receiving model',data.models.filter(m=>m.edit).map(m=>[m.id,m.name]))
     const disc=el(row,'input');disc.placeholder='Discipline / team';disc.maxLength=80
     const person=select(row,'Team only',[])
     dest.onchange=()=>{
      person.length=1
      for(const email of model(+dest.value)?.members||[])if(i.pair.every(x=>model(x.file)?.members.includes(email)))person.add(new Option(email,email))
     }
     button(row,'Transfer',()=>{if(!dest.value)return dest.focus();if(!disc.value.trim())return disc.focus();submitAction('transfer',{model:+dest.value,discipline:disc.value.trim(),assignee:person.value})})
     el(p,'small','Team only keeps the task assignee for follow-up. Comments stay in the original model.')
    }
   }
  }else if(!data.registerVersion)el(p,'small','Register updates require the new server version.')
  const log=el(p,'div','','log')
  for(const h of [...i.history].reverse()){
   const line=el(log,'div',(h.action.startsWith('Transferred')&&h.owner?.from?name(h.owner.from)+' → '+name(h.owner.model)+' · '+h.owner.discipline+' · '+(h.owner.assignee||'Team'):h.action)+' · '+new Date(h.at).toLocaleString()+' · '+h.by)
   el(line,'small',[(h.versions||[]).map((v,j)=>name(i.pair[j].file)+' v'+v).join(' × '),h.note].filter(Boolean).join(' · '))
  }
 }
 function render(){
  const body=q('tbody');body.replaceChildren();q('article').replaceChildren()
  const filtered=issues.filter(i=>
   (!a.value||i.pair.some(x=>x.file===+a.value)||owner(i)===+a.value)&&
   (!b.value||i.owner?.discipline===b.value)&&(!c.value||who(i)===c.value)&&(!d.value||geo(i)===d.value)&&(!e.value||status(i)===e.value)&&
   (!f.value||i.history.some(h=>(h.versions||h.geometry?.versions||[]).some((v,j)=>i.pair[j].file+':'+v===f.value)))&&
   (i.title+' '+i.pair.map(x=>x.element).join(' ')).toLowerCase().includes(search.value.trim().toLowerCase()))
  onVisible?.(filtered)
  for(const i of filtered){
   const tr=el(body,'tr')
   button(el(tr,'td'),i.title,()=>open(i))
   const versions=el(tr,'td')
   i.pair.forEach((x,j)=>el(versions,'small',name(x.file)+' v'+(i.geometry?.versions[j]??x.version)))
   const g=el(tr,'td',geo(i),geo(i)==='Resolved'?'ok':'warn')
   if(i.geometry?.review)el(g,'small','Review required','warn')
   el(tr,'td',status(i))
   const assignment=el(tr,'td',name(owner(i)));el(assignment,'small',[i.owner?.discipline,who(i)].filter(Boolean).join(' · '))
  }
  if(!filtered.length)el(q('article'),'small','No documented issues match these filters.')
  else open(filtered.find(i=>i.id===root.activeIssue)||filtered[0])
 }
 form.oninput=render;render()
}
