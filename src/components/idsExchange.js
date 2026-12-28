const ns='http://standards.buildingsmart.org/IDS',xs='http://www.w3.org/2001/XMLSchema'
const escapeXml=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const simple=v=>'<simpleValue>'+escapeXml(v)+'</simpleValue>'
export function toIds(rules,name){
 if(!rules.length)throw Error('Select at least one rule.')
 if(rules.some(r=>r.prefix||r.fields[2]!=='Text'))throw Error('IDS exchange supports text properties without prefix conditions. Use Excel for the full set.')
 const specs=rules.flatMap(({fields:f})=>f[5].split(/[,;]/).map(entity=>{
  const values=f[8].split('|').map(v=>v.trim()).filter(Boolean)
  const value=values.length===0?'':values.length===1?simple(values[0]):'<xs:restriction base="xs:string">'+values.map(v=>'<xs:enumeration value="'+escapeXml(v)+'"/>').join('')+'</xs:restriction>'
  return '<specification name="'+escapeXml(f[0]+'.'+f[6])+'" ifcVersion="IFC4"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name>'+simple(entity.trim().toUpperCase())+'</name></entity></applicability><requirements><property cardinality="'+(f[7]==='Yes'?'required':'optional')+'"><propertySet>'+simple(f[0])+'</propertySet><baseName>'+simple(f[6])+'</baseName>'+(value?'<value>'+value+'</value>':'')+'</property></requirements></specification>'
 }))
 return '<?xml version="1.0" encoding="UTF-8"?><ids xmlns="'+ns+'" xmlns:xs="'+xs+'"><info><title>'+escapeXml(name)+'</title></info><specifications>'+specs.join('')+'</specifications></ids>'
}
export function fromIds(xml){
 const ok=x=>{if(!x)throw Error('Unsupported IDS. Use IFC4, optional entity applicability and simple text property requirements only.')}
 ok(!/<!DOCTYPE|<!ENTITY/i.test(xml))
 const root=new DOMParser().parseFromString(xml,'application/xml').documentElement
 const child=(p,n)=>{const list=[...p.children].filter(v=>v.localName===n&&v.namespaceURI===ns);ok(list.length===1);return list[0]}
 const simpleText=node=>{ok(node.children.length===1);const v=child(node,'simpleValue');ok(!v.children.length&&v.textContent.trim());return v.textContent.trim()}
 ok(root.namespaceURI===ns&&root.localName==='ids')
 const rows=new Map()
 for(const spec of child(root,'specifications').children){
  ok(spec.localName==='specification'&&spec.getAttribute('ifcVersion')==='IFC4'&&spec.children.length===2)
  const app=child(spec,'applicability'),entity=child(app,'entity')
  ok(app.children.length===1&&entity.children.length===1&&app.getAttribute('minOccurs')==='0'&&app.getAttribute('maxOccurs')==='unbounded')
  const cat=simpleText(child(entity,'name'))
  ok(/^IFC[A-Z0-9]+$/.test(cat))
  const req=child(spec,'requirements')
  ok(req.children.length)
  for(const p of req.children){
   const card=p.getAttribute('cardinality')||'required'
   ok(p.namespaceURI===ns&&p.localName==='property'&&!p.hasAttribute('dataType')&&['required','optional'].includes(card))
   const set=simpleText(child(p,'propertySet')),prop=simpleText(child(p,'baseName'))
   let values=[]
   if(p.children.length!==2){
    ok(p.children.length===3)
    const value=child(p,'value'),node=value.firstElementChild
    ok(node&&value.children.length===1)
    if(node.localName==='simpleValue')values=[simpleText(value)]
    else{
     ok(node.namespaceURI===xs&&node.localName==='restriction'&&node.getAttribute('base')==='xs:string'&&node.children.length)
     values=[...node.children].map(x=>{ok(x.namespaceURI===xs&&x.localName==='enumeration');return x.getAttribute('value')})
    }
    ok(values.every(v=>v&&v===v.trim()&&!v.includes('|')))
   }
   const kind=cat.endsWith('TYPE')?'Type':'Instance'
   const k=JSON.stringify([set,prop])
   const fields=[set,prop,'Text',kind,'*',cat,prop,card==='required'?'Yes':'No',values.join('|'),'Identity Data','']
   if(rows.has(k)){
    const prev=rows.get(k).fields
    ok(prev[3]===kind&&prev[7]===fields[7]&&prev[8]===fields[8])
    prev[5]=[...new Set([...prev[5].split(','),cat])].join(',')
   }else rows.set(k,{fields,phase:'',discipline:'',prefix:'',severity:'Error'})
  }
 }
 ok(rows.size&&rows.size<=1000)
 return [...rows.values()]
}
