import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocketServer, WebSocket } from 'ws'
import { cameraSetup, selectCamera } from './devices.js'
import { reactions } from './reactions.js'

const run=promisify(execFile)
const valid=new Set(['plain','auto'])
const device='/sys/class/video4linux/video10'

async function prepare(signal,notify){
  if(process.platform!=='linux'||!existsSync('/usr/bin/ffmpeg'))
    throw Error('Direct output needs Linux and FFmpeg. Camera setup includes the OBS option.')
  if(!existsSync(device) && !existsSync('/sys/module/v4l2loopback')){
    notify('Approve the system prompt to enable CrowCam.')
    try{
      await run('/usr/bin/pkexec',['/usr/bin/modprobe','v4l2loopback','video_nr=10',
        'card_label=CrowCam','exclusive_caps=1'],{signal,timeout:90000})
    }catch{
      throw Error('Camera activation failed or was cancelled. Check that v4l2loopback is installed and try again.')
    }
    for(let i=0;i<30&&!existsSync('/dev/video10');i++) await wait(100,undefined,{signal})
  }
  if(!existsSync(device)||!realpathSync(device).startsWith('/sys/devices/virtual/video4linux/')||
    readFileSync(device+'/name','utf8').trim()!=='CrowCam')
    throw Error('CrowCam is unavailable on video10. Check Camera setup for alternatives.')
}

export function trusted(request){
  const {host,origin}=request.headers
  return /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)
    && origin==='http://'+host
    && ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(request.socket.remoteAddress)
}

export function attachCamera(server){
  const sockets=new WebSocketServer({noServer:true,maxPayload:128})
  let owner
  server.httpServer.on('upgrade',(request,socket,head)=>{
    if(request.url!=='/motion-camera') return
    if(!trusted(request)) return socket.destroy()
    sockets.handleUpgrade(request,socket,head,ws=>sockets.emit('connection',ws))
  })
  server.httpServer.on('close',()=>{
    for(const ws of sockets.clients) ws.terminate()
    sockets.close()
  })
  sockets.on('connection',ws=>{
    const abort=new AbortController()
    let stream, selected, live=false, alive=true
    const send=message=>{if(ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify(message))}
    const fail=error=>{send({error});ws.close()}
    const ping=setInterval(()=>{
      if(!alive) return ws.terminate()
      alive=false
      ws.ping()
    },4000)
    ws.on('pong',()=>{alive=true})
    ws.on('error',()=>ws.terminate())
    ws.on('close',()=>{
      clearInterval(ping)
      abort.abort()
      stream?.stop()
      if(owner===ws) owner=null
    })
    ws.on('message',async data=>{
      const command=data.toString()
      if(command==='inspect') return send({setup:cameraSetup()})
      const start=command.match(/^start:(video[0-9]+)$/)
      const id=start?'auto':command
      if(id==='room' && owner===ws) return stream?.captureRoom()
      if(!valid.has(id)) return fail('Unknown camera mode.')
      if(owner && owner!==ws) return fail('Stop CrowCam in the other tab first.')
      selected=id
      if(owner===ws) return stream?.mode(id)
      owner=ws
      try{
        const input=selectCamera(start?.[1])
        await prepare(abort.signal,status=>send({status}))
        if(ws.readyState!==WebSocket.OPEN) return
        send({status:'Starting CrowCam…'})
        stream=reactions({
          input,
          onState:tracking=>send({tracking}),
          onPreview:jpeg=>{
            if(ws.readyState===WebSocket.OPEN && ws.bufferedAmount<150000) ws.send(jpeg)
          },
          onLive:()=>{
            if(!live) send({live:true})
            live=true
          },
          onError:fail
        })
        stream.mode(selected)
      }catch(error){
        if(!abort.signal.aborted) fail(error.message)
      }
    })
  })
}
