// Use the real gesture worker and compositor with a synthetic meeting plate.
// The two halves of the source are the camera frame and the empty room.
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {writeFileSync} from 'node:fs'
import {burst,duration,expand,W,H} from './genjutsu.js'
import {track} from './reactions.js'

const source=await loadImage('camera/demo-plate.png')
const canvas=createCanvas(W,H), g=canvas.getContext('2d')
function frame(panel){
  const half=source.height/2
  g.drawImage(source,0,half*panel,source.width,half,0,0,W,H)
  return g.getImageData(0,0,W,H)
}
const room=frame(1),live=frame(0)
const tracking=createCanvas(640,360)
tracking.getContext('2d').drawImage(canvas,0,0,640,360)
const jpeg=tracking.toBuffer('image/jpeg',90)
const data=await new Promise((resolve,reject)=>{
  const worker=track((id,result)=>{
    if(id==='genjutsu') finish(result)
  },msg=>console.log(msg))
  const sample=setInterval(()=>worker.sample(jpeg,1),84)
  const timeout=setTimeout(()=>finish(null),12000)
  function finish(result){
    clearInterval(sample)
    clearTimeout(timeout)
    worker.stop()
    if(result) resolve(result)
    else reject(Error('The gesture worker could not locate the subject.'))
  }
})
console.log('Tracked eyes',data.eyes)
const mask=expand(data.mask,true)
const out=burst(live,room,mask,data.eyes),back=burst(live,room,mask,data.eyes,true)
const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgba',
  '-s',W+'x'+H,'-r','30','-i','-','-pix_fmt','yuv420p','-c:v','libx264','-crf','16',
  '-movflags','+faststart','public/crimson-genjutsu.mp4'],{stdio:['pipe','inherit','inherit']})
for(let i=0;i<240;i++){
  const t=i/30
  if(t<4) out(g,t-.35)
  else back(g,t-(8-duration-.35))
  if(i===27)writeFileSync('public/crimson-genjutsu.jpg',canvas.toBuffer('image/jpeg',94))
  if(!ff.stdin.write(Buffer.from(canvas.data())))await once(ff.stdin,'drain')
}
ff.stdin.end()
process.exitCode=(await once(ff,'exit'))[0]
