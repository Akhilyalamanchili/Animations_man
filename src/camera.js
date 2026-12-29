import {setupCamera} from './setup.js'
import {createElement, Video, Square} from 'lucide'

export function cameraControls(preview){
  const toggle=document.querySelector('#camera')
  const room=document.querySelector('#room-photo')
  const plain=document.querySelector('#plain')
  const status=document.querySelector('#camera-status')
  const image=document.querySelector('#feed')
  const controls=document.querySelector('.controls')
  const player=document.querySelector('#player')
  const tracking=document.querySelector('#tracking')
  let socket, url
  const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname) && location.protocol==='http:'

  const endpoint='ws://'+location.host+'/motion-camera'
  const setup=setupCamera({local,endpoint,toggle})
  function reset(message){
    document.querySelector("#configure").hidden=false
    socket?.close()
    socket=null
    if(url) URL.revokeObjectURL(url)
    image.removeAttribute('src')
    image.hidden=true
    controls.hidden=false
    player.classList.remove('live')
    room.hidden=true
    plain.hidden=true
    tracking.hidden=true
    tracking.textContent=''
    plain.setAttribute('aria-pressed','false')
    plain.textContent='Webcam only'
    toggle.replaceChildren(createElement(Video), 'Start virtual camera')
    toggle.classList.remove('stop')
    status.textContent=message || (!local?'Set up CrowCam on Linux or use OBS Studio with your meeting app.':'Live effects respond to gestures and laughter. Your webcam is processed locally without audio. Apps using CrowCam can see the output.')
    setup.update('off',message)
    preview(true)
  }
  room.onclick=()=>{
    if(socket?.readyState===WebSocket.OPEN) socket.send('room')
  }
  plain.onclick=()=>{
    if(socket?.readyState!==WebSocket.OPEN) return
    const pause=plain.getAttribute('aria-pressed')!=='true'
    plain.setAttribute('aria-pressed',pause)
    plain.textContent=pause?'Resume detection':'Webcam only'
    room.hidden=pause
    socket.send(pause?'plain':'auto')
  }
  toggle.onclick=()=>socket ? reset() : start()
  function start(){
    const ws=socket=new WebSocket(endpoint)
    toggle.classList.add('stop')
    toggle.replaceChildren(createElement(Square),'Stop camera')
    status.textContent='Connecting to CrowCam…'
    setup.update('starting',status.textContent)
    ws.onopen=()=>{
      const source=setup.selected()
      if(socket===ws) ws.send(source?'start:'+source:'auto')
    }
    ws.onmessage=event=>{
      if(ws!==socket) return
      if(event.data instanceof Blob){
        if(url) URL.revokeObjectURL(url)
        url=URL.createObjectURL(new Blob([event.data],{type:'image/jpeg'}))
        image.src=url
        image.hidden=false
        return
      }
      const message=JSON.parse(event.data)
      if(message.error) return reset(message.error)
      if(message.tracking){
        tracking.textContent=message.tracking
        if(player.classList.contains('live')) setup.update('live',message.tracking)
      }
      if(message.status){
        status.textContent=message.status
        setup.update('starting',message.status)
      }
      if(message.live){
        preview(false)
        controls.hidden=true
        room.hidden=false
        plain.hidden=false
        tracking.hidden=false
        player.classList.add('live')
        setup.update('live',tracking.textContent || undefined)
        status.textContent='Live • Select CrowCam in your meeting. Keep this tab open.'
      }
    }
    ws.onclose=()=>{
      if(socket===ws) reset('Camera disconnected. Start the local Motion Shelf server and try again.')
    }
  }
  window.addEventListener('pagehide',()=>{if(socket) reset()})
  toggle.hidden=!local
  if(!local) document.querySelector('#configure').classList.add('primary')
  document.querySelector('#camera-bar').hidden=false
  reset()
  // Never start capture from an embedded page or a background tab.
  if(local && window.top===window && location.hash!=='#camera-setup'){
    function startVisible(){
      if(document.hidden) return
      document.removeEventListener('visibilitychange',startVisible)
      if(!socket && location.hash!=='#camera-setup') start()
    }
    document.addEventListener('visibilitychange',startVisible)
    startVisible()
  }
}
