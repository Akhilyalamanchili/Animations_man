// Same cue vocabulary as camera/signals.py. Coordinates are in 640×360 pixels.
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const palm=h=>Math.max(1,dist(h[0],h[9]),dist(h[5],h[17]))
const pairs={spreadspread:'snow',vv:'stars',okok:'petals',upup:'confetti',
  downdown:'rain',okv:'bubbles',fistv:'party',upv:'fireflies'}

function pose(h){
  const size=palm(h)
  const [index,middle,ring,little]=[8,12,16,20].map(i=>dist(h[i],h[0])>dist(h[i-2],h[0])+.16*size)
  if(middle && ring && little && dist(h[4],h[8])<.4*size) return 'ok'
  if(index && middle && ring && little) return 'spread'
  if(index && middle && !ring && !little && dist(h[8],h[12])>.32*size) return 'v'
  if(!index && !middle && !ring && !little){
    const rise=(h[2].y-h[4].y)/size
    return rise>.4?'up':rise<-.4?'down':'fist'
  }
  return ''
}

function shush(h,f){
  const scale=dist(f[33],f[263]),tip=h[8],base=h[5]
  const x=(f[13].x+f[14].x)/2,y=(f[13].y+f[14].y)/2
  return tip.y<y+.12*scale && y<base.y && base.y-tip.y>.32*scale &&
    Math.abs(tip.x-base.x)<.65*scale && h[12].y>tip.y+.22*scale &&
    Math.abs(x-tip.x-(base.x-tip.x)*(y-tip.y)/(base.y-tip.y))<.3*scale
}

export function signals(){
  let peak=0,peakAt=-Infinity,contact=-Infinity,lastPair=-Infinity
  let candidate,since,hits,latched,lastSeen=-Infinity,lastSmile=-Infinity,jaws=[]
  function pair(hands,t){
    if(t-lastPair>350){peak=0;contact=-Infinity}
    lastPair=t
    const [a,b]=hands.slice().sort((a,b)=>a[5].x-b[5].x)
    const size=(palm(a)+palm(b))/2
    if(dist(a[8],b[8])<.52*size && dist(a[4],b[4])<.55*size &&
       b[5].x-a[5].x>1.12*size && a[8].x-a[6].x>.22*size &&
       b[6].x-b[8].x>.22*size && hands.every(h=>h[4].y-h[8].y>.32*size)) return 'hearts'
    const width=dist(a[9],b[9])/size
    if(width>=peak || t-peakAt>550){peak=width;peakAt=t}
    if(width<=1.12 && peak>=1.48 && peak-width>=.55){
      peak=0
      if(t-contact>=120 && t-contact<1100){contact=-Infinity;return 'claps'}
      contact=t
    }
    if(width>1.15) return pairs[hands.map(pose).sort().join('')]
  }
  return (t,hands,face,scores={})=>{
    let cue=hands.length===2 && pair(hands,t)
    if(!cue && face && hands.some(h=>shush(h,face))) cue='genjutsu'
    if(t-lastSmile>180) jaws=[]
    if(Math.min(scores.mouthSmileLeft,scores.mouthSmileRight)>=.52){
      lastSmile=t
      jaws=jaws.filter(([time])=>t-time<1150)
      jaws.push([t,scores.jawOpen])
      let peak=0,dip=1
      for(const [,jaw] of jaws){
        if(!cue && t-jaws[0][0]>=320 && peak>=.2 && peak-dip>=.075 && jaw-dip>=.075 && jaw>=.18) cue='laugh'
        if(jaw>peak){peak=jaw;dip=1}
        else dip=Math.min(dip,jaw)
      }
    }
    // A rendering pause is not evidence that the user lowered their hand.
    if(!cue){
      if(t-lastSeen>220) candidate=null
      if(t-lastSeen>500) latched=null
      return
    }
    if(candidate!==cue || t-lastSeen>650){
      candidate=cue
      since=t
      hits=0
    }
    hits++
    lastSeen=t
    if(latched!==cue && (cue==='laugh'||cue==='claps'||(hits>=3 && t-since>=220))){
      latched=cue
      return cue
    }
  }
}
