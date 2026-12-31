import draw from './draw.js'

export function demoCamera(preview,loadTracker=()=>import('./browser-tracking.js')){
  const video=document.querySelector('#demo-video')
  const canvas=document.querySelector('#demo-effects')
  const button=document.querySelector('#camera')
  const status=document.querySelector('#camera-status')
  const ctx=canvas.getContext('2d')
  let frame,tracker,session=0,running=false

  function stop(message){
    session++
    running=false
    cancelAnimationFrame(frame)
    video.srcObject?.getTracks().forEach(track=>track.stop())
    video.srcObject=null
    tracker?.close()
    tracker=null
    video.hidden=canvas.hidden=true
    button.textContent='Start demo camera'
    button.classList.remove('stop')
    status.textContent=message
    preview(true)
  }
  function paint(time){
    ctx.clearRect(0,0,canvas.width,canvas.height)
    try{
      tracker.paint(time)
      frame=requestAnimationFrame(paint)
    }catch(error){
      console.error(error)
      stop('Gesture detection stopped. Start the demo again to retry.')
    }
  }
  button.onclick=async()=>{
    if(running) return stop('Demo stopped. Choose an effect to see its sign.')
    if(!navigator.mediaDevices?.getUserMedia)
      return stop('Open the HTTPS site or localhost to use your webcam.')
    const current=++session
    running=true
    button.textContent='Stop demo'
    button.classList.add('stop')
    status.textContent='Waiting for camera permission…'
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false})
      if(current!==session) return stream.getTracks().forEach(track=>track.stop())
      video.srcObject=stream
      stream.getVideoTracks()[0].onended=()=>{if(current===session) stop('Camera disconnected.')}
      await video.play()
      if(current!==session) return
      preview(false)
      video.hidden=canvas.hidden=false
      status.textContent='Loading gesture detection on this device…'
      const {createTracker}=await loadTracker()
      if(current!==session) return
      const next=await createTracker(video,canvas,draw,status)
      if(current!==session) return next.close()
      tracker=next
      tracker.reset()
      frame=requestAnimationFrame(paint)
    }catch(error){
      if(current!==session) return
      console.error(error)
      stop(({NotAllowedError:'Allow camera access in browser and system settings, then retry.',
        NotFoundError:'No webcam found. Connect a camera and retry.',
        NotReadableError:'Close other apps using the webcam and retry.'})[error.name]||
        'Could not start detection. Check the connection and retry.')
    }
  }
  window.addEventListener('pagehide',()=>{if(running) stop('Demo stopped.')})
}
