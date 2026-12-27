import * as T from 'three'
export const palette={Added:'#008c54',Removed:'#db3849',Modified:'#ed820c',Moved:'#176ae6',Unchanged:'#93a4b7',Unmatched:'#8054b9'}

// Versions are matched by stable IFC GlobalId. Compare geometry in metres,
// relative to each bounding centre so a translation does not change shape.
export function shape(parts,frame){
 const bounds=new T.Box3(),meshes=[]
 const v=new T.Vector3()
 for(const {positions,indices,transform} of parts){
  if(!positions?.length)continue
  const matrix=new T.Matrix4().multiplyMatrices(frame,new T.Matrix4().fromArray(transform.elements||transform))
  const points=new Float64Array(positions.length)
  for(let j=0;j<points.length;j+=3){
   v.fromArray(positions,j).applyMatrix4(matrix)
   v.toArray(points,j);bounds.expandByPoint(v)
  }
  meshes.push({points,indices})
 }
 if(bounds.isEmpty())return null
 const center=bounds.getCenter(new T.Vector3())
 const faces=[]
 for(const {points,indices} of meshes){
  const vertices=[]
  for(let i=0;i<points.length;i+=3){
   v.fromArray(points,i).sub(center).multiplyScalar(1000).round()
   vertices.push([v.x,v.y,v.z].join(','))
  }
  const at=k=>vertices[indices?.length?indices[k]:k]
  for(let k=0;k<(indices?.length||vertices.length);k+=3)faces.push([at(k),at(k+1),at(k+2)].sort().join('/'))
 }
 return {meshes,center,bounds,signature:faces.sort().join(';')}
}
export function compare(before,after){
 const index=items=>{
  const map=new Map()
  for(const x of items)if(x.guid)map.set(x.guid,map.has(x.guid)?null:x)
  return map
 }
 const left=index(before),right=index(after),rows=[]
 for(const item of after){
  const old=left.get(item.guid)
  const delta=old?item.center.clone().sub(old.center):null
  const kind=!item.guid||!right.get(item.guid)||old===null?'Unmatched':!old?'Added':
    old.signature!==item.signature?'Modified':delta.length()>.001?'Moved':'Unchanged'
  rows.push({...item,kind,old,delta})
 }
 for(const old of before){
  if(!old.guid||!left.get(old.guid)||right.get(old.guid)===null)rows.push({...old,kind:'Unmatched'})
  else if(!right.has(old.guid))rows.push({...old,kind:'Removed'})
 }
 return rows
}
