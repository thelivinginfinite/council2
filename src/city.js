import * as THREE from 'three'
import { Batch, frame } from './city-mesh.js'
import { pavement, masonry, facade, weather, paint, signs, putSign, ambient } from './city-textures.js'
import { vegetation } from './city-flora.js'
import { infrastructure } from './city-transit.js'
import { streets } from './city-street.js'

const pi=Math.PI, right=pi*.5

export function createCity(scene) {
  // Keep all generated street detail identical between sessions.
  let seed=78451
  const rng=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const range=(a,b)=>a+(b-a)*rng()
  const pick=a=>a[Math.floor(rng()*a.length)]
  const grime=weather(rng)
  const batches={
    road:new Batch(pavement(rng),false),
    markings:new Batch(paint(grime),false),
    buildings:new Batch(masonry(grime)),
    fittings:new Batch(new THREE.MeshLambertMaterial()),
    glazing:new Batch(new THREE.MeshStandardMaterial({roughness:.18,metalness:.15})),
    signs:new Batch(signs(rng),false),
    shadows:new Batch(ambient(),false),
    lamps:new Batch(new THREE.MeshBasicMaterial({toneMapped:false}),false),
  }
  const walls=Array.from({length:4},(_,i)=>new Batch(facade(rng,i,grime),false))
  const {road,markings,buildings:stone,fittings:metal,glazing:glass,
    signs:boards,shadows:ao,lamps}=batches
  const sign=(...args)=>putSign(boards,...args)
  const colliders=[]
  const solid=(x,z,w,d,h)=>colliders.push({x,z,w,d,h})
  const nature=vegetation(scene,rng,metal,ao,solid)
  const {bush,tuft,ivy,tree}=nature
  const concrete=[0xcbc8b8,0xc5c4bd,0xb4b1a7,0xaeaba4,0x999d9c]
  const rust=0x984b34, steel=0x434746, tar=0x252a29

  // Street grid. Buildings and the interrupted streets form the district edge.
  road.quad([-125,0,78],[125,0,78],[125,0,-122],[-125,0,-122],0xffffff,25,20)
  solid(0,39,114,2,8)
  solid(0,-86,114,2,8)
  for(const side of [-1,1]) solid(55*side,-23.5,2,123,6)
  const blocks = [[6,23],[-36,-12],[-67,-60]]

  function block(x,z,w,d) {
    stone.box(x,-.058,z,w+.4,.21,d+.3,0x93958e)
    for(let side of [-1,1]) {
      // Broad broken concrete slabs and curb stones.
      for(let k=0;k<d;k+=1.65) {
        const len=Math.min(1.65,d-k), u=z-d*.5+k+len*.5
        stone.box(x+side*w*.5,.026,u,.27,.109,len-.023,pick(concrete))
        if(k>0) metal.box(x+side*(w*.5-1.7),.049,u-len*.5,3.16,.002,.018,steel)
      }
      for(let k=0;k<w;k+=1.65) {
        const len=Math.min(1.65,w-k)
        stone.box(x-w*.5+k+len*.5,.028,z+side*d*.5,len-.023,.115,.27,pick(concrete))
      }
      ao.decal(x+side*(w*.5-3.2),.052,z,5,d*1.5,0xffffff)
      ao.decal(x,.054,z+side*(d*.5-2),w*1.55,3,0xffffff)
    }
  }

  function lane(x,z,w,d,along=true) {
    const a=along?0:right
    const len=along?d:w, width=along?w:d
    const line=(u,v,w,l,c,y=.008)=>markings.decal(x+(along?u:v),y,z+(along?v:u),w,l,c,a)
    for(let side of [-1,1]) {
      line(.106*side,0,.115,len,0xe7ac5f)
      line((width*.5-.8)*side,0,.138,len,0xe1dece)
      for(let i=1.5;i<len-1;i+=5.5)
        line((width*.25-.25)*side,i-len*.5,.126,2.55,0xe1e0d5)
    }
  }

  function zebra(x,z,w,angle=0) {
    const along=angle===0
    for(let u=-w/2;u<w/2;u+=.87)
      markings.decal(x+(along?u:0),.013,z+(along?0:u),.47,3.7,0xd6d5c7,angle)
  }

  for(const side of [-1,1]) {
    for(const [lo,hi] of blocks) block(side*24.5,(lo+hi)*.5,25,hi-lo+3.3)
    for(const mid of [-3,-48,-76,30]) lane(side*24.5,mid,24,mid===30?12:14,false)
    for(const [lo,hi] of blocks) lane(side*43,(lo+hi)*.5,18,hi-lo+3.3)
    for(const mid of [-3,-48]) zebra(side*12,mid,13,right)
  }
  lane(0,15.5,23.5,18)
  lane(0,-24,23.5,25)
  lane(0,-63.6,23.5,12.8)
  for(const z of [4,-10,-38,-58]) zebra(0,z,21)
  for(const z of [6.4,-12.5,-35.6]) markings.decal(z===6.4?5.1:-5.1,.01,z,9.86,.33,0xdfdfce)

  function display(f,u,width,kind) {
    const {box,at,yaw}=f
    const shop=kind===0
    const tint=shop?0x4dd496:0x78bad9
    box(u,1.51,.311,width-.184,2.24,.102,0x242d30)
    box(u,1.275,.372,width-.29,.128,.021,tint)
    if(shop) {
      // Bottles and cartons behind the pharmacy windows.
      const labels=[0x2e9291,0xb6b494,0xd1d9be,0xcb8049,0xa54438,0x52739b]
      for(let row=0;row<4;row++) {
        const py=.69+row*.451
        box(u,py,.39,width-.22,.046,.084,0xd3d6c0)
        for(let i=0;i<7;i++) {
          const px=u+(i-3)*(width-.38)/7
          const h=.154+(i*17+row*7)%9*.022
          metal.box(...at(px,py+.027+h*.5,.386),.091,h,.064,labels[(i+row*2)%6],yaw,.37)
          metal.box(...at(px,py+.033+h*.74,.423),.091,h*.13,.018,0xdce5d4,yaw)
        }
      }
    } else {
      sign(1,f,u,1.81,.394,width-.29,.77)
      for(let i=0;i<4;i++) box(u,.74+i*.081,.39,width*.54,.018,.048,0x667376)
    }
    lamps.box(...at(u,2.53,.406),width-.26,.038,.047,tint,yaw)
  }

  function store(f,width,kind) {
    const {box,at,yaw}=f
    const shop=kind===0||kind===1
    const shutter=!shop && rng()<.46
    const accent=shop?(kind===0?0x47dba1:0x6ccbea):pick([rust,0xdbceb8,steel,0x497476])
    box(0,2.34,.04,width-.18,4.61,.22,0x383b38)
    box(0,.23,.24,width-.26,.32,.23,0x666864)
    if(shutter) {
      const shutterTint=pick([0x7b817d,0x6e6e66,0x8c8982])
      box(0,1.69,.22,width-.53,2.98,.16,shutterTint)
      for(let i=0;i<18;i++) box(0,.31+i*.162,.316,width-.5,.024,.038,steel)
    } else {
      const panes=Math.max(3,Math.round(width/1.36)), panel=(width-.38)/panes
      for(let i=0;i<panes;i++) {
        const u=(i-(panes-1)*.5)*panel
        glass.box(...at(u,1.69,.17),panel-.03,3,.059,pick([0x354846,0x334347,0x29393a,0x2a383b]),yaw,.26)
        if(i===0 || i===panes-1) {
          box(u,1.02,.25,panel-.04,1.7,.064,0x53534c)
          if(rng()<.63) {
            const id=pick([9,13,12,3])
            if(!shop) sign(id,f,u,1.48,.29,panel*.74,.54)
          }
          if(shop) display(f,u,panel,kind)
        } else {
          box(u,.98,.25,panel,.086,.071,accent)
          box(u+panel*.37,1.15,.29,.04,.53,.085,0xa6a494)
          if(shop) {
            box(u,1.79,.211,panel-.13,1.17,.054,kind?0x567581:0x496562)
            for(let k=0;k<4;k++) box(u,1.34+k*.078,.242,panel-.13,.031,.029,0xa8b9af)
            lamps.box(...at(u,2.42,.253),panel*.56,.037,.049,accent,yaw)
          }
        }
        box(u-panel*.5,1.77,.28,.08,3.42,.145,steel)
      }
      box(0,2.6,.246,width-.36,.075,.16,steel)
    }
    box(0,3.83,.279,width-.28,1.15,.32,0x2a302f)
    sign(kind,f,0,3.83,.45,width-.38,1.08)
    box(0,4.58,.4,width,.15,1.31,0x95958c)
    box(0,3.2,.69,width-.3,.142,1.27,accent)
    if(shop) {
      box(0,.072,.74,width-.64,.073,1.29,0xb6b3a5)
      for(let i=0;i<3;i++) box(0,.111,.47+i*.288,width*.48,.014,.203,0x424341)
      for(let i=0;i<2;i++) box(0,.113,1.192+i*.122,width-.64,.019,.046,0xefbb60)
      lamps.box(...at(0,3.114,.81),width-.45,.036,.28,accent,yaw)
      for(let s of [-1,1]) lamps.box(...at(s*(width*.5-.29),1.67,.341),.074,2.82,.05,accent,yaw)
      // Two-sided projecting marker, legible while moving along the street.
      const px=(kind===0?1:-1)*width*.33
      box(px,5.05,1.11,.27,1.35,1.43,0x273233)
      for(let side of [-1,1]) {
        if(kind===0) {
          lamps.box(...at(px+side*.176,5.05,1.11),.09,.94,.31,0x71ffc5,yaw)
          lamps.box(...at(px+side*.177,5.05,1.11),.1,.31,.94,0x71ffc5,yaw)
        } else {
          const marker=frame(...at(px+side*.153,5.05,1.11),yaw+side*right,stone)
          sign(1,marker,0,0,0,1.36,1.18)
        }
      }
    } else if(rng()<.56) ivy(f,0,4.59,1.13,width,2.1)
    box(-width*.5,2.38,.12,.39,4.76,.69,pick(concrete))
  }

  function elevation(x,z,width,yaw,h,style,tint,close,shopId) {
    const f=frame(x,0,z,yaw,stone)
    const {box,at}=f
    const base=close?4.83:.08
    walls[style].quad(at(-width*.5,base,.031),at(width*.5,base,.031),
      at(width*.5,h,.031),at(-width*.5,h,.031),tint,
      Math.max(2,Math.round(width/2.46))/6,Math.round((h-base)/3.34)/6,.51)
    if(!close) return
    const count=Math.max(1,Math.round(width/6.4))
    for(let i=0;i<count;i++) {
      const local=frame(...at((i-(count-1)*.5)*width/count,0,0),yaw,stone)
      store(local,width/count,shopId?.[i]??pick([4,5,6,7,8,10,11,15]))
    }
    const floors=Math.round((h-base)/3.34), dy=(h-base)/floors
    const ledge=style===1?.27:.6
    box(0,4.84,.24,width,.39,1,0x888b82)
    for(let i=1;i<=floors;i++) {
      const y=base+dy*i
      if(style===3 || i%3===0 || i===floors) {
        box(0,y,.12,width+.13,.32,ledge*2,pick(concrete))
        if(rng()<.24) ivy(f,range(-.31,.31)*width,y+.12,ledge+.09,width*.43,range(2,6))
      }
      if(style===3 && i%2===0) {
        for(let k=0;k<3;k++) box(0,y+.27+k*.38,.65,width,.067,.086,steel)
        for(let c=-width*.5;c<width*.5;c+=1.58) box(c,y+.56,.65,.074,1.08,.08,steel)
      }
    }
    const cols=style===2?1:Math.ceil(width/6)
    for(let i=0;i<=cols;i++)
      box(width*(i/cols-.5),(h+base)*.5,.07,.47,h-base,.38,pick(concrete))
    const u=width*.5-.48
    metal.pipe(at(u,.065,.47),at(u,h+.21,.47),.107,0x65665a)
    for(let y=1;y<h;y+=3.54) box(u,y,.47,.25,.094,.25,steel)
    for(let i=0;i<Math.min(6,floors);i++) {
      const uy=base+Math.floor(rng()*floors)*dy+.64
      const ux=range(-.38,.38)*width
      box(ux,uy,.38,1.14,.72,.71,0xd3d0bb)
      for(let n=0;n<5;n++) box(ux-.18,uy-.22+n*.111,.758,.61,.051,.042,0x535653)
    }
    if(width>=8 && rng()<.84) {
      const offset=(rng()<.5?-1:1)*(width*.5-1.2), len=Math.min(h-6,range(5,9.5))
      const id=16+Math.floor(rng()*8)
      box(offset,5+len*.5,1.14,.32,len,2.33,0x45463e)
      for(let s of [-1,1]) {
        const v=frame(...at(offset+s*.17,5+len*.5,1.14),yaw+s*right,stone)
        sign(id,v,0,0,0,2.16,len-.19)
      }
    }
  }

  function tower(x,z,w,d,h,close=false,shop=null,style=Math.floor(rng()*4)) {
    const tint=pick([0xe2e3d6,0xd3cfc2,0xf3f4f3,0xf6e4d7])
    if(close) solid(x,z,w+.63,d+.63,h)
    stone.box(x,h*.5-.08,z,w,h+.09,d,pick(concrete),0,.39)
    for(let side of [-1,1]) {
      const east=side>0
      elevation(x+w*.5*side,z,d,side*right,h,style,tint,close,side*x<0?shop:null)
      elevation(x,z+d*.5*side,w,east?0:pi,h,style,tint,close,null)
    }
    stone.box(x,h+.23,z,w+.37,.43,d+.32,0x9c9e96)
    const roof=range(1.7,4.6)
    stone.box(x,h+roof*.5+.21,z,w*.48,roof,d*.55,0x92958b)
    if(rng()<.57) {
      const mast=h+range(6,14)
      metal.pipe([x,h,z],[x,mast,z],.23,steel,.056)
      for(let k=0;k<3;k++) metal.box(x,mast-1-k,z,1.77,.09,.11,steel)
      lamps.box(x,mast,z,.16,.17,.16,0xff4928)
    }
    if(close) tree(x+range(-.25,.25)*w,z+d*.35,range(3.5,5.3),h+.42)
  }

  // First two rows give the boulevard its asymmetric silhouette. The frontage
  // of each point of interest faces the avenue so the player can spot it early.
  tower(-24.5,14.5,19,17,22,true,[null,null,0],3)
  tower(24.5,14.5,19,17,34,true,[1],1)
  tower(-24.5,-24,19,24,38,true,null,0)
  tower(24.5,-24,19,24,24,true,[0],3)
  tower(-24.5,-63.5,19,7,19,true,[1],2)
  tower(24.5,-63.5,19,7,29,true,null,0)
  for(const s of [-1,1]) {
    for(let i=0;i<7;i++) tower(s*66,27-i*18.43,23,17.6,range(20,61))
    for(let i=0;i<3;i++) {
      tower(s*(10+20*i),52,19.6,24,range(16,48))
      tower(s*(25+23*i),-99,22,23,range(21,53))
    }
    for(let i=0;i<9;i++) {
      const x=s*range(30,120),z=range(-155,-95)
      tower(x,z,range(12,25),range(13,25),range(37,98))
    }
  }

  const resources={batches,nature,rng,range,pick,solid,sign}
  infrastructure(resources)
  streets(resources)
  nature.finish()
  walls.forEach((b,i)=>b.bake(scene,'Facade '+i))
  for(const [name,batch] of Object.entries(batches)) batch.bake(scene,name)
  return {colliders,update:nature.update}
}
