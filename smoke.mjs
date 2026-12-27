import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {setTimeout} from 'node:timers/promises'
const host='127.0.0.1',port=5276
const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,HOST:host,PORT:String(port)},stdio:'inherit'})
const get=path=>fetch('http://'+host+':'+port+path)
try{
 for(let i=0;i<40;i++){if(await get('/healthz').catch(()=>null))break;await setTimeout(100)}
 assert.equal(child.exitCode,null)
 const html=await(await get('/')).text()
 assert(html.includes('BIM Link'))
 for(const [,path] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g))assert.equal((await get(path)).status,200,path)
 for(const path of ['/src/App.jsx','/.env','/package.json','/access/sample.sqlite','/server.mjs','/.git/config'])assert.equal((await get(path)).status,404)
 assert.equal((await get('/local-3d/115/fragment')).status,401)
 console.log('PASS login shell, asset routing, private paths and signed-out 3D access')
}finally{child.kill()}