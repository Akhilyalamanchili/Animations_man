// Linux canvas adaptation of the flock, return and ink dissolve in
// https://github.com/dark7462/gayabhogaya (Flight.swift and Bridge.m).
import {readFileSync} from 'node:fs'
import {createCanvas, ImageData} from '@napi-rs/canvas'

const kernel=new WebAssembly.Module(readFileSync(new URL('./dissolve.wasm',import.meta.url)))
export const W=1280,H=720
export const duration=3.25
const {sin,cos,PI}=Math
export function smooth(lo,hi,t){
  const x=Math.max(0,Math.min(1,(t-lo)/(hi-lo)))
  return x*x*(3-2*x)
}

function bird(g,phase,yaw,bank){
  const c=cos(yaw),s=sin(yaw),cb=cos(bank),sb=sin(bank)
  const project=(x,y,z)=>[x*c-s*(y*sb+z*cb),y*cb-z*sb]
  function polygon(points){
    g.beginPath()
    for(const p of points) g.lineTo(...p)
    g.closePath()
    g.fill()
  }
  function oval(x,y,rx,ry){
    g.beginPath()
    g.ellipse(x,y,rx,ry,0,0,2*PI)
    g.fill()
  }
  function wing(side){
    const p=(x,y,z)=>project(x,y,z*side)
    const reach=.81+.16*cos(phase), y=-.52*sin(phase)-.12,z=.49*reach
    const bend=-.55*sin(phase-.83)
    const arm=[p(.23,0,.04),p(.3,y*.56,z*.48),p(.34,y,z)]
    g.fillStyle=side<0?'#171724':'#090911'
    polygon([...arm,p(-.14,y+.02,z*1.06),p(-.31,y*.54+.06,z*.6),p(-.24,0,0)])
    for(let i=0;i<9;i++){
      g.fillStyle=i%3===0 && side<0?'#171724':'#090911'
      const f=i/8,length=.39+.29*sin(.48+f*3.24),x=.32-f*.5
      const sweep=.08-f*.41-.09*cos(phase)
      g.beginPath()
      g.moveTo(...p(x+.035,y*.91,z*.92))
      g.quadraticCurveTo(...p(x+.09+sweep*.5,y+length*bend*.64,z+length*reach*.70),
        ...p(x+sweep,y+length*bend*1.64,z+length*reach))
      g.quadraticCurveTo(...p(x-.08+sweep*.8,y+length*bend,z+length*reach*.65),
        ...p(x-.08,y*.85,z*.87))
      g.fill()
    }
    if(side>0){
      g.fillStyle='#262634'
      polygon([...arm,p(.22,y+.04,z),p(.2,y*.52,z*.43)])
    }
  }
  wing(-1)
  g.fillStyle='#090911'
  for(let i=-3;i<=3;i++){
    const z=i*.063,x=-.69+Math.abs(z)*.5
    polygon([project(-.12,0,0),project(x,.06,z-.048),project(x,.09,z+.048),project(-.23,.08,0)])
  }
  oval(0,0,.37*c+.055,.127)
  oval(.32*c,-.058,.131,.124)
  polygon([[.34*c,-.126],[.48*c,-.098],[.614*c,-.024],[.31*c,.01]])
  wing(1)
  g.fillStyle='#9691a2'
  oval(.367*c,-.089,.013,.010)
}

function fly(g,b,t,returning){
  const u=(t-b.start)/b.life
  if(u<=0 || u>=1) return
  const a=u*PI, travel=b.feather?u:u*(.79+.21*u)
  const x=b.x+b.dx*travel+sin(a)*sin(b.phase+u*8)*(b.feather?55:34)
  const y=b.y+b.dy*travel-b.arc*sin(a)+(b.feather?0:9*sin(b.phase+u*21))
  if(x< -270||x>W+270||y< -270||y>H+270) return
  const size=b.size*smooth(0,.075,u)*(1+u*(b.size>80?2.3:-.51))
  g.save()
  g.translate(x,y)
  g.globalAlpha=smooth(0,.04,u)*(1-smooth(.69,1,u))
  if(b.feather){
    g.globalAlpha*=.87
    g.rotate(b.phase+u*6+.8*sin(u*14))
    g.scale(size,size*(.21+.75*Math.abs(cos(b.phase+u*14))))
    g.fillStyle='#0c0c17'
    g.beginPath()
    g.moveTo(-.55,0)
    g.quadraticCurveTo(.23,-.29,.55,.06)
    g.quadraticCurveTo(.21,.16,-.55,0)
    g.fill()
  }else{
    g.scale(Math.sign(b.dx)*size,size)
    g.rotate(Math.atan2(b.dy-b.arc*PI*cos(a),Math.abs(b.dx)))
    if(returning) g.scale(-1,1)
    const phase=b.phase+(returning?-1:1)*(t-b.start)*(19-b.size*.04)
    const bank=b.roll+.33*sin(a*2+b.phase)
    if(size>52){
      g.save()
      g.translate(-.18,.035)
      g.globalAlpha*=.17
      bird(g,phase-.25,b.yaw,bank)
      g.restore()
    }
    bird(g,phase,b.yaw,bank)
  }
  g.restore()
}

