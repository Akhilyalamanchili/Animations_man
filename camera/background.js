// Preserve detail at camera resolution. Each segmentation pixel covers a
// 4x4 block of the 720p camera frame. Never learn from feathered edges.
export class LiveBackground {
  constructor(reference, width=1280, height=720, registered=false){
    this.registered=registered
    this.reference=reference
    this.width=width
    this.height=height
    this.history=new Int16Array(reference.length)
    this.age=new Uint8Array(width*height/16)
    this.known=new Uint8Array(this.age.length)
    this.shift=[0,0,0]
  }

  exposure(frame,mask){
    // A median ignores local changes such as a moving curtain or monitor.
    const samples=[[],[],[]]
    const stride=this.width/4
    for(let y=1;y<this.height/4;y+=5){
      for(let x=1;x<stride;x+=5){
        const i=y*stride+x
        if(mask[i] || this.initial[i]) continue
        const k=((4*y+2)*this.width+4*x+2)*4
        for(let c=0;c<3;c++) samples[c].push(frame[k+c]-this.reference[k+c])
      }
    }
    if(samples[0].length<32) return
    for(let c=0;c<3;c++){
      const values=samples[c].sort((a,b)=>a-b)
      const delta=values[values.length>>1]
      this.shift[c]+=.35*(Math.max(-55,Math.min(55,delta))-this.shift[c])
    }
  }

  compose(frame,mask,plate,out,next=null,fade=0){
    if(!this.initial) this.initial=mask.slice()
    this.exposure(frame,mask)
    const {width,history,known,age}=this
    const [r,g,b]=this.shift.map(Math.round)
    const src=new Uint32Array(frame.buffer,frame.byteOffset,frame.length/4)
    const dest=new Uint32Array(out.buffer,out.byteOffset,out.length/4)
    for(let i=0;i<mask.length;i++){
      const x=(i%(width/4))*4, y=Math.floor(i/(width/4))*4
      const a=mask[i]/255
      age[i]=a?0:Math.min(3,age[i]+1)
      if(!this.registered && age[i]===3) known[i]=1
      for(let row=0;row<4;row++){
        const start=(y+row)*width+x
        for(let p=start;p<start+4;p++){
          const k=p*4
          if(!a){
            dest[p]=src[p]
            if(known[i] && age[i]===3){
              history[k]=frame[k]-r
              history[k+1]=frame[k+1]-g
              history[k+2]=frame[k+2]-b
            }
            continue
          }
          const base=known[i]?history:plate
          if(a===1 && (!next || known[i])){
            out[k]=base[k]+r
            out[k+1]=base[k+1]+g
            out[k+2]=base[k+2]+b
            out[k+3]=255
            continue
          }
          for(let c=0;c<3;c++){
            const j=k+c
            let value=base[j]
            if(next && !known[i]) value+=fade*(next[j]-value)
            value+=c===0?r:c===1?g:b
            out[j]=frame[j]+a*(value-frame[j])
          }
          out[k+3]=255
        }
      }
    }
  }
}
