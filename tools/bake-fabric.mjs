// node tools/bake-fabric.mjs  (Node 24)
// The fabric shader samples a travel-time field instead of running a diffusion
// solver every frame. All lengths below are in mm, at one cell per mm.
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

let seed = 8842
const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296
const noise = Float32Array.from({ length: 65536 }, () => random() * 2 - 1)
const at = (x, y) => noise[(x & 255) + (y & 255) * 256]
const mix = (a,b,t) => a + (b-a)*t
const smooth = t => t*t*(3-2*t)
function field(x,y) {
  const i=Math.floor(x), j=Math.floor(y), u=smooth(x-i)
  return mix(mix(at(i,j),at(i+1,j),u),mix(at(i,j+1),at(i+1,j+1),u),smooth(y-j))
}
const width=420, height=560
const grid = () => new Float32Array(width*height)

// Warp and weft wick at different rates. Dense threads form barriers. Gravity
// and a few long, more permeable channels carry free water down the weave.
function propagate(front, pigment) {
  const horizontal=grid(), down=grid(), up=grid(), time=grid()
  time.fill(8)
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    const i=x+y*width, dx=x-width/2, depth=y-220
    const u=x+(front?146:0), v=y+(pigment?373:0)
    const grain=.62*field(u/24,v/39)+.43*field(u/9,v/16)+.34*field(u/3,v/5)+.45*at(u,v)
    const permeability=Math.exp(grain)
    const drift=dx+5*field(u/20,v/33)+9*field(u/39,v/87)
    const lane=Math.abs(drift)-(depth*.16+23)
    const streak=Math.exp(-((lane/24)**2))*(.5+.5*field(u/8,v/98))
    const vertical=field((u+3*field(u/9,v/29))/6,v/52)
    const seam=Math.exp(-((dx/4)**2))
    const flow=1 + Math.max(0,vertical)*.85 + 2*seam + (pigment?.24:2.9)*streak
    const loss=1+Math.max(0,depth-72)*(pigment?.016:.009)
    horizontal[i]=permeability*loss*(1+seam*.6)/(pigment?108:137)
    up[i]=permeability*(1+.5*field(u/17,v/3))/(pigment?82:98)
    down[i]=permeability*loss/flow/(pigment?102:203)
    if (Math.abs(dx)<(pigment?10:6) && Math.abs(depth+(pigment?37:0))<7)
      time[i]=front?(pigment?.65:.04):0
  }
  // Relax along all eight directions in alternating raster orders. The
  // resulting fronts can curl around resistant patches and rejoin behind them.
  for (let sweep=0;sweep<6;sweep++) {
    const step=sweep%2 ? -1 : 1
    for(let y=step>0?1:height-2;y>0&&y<height-1;y+=step) {
      for(let x=step>0?1:width-2;x>0&&x<width-1;x+=step) {
        const i=x+y*width, j=i-step*width
        const h=horizontal[i], v=step>0?down[i]:up[i]
        time[i]=Math.min(time[i],time[i-step]+h,time[j]+v,
          Math.min(time[j-1],time[j+1])+Math.sqrt(h*h+v*v))
      }
    }
  }
  return time
}
const travel=new Uint8Array(width*height*2*3)
const byte=x=>Math.max(0,Math.min(255,Math.round(x*255)))
for (const front of [false,true]) {
  const water=propagate(front,false), stain=propagate(front,true)
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const i=x+y*width, k=3*(x+(front?width:0)+y*width*2)
    const fiber=field(x/2.3,y/5)*.25+field(x/10,y/22)*.19+field(x/29,y/34)*.15+at(x,y)*.13
    const fringe=fiber*.115+.033*field(x/3,y/34)
    travel[k]=byte((water[i]*1.36+fringe)/1.3)
    travel[k+1]=byte((stain[i]*1.35+fiber*.16)/1.3)
    travel[k+2]=byte(.5+fiber)
  }
}
png('wicking',width*2,height,travel)

// Tileable 2/2 twill in R, thread variation in G, droplet height in B.
const size=512, weave=new Uint8Array(size*size*3)
for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
  const k=3*(y*size+x)
  const u=x/8+.093*field(x/8,y/32), v=y/8+.093*field(y/8,x/32)
  const a=Math.floor(u), b=Math.floor(v), warp=((a-b)&3)<2
  const along=warp?u:v, across=warp?v:u
  const crown=Math.abs(Math.sin(Math.PI*along))**.55
  const bend=Math.sin(Math.PI*((across-(warp?a:b))*.5))**2
  const fiber=field(along*8,across*.5)
  weave[k]=byte(.13+.62*crown+.14*bend+.12*fiber+.08*at(x,y))
  weave[k+1]=byte(.5+.24*at(a,b)+.23*fiber+.18*at(y,x))
}
for(let drop=0;drop<142;drop++) {
  const x0=random()*size, y0=random()*size, r=1.6+random()**4*12, aspect=1+random()*.75
  for(let y=Math.floor(y0-r*aspect);y<=y0+r*aspect;y++) for(let x=Math.floor(x0-r);x<=x0+r;x++){
    const k=3*((x&511)+(y&511)*size)+2
    const h=1-((x-x0)/r)**2-((y-y0)/(r*aspect))**2
    if(h>0)weave[k]=Math.max(weave[k],byte(h**.65*r/14))
  }
}
png('twill',size,size,weave)

// Unprofiled RGB8 for linear data, using only Node's built-in zlib.
function png(name,w,h,pixels) {
  const uint=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
  function chunk(type,data){
    const bytes=Buffer.concat([Buffer.from(type),data])
    return Buffer.concat([uint(data.length),bytes,uint(crc32(bytes))])
  }
  const rows=Buffer.alloc((w*3+1)*h)
  for(let y=0;y<h;y++){
    const offset=(w*3+1)*y
    rows[offset]=1
    for(let i=0;i<w*3;i++){
      const k=y*w*3+i
      rows[offset+i+1]=pixels[k]-(i<3?0:pixels[k-3])
    }
  }
  const header=Buffer.concat([uint(w),uint(h),Buffer.from([8,2,0,0,0])])
  const bytes=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
    chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
  writeFileSync(new URL('../src/assets/'+name+'.png',import.meta.url),bytes)
}
