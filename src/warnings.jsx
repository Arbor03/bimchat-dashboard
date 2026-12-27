import {createRoot} from 'react-dom/client'
import Warnings from './components/Warnings'
const root=createRoot(document.getElementById('root'))
const info=document.getElementById('info')
let callback=null
if(location.origin==='https://warnings.bimlink.invalid'&&window.chrome?.webview){
 const bridge=window.chrome.webview
 const send=(body,cb)=>{callback=cb;bridge.postMessage(body)}
 bridge.addEventListener('message',({data})=>{
  info.textContent=data.message||''
  if(data.live)root.render(<Warnings key={data.live.model} {...data} send={send}/>)
  if(data.checked){const next=callback;callback=null;next?.()}
  if(data.closed)root.unmount()
 })
 bridge.postMessage({op:'ready'})
}
