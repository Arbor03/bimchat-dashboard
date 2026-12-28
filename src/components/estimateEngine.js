import {calc} from './quantityEngine.js'
export const reports=['Bill of quantities','Unpriced BOQ','Quantity takeoff','Price list','Unit price analysis','Cost summary']
export const columns=['No.','Code','Description','Unit','Quantity','Rate','Amount','Source']
export const defaults={paper:'A4',orientation:'portrait',color:'#184574',font:9,decimals:3,columns:columns.slice(0,-1),report:reports[0],company:'',header:'',footer:'',cover:false,sign:true,logo:'',title:''}
export const blank=()=>({name:'New estimate',currency:'EUR',client:'',author:'',notes:'',settings:defaults,rows:[]})
export function line(rows,kind){
 const n=Math.max(0,...rows.map(r=>Number(r.ref.slice(1))||0))+1
 return {ref:'Q'+n,kind,code:'',name:'',unit:kind==='Percentage'?'%':kind==='Lump sum'?'LS':'pcs',qty:1,rate:0,expr:kind==='Percentage'?'Subtotal':'',parts:[],level:1}
}
const round=v=>Math.round((v+Number.EPSILON)*100)/100
export function compute(b){
 const vars=Object.create(null),stack=[],counts=[0],rows=[],errors=[]
 let total=0
 for(const row of b.rows){
  const r={...row}
  rows.push(r)
  try{
   if(!r.name.trim())throw Error('Description required')
   if(r.kind==='Chapter'){
    if(r.level>stack.length+1)throw Error('Missing parent chapter')
    stack.length=r.level-1
    counts.length=r.level
    r.amount=0
    stack.push(r)
   }
   counts[counts.length-1]++
   r.no=counts.join('.')
   if(r.kind==='Chapter'){counts.push(0);continue}
   vars.Subtotal=total
   if(r.kind==='Calculated')r.qty=calc(r.expr,vars)
   if(r.kind==='Percentage')r.rate=calc(r.expr||'Subtotal',vars)/100
   if(r.kind==='Lump sum')r.qty=1
   if(r.kind==='Composite'){
    if(!r.parts.length||r.parts.some(p=>!p.name.trim()||p.qty===''||p.rate===''))throw Error('Complete the unit price breakdown')
    r.rate=round(r.parts.reduce((a,p)=>a+p.qty*p.rate,0))
   }
   if([r.qty,r.rate].some(v=>v===''||!Number.isFinite(+v)))throw Error('Check quantity and rate')
   r.qty=+r.qty;r.rate=+r.rate
   r.amount=round(r.qty*r.rate)
   if(!Number.isSafeInteger(Math.round(r.amount*100)))throw Error('Amount out of range')
   vars[r.ref]=r.qty;vars['Cost_'+r.ref]=r.amount
   total=round(total+r.amount)
   stack.forEach(x=>x.amount=round(x.amount+r.amount))
  }catch(e){r.error=e.message;errors.push(r.ref+' · '+e.message)}
 }
 return {rows,total,errors}
}
export function report(b){
 const {rows,total,errors}=compute(b),s=b.settings,i=reports.indexOf(s.report)
 if(errors.length)throw Error(errors[0])
 const allowed=[[0,1,2,3,4,5,6,7],[0,1,2,3,4,7],[0,1,2,3,4,7],[0,1,2,3,5],[0,1,2,3,4,5,6],[0,2,6]][i]
 const cols=allowed.map(n=>columns[n]).filter(c=>c==='Description'||s.columns.includes(c)||i===5&&c==='Amount')
 const data=[]
 function push(r,bold=false){
  const a=[r.no,r.code,r.name,r.unit,r.qty,r.rate,r.amount,r.source?r.source.file+' / '+r.source.schedule+' v'+r.source.version+' / '+r.source.ref:r.kind]
  data.push({bold,values:cols.map(c=>a[columns.indexOf(c)]??'')})
 }
 const seen=new Set()
 for(const r of rows){
  if(r.kind==='Chapter'){
   if(i!==3&&i!==4)push({no:r.no,name:r.name,amount:r.amount},true)
  }else if(i===5){
   if(!r.no.includes('.'))push(r)
  }else if(i===4){
   if(r.kind==='Composite'){
    push({...r,qty:1,amount:r.rate},true)
    for(const p of r.parts)push({...p,name:'    '+p.name,qty:+p.qty,rate:+p.rate,amount:round(p.qty*p.rate)})
   }
  }else{
   if(i===3){
    if(r.kind==='Percentage')continue
    const key=JSON.stringify([r.code,r.name,r.unit,r.rate])
    if(seen.has(key))continue
    seen.add(key)
   }
   push(r)
  }
 }
 if(!data.length)throw Error(i===4?'Add a composite item for unit price analysis':'No report items')
 if((i===0||i===5)&&cols.includes('Amount'))push({name:'Total · '+b.currency,amount:total},true)
 return {cols,data}
}
export const format=(v,c,s)=>typeof v==='number'?v.toLocaleString('en-GB',{minimumFractionDigits:c==='Amount'?2:0,maximumFractionDigits:c==='Amount'?2:c==='Rate'?6:s.decimals}):v
export function definition(b,project,version){
 const {cols,data}=report(b),s=b.settings,color=s.color,title=s.title||s.report
 const meta=[project,b.name,version,b.client].filter(Boolean).join('   /   ')
 const heading={text:title,fontSize:18,bold:true,color,margin:[0,0,0,6]}
 const style=(text,bold,fillColor,alignment)=>({text,bold,fillColor,alignment,margin:[1,3,1,3]})
 const body=[cols.map(c=>({...style(c,true,color,'left'),color:'#ffffff'})),...data.map((r,i)=>r.values.map((v,j)=>style(format(v,cols[j],s),r.bold,r.bold?'#e1ecf6':i%2?'#f6f8fb':'#ffffff',typeof v==='number'?'right':'left')))]
 const weights=cols.map(c=>c==='Description'?34:c==='Source'?20:c==='Unit'||c==='No.'?7:13)
 return {pageSize:s.paper,pageOrientation:s.orientation,pageMargins:[32,80,32,56],defaultStyle:{fontSize:s.font},
 header:()=>({columns:[...(s.logo?[{image:s.logo,fit:[96,42],width:105}]:[]),{text:s.company,bold:true,color,fontSize:14},{text:s.header,alignment:'right'}],margin:[32,18,32,0]}),
 footer:(n,m)=>({columns:[{text:s.footer},{text:version+'   •   '+n+' / '+m,alignment:'right',width:120}],margin:[32,12],color}),
 content:[...(s.cover?[{stack:[heading,{text:meta,fontSize:14},{text:b.author,margin:[0,24]}],margin:[0,120],pageBreak:'after'}]:[]),
 heading,{text:meta,margin:[0,0,0,14]},
 {table:{headerRows:1,widths:weights.map(x=>100*x/weights.reduce((a,v)=>a+v,0)+'%'),body},layout:'noBorders'},
 ...(s.report==='Unpriced BOQ'||s.report==='Quantity takeoff'?[]:[{text:b.notes,margin:[0,14]}]),
 ...(s.sign?[{unbreakable:true,margin:[0,32,0,0],columns:['Prepared by   '+b.author+'   __________','Approved by   _____________']}]:[])]}
}
export async function pdfBlob(b,project,version){
 const def=definition(b,project,version)
 const pdf=(await import('pdfmake/build/pdfmake.js')).default
 pdf.vfs=(await import('pdfmake/build/vfs_fonts.js')).default
 return new Promise((resolve,reject)=>{try{pdf.createPdf(def).getBlob(resolve)}catch(e){reject(e)}})
}
export async function excel(b,project,version){
 const {cols,data}=report(b),s=b.settings
 const write=(await import('write-excel-file')).default
 const cells=(values,bold=false)=>values.map(value=>({value,type:typeof value==='number'?Number:String,fontWeight:bold?'bold':'normal',...(bold?{backgroundColor:s.color,color:'#ffffff'}:{})}))
 await write([cells([s.company,s.header]),cells([s.title||s.report,b.name,project,version,b.client]),cells(cols,true),...data.map(r=>cells(r.values,r.bold)),cells([s.footer,b.author])],{fileName:b.name+' - '+s.report+'.xlsx',columns:cols.map(c=>({width:c==='Description'?48:20}))})
}
