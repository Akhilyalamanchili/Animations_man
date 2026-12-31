import {demoCamera} from './browser-camera.js'
import draw from './draw.js'
import source from './draw.js?raw'

import '@fontsource-variable/dm-sans'
import {createElement, X, Sun, Moon, ChevronLeft, ChevronRight, Search,
  Download, RotateCcw, Maximize, Minimize, Play, Pause, Check} from 'lucide'
import {effects, thumbnail, background} from './effects.js'

const icons={X, Sun, ChevronLeft, ChevronRight, Search, Download, RotateCcw, Maximize}
if(location.hash.startsWith('#crowcam=')) history.replaceState(null,'',location.pathname)
const $ = selector => document.querySelector(selector)
document.querySelectorAll('[data-icon]').forEach(el=>el.replaceWith(createElement(icons[el.dataset.icon])))
const video=$('video'), canvas=$('#player canvas'), ctx=canvas.getContext('2d')
const link=$('#save-effect'), play=$('#play'), seek=$('[type=range]')
let current=0, frame, time=0, url, start
let previewEnabled=true
let playing=false

function overlay(id){
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style>
  <canvas width="960" height="540"></canvas><script>
  ${source.split('export default')[0]}
  const ctx=document.querySelector('canvas').getContext('2d')
  function loop(t){draw(ctx,"${id}",t/1000); requestAnimationFrame(loop)}
  requestAnimationFrame(loop)</script>`
  return URL.createObjectURL(new Blob([html],{type:'text/html'}))
}
function clock(t){
  return '0:'+String(Math.floor(t)).padStart(2,'0')
}
function render(){
  // Transparent effects run continuously. The scrubber spans a 10-second sample.
  if(current){
    if(playing)time=(performance.now()-start)/1000
    draw(ctx,effects[current].id,time)
  }
  const duration=current?10:video.duration||8
  const position=current?time%10:video.currentTime
  seek.max=duration
  seek.value=position
  seek.style.setProperty('--progress',100*position/duration+'%')
  $('time').textContent=clock(position)
  $('#duration').textContent=clock(duration)
}
function playback(){
  cancelAnimationFrame(frame)
  if(!previewEnabled) return video.pause()
  play.replaceChildren(createElement(playing?Pause:Play))
  play.ariaLabel=playing?'Pause':'Play'
  if(!current && playing){
    video.play().catch(e=>{
      if(!current && e.name!=='AbortError'){playing=false; playback()}
    })
  }else video.pause()
  start=performance.now()-time*1000
  function tick(){
    render()
    if(playing)frame=requestAnimationFrame(tick)
  }
  tick()
}
function jump(t){
  if(current){
    time=t
    start=performance.now()-t*1000
  }else video.currentTime=t
  render()
}
seek.oninput=()=>jump(+seek.value)
$('#restart').onclick=()=>jump(0)
const player=$('#player')
$('#expand').hidden=!document.fullscreenEnabled
$('#expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():player.requestFullscreen()
document.onfullscreenchange=()=>{
  const full=document.fullscreenElement
  $('#expand').replaceChildren(createElement(full?Minimize:Maximize))
  $('#expand').ariaLabel=full?'Exit fullscreen':'Fullscreen'
}

function choose(index,autoplay=true){
  current=index
  playing=autoplay && previewEnabled
  const {title,id}=effects[current]
  tiles.forEach((tile,i)=>tile.setAttribute('aria-pressed',i===index))
  canvas.style.background=current?background(effects[current]):''
  $('.details h2').textContent=title
  $('small').textContent=cues[id]
  $('#retry').textContent='Add '+title+' to CrowCam'
  $('#transfer').hidden=true
  $('#format').textContent=current?
    'A transparent HTML overlay that loops over your webcam in OBS. Gestures are off.':
    'This looping MP4 demo covers your webcam with a recorded scene. To disappear on your own camera, start the demo camera and use the sign shown below the preview.'
  $('#save-effect span').textContent=current?'Download HTML overlay':'Download MP4 demo'
  $('#instructions').textContent=current?
    'Click + → Browser above the webcam. Enable Local file, browse to '+id+'.html and set width to 960 and height to 540.':
    'Click + → Media Source above the webcam. Select crimson-genjutsu.mp4 and enable Loop.'
  if(url)URL.revokeObjectURL(url)
  link.href=current?(url=overlay(id)):'/crimson-genjutsu.mp4'
  link.download=current?id+'.html':'crimson-genjutsu.mp4'
  $("#online").hidden=!current
  $("#online input").value=new URL("/overlay.html?effect="+id,location.href).href
  $("#copy").textContent="Copy link"
  video.hidden=!!current
  canvas.hidden=!current
  time=0
  if(!current)video.currentTime=0
  playback()
}
play.onclick=()=>{playing=!playing;playback()}

const cues={
  laugh:'Laugh with a wide smile and repeated jaw movement.',
  hearts:'Make a heart with both hands, touching index tips and thumbs.',
  genjutsu:'Hold a finger to your lips to vanish into crows. Lower it, then repeat to return.',
  snow:'Spread the fingers of both hands.',
  stars:'Show two peace signs.',
  petals:'Make an OK sign with each hand.',
  confetti:'Give two thumbs up.',
  rain:'Point both thumbs down.',
  claps:'Clap twice with your hands in view.',
  bubbles:'Show an OK sign and a peace sign.',
  party:'Hold up a fist and a peace sign.',
  fireflies:'Show a thumbs-up and a peace sign.'
}
const search=$('[type=search]')
let group='All'
const tiles=effects.map((effect,i)=>{
  const tile=document.createElement('button')
  const art=document.createElement('span')
  art.append(thumbnail(effect),createElement(Check))
  tile.append(art,effect.title)
  tile.title=cues[effect.id]
  tile.onclick=()=>choose(i)
  $('#list').append(tile)
  return tile
})
const filters=['All','Nature','Reactions','Scenes'].map(name=>{
  const button=document.createElement('button')
  button.textContent=name
  button.onclick=()=>{group=name; filter()}
  $('#filters').append(button)
  return button
})
function filter(){
  const term=search.value.trim().toLowerCase()
  filters.forEach(button=>button.setAttribute('aria-pressed',button.textContent===group))
  tiles.forEach((tile,i)=>{
    const effect=effects[i]
    tile.hidden=(group!=='All' && effect.group!==group)||!effect.title.toLowerCase().includes(term)
  })
  const count=tiles.filter(tile=>!tile.hidden).length
  $('#empty').hidden=count>0
  $('#prev').disabled=$('#next').disabled=!count||(count===1&&!tiles[current].hidden)
}
function step(direction){
  let i=current
  do {i=(i+direction+tiles.length)%tiles.length} while(tiles[i].hidden)
  choose(i)
}
search.oninput=filter
$('#empty button').onclick=()=>{search.value=''; group='All'; filter()}
$('#prev').onclick=()=>step(-1)
$('#next').onclick=()=>step(1)
$('#theme').onclick=()=>{
  const light=document.body.classList.toggle('light')
  $('#theme').replaceChildren(createElement(light?Moon:Sun))
  $('#theme').ariaLabel=light?'Switch to dark mode':'Switch to light mode'
}
demoCamera(enabled=>{
  $('.controls').hidden=!enabled
  player.classList.toggle('live',!enabled)
  $('h1').textContent=enabled?'Preview':'Demo camera'
  previewEnabled=enabled
  playback()
})
filter()
choose(0,false)
$('#copy').onclick=async()=>{
  const field=$('#online input')
  try{
    await navigator.clipboard.writeText(field.value)
    $('#copy').textContent='Copied'
  }catch{
    field.select()
    $('#copy').textContent='Copy manually'
  }
}

const guide=$('#export')
const download=$('#download'),retry=$('#retry'),transfer=$('#transfer')
$('#start-command').textContent='sh start.sh '+location.origin
function showGuide(message=''){
  $('#connection').textContent=message
  $('#online').open=$('#alternatives').open=false
  if(!guide.open) guide.showModal()
  guide.scrollTop=0
}
$('#crow-guide').onclick=()=>showGuide()
download.onclick=retry.onclick=async()=>{
  const {id,title}=effects[current]
  const attempt=current
  download.disabled=retry.disabled=true
  transfer.hidden=false
  transfer.textContent='Adding '+title+' to CrowCam…'
  let message='CrowCam is unreachable. Start the helper on this computer, allow local network access and retry.'
  try{
    const response=await fetch('http://127.0.0.1:47831/effects/'+id,{
      method:'POST',headers:{'X-Motion-Shelf':'1'},credentials:'omit',
      redirect:'error',signal:AbortSignal.timeout(4500)
    })
    const result=await response.json()
    if(!response.ok || result.installed!==id){
      message=result.error||message
      throw Error(message)
    }
    guide.close()
    transfer.hidden=false
    transfer.textContent=title+' added to CrowCam. '+cues[id]
  }catch{
    transfer.hidden=true
    if(current===attempt) showGuide(message)
  }finally{
    download.disabled=retry.disabled=false
  }
}
