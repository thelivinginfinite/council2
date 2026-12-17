import {sites,logs,relays} from './game.js'

const tau=2*Math.PI
function disk(ctx,x,y,r,fill,outline){
  ctx.beginPath()
  ctx.arc(x,y,r,0,tau)
  if(fill){ctx.fillStyle=fill;ctx.fill()}
  if(outline){ctx.strokeStyle=outline;ctx.stroke()}
}
export function drawMap(canvas,game,yaw,big=false){
  const ctx=canvas.getContext('2d'), w=canvas.width, mid=w*.5
  const radius=big?mid-3:mid*.84
  const scale=radius/(big?67:29)
  const toPx=big?1.5:1
  const cx=big?0:game.p.x, cz=big?-23:game.p.z
  if(big)yaw=0
  const co=Math.cos(yaw),si=Math.sin(yaw)
  const xy=({x,z})=>[(co*(x-cx)-si*(z-cz))*scale,(si*(x-cx)+co*(z-cz))*scale]
  ctx.clearRect(0,0,w,w)
  ctx.save()
  ctx.translate(mid,mid)
  ctx.lineWidth=2
  if(!big){
    disk(ctx,0,0,radius+7,'#151c1bc7','#fffcdf9a')
    for(let i=0;i<64;i++){
      ctx.rotate(tau/64)
      ctx.fillStyle=i%4?'#f6f5e981':'#fffdf5'
      ctx.fillRect(-1,radius+8,i%4?1.5:3,i%4?4:9)
    }
    disk(ctx,0,0,radius,null,'#f4eed799')
    ctx.clip()
  }else{
    ctx.fillStyle='#202926'
    ctx.fillRect(-mid,-mid,w,w)
  }
  ctx.save()
  ctx.rotate(yaw)
  ctx.translate(-cx*scale,-cz*scale)
  ctx.lineWidth=1
  for(let i=-135;i<=135;i+=10){
    ctx.fillStyle='#f7f4e820'
    ctx.fillRect(-135*scale,i*scale,270*scale,1)
    ctx.fillRect(i*scale,-135*scale,1,270*scale)
  }
  ctx.lineWidth=2.1
  for(const b of game.blocks){
    const box=[b.l*scale,b.t*scale,b.w*scale,b.d*scale]
    if(b.w>5 && b.d>5){
      ctx.fillStyle='#bbbca6a6'
      ctx.strokeStyle='#faf9e7cf'
      ctx.fillRect(...box)
      ctx.strokeRect(...box)
    }else{
      ctx.fillStyle=b.h>5?'#bdbba882':'#9897806e'
      ctx.fillRect(...box)
    }
  }
  ctx.restore()
  if(!big){
    const grad=ctx.createRadialGradient(0,0,0,0,0,radius)
    grad.addColorStop(0,'#fff9d743')
    grad.addColorStop(.9,'#fff9d701')
    ctx.fillStyle=grad
    ctx.beginPath()
    ctx.moveTo(0,0)
    ctx.arc(0,0,radius,-2.23,-.91)
    ctx.fill()
  }
  function icon(pt,type,selected=false){
    const [x,y]=xy(pt)
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(toPx,toPx)
    if(selected) disk(ctx,0,0,20,null,'#ffcc61')
    if(type==='pharmacy'){
      disk(ctx,0,0,16,'#142724','#94f4cf')
      ctx.fillStyle='#92ffd4'
      ctx.fillRect(-3,-10,6,20)
      ctx.fillRect(-10,-3,20,6)
    }else if(type==='bathroom'){
      disk(ctx,0,0,16,'#182628','#c6edff')
      ctx.fillStyle='#d6f4ff'
      ctx.font='bold 16px Arial'
      ctx.textAlign='center'
      ctx.fillText('WC',0,6)
    }else if(type==='log'){
      ctx.fillStyle='#acdeff'
      ctx.fillRect(-7,-8,14,16)
      ctx.fillStyle='#163244'
      ctx.fillRect(-4,-4,8,2)
      ctx.fillRect(-4,0,8,2)
    }else if(type==='relay'){
      ctx.rotate(Math.PI/4)
      ctx.fillStyle='#ffcd5e'
      ctx.strokeStyle='#ffcc61'
      ctx.fillRect(-7,-7,14,14)
      ctx.strokeRect(-11,-11,22,22)
    }else if(type==='partner'){
      disk(ctx,0,0,7,'#8dfff7','#2d635d')
    }else if(type==='foe'){
      disk(ctx,0,0,7,'#ff654e','#75372b')
    }else{
      if(big) ctx.rotate(-game.p.yaw)
      ctx.fillStyle='#fffefa'
      ctx.strokeStyle='#232724'
      ctx.lineWidth=2.5
      ctx.beginPath()
      ctx.moveTo(0,-17);ctx.lineTo(12,12);ctx.lineTo(0,7);ctx.lineTo(-12,12);ctx.closePath()
      ctx.fill();ctx.stroke()
    }
    ctx.restore()
  }
  sites.forEach(s=>icon(s,s.kind,game.pin===s))
  logs.forEach((s,i)=>{if(!game.records.includes(i))icon(s,s.kind,game.pin===s)})
  for(const e of game.enemies) if(!e.dead) icon(e,'foe')
  const objective=relays[game.stage]
  if(objective)icon(objective,'relay')
  icon(game.rook,'partner')
  icon(game.p,'player')
  ctx.restore()
  if(!big){
    const x=mid+Math.sin(yaw)*(radius+13),y=mid-Math.cos(yaw)*(radius+13)
    disk(ctx,x,y,19,'#222825')
    ctx.textAlign='center'
    ctx.font='bold 25px Arial'
    ctx.fillStyle='#fffcf5'
    ctx.fillText('N',x,y+8)
  }
}
