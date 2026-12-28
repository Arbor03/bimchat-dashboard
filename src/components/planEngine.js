export const day=d=>Date.parse(d)/86400000
export const date=n=>new Date(n*86400000).toISOString().slice(0,10)
export const localDate=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
export function evaluatePlan(items,tasks,docs,today,admin=true){
 const byId=list=>new Map(list.map(x=>[String(x.id),x]))
 const t=byId(tasks),d=byId(docs),now=day(today)
 const result=new Map()
 for(const x of [...items].sort((a,b)=>a.start.localeCompare(b.start))){
  const task=t.get(x.task),doc=d.get(x.document)
  const missing=(x.task&&!task)||(x.document&&!doc)
  const linked=[]
  if(x.task)linked.push(task?.status==='Closed'?100:0)
  if(x.document)linked.push(doc?.status==='Issued'?100:0)
  const previous=result.get(x.after)
  const blocked=!!x.after&&previous?.actual!==100
  const actual=!admin||missing?null:linked.length?linked.reduce((a,b)=>a+b,0)/linked.length:x.percent
  const planned=Math.max(0,Math.min(100,100*(now-day(x.start)+1)/(day(x.end)-day(x.start)+1)))
  const late=x.end<today&&actual!==100&&actual!==null
  const state=!admin?'Scheduled':missing?'Check link':actual===100?'Complete':blocked?'Waiting':late?'Overdue':x.start>today?'Upcoming':actual?'In progress':'Due'
  result.set(x.key,{...x,taskInfo:task,docInfo:doc,actual,planned,late,blocked,state})
 }
 return items.map(x=>result.get(x.key))
}
export function problem(items,edit){
 if(!edit.title.trim())return 'Enter a name.'
 if(![edit.start,edit.end].every(s=>/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(day(s))&&date(day(s))===s)||edit.end<edit.start)return 'Check the start and finish dates (2000–2099).'
 if(edit.kind==='Deliverable'&&!edit.document)return 'Select the document to deliver.'
 if(!Number.isInteger(edit.percent)||edit.percent<0||edit.percent>100)return 'Use a whole percentage from 0 to 100.'
 if(edit.after&&!items.some(y=>y.key===edit.after&&y.end<edit.start))return 'Start after the predecessor finishes.'
 if(items.some(y=>y.after===edit.key&&y.start<=edit.end))return 'A successor starts before this item finishes. Move it first.'
}
