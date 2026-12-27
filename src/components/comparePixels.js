// Compare equally sized, opaque PDF rasters. Keep unchanged linework neutral.
export function comparePixels(before,after,changesOnly=false){
 if(before.length!==after.length)throw Error('Mismatched rasters')
 let added=0,removed=0,recolored=0
 for(let i=0;i<after.length;i+=4){
  const r=after[i],g=after[i+1],b=after[i+2]
  const dr=before[i]-r,dg=before[i+1]-g,db=before[i+2]-b
  const delta=Math.max(Math.abs(dr),Math.abs(dg),Math.abs(db))
  if(delta<16){
   const gray=changesOnly?255:Math.round(110+.57*(.3*r+.59*g+.11*b))
   after[i]=after[i+1]=after[i+2]=gray
  }else{
   const ink=dr*3+dg*6+db
   const opacity=Math.min(1,.48+delta/230)
   // Near-equal brightness with changed hue.
   const color=Math.abs(ink)<40?[130,48,195]:ink>0?[0,133,80]:[212,35,57]
   if(ink>=40)added++
   else if(ink<=-40)removed++
   else recolored++
   for(let j=0;j<3;j++)after[i+j]=255-(255-color[j])*opacity
  }
 }
 return {added,removed,recolored}
}
