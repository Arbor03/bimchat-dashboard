import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate'
const xml=v=>String(v??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const tag=(key,v)=>'<'+key+'>'+xml(v)+'</'+key+'>'
const uid=()=>crypto.randomUUID()
export function bcf(issues){
 const files={'bcf.version':strToU8('<Version VersionId="2.1"><DetailedVersion>2.1</DetailedVersion></Version>')}
 for(const i of issues){
  const guid=uid(),root=i.id+'/'
  const components=i.pair.map(a=>'<Component IfcGuid="'+xml(a.guid)+'">'+tag('OriginatingSystem','BIM Link')+tag('AuthoringToolId',a.element)+'</Component>').join('')
  const view='<VisualizationInfo Guid="'+guid+'"><Components><Selection>'+components+'</Selection><Visibility DefaultVisibility="true"/></Components></VisualizationInfo>'
  const comments=i.history.map(h=>'<Comment Guid="'+uid()+'">'+tag('Date',h.at)+tag('Author',h.by)+tag('Comment',h.action+' '+(h.note||''))+'</Comment>').join('')
  files[root+'markup.bcf']=strToU8('<Markup><Topic Guid="'+xml(i.id)+'" TopicType="Clash" TopicStatus="'+xml(i.management)+'">'+tag('Title',i.title)+tag('CreationDate',i.createdAt)+tag('CreationAuthor',i.createdBy)+(i.assignee?tag('AssignedTo',i.assignee):'')+tag('Description',i.geometry.status+' · '+i.pair.map((a,j)=>a.file+' v'+i.geometry.versions[j]).join(' / '))+'</Topic>'+comments+'<Viewpoints Guid="'+guid+'"><Viewpoint>viewpoint.bcfv</Viewpoint></Viewpoints></Markup>')
  files[root+'viewpoint.bcfv']=strToU8(view)
 }
 return zipSync(files)
}
export function parseBCF(bytes){
 let size=0,count=0
 if(bytes.length>16000000)throw Error('BCF limit 16 MB')
 const files=unzipSync(bytes,{filter:e=>{
  if(!/^(bcf\.version|[^/]+\/(markup\.bcf|[^/]+\.bcfv))$/i.test(e.name))return false
  size+=e.originalSize
  if(++count>1501||size>16000000||e.originalSize>1000000)throw Error('Archive too large')
  return true
 }})
 function parse(k){
  if(!Object.hasOwn(files,k))throw Error('Missing BCF file')
  const s=strFromU8(files[k])
  if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('Unsupported XML')
  const doc=new DOMParser().parseFromString(s,'application/xml')
  if(doc.querySelector('parsererror'))throw Error('Malformed XML')
  return doc
 }
 if(parse('bcf.version').documentElement.getAttribute('VersionId')!=='2.1')throw Error('Expected BCF 2.1')
 const topics=[]
 for(const key of Object.keys(files).filter(k=>k.endsWith('/markup.bcf'))){
  const doc=parse(key),topic=doc.querySelector('Topic'),file=doc.querySelector('Viewpoints > Viewpoint')?.textContent
  const title=topic?.querySelector('Title')?.textContent?.trim(),id=topic?.getAttribute('Guid')
  if(!title||!id||!/^[\da-f-]{36}$/i.test(id))throw Error('Missing topic identity')
  const guids=file&&!/[\\/]/.test(file)?[...new Set([...parse(key.replace('markup.bcf',()=>file)).querySelectorAll('Selection Component')].map(x=>x.getAttribute('IfcGuid')).filter(x=>/^[\w$]{22}$/.test(x)))]:[]
  const note=['BCF',id,topic.getAttribute('TopicStatus'),topic.querySelector('Description')?.textContent,...Array.from(doc.querySelectorAll('Comment > Comment'),x=>x.textContent)].join(' ').replace(/[\x00-\x1f]/g,' ').slice(0,300).trim()
  topics.push({id,title:title.slice(0,240),note,guids})
 }
 if(!topics.length)throw Error('No topics')
 return topics
}
export function reportRows(info){
 const model=id=>info.models.find(x=>x.id===id)?.name||id
 return [['Issue','Geometry','Decision','Model A','Revit ID A','Model B','Revit ID B','Responsible model','Discipline','Assignee','History'],...info.issues.map(i=>[i.title,i.geometry.status,i.management,...i.pair.flatMap((a,j)=>[model(a.file)+' v'+i.geometry.versions[j],a.element]),model(i.owner?.model||i.target),i.owner?.discipline||'',i.assignee||'',i.history.map(h=>h.at+' '+h.by+' · '+h.action+' '+(h.note||'')).join('\n')])]
}
