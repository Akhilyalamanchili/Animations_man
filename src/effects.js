import draw from './draw.js'

export const effects = [
  ['genjutsu','Crimson Genjutsu','Scenes'],
  ['snow','Snow','Nature','#17335e','#7fa8cb'],
  ['laugh','Laugh','Reactions','#6c380d','#ffb452','😂'],
  ['stars','Starlight','Nature','#20104c','#9754c0'],
  ['petals','Petals','Nature','#81264d','#f49eb5'],
  ['confetti','Confetti','Reactions','#122055','#4952a0'],
  ['hearts','Hearts','Reactions','#730e37','#ff6487','❤️'],
  ['rain','Rain','Nature','#081c36','#376588'],
  ['claps','Applause','Reactions','#452078','#a675db','👏'],
  ['bubbles','Bubbles','Nature','#004466','#59bfc8'],
  ['party','Party','Reactions','#873422','#fa9355','🥳'],
  ['fireflies','Fireflies','Nature','#052628','#598335']
].map(([id,title,group,edge,center,emoji])=>({id,title,group,edge,center,emoji}))

export function background({center,edge}){
  return 'radial-gradient(ellipse at 45% 70%, '+center+', '+edge+')'
}

export function thumbnail(effect){
  if(effect.id==='genjutsu'){
    const img=new Image()
    img.src='/crimson-genjutsu.jpg'
    img.alt=''
    return img
  }
  const canvas=document.createElement('canvas')
  canvas.width=384
  canvas.height=240
  canvas.style.background=background(effect)
  const ctx=canvas.getContext('2d')
  for(let i=0;i<38;i++){
    const x=i*149%384, y=i*i*37%240, r=6+i%7*6
    const glow=ctx.createRadialGradient(x,y,0,x,y,r)
    glow.addColorStop(0,'#ffffff35')
    glow.addColorStop(1,'#ffffff00')
    ctx.fillStyle=glow
    ctx.fillRect(x-r,y-r,2*r,2*r)
  }
  if(effect.emoji){
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    for(const [x,y,size,angle] of [[40,160,72,-.4],[342,61,64,.4],[192,123,158,-.16]]){
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(angle)
      ctx.font=size+'px "Noto Color Emoji",sans-serif'
      ctx.shadowColor='#22052855'
      ctx.shadowBlur=10
      ctx.shadowOffsetY=7
      ctx.fillText(effect.emoji,0,0)
      ctx.restore()
    }
  }else{
    const layer=document.createElement('canvas')
    layer.width=960
    layer.height=540
    for(const [scale,t] of [[.45,4],[.92,7],[1.65,12]]){
      draw(layer.getContext('2d'),effect.id,t)
      ctx.drawImage(layer,192-480*scale,120-270*scale,960*scale,540*scale)
    }
  }
  return canvas
}
