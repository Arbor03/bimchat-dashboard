import {compute} from './estimateEngine.js'
export function compare(before,after){
 if(before.currency!==after.currency)throw Error('Currencies must match')
 const lines=b=>{
  const c=compute(b)
  if(c.errors.length)throw Error('Resolve estimate errors first')
  return new Map(c.rows.filter(r=>r.kind!=='Chapter').map(x=>[x.ref,x]))
 }
 const a=lines(before),b=lines(after)
 return [...new Set([...a.keys(),...b.keys()])].flatMap(ref=>{
  const x=a.get(ref),y=b.get(ref)
  const parts=(a,b,state)=>{
   const qty=((b?.qty||0)-(a?.qty||0))*(a?.rate??b.rate)
   const delta=(b?.amount||0)-(a?.amount||0)
   return {ref,state,name:(b||a).name,unit:(b||a).unit,previous:a?.amount||0,current:b?.amount||0,qty,rate:delta-qty,delta}
  }
  if(x&&y&&(x.unit!==y.unit||x.code!==y.code||x.kind!==y.kind))return [parts(x,null,'Removed'),parts(null,y,'Added')]
  return [parts(x,y,!x?'Added':!y?'Removed':x.name!==y.name||x.qty!==y.qty||x.rate!==y.rate?'Changed':'Same')]
 })
}
export function prices(matrix){
 const header=['code','description','edition','unit','currency','price']
 const order=header.map(k=>matrix[0]?.findIndex(x=>String(x).trim().toLowerCase()===k))
 if(order.some(i=>!(i>=0)))throw Error('Use columns Code, Description, Edition, Unit, Currency, Price')
 const seen=new Set()
 const rows=matrix.slice(1).filter(a=>a.some(x=>x!=null&&x!=='')).map((row,i)=>{
  const [code,name,edition,unit,currency,raw]=order.map(j=>String(row[j]??'').trim())
  const rate=Number(raw.replace(',','.'))
  if(!code||code.length>60||!unit||unit.length>30||!name||name.length>400||edition.length>128||seen.has(code)||!raw||!Number.isFinite(rate)||rate<0||!/^[a-z]{3}$/i.test(currency))throw Error('Invalid or duplicate line '+(i+2))
  seen.add(code);return {code,name,edition,unit,currency:currency.toUpperCase(),rate}
 })
 if(!rows.length||rows.length>5000)throw Error('Expected 1–5000 items')
 return rows
}
export function checkModel(rows,rules){
 const failures=[],seen=rules.map(()=>0)
 let checks=0,count=0
 for(const r of rows){
  let bad=false
  rules.forEach((rule,j)=>{
   const {category,key,op,value,severity}=rule
   if(category!=='*'&&r.category.toLowerCase()!==category.toLowerCase())return
   checks++;seen[j]++
   const v=Object.hasOwn(r.values,key)?r.values[key]:null
   const present=v!=null&&String(v).trim()!==''
   if(present&&(op==='Required'||op==='Equals'&&String(v)===value||op==='Contains'&&String(v).includes(value)||op==='Min'&&+v>=+value||op==='Max'&&+v<=+value))return
   bad=true;failures.push([r.category,r.id,key,op+' '+value,String(v??'Missing'),severity])
  })
  if(bad)count++
 }
 return {checks,count,failures,unused:rules.filter((_,j)=>!seen[j])}
}
export function phaseReport(p,rows){
 const people=new Map()
 for(const row of rows)people.set(row.email,(people.get(row.email)||0)+row.seconds/3600)
 const actual=[...people.values()].reduce((a,b)=>a+b,0)
 return {...p,actual,variance:actual-p.hours,cost:actual*p.rate,planned:p.hours*p.rate,people:[...people]}
}
