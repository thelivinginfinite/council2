import * as THREE from 'three'
import {Batch} from './city-mesh.js'

// The fixtures sit behind the full sweep of the blade in the equipment view.
export function createBathroom(scene) {
  let seed=7493
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const finish=(ctx,roughness=.81)=>{
    const map=new THREE.CanvasTexture(ctx.canvas)
    map.colorSpace=THREE.SRGBColorSpace
    map.anisotropy=4
    return new Batch(new THREE.MeshStandardMaterial({map,roughness}),false)
  }
  function surface(w,h) {
    const cv=document.createElement('canvas')
    cv.width=w
    cv.height=h
    return cv.getContext('2d')
  }
  function wash(c,x,y,w,h,shade) {
    c.save()
    c.translate(x,y)
    c.scale(w,h)
    const g=c.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,shade)
    g.addColorStop(1,'rgba(0,0,0,0)')
    c.fillStyle=g
    c.fillRect(-1,-1,2,2)
    c.restore()
  }
  function grain(c,n) {
    const {width,height}=c.canvas
    const image=c.getImageData(0,0,width,height)
    for(let i=0;i<image.data.length;i+=4){
      const v=(rand()-.5)*n
      image.data[i]+=v
      image.data[i+1]+=v
      image.data[i+2]+=v
    }
    c.putImageData(image,0,0)
  }
  function cladding(floor) {
    const c=surface(1024,floor?1024:640)
    const h=c.canvas.height
    c.fillStyle='#25302f'
    c.fillRect(0,0,1024,h)
    const step=floor?64:32
    for(let y=floor?0:256;y<h;y+=step) for(let x=0;x<1024;x+=step){
      const shade=Math.floor((floor?60:69)+rand()*9)
      c.fillStyle='rgb('+(shade-12)+','+(shade+2)+','+shade+')'
      c.fillRect(x+1,y+1,step-1,step-1)
      c.fillStyle='#e9ffec25'
      c.fillRect(x+2,y+1,step-3,1)
    }
    if(!floor) {
      c.fillStyle='#737972'
      c.fillRect(0,0,1024,256)
      c.fillStyle='#20302d'
      c.fillRect(0,248,1024,9)
      c.fillStyle='#b7ac80'
      c.fillRect(0,257,1024,3)
      for(let i=0;i<900;i++){
        c.fillStyle='rgba(19,23,18,'+rand()*.13+')'
        c.fillRect(rand()*1024,rand()*243,rand()*6,rand()*128)
      }
      wash(c,316,292,211,132,'#c6f7e699')
      wash(c,610,316,182,126,'#bbe5d53a')
    }
    for(let i=0;i<108;i++)
      wash(c,rand()*1024,rand()*h,20+rand()*84,21+rand()*93,rand()<.5?'#18252035':'#aa9d7b22')
    if(floor) {
      wash(c,512,449,354,387,'#9eaca38c')
      wash(c,321,138,220,147,'#080d0ce6')
      wash(c,584,167,217,137,'#080e0cb6')
      // Soft grounding under the commander and her companion.
      for(const [u,v] of [[512,480],[614,304]]) {
        wash(c,u,v,124,74,'#070b0be3')
        wash(c,u,v,73,41,'#040706dd')
      }
    }
    const g=c.createLinearGradient(0,0,0,h)
    g.addColorStop(0,floor?'#101414ff':'#111616b3')
    g.addColorStop(.31,'#0b111217')
    g.addColorStop(.62,'#0b111211')
    g.addColorStop(1,'#0c1011f0')
    c.fillStyle=g
    c.fillRect(0,0,1024,h)
    grain(c,14)
    return finish(c,floor?.52:.72)
  }
  function mistedGlass() {
    const c=surface(384,512)
    const g=c.createLinearGradient(0,0,154,512)
    g.addColorStop(0,'#99afa6')
    g.addColorStop(.25,'#637977')
    g.addColorStop(.63,'#405552')
    g.addColorStop(1,'#263535')
    c.fillStyle=g
    c.fillRect(0,0,384,512)
    for(let i=0;i<360;i++){
      c.fillStyle='rgba(22,36,29,'+rand()*.13+')'
      c.fillRect(rand()*384,rand()*512,1+rand()*2,15+rand()*211)
    }
    for(let i=0;i<3;i++) {
      c.beginPath()
      const x=94+i*58
      c.moveTo(x,0)
      c.lineTo(x+(i?11:47),0)
      c.lineTo(x-106,512)
      c.lineTo(x-156,512)
      c.fillStyle='#c1e2df11'
      c.fill()
    }
    grain(c,18)
    return finish(c,.34)
  }

  scene.background=new THREE.Color(0x23302f)
  const walls=cladding(false),floor=cladding(true),glass=mistedGlass()
  const dark=0x172320,steel=0x515b56,brass=0x8a7961,porcelain=0x999e90
  const fixtures=new Batch(new THREE.MeshStandardMaterial({roughness:.68}),false)
  const trim=new Batch(new THREE.MeshStandardMaterial({roughness:.3,metalness:.36}),false)
  const luminous=new Batch(new THREE.MeshBasicMaterial({toneMapped:false}),false)
  const box=(...args)=>fixtures.box(...args)
  const pipe=(a,b,r,col=steel)=>trim.pipe(a,b,r,col,r,10)
  walls.card(0,2,-3.6,6.4,4,0,0xffffff,1)
  floor.decal(0,-.002,-.6,6.4,6.4,0xffffff)
  for(const s of [-1,1]) walls.card(3.2*s,2,-.4,6.4,4,-s*Math.PI/2,0xc0c6bd)
  box(0,.072,-3.57,6.4,.143,.091,dark)
  box(0,2.92,-3.48,6.4,.29,.24,0x2e3733)
  for(let i=0;i<2;i++) {
    const x=-1.86+i*.12
    pipe([x,0,-3.42],[x,3.41,-3.42],.031,i?brass:steel)
    pipe([x,2.52+i*.12,-3.42],[2.8,2.52+i*.12,-3.42],.031,i?brass:steel)
    for(let j=0;j<5;j++) box(x,.18+.54*j,-3.44,.094,.044,.151,dark)
  }
  // Wall-mounted sink, exposed trap and a weathered, backlit mirror.
  const cx=-1.079
  box(cx,1.657,-3.53,1.041,1.061,.104,dark)
  glass.card(cx,1.657,-3.468,.98,1,0,0xd7dfdf,.89)
  box(cx,2.262,-3.47,1.111,.106,.176,steel)
  luminous.box(cx,2.259,-3.374,.986,.05,.055,0xd3e4cf)
  box(cx,1.09,-3.477,1.05,.049,.215,dark)
  box(cx,.777,-3.268,1.03,.143,.59,porcelain)
  box(cx,.685,-3.277,.811,.153,.43,0x6e7a74)
  box(cx,.856,-3.25,.768,.021,.34,0x394746)
  for(const s of [-1,1]) box(cx+.452*s,.846,-3.255,.136,.063,.574,porcelain)
  box(cx,.85,-3.018,.979,.058,.09,porcelain)
  box(cx,.854,-3.49,1.035,.051,.145,porcelain)
  pipe([cx,.666,-3.25],[cx,.406,-3.25],.051)
  pipe([cx,.406,-3.25],[cx,.406,-3.61],.051)
  pipe([cx,.872,-3.414],[cx,1.015,-3.414],.033,0xaab3ac)
  pipe([cx,1.015,-3.435],[cx,1.015,-3.231],.027,0xb0bdb4)
  for(const x of [cx-.13,cx+.13]) box(x,.916,-3.432,.059,.089,.071,steel)
  box(cx-.36,.969,-3.356,.091,.188,.091,0x995526)
  box(cx-.36,.976,-3.306,.081,.089,.015,0xbdbda7)
  box(cx-.36,1.076,-3.356,.052,.039,.048,dark)
  box(cx-.341,1.103,-3.356,.076,.016,.021,dark)
  // Fresh and used towels over the hand rail.
  pipe([-.431,1.289,-3.35],[.43,1.289,-3.35],.021)
  for(const [x,col] of [[-.225,0x71807a],[.137,0x565d53]]) {
    box(x,1.04,-3.347,.285,.532,.087,col)
    box(x,.847,-3.299,.286,.031,.015,0x253437)
    for(let i=0;i<4;i++) box(x-.124+i*.078,1.039,-3.307,.032,.531,.037,col)
  }
  // Enclosed maintenance bay. Frosted panels keep the background subdued.
  for(const x of [.83,1.926]) {
    box(x,1.28,-3.26,1.11,2.304,.108,dark)
    glass.card(x,1.29,-3.193,1.033,2.199,0,0x929f99,.68)
    for(let i=0;i<5;i++) box(x,1.42+.04*i,-3.182,1.027,.011,.011,0x72827a)
    box(x,1.937,-3.171,1.103,.037,.066,dark)
    box(x,.373,-3.177,1.107,.05,.063,dark)
    box(x+.389,1.055,-3.144,.026,.33,.074,brass)
  }
  for(const x of [.277,1.373,2.469]) box(x,1.237,-3.238,.061,2.463,.142,dark)
  box(1.376,2.47,-3.251,2.285,.078,.16,dark)
  box(1.799,2.158,-3.159,.59,.286,.041,0x223633)
  for(let i=0;i<5;i++) box(1.8,2.082+i*.04,-3.129,.515,.019,.032,0x47534d)
  // Linear floor drain to the left of the standing area.
  box(-1.016,.003,-1.661,.724,.007,.179,steel)
  for(let i=0;i<18;i++) box(-1.342+i*.038,.008,-1.661,.019,.008,.141,dark)
  for(const b of [walls,floor,glass,fixtures,trim,luminous]) b.bake(scene,'Minato washroom')
}
