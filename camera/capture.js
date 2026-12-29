// Drain FFmpeg independently of the renderer. At most one frame is in use,
// one is ready to replace it, and one is being assembled from pipe chunks.
import {parentPort,workerData} from 'node:worker_threads'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'

const {width,height,webcam,defaults,input:device='/dev/video0'}=workerData
const bytes=width*height*4
let current=new ArrayBuffer(bytes), spare=new ArrayBuffer(bytes), latest
let busy=false,closed=false,offset=0,reader,rateGuard
const deliver=buffer=>{
  busy=true
  parentPort.postMessage(buffer,[buffer])
}
function complete(){
  const done=current
  current=latest ?? spare ?? new ArrayBuffer(bytes)
  spare=null
  latest=null
  if(busy) latest=done
  else deliver(done)
}
function stop(){
  closed=true
  rateGuard?.stdin.end()
  reader?.kill('SIGKILL')
  parentPort.close()
}
parentPort.on('message',buffer=>{
  if(!buffer) return stop()
  spare=buffer
  busy=false
  if(latest){
    deliver(latest)
    latest=null
  }
})

function open(input,retry){
  let received=false
  reader=spawn('/usr/bin/ffmpeg',[...defaults,...input,'-an','-vf',
    `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`,
    '-fps_mode','passthrough','-threads','1','-f','rawvideo','-pix_fmt','rgba',
    '-flush_packets','1','pipe:1'],{stdio:['ignore','pipe','inherit']})
  reader.once('error',stop)
  reader.once('close',()=>{
    if(closed) return
    if(retry && !received) {
      offset=0
      return open(['-f','v4l2','-i',device],false)
    }
    stop()
  })
  reader.stdout.on('data',chunk=>{
    while(!closed && chunk.length){
      const size=Math.min(bytes-offset,chunk.length)
      new Uint8Array(current,offset,size).set(chunk.subarray(0,size))
      offset+=size
      chunk=chunk.subarray(size)
      if(offset===bytes){
        if(!received && !webcam){
          rateGuard=spawn('/bin/sh',[fileURLToPath(new URL('./frame-rate.sh',import.meta.url)),device],
            {stdio:['pipe','ignore','inherit']})
          rateGuard.on('error',()=>{})
        }
        received=true
        offset=0
        complete()
      }
    }
  })
}
// This webcam supplies just 8 fps in 720p YUYV, but 30 fps in MJPEG.
open(webcam ?? ['-f','v4l2','-input_format','mjpeg','-video_size',`${width}x${height}`,
  '-framerate','30','-threads','1','-probesize','32','-analyzeduration','0','-i',device],!webcam)
