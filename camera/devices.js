import {accessSync,constants,existsSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {release} from 'node:os'

function accessible(path,flags){
  try {accessSync(path,flags);return true} catch {return false}
}
const deviceRoot='/sys/class/video4linux'
export function cameras(root=deviceRoot,dev='/dev'){
  if(!existsSync(root)) return []
  const inputs=[]
  for(const id of readdirSync(root)){
    if(!/^video\d+$/.test(id) || id==='video10') continue
    try{
      const entry=root+'/'+id
      // USB cameras also expose a metadata node and loopbacks expose outputs.
      if(realpathSync(entry).includes('/virtual/') ||
        readFileSync(entry+'/index','utf8').trim()!=='0') continue
      const name=readFileSync(entry+'/name','utf8').trim()
      const allowed=accessible(dev+'/'+id,constants.R_OK|constants.W_OK)
      inputs.push({id,name,allowed})
    }catch{ /* Unplugged during discovery. */ }
  }
  return inputs.sort((a,b)=>Number(a.id.slice(5))-Number(b.id.slice(5)))
}

export function cameraSetup(){
  const linux=process.platform==='linux'
  const inputs=cameras()
  const ffmpeg=accessible('/usr/bin/ffmpeg',constants.X_OK)
  const python=fileURLToPath(new URL('../../.venv/bin/python',import.meta.url))
  const model=fileURLToPath(new URL('../../face_landmarker.task',import.meta.url))
  const gestures=accessible(python,constants.X_OK) && existsSync(model)
  const entry=deviceRoot+'/video10'
  let driver='missing'
  if(existsSync(entry)){
    driver='occupied'
    try{
      if(realpathSync(entry).includes('/virtual/video4linux/') &&
        readFileSync(entry+'/name','utf8').trim()==='CrowCam'){
        driver=accessible('/dev/video10',constants.W_OK)?'ready':'permission'
      }
    }catch{ /* A device may be removed during discovery. */ }
  }else if(existsSync('/sys/module/v4l2loopback')){
    driver='occupied'
  }else if(linux && existsSync('/usr/bin/pkexec') && existsSync('/usr/bin/modprobe')){
    try{
      if(readFileSync('/lib/modules/'+release()+'/modules.dep','utf8').includes('v4l2loopback.ko')) driver='activate'
    }catch{driver='unknown'}
  }
  return {linux,inputs,ffmpeg,gestures,driver}
}

export function selectCamera(id,inputs=cameras()){
  const input=id ? inputs.find(item=>item.id===id) : inputs.find(item=>item.allowed)
  if(!input) throw Error('Webcam not found. Connect it and refresh Camera setup.')
  if(!input.allowed) throw Error('Allow camera access for your Linux user, then refresh Camera setup.')
  return '/dev/'+input.id
}
