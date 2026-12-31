import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {library,port} from './library.js'
import {cameraSetup,selectCamera} from './devices.js'
import {reactions} from './reactions.js'
import {fileURLToPath} from 'node:url'

const origin=process.argv[2]
if(!origin) throw Error('Use the start command shown in CrowCam setup.')
const setup=cameraSetup()
if(setup.driver!=='ready') throw Error('Enable CrowCam on /dev/video10 using the setup guide. Check your Linux video permissions.')
if(!setup.ffmpeg || !setup.gestures) throw Error('Install FFmpeg and run sh start.sh from the extracted CrowCam folder.')
const input=selectCamera()
let live=false,tracking=false,session
const file=fileURLToPath(new URL('../installed-effects.json',import.meta.url))
const {server,installed}=library(origin,file,()=>live && tracking)
let preview,controls
function showPreview(){
  if(preview || !live) return
  // Read the processed output. Never open the physical webcam a second time.
  preview=spawn('/usr/bin/ffplay',[
    '-hide_banner','-loglevel','error','-an','-window_title','CrowCam — Live preview',
    '-x','800','-y','450','-framedrop','-vf','hflip','-f','v4l2','-i','/dev/video10'
  ],{stdio:['ignore','ignore','inherit']})
  preview.once('error',()=>console.error('Install ffplay to see your video. CrowCam is still running.'))
  preview.once('close',code=>{
    preview=null
    if(live && code!==null) console.log('Preview closed. CrowCam stays live. Type p and press Enter to reopen.')
  })
}
function stop(message){
  live=false
  controls?.close()
  preview?.kill()
  if(message) console.error(message)
  session?.stop()
  server.close()
  server.closeAllConnections()
  process.exitCode=message?1:0
}
server.on('error',error=>stop(error.code==='EADDRINUSE'?'CrowCam is already running. Close the other helper first.':error.message))
server.listen(port,'127.0.0.1',()=>{
  console.log('Starting CrowCam for '+origin+'. Press Ctrl+C to stop the camera.')
  session=reactions({
    input,enabled:id=>installed.has(id),
    onState(message){
      if(message.includes('unavailable')) return stop(message)
      if(message.startsWith('Watching')){
        if(!tracking) console.log('Gesture detector ready. Use Download in Motion Shelf to add signs.')
        tracking=true
      }else console.log(message)
    },
    onLive(){
      if(live) return
      live=true
      console.log('CrowCam is live. Select it in the meeting camera menu.')
      showPreview()
      if(process.stdin.isTTY){
        controls=createInterface({input:process.stdin,terminal:false})
        controls.on('line',line=>{if(line.trim().toLowerCase()==='p') showPreview()})
      }
    },
    onError:stop
  })
  session.mode('auto')
})
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>stop())