// Match Swift's wrapping UInt64 arithmetic and draw order. The noise is
// independent of the person, so only build it once for each sampling mode.
const fields=new Map()
function field(fallback){
  if(fields.has(fallback)) return fields.get(fallback)
  let seed=461n
  function random(){
    seed=BigInt.asUintN(64,seed*6364136223846793005n+1442695040888963407n)
    return Number(seed>>32n)/4294967296
  }
  const sites=fallback?Array.from({length:2000},()=>
    (240+Math.floor(random()*480))*W+400+Math.floor(random()*480)):null
  const values=new Float32Array(W*H)
  for(const [step,gain] of [[112,.39],[46,.24],[19,.13],[7,.13]]){
    const cols=Math.floor(W/step)+2
    const noise=Float32Array.from({length:cols*(Math.floor(H/step)+2)},()=>Math.fround(random())-.5)
    for(let y=0;y<H;y++){
      const row=Math.floor(y/step)*cols,fy=(y%step)/step
      for(let x=0;x<W;x++){
        const i=row+Math.floor(x/step),fx=(x%step)/step
        values[y*W+x]+=gain*((noise[i]*(1-fx)+noise[i+1]*fx)*(1-fy)+
          (noise[i+cols]*(1-fx)+noise[i+cols+1]*fx)*fy)
      }
    }
  }
  const vignette=new Float32Array(W*H)
  for(let i=0;i<values.length;i++){
    const y=Math.floor(i/W)/H
    values[i]=Math.max(.27,values[i]+.51)+.25*(1-y)
    vignette[i]=.08+.24*((i%W/(W/2)-1)**2+(2*y-1)**2)
  }
  const draws=Float64Array.from({length:208*11},random)
  const data={edges:values,sites,draws,vignette}
  fields.set(fallback,data)
  return data
}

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

export function burst(live,room,mask,eyes,returning=false){
  let sites=[]
  const out=new ImageData(W,H)
  for(let i=0;i<W*H;i+=7) if(mask.data[i*4]>135) sites.push(i)
  const {edges,draws,vignette,sites:defaultSites}=field(sites.length<200)
  if(defaultSites) sites=defaultSites
  let n=0
  const random=()=>draws[n++]
  const flock=Array.from({length:208},(_,i)=>{
    const feather=i>=78,index=sites[Math.floor(random()*sites.length)]
    const x=index%W,y=Math.floor(index/W),start=edges[index]-.225+random()*.18
    const phase=random()*6.28,yaw=.32+random()*1.06,roll=random()*.78-.39
    const side=random()<.2+.6*x/W?1:-1
    return {x,y,start,feather,phase,yaw,roll,
      dx:side*(feather?70+random()*480:1080+random()*930),
      dy:feather?60+random()*410:-1120+random()*1700,
      arc:feather?80+random()*310:random()*240-56,
      size:feather?9+40*random():26+84*random()**2,
      life:feather?(3.24-start)*(.6+.4*random()):.79+random()*.93}
  }).sort((a,b)=>a.size-b.size)
  const {memory,buffers,dissolve}=new WebAssembly.Instance(kernel).exports
  const stride=W*H*4
  const base=buffers()
  const bytes=new Uint8Array(memory.buffer)
  bytes.set(live.data,base)
  bytes.set(room.data,base+stride)
  bytes.set(mask.data,base+2*stride)
  const result=bytes.subarray(base+3*stride,base+4*stride)
  new Float32Array(memory.buffer,base+4*stride,W*H).set(edges)
  new Float32Array(memory.buffer,base+5*stride,W*H).set(vignette)
  return (g,elapsed,drawBackground)=>{
    const t=returning?duration-elapsed:elapsed
    if(t<=0 || t>=duration){
      g.putImageData(t<=0?live:room,0,0)
      return
    }
    if(t<=1.8){
      dissolve(t)
      out.data.set(result)
    }
    g.putImageData(t>1.8?room:out,0,0)
    drawBackground?.(g,t)
    const flash=smooth(0,.14,t)*(1-smooth(.32,.61,t))
    if(flash && eyes.length===2){
      const r=Math.max(3,Math.min(16,Math.abs(eyes[0][0]-eyes[1][0])*.113))
      g.save()
      g.globalAlpha=flash
      for(const [x,y] of eyes){
        const glow=g.createRadialGradient(x,y,0,x,y,r*3.7)
        glow.addColorStop(0,'#ff0020db')
        glow.addColorStop(1,'#ff002000')
        g.fillStyle=glow
        g.fillRect(x-4*r,y-4*r,r*8,r*8)
        for(const [color,rx,ry] of [['#ff1034',1,.62],['#ffd0ab',.33,.34]]){
          g.fillStyle=color
          g.beginPath()
          g.ellipse(x,y,rx*r,ry*r,0,0,2*PI)
          g.fill()
        }
      }
      g.restore()
    }
    for(const b of flock) fly(g,b,t,returning)
  }
}
