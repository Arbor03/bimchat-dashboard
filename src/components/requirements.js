export const columns=['Pset','Parameter','Data type','Scope','Categories','IFC entities','IFC property','Required','Allowed values','Group','GUID']
const extra=['Phase','Discipline','Prefix','Severity']
const parts=v=>v.split(/[,;]/).map(x=>x.trim().toLowerCase())
const key=x=>JSON.stringify([x.fields[0],x.fields[6],x.phase,x.discipline]).toLowerCase()
export function fromMatrix(matrix){
 const header=matrix[0]?.map(x=>String(x??'').trim().toLowerCase())||[]
 const indices=[...columns,...extra].map(k=>header.indexOf(k.toLowerCase()))
 if(indices.slice(0,11).includes(-1))throw Error('Use Project-Psets.xlsx from Parameter Manager. All 11 columns are required.')
 const rows=matrix.slice(1).filter(r=>r.some(v=>String(v??'').trim())).map((row,i)=>{
  const values=indices.map(j=>String(row[j]??'').trim())
  const f=values.slice(0,11)
  f[6]||=f[1]
  if(f.slice(0,8).some(v=>!v)||!['Yes','No'].includes(f[7])||!['Instance','Type'].includes(f[3]))throw Error('Check row '+(i+2))
  return {fields:f,phase:values[11],discipline:values[12],prefix:values[13],severity:values[14]||'Error'}
 })
 if(!rows.length||rows.length>1000)throw Error('Use 1–1,000 rows.')
 return rows
}
export function mergeRules(old,items){
 const map=new Map(old.map(x=>[key(x),x])),seen=new Set()
 for(const item of items){
  const id=key(item)
  if(seen.has(id))throw Error('Duplicate property: '+item.fields[0]+'.'+item.fields[6])
  seen.add(id)
  const previous=map.get(id)
  const f=[...item.fields]
  if(previous?.fields[10]&&!f[10])f[10]=previous.fields[10]
  if(previous?.fields[10]&&f[10].toLowerCase()!==previous.fields[10].toLowerCase())throw Error('GUID conflict: '+f[1])
  map.set(id,{...item,fields:f})
 }
 return [...map.values()]
}
export function matrixFor(rules,pm){
 if(pm&&new Set(rules.map(r=>[r.fields[0],r.fields[6]].join('.').toLowerCase())).size!==rules.length)throw Error('Select one phase and discipline to avoid duplicate properties.')
 if(pm&&rules.some(r=>r.fields[4]==='*'))throw Error('Map each IFC rule to a Revit category first.')
 return [pm?columns:[...columns,...extra],...rules.map(x=>pm?x.fields:[...x.fields,x.phase,x.discipline,x.prefix,x.severity])]
}
export function checkInformation(rows,rules,mode){
 const findings=[],summary=[]
 let passed=0,unknown=0,failed=0
 for(const rule of rules){
  const [pset,name,type,scope,cats,entities,prop,required,allowed,,guid]=rule.fields
  const ifc=mode==='IFC',attr=ifc?pset+'.'+prop:name
  const targets=parts(ifc?entities:cats)
  const valid=allowed.split('|').map(x=>x.trim()).filter(Boolean)
  const stats={key:pset+'.'+prop,passed:0,failed:0,unknown:0}
  for(const row of rows){
   const isType=scope==='Type'
   const cat=ifc&&isType?row.typeCategory:row.category
   if(!cat||!(targets.includes(cat.toLowerCase())||(!ifc&&mode==='Revit'&&targets.includes('*'))))continue
   const values=isType?row.typeValues:row.instanceValues
   const observed=values||{}
   const available=Object.hasOwn(observed,attr)
   const value=available?observed[attr]:null
   const raw=String(value??'').trim()
   let why=''
   if(!available&&(mode==='Snapshot'||mode==='Revit'&&row.coverage&&!row.coverage.has(scope+'/'+name)))why='Not exported'
   else if(guid&&mode==='Revit'&&available&&row.guids?.[scope]?.[name]?.toLowerCase()!==guid.toLowerCase())why='GUID mismatch'
   else if(!raw){if(required==='Yes')why=available?'Empty value':'Missing property'}
   else if(valid.length&&!valid.includes(raw))why='Outside allowed values'
   else if(rule.prefix&&!raw.startsWith(rule.prefix))why='Wrong prefix'
   else if(type==='Integer'&&!/^[+-]?\d+$/.test(raw))why='Expected integer'
   else if(type==='Yes/No'&&!/^(true|false|yes|no|0|1|t|f)$/i.test(raw))why='Expected Yes/No'
   else if(['Number','Length','Area','Volume'].includes(type)&&!Number.isFinite(Number(raw.replace(',','.'))))why='Expected number'
   if(!why){passed++;stats.passed++;continue}
   if(why==='Not exported'){unknown++;stats.unknown++}else{failed++;stats.failed++}
   findings.push([row.id,row.category,stats.key,name,why,raw,why==='Not exported'?'Unknown':rule.severity,rule.phase,rule.discipline])
  }
  summary.push(stats)
 }
 return {summary,findings,passed,failed,unknown,unmatched:summary.filter(x=>!(x.passed+x.failed+x.unknown)).length}
}
export function readAudit(x,project){
 if(x.format!=='BIMLink.Parameters.1'||x.project!==project||!Number.isInteger(x.model)||!Array.isArray(x.rows)||x.rows.length<1||x.rows.length>25000)throw Error('Use a Parameter Manager audit for this project.')
 const ids=new Set()
 for(const r of x.rows){
  if(!Number.isSafeInteger(r.id)||r.id<1||ids.has(r.id)||typeof r.category!=='string'||!r.category||!r.instanceValues||!r.typeValues||!r.guids)throw Error('Invalid audit row')
  ids.add(r.id)
 }
 if(!Array.isArray(x.definitions)||x.definitions.length>1000)throw Error('Missing parameter definitions.')
 for(const r of x.rows)r.coverage=new Set(x.definitions.filter(a=>parts(a[4]).includes(r.category.toLowerCase())).map(a=>a[3]+'/'+a[1]))
 return x
}
