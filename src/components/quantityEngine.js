const defaults={name:'Insulated pipe',currency:'EUR',layers:[
 ['Mineral wool','30 mm','0'],['Elastomeric insulation','20 mm','0'],['Metal cladding','1 mm','0']],
 formulas:[['Pipe length','Length','m','0'],['Outer finish','PI() * OuterDiameter * Length','m²','0'],['Supports','CEIL(Length / (2 m)) + 1','pcs','0']]}
function calc(source,vars){
 if(source.length>400)throw Error('Formula is too long')
 const parts=source.match(/\[[^\]\n]+\]|(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|>=|<=|<>|!=|==|[^\s]/g)||[]
 let at=0
 const peek=()=>parts[at],take=()=>parts[at++],expect=t=>{if(take()!==t)throw Error('Expected '+t)}
 function atom(){
  const t=take()
  if(!t)throw Error('Incomplete formula')
  if(t==='('){const x=expr(0);expect(')');return x}
  if(t==='-'||t==='+')return (t==='-'?-1:1)*expr(4)
  if(/^[\d.]/.test(t)){
   const units={mm:.001,cm:.01,m:1}
   return Number(t)*(Object.hasOwn(units,peek())?units[take()]:1)
  }
  if(peek()==='('){
   take();const args=[]
   if(peek()!==')'){args.push(expr(0));while(peek()===','){take();args.push(expr(0))}}
   expect(')')
   const f=t.toUpperCase(),[x,y,z]=args
   const nearInt=v=>Math.abs(v-Math.round(v))<=8*Number.EPSILON*Math.max(1,Math.abs(v))?Math.round(v):v; const funcs={PI:[0,()=>Math.PI],ROUND:[2,()=>Math.round(x*10**y)/10**y],ABS:[1,()=>Math.abs(x)],SQRT:[1,()=>Math.sqrt(x)],CEIL:[1,()=>Math.ceil(nearInt(x))],FLOOR:[1,()=>Math.floor(nearInt(x))],IF:[3,()=>x?y:z],MIN:[-1,()=>Math.min(...args)],MAX:[-1,()=>Math.max(...args)],SUM:[-1,()=>args.reduce((a,b)=>a+b,0)],AND:[-1,()=>+args.every(Boolean)],OR:[-1,()=>+args.some(Boolean)]}
   if(!Object.hasOwn(funcs,f))throw Error('Unknown function '+t)
   const [n,run]=funcs[f];if(n===-1?!args.length:n!==args.length)throw Error('Check arguments for '+f)
   return run()
  }
  const k=t.startsWith('[')?t.slice(1,-1):t
  if(!Object.hasOwn(vars,k)||!Number.isFinite(vars[k]))throw Error('Missing or ambiguous parameter '+k)
  return vars[k]
 }
 function expr(min){
  let a=atom();const prec={'=':1,'==':1,'!=':1,'<>':1,'>':1,'<':1,'>=':1,'<=':1,'+':2,'-':2,'*':3,'/':3,'^':4}
  while(Object.hasOwn(prec,peek())&&prec[peek()]>=min){
   const op=take(),b=expr(prec[op]+(op==='^'?0:1))
   switch(op){
    case '+':a+=b;break;case '-':a-=b;break;case '*':a*=b;break;case '/':if(!b)throw Error('Division by zero');a/=b;break;case '^':a**=b;break;
    case '>':a=+(a>b);break;case '<':a=+(a<b);break;case '>=':a=+(a>=b);break;case '<=':a=+(a<=b);break;
    case '=':case '==':a=+(a===b);break;default:a=+(a!==b)
   }
  }
  return a
 }
 const result=expr(0)
 if(at!==parts.length)throw Error('Unexpected '+peek())
 if(!Number.isFinite(result))throw Error('Invalid number or division by zero')
 return result
}

