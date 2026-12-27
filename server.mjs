import http from 'node:http'
import {readFileSync,readdirSync} from 'node:fs'
import {extname} from 'node:path'
import {gzipSync} from 'node:zlib'
import {fragmentDownloads} from './dev-fragments.js'
const api='https://bimchat-api-production.up.railway.app'
const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm','.woff2':'font/woff2'}
const assets=new Map()
for(const file of readdirSync('dist',{recursive:true,withFileTypes:true})){
 if(!file.isFile()||!types[extname(file.name)])continue
 const key='/'+(file.parentPath.replaceAll('\\','/').endsWith('/assets')?'assets/':'')+file.name
 const body=readFileSync(file.parentPath+'/'+file.name)
 assets.set(key,{body,gz:body.length>2048?gzipSync(body):null,mime:types[extname(key)]})
}
if(!assets.has('/index.html'))throw Error('No web build')
let fragments
fragmentDownloads(api).configureServer({middlewares:{use(fn){fragments=fn}}})
http.createServer((req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' https: blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
 res.setHeader('Cache-Control','no-store')
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
 const url=req.url.split('?')[0]
 if(url==='/healthz'){res.writeHead(200,{'Content-Type':'text/plain'}).end('ok');return}
 if(url.startsWith('/local-3d/'))return fragments(req,res,()=>res.writeHead(404).end())
 const f=assets.get(url==='/'?'/index.html':url)
 if(!f){res.writeHead(404).end();return}
 if(url.startsWith('/assets/'))res.setHeader('Cache-Control','public,max-age=31536000,immutable')
 res.setHeader('Content-Type',f.mime)
 res.setHeader('Vary','Accept-Encoding')
 const gzip=f.gz&&/\bgzip\b/.test(req.headers['accept-encoding']||'')
 if(gzip)res.setHeader('Content-Encoding','gzip')
 res.end(gzip?f.gz:f.body)
}).listen(Number(process.env.PORT||8080),process.env.HOST||'0.0.0.0')