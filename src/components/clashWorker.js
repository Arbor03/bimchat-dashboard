import init from 'manifold-3d'
import wasm from 'manifold-3d/manifold.wasm?url'
import {scan} from './clashEngine.js'
self.onmessage=async({data})=>{
 try{
  const lib=await init({locateFile:()=>wasm})
  lib.setup()
  const output=scan(lib,data.rows,data.minimum,(i,n)=>self.postMessage({progress:'Checking '+(i+1)+' / '+n+' pairs'}))
  self.postMessage({output})
 }catch(e){self.postMessage({error:e.message||'Geometry check failed'})}
}