function field(ref,name,expr,unit='pcs',rate='0',kind='Component'){return {ref,name,expr,unit,rate,kind}}
function fresh(){return {name:'New schedule',ids:[],currency:'EUR',filter:'',fields:[field('Q1','Count','1')],rules:[]}}
function pipeTemplate(old,id){
 const s=fresh();s.name=old.name;s.ids=[id];s.currency=old.currency;s.fields=[]
 function add(...args){s.fields.push(field(...args))}
 function virtual(ref,expr,unit='m'){add(ref,ref,expr,unit,'0','Variable')}
 let d='OutsideDiameter',th=[],vol=[]
 old.layers.forEach(([name,f,price],i)=>{
  let n=i+1,t='Layer'+n,o='OD'+n
  virtual(t,f);th.push(t)
  virtual(o,d+' + 2 * '+t)
  add('Area'+n,name,'IF('+t+' > 0, PI() * '+o+' * Length, 0)','m²',price)
  virtual('Volume'+n,'PI() / 4 * ('+o+'^2 - '+d+'^2) * Length','m³');vol.push('Volume'+n)
  s.rules.push({name:name+' thickness',left:t,op:'>=',right:'0',tol:'0',severity:'Error'})
  d=o
 })
 virtual('OuterDiameter',d)
 virtual('TotalThickness',th.length?'SUM('+th.join(', ')+')':'0')
 old.formulas.forEach(([n,f,u,r],i)=>add('Q'+(i+1),n,f,u,r))
 if(th.length){
  add('TotalVolume','Layer volume','SUM('+vol.join(', ')+')','m³')
  s.rules.push({name:'Insulation thickness',left:'TotalThickness',op:'=',right:'Insulation',tol:'0.01 mm',severity:'Warning'})
 }
 return s
}
function readBook(raw,id){
 if(!raw)return {version:2,index:0,sets:[fresh()]}
 const x=JSON.parse(raw)
 if(x.version===2&&x.sets?.[x.index])return x
 if(x.layers&&x.formulas)return {version:2,index:0,sets:[pipeTemplate(x,id)]}
 throw Error('Unsupported schedule version')
}
function evaluate(row,s,types){
 const vars=Object.assign(Object.create(null),types[row.tid],row.vals,{Count:1,ElementId:row.id,CategoryId:row.cid})
 for(const k of Object.keys(row.vals))if(k.startsWith('Instance.'))vars['Pipe.'+k.slice(9)]=vars[k]
 const values=[],issues=[]
 let cost=0
 function value(expr,name){try{return calc(expr,vars)}catch(e){throw Error(name+' • '+e.message)}}
 if(s.filter.trim()&&!value(s.filter,'Filter'))return null
 for(const f of s.fields){
  if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(f.ref)||Object.hasOwn(vars,f.ref)||!f.name.trim())throw Error('Invalid or duplicate reference / empty name • '+f.ref)
  const q=value(f.expr,f.ref)
  vars[f.ref]=q;values.push(q)
  if(f.kind==='Component'){
   if(!f.unit.trim()||!Number.isFinite(+f.rate)||+f.rate<0||!Number.isFinite(q*f.rate))throw Error('Check unit or price • '+f.ref)
   cost+=q*f.rate
  }
 }
 const checks=s.rules.map(r=>{
  const a=value(r.left,r.name),b=value(r.right,r.name),t=value(r.tol,r.name)
  if(t<0||!r.name.trim())throw Error('Check rule name and tolerance')
  const delta=a-b,eps=8*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b)),limit=t+eps
  const pass=({'=':Math.abs(delta)<=limit,'!=':Math.abs(delta)>limit,'>=':delta>=-limit,'<=':delta<=limit,'>':delta>limit,'<':delta< -limit})[r.op]
  if(!pass)issues.push(r.severity+' • '+r.name)
  return {a,b,t,delta,pass}
 })
 return {row,values,checks,issues,cost}
}

export {calc,evaluate,field,fresh}
