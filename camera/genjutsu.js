// Linux canvas adaptation of the flock, return and ink dissolve in
// https://github.com/dark7462/gayabhogaya (Flight.swift and Bridge.m).
import {readFileSync} from 'node:fs'
import {createCanvas, ImageData} from '@napi-rs/canvas'

const kernel=new WebAssembly.Module(readFileSync(new URL('./dissolve.wasm',import.meta.url)))
import {renderBurst,W,H} from '../src/flock.js'
export {W,H,duration,smooth} from '../src/flock.js'
export const burst=(...args)=>renderBurst(kernel,ImageData,...args)
export function expand(bytes,mask=false){
  const src=Buffer.from(bytes,'base64')
  const height=Math.round(Math.sqrt(src.length/(mask?1:3)*9/16))
  const width=height*16/9
  if(!Number.isInteger(width) || src.length!==width*height*(mask?1:3)) throw Error('Invalid frame size')
  const small=createCanvas(width,height), pixels=new ImageData(width,height)
  for(let i=0;i<width*height;i++){
    for(let c=0;c<3;c++) pixels.data[i*4+c]=mask?src[i]:src[i*3+c]
    pixels.data[i*4+3]=255
  }
  small.getContext('2d').putImageData(pixels,0,0)
  const g=createCanvas(W,H).getContext('2d')
  g.drawImage(small,0,0,W,H)
  return g.getImageData(0,0,W,H)
}

// Keep real camera detail away from the missing subject. Only feather the
// estimated plate into a dilated area where the person occluded the room.
export function estimatedRoom(live,data){
  const room=expand(data.room)
  if(!data.holes) return room
  const coverage=expand(data.holes,true).data
  for(let k=0;k<room.data.length;k+=4){
    const opacity=coverage[k]/255
    for(let c=0;c<3;c++)room.data[k+c]=live.data[k+c]+opacity*(room.data[k+c]-live.data[k+c])
  }
  return room
}
