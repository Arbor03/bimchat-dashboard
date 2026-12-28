import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate'
export function normalizeWorkbook(bytes){
 let total=0
 const files=unzipSync(bytes,{filter:e=>{
  if(!/^(xl\/(workbook\.xml|_rels\/workbook.xml.rels|styles.xml|sharedStrings.xml|worksheets\/[^/]+\.xml)|\[Content_Types\]\.xml|_rels\/.rels)$/.test(e.name))return false
  total+=e.originalSize
  if(total>24000000)throw Error('Workbook too large.')
  return true
 }})
 for(const key of Object.keys(files)){
  if(!key.startsWith('xl/worksheets/'))continue
  const xml=strFromU8(files[key])
  if(/<f[\s>]|<!DOCTYPE|<!ENTITY/.test(xml))throw Error('Use plain cells without formulas.')
  // Revit writes indented XML. The spreadsheet reader expects inline strings without text nodes before <is> and <t>.
  files[key]=strToU8(xml.replace(/>\s+<(is|t)(?=[ >])/g,'><$1'))
 }
 return zipSync(files,{level:0})
}
