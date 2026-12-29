import {createElement, CheckCircle2, CircleAlert} from 'lucide'

const $=selector=>document.querySelector(selector)
const meetingTips=[
  ['Open More options → Settings → Video. Under Camera, choose CrowCam.', 'https://support.google.com/a/users/answer/12018158?hl=en'],
  ['In your meeting, open the arrow next to Video and select CrowCam from the camera list.', 'https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0068908'],
  ['Open Settings → Devices. In the camera menu, choose CrowCam.', 'https://support.microsoft.com/en-us/teams/notifications-settings/manage-your-device-settings-in-microsoft-teams'],
  ['Open the app’s video settings and choose CrowCam as your camera.']
]
const drivers={
  ready:'CrowCam driver ready',
  activate:'Approve the system prompt when you start CrowCam.',
  unknown:'The driver will be checked when you start.',
  missing:'Install v4l2loopback for this Linux kernel, then refresh.',
  occupied:'CrowCam needs video10. Another virtual camera configuration is using the driver.',
  permission:'Your Linux user needs write access to CrowCam.'
}
function remember(key,value){
  try{
    if(value!==undefined) localStorage.setItem('motion.'+key,value)
    return localStorage.getItem('motion.'+key)
  }catch{return null}
}

export function setupCamera({local,endpoint,toggle}){
  const dialog=$('#setup'),panel=$('#direct-help'),checks=$('#checks')
  const source=$('#source'),scan=$('#rescan'),start=$('#setup-start')
  const monitor=$('#monitor'),feed=$('#feed'),app=$('#meeting-app')
  const info=$('#local-info'),status=$('#setup-status')
  let selected=remember('webcam')||'', current='off', available=false, request
  const showTip=()=>{
    const [tip,href]=meetingTips[app.selectedIndex]
    const [before,after]=tip.split('CrowCam')
    const name=document.createElement('b')
    name.textContent='CrowCam'
    $('#app-tip').replaceChildren(before,name,after)
    if(href){
      const a=document.createElement('a')
      a.href=href
      a.target='_blank'
      a.rel='noopener'
      a.textContent='Help'
      $('#app-tip').append(' ',a)
    }
  }
  app.value=remember('meeting')||'Google Meet'
  if(app.selectedIndex<0) app.selectedIndex=0
  app.onchange=()=>{remember('meeting',app.value);showTip()}
  showTip()

  function check(message,ok){
    const row=document.createElement('p')
    row.className=ok?'pass':'attention'
    row.append(createElement(ok?CheckCircle2:CircleAlert),message)
    checks.append(row)
  }
  function update(phase,message){
    current=phase
    const running=current!=='off',live=current==='live'
    source.disabled=running || !source.options.length
    scan.disabled=running
    start.disabled=!running && (!available || !source.value)
    start.classList.toggle('stop',running)
    start.textContent=live?'Stop camera':running?'Cancel':'Start virtual camera'
    monitor.hidden=!live
    $('#finish').hidden=!live
    if(dialog.open && live && feed.parentNode!==monitor) monitor.append(feed)
    if(!live && feed.parentNode===monitor) $('#player').prepend(feed)
    status.textContent=message || (live?'CrowCam is live. Try two thumbs up for confetti.':
      'Video stays on this computer. No audio is captured. Apps using CrowCam can see your feed.')
  }
  function populate(data){
    if(!data.linux) return offline()
    panel.hidden=false
    checks.replaceChildren()
    source.replaceChildren()
    for(const cam of data.inputs){
      const option=new Option(cam.name+' ('+cam.id+')',cam.id)
      option.disabled=!cam.allowed
      source.add(option)
    }
    const chosen=data.inputs.find(c=>c.id===selected && c.allowed) || data.inputs.find(c=>c.allowed)
    source.value=chosen?.id||''
    if(!chosen) check(data.inputs.length?'Allow your Linux user to access the webcam.':'Connect a webcam, then click Refresh.',false)
    if(!data.ffmpeg) check('Install FFmpeg to enable video output.',false)
    check(drivers[data.driver],data.driver==='ready')
    check(data.gestures?'Gesture files installed':'Gesture files missing. Run the Linux starter to enable effects.',data.gestures)
    available=!!chosen && data.ffmpeg && ['activate','ready','unknown'].includes(data.driver)
    update(current,current==='off'?undefined:status.textContent)
  }
  function offline(){
    panel.hidden=true
    info.textContent='Automatic gestures need the local Linux app. On Windows or macOS, use OBS for looping effects.'
    $('#starter').open=true
    $('#obs').open=true
  }
  function inspect(){
    if(!local) return offline()
    request?.close()
    available=false
    panel.hidden=false
    source.replaceChildren()
    checks.replaceChildren()
    info.textContent='Checking this computer…'
    update(current,current==='off'?undefined:status.textContent)
    scan.disabled=true
    const ws=request=new WebSocket(endpoint)
    const timer=setTimeout(()=>ws.close(),5000)
    ws.onopen=()=>ws.send('inspect')
    ws.onmessage=event=>{
      if(request!==ws) return
      const {setup}=JSON.parse(event.data)
      if(!setup) return
      request=null
      ws.close()
      info.textContent=''
      populate(setup)
    }
    ws.onclose=()=>{
      clearTimeout(timer)
      if(request===ws){
        request=null
        offline()
      }
    }
  }
  function open(){
    dialog.showModal()
    dialog.scrollTop=0
    inspect()
  }
  $('#guide').onclick=$('#configure').onclick=open
  scan.onclick=inspect
  source.onchange=()=>{
    selected=source.value
    remember('webcam',selected)
  }
  start.onclick=()=>{
    if(current==='off') source.onchange()
    toggle.click()
  }
  $('#finish').onclick=()=>dialog.close()
  dialog.onclose=()=>{
    if(location.hash==='#camera-setup') history.replaceState(null,'',location.pathname+location.search)
    request?.close()
    request=null
    if(feed.parentNode===monitor) $('#player').prepend(feed)
  }
  const followLink=()=>{
    if(location.hash==='#camera-setup' && !dialog.open) open()
  }
  window.addEventListener('hashchange',followLink)
  queueMicrotask(followLink)
  return {update,selected:()=>selected}
}
