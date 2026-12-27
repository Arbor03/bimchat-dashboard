import {createRoot} from 'react-dom/client'
import Register from './components/Register'
const root=createRoot(document.getElementById('root'))
if(location.origin==='https://review.bimlink.invalid'&&window.chrome?.webview){
 window.chrome.webview.addEventListener('message',({data})=>{
  root.render(<Register {...data} refreshTasks={()=>{}}/>)
 },{once:true})
 window.chrome.webview.postMessage('ready')
}
