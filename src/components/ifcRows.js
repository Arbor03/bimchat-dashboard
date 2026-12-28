import {IfcAPI,IFCRELDEFINESBYPROPERTIES,IFCRELDEFINESBYTYPE} from 'web-ifc'
export async function extract(bytes,locate){
 const api=new IfcAPI()
 await api.Init(locate,true)
 const id=api.OpenModel(bytes)
 if(id<0)throw Error('Invalid IFC')
 try{
  const all=new Map(),get=x=>api.GetLine(id,x.value)
  for(const type of api.GetIfcEntityList(id)){
   if(!api.IsIfcElement(type))continue
   const elements=api.GetLineIDsWithType(id,type)
   for(let j=0;j<elements.size();j++){
    const n=elements.get(j),e=api.GetLine(id,n)
    all.set(n,{category:api.GetNameFromTypeCode(type),id:e.GlobalId?.value||'#'+n,values:{Name:e.Name?.value,Tag:e.Tag?.value,Description:e.Description?.value,GlobalId:e.GlobalId?.value,ObjectType:e.ObjectType?.value}})
   }
  }
  for(const type of [IFCRELDEFINESBYTYPE,IFCRELDEFINESBYPROPERTIES]){
   const links=api.GetLineIDsWithType(id,type)
   for(let j=0;j<links.size();j++){
    const rel=api.GetLine(id,links.get(j)),fields=Object.create(null)
    const linkedType=rel.RelatingType?get(rel.RelatingType):null
    const sets=linkedType?linkedType.HasPropertySets:[rel.RelatingPropertyDefinition]
    for(const ref of sets||[]){
     if(!ref?.value)continue
     const s=get(ref)
     for(const k of s.HasProperties||s.Quantities||[]){
      const prop=get(k),v=prop.NominalValue||Object.entries(prop).find(([key])=>key.endsWith('Value'))?.[1]
      if(v?.value!=null)fields[s.Name.value+'.'+prop.Name.value]=v.value
     }
    }
    for(const ref of rel.RelatedObjects||[])if(all.has(ref.value)){
     const row=all.get(ref.value)
     if(linkedType)row.typeCategory=api.GetNameFromTypeCode(linkedType.type)
     const store=linkedType?'typeValues':'instanceValues'
     Object.assign(row[store]??=Object.create(null),fields)
     Object.assign(row.values,fields)
    }
   }
  }
  if(!all.size)throw Error('No IFC elements found')
  return [...all.values()]
 }finally{api.CloseModel(id)}
}
