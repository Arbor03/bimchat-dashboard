import {extract} from './ifcRows'
import wasm from 'web-ifc/web-ifc.wasm?url'
self.onmessage=async e=>{
 try{postMessage({rows:await extract(new Uint8Array(e.data),()=>new URL(wasm,self.location.href).href)})}
 catch(err){postMessage({error:err.message||'Unable to read IFC'})}
}
