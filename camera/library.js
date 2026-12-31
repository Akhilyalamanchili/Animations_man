import {createServer} from 'node:http'
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {effects} from '../src/effects.js'

const valid=new Set(effects.map(effect=>effect.id))
export const port=47831

// The site can enable bundled effects only. No camera or file access over HTTP.
export function library(origin,file,ready){
  const site=new URL(origin)
  if(site.origin!==origin || !(site.protocol==='https:' ||
    (site.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(site.hostname)))){
    throw Error('Pass the exact HTTPS site origin or a localhost development origin.')
  }
  const installed=new Set(existsSync(file)?JSON.parse(readFileSync(file,'utf8')).filter(id=>valid.has(id)):[])
  const server=createServer((req,res)=>{
    const finish=(code,data)=>{res.writeHead(code);res.end(JSON.stringify(data))}
    if(req.headers.host!=='127.0.0.1:'+server.address().port || req.headers.origin!==origin)
      return finish(403)
    res.setHeader('Access-Control-Allow-Origin',origin)
    res.setHeader('Access-Control-Allow-Methods','POST')
    res.setHeader('Access-Control-Allow-Headers','X-Motion-Shelf')
    res.setHeader('Access-Control-Allow-Private-Network','true')
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json')
    const id=req.url.match(/^\/effects\/([a-z]+)$/)?.[1]
    if(!valid.has(id)) return finish(404)
    if(req.method==='OPTIONS') return finish(204)
    if(req.method!=='POST'||req.headers['x-motion-shelf']!=='1') return finish(403)
    if(!ready()) return finish(503,{error:'CrowCam is not ready. Check the helper terminal and retry.'})
    if(!installed.has(id)){
      try{
        writeFileSync(file+'.tmp',JSON.stringify([...installed,id]),{mode:0o600})
        renameSync(file+'.tmp',file)
        installed.add(id)
      }catch{return finish(500,{error:'Could not save the effect. Check the CrowCam folder permissions.'})}
    }
    finish(200,{installed:id})
  })
  return {server,installed}
}
