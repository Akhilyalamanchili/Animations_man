// Keep this function self-contained. Downloads run it offline in OBS.
function draw(ctx, id, t) {
  const tau = Math.PI * 2
  const palette = ['#ffa19c','#f8d270','#89eac7','#93bbff','#deb1ff']
  ctx.clearRect(0,0,960,540)
  for(let i=0;i<85;i++){
    const seed = (i*.618034)%1
    const rate = .6 + (i*17%23)/25
    const phase = (i*.3819 + t*rate*.15)%1
    const x = 960*seed
    const y = 640*phase-50
    const r = rate*6
    ctx.save()
    ctx.fillStyle = palette[i%5]
    ctx.lineWidth = 2
    ctx.beginPath()
    if(id==='confetti'){
      ctx.translate(x+35*Math.sin(t*3+i),y)
      ctx.rotate(i+t*rate*4)
      ctx.fillRect(-r,-4,r*2,8*Math.cos(t*5+i))
    }else if(id==='rain'){
      ctx.strokeStyle='#badfff99'
      ctx.moveTo(x, (y*3)%600)
      ctx.lineTo(x-6,(y*3)%600+24)
      ctx.stroke()
    }else if(id==='snow'){
      ctx.fillStyle='#ffffffcc'
      ctx.arc(x+22*Math.sin(t+i),y,r*.5,0,tau)
    }else if(id==='bubbles'){
      ctx.strokeStyle='#bcf3ff9c'
      ctx.arc(x,540-y,r*2,0,tau)
      ctx.stroke()
      ctx.fillStyle='#ffffff99'
      ctx.beginPath()
      ctx.arc(x-r*.8,540-y-r,r*.38,0,tau)
    }else if(id==='stars'||id==='fireflies'){
      const glow = .5+.5*Math.sin(t*rate*3+i)
      ctx.translate(x+12*Math.sin(i+t),540*((i*.173)%1)+15*Math.cos(i+t))
      ctx.globalAlpha=glow
      ctx.shadowColor=ctx.fillStyle='#ffe692'
      ctx.shadowBlur=14
      if(id==='fireflies')ctx.arc(0,0,r*.42,0,tau)
      else for(let j=0;j<8;j++){
        const length=r*glow*(j%2?.35:1.7)
        ctx.lineTo(length*Math.cos(j*tau/8),length*Math.sin(j*tau/8))
      }
    }else if(id==='petals'){
      ctx.translate(x+50*Math.sin(t+i),y)
      ctx.rotate(i+t*rate*2)
      ctx.fillStyle=i%2?'#ffbacb':'#ffe4e9'
      ctx.ellipse(0,0,r*1.5,r*.68,0,0,tau)
    }else if(i<20){
      ctx.translate(x+24*Math.sin(i+t*2),540-y)
      ctx.rotate(.3*Math.sin(i+t*3))
      ctx.font=Math.round(38*rate)+'px sans-serif'
      ctx.textAlign='center'
      ctx.fillText({laugh:'😂',hearts:'❤️',claps:'👏',party:'🥳'}[id],0,0)
    }
    ctx.fill()
    ctx.restore()
  }
}
export default draw
