import {frame} from './city-mesh.js'

const pi=Math.PI, half=pi*.5
const rust=0x99563e, steel=0x40433f, dark=0x232a2b, concrete=0xb5b4aa

function cable(batch,a,b,sag,r=.02,tint=dark) {
  let start=a
  for(let k=1;k<=12;k++) {
    const t=k/12
    const end=a.map((v,i)=>v+(b[i]-v)*t-(i===1?4*sag*t*(1-t):0))
    batch.pipe(start,end,r,tint,r,3)
    start=end
  }
}

export function infrastructure({batches,nature,rng,range,pick,solid,sign}) {
  const {buildings:stone,fittings:metal,glazing:glass,lamps,shadows:ao,markings}=batches
  const {ivy,tree,bush,tuft}=nature
  const beam=(x,y,z,w,h,d,col)=>stone.box(x,y,z,w,h,d,col)

  function railway(start,end,z,height,pillars,broken) {
    const len=end-start, x=(start+end)*.5
    beam(x,height-.51,z,len,1,4.37,0x90958f)
    beam(x,height+.06,z,len+.2,.36,5.4,0xaaa89f)
    for(const side of [-1,1]) {
      beam(x,height-1.1,z+1.28*side,len,.61,.51,0x6b6f6d)
      beam(x,height+.44,z+side*2.51,len,.64,.41,concrete)
      metal.box(x,height+.31,z+side*.73,len,.12,.17,steel)
      metal.box(x,height+1.31,z+side*2.55,len,.095,.12,rust)
      metal.box(x,height+1.04,z+side*2.55,len,.055,.084,steel)
      for(let t=start;t<end;t+=1.78) metal.box(t,height+1,z+side*2.55,.075,.72,.073,steel)
    }
    for(let t=start;t<end;t+=1.02) metal.box(t,height+.24,z,.33,.14,2.35,steel)
    for(let t=start;t<end-2;t+=5.5) {
      const f=frame(t,height+.67,z+2.58,0,stone)
      if(rng()<.68) ivy(f,0,0,.21,4,range(2.1,5.3))
    }
    const nodes=[]
    for(const p of pillars) {
      solid(p,z,2.06,2.34,height)
      beam(p,height*.43,z,1.76,height*.86,1.99,0x9e9f98)
      beam(p,.66,z,2.14,1.38,2.41,0xbcb7a8)
      beam(p,height-1.79,z,2.34,.88,4.5,concrete)
      for(const j of [-1,1]) {
        beam(p,.91,z+1.235*j,2.08,.24,.05,rust)
        stone.pipe([p,height-3.74,z],[p,height-1.62,z+j*1.34],.73,0x979891,1.04,6)
      }
      ao.decal(p,.116,z,6.8,7.1,0xffffff)
      bush(p+.79,z+1.13,1.39)
      bush(p-1,z-.8,.83)
      metal.pipe([p,height+.48,z-2.13],[p,height+6.83,z-2.13],.118,steel,.071)
      metal.pipe([p,height+6.05,z-2.13],[p,height+6.05,z+.89],.09,steel,.071)
      metal.pipe([p,height+5.09,z-2.13],[p,height+6.05,z-.09],.059,steel)
      const node=[p,height+5.98,z]
      const prev=nodes[nodes.length-1]
      if(prev) {
        cable(metal,prev,node,.45,.058)
        cable(metal,[prev[0],prev[1]+.5,prev[2]-2],[p,node[1]+.5,z-2],1.05,.061)
      }
      nodes.push(node)
    }
    if(broken) {
      // Broken service run; exposed metal and dead cables loop below the deck.
      for(let k=0;k<34;k++) {
        const dz=range(-2.28,2.28), y=height+range(-.97,.2)
        const d=range(.4,2.2)
        stone.box(end-.2,y,z+dz,d,.48,.47,pick([concrete,0x898c88,steel]),range(-.36,.36),.69,range(-.45,.45))
        metal.pipe([end,y,z+dz],[end+range(.31,2.04),y-range(.22,1.88),z+dz+range(-.22,.22)],.033,rust,.028,4)
      }
      for(let k=0;k<5;k++)
        cable(metal,[end-.52,height-.63,z+1.5],[end-range(3,10),height-.92,z+2],range(1.5,4.8),.035)
      const side=frame(end,height,z,half,stone)
      ivy(side,.22,.13,.53,3.9,4.24)
    }
  }

  function train(x,y,z) {
    const radius=1.63
    for(let j=0;j<2;j++) {
      const u=x-j*13.6
      stone.box(u,y+1.92,z,13.3,2.92,3.12,0xdad2b8)
      stone.box(u,y+3.53,z,13.07,.29,2.91,0xb8c1b9)
      stone.box(u,y+1.18,z,13.39,1.43,3.21,0xbb492c)
      metal.box(u,y+.4,z,12.5,.63,2.61,steel)
      metal.box(u,y+.39,z,13.43,.25,3.03,dark)
      for(let k=-1;k<=1;k++) {
        stone.box(u+k*3.77,y+3.8,z,1.91,.43,1.91,0x858a87)
        for(const s of [-1,1]) {
          const dx=u+k*4.31
          glass.box(dx,y+2.38,z+s*1.578,2.62,1.11,.082,0x2d434b,0,.3)
          metal.box(dx,y+2.38,z+s*1.63,.09,1.21,.055,steel)
          metal.box(dx,y+2.38,z+s*1.64,2.62,.072,.06,steel)
          if(k<1) {
            stone.box(dx+2.14,y+1.92,z+s*1.611,1.33,2.87,.087,0xc6c6b8)
            glass.box(dx+2.14,y+2.38,z+s*1.66,1.1,1.11,.054,0x2d4143)
            metal.box(dx+2.14,y+1.92,z+s*1.692,.051,2.91,.048,steel)
          }
        }
      }
      for(let s of [-1,1]) {
        metal.box(u,y+1.5,z+s*radius,13.33,.12,.069,0xf6c07b)
        metal.box(u,y+3.2,z+s*radius,13.33,.17,.069,0xb54124)
      }
      if(!j) {
        const f=frame(u+6.7,y,z,half,stone)
        f.box(0,2.32,0,2.9,1.84,.111,dark)
        f.box(0,1.14,0,3.17,.64,.13,0xc24424)
        for(let s of [-1,1]) {
          glass.box(...f.at(s*.71,2.18,.079),1.29,1.13,.081,0x37515a,half,.38)
          f.box(s*1.08,1.34,.11,.41,.23,.13,0xfce5b4)
        }
        sign(8,f,0,3.01,.084,1.91,.36)
        bush(u+5.1,z+.43,1.3,y+3.75)
      }
      const side=frame(u,y+3.46,z+1.61,0,stone)
      ivy(side,-2.36,0,.18,3.4,2.38)
    }
  }

  railway(-57,-6.93,-2.41,8.4,[-49,-27,-11],true)
  train(-14.32,8.67,-2.41)
  railway(-56,56,-41.71,10.83,[-48,-26,-9.1,11,31,51],false)
  train(29,11.08,-41.71)
  sign(8,frame(-18,8.21,.38,0,stone),0,0,.1,6,.97)
  sign(3,frame(0,10.33,-38.92,0,stone),0,0,.1,7.6,1.27)
  // The terminal throat remains open to the skyline.
  for(let side of [-1,1]) {
    const x=side*17
    beam(x,3.89,-89.25,27,7.81,8.1,0x858781)
    for(let i=0;i<4;i++) {
      const u=side*(5+i*7.15)
      beam(u,3.81,-84.9,.65,7.6,1.46,0xd3d1c2)
      glass.box(u+side*3.56,4.11,-85.13,6.34,6.3,.24,0x354447)
    }
    tree(x,-86,7.6,7.89)
    sign(side>0?3:8,frame(x,5.85,-85,0,stone),0,0,.67,10,1.86)
    ivy(frame(x,7.87,-84.57,0,stone),0,0,0,16,4.6)
  }
  beam(0,6.5,-85,13.4,2.73,3.23,concrete)
  sign(2,frame(0,6.48,-83.3,0,stone),0,0,.16,7.3,2.21)

  // The old utility network follows both edges of the crossing.
  function utility(x,z,h,across) {
    const f=frame(x,0,z,across?half:0,metal)
    metal.pipe([x,0,z],[x,h,z],.171,steel,.09,6)
    f.box(0,h-.5,0,2.1,.112,.122,steel)
    f.box(0,h-1.2,0,1.61,.1,.121,steel)
    f.box(0,h-2.41,.21,.56,.85,.52,0x747568)
    for(let s of [-1,1]) f.box(s*.81,h-.37,0,.11,.33,.13,0x99978c)
    for(let i=0;i<3;i++) f.box(0,.61+i*.32,0,.28,.16,.28,0xc98939)
    solid(x,z,.29,.29,h)
    ao.decal(x,.098,z,1.65,1.32,0xffffff)
    return {attachment:(u,v,w)=>f.at(u,h+v,w)}
  }

  const along=[[-12.4,22],[-12.47,6.19],[-12.77,-14],[-12.42,-35.67],[-12.71,-60.5],[-12.57,-81.9]]
  for(let side of [-1,1]) {
    const poles=along.map(([x,z])=>utility(side*x,z,range(6.8,8.5),false))
    for(let k=1;k<poles.length;k++) {
      for (let i=0;i<4;i++) {
        const u=[-.8,0,.8,.44][i], v=[-.43,-1.31,-.43,-2.25][i]
        cable(metal,poles[k-1].attachment(u,v,0),poles[k].attachment(u,v,0),
          range(.44,1.82),i===3?.048:.023)
      }
    }
    for(let i=0;i<3;i++) {
      const a=poles[1].attachment(.7,-.18-i*.28,0)
      const b=poles[2].attachment(-.63,-.62-i*.28,0)
      if(side<0) cable(metal,a,[-b[0],b[1],b[2]],1.51+i*.32,.028)
    }
  }

  function signal(x,z,rot) {
    const f=frame(x,0,z,rot,metal)
    const {box,at}=f
    metal.pipe([x,0,z],[x,6.39,z],.113,0x636965,.091,7)
    metal.pipe(at(0,5.63,0),at(4.23,5.63,0),.082,steel)
    metal.pipe(at(0,6.34,0),at(3.16,5.63,0),.032,steel)
    box(3.7,5.04,0,1.61,.58,.35,dark)
    box(3.71,5.33,.13,1.59,.068,.6,steel)
    box(3.71,5.44,0,.093,.43,.14,steel)
    for(let i=0;i<3;i++) {
      const u=3.19+i*.51
      const b=i===2?lamps:metal
      const shade=i===2?0xff512e:0x353b39
      b.pipe(at(u,5.04,.19),at(u,5.04,.205),.18,shade,.02,9)
    }
    box(.81,4.88,0,1.46,.51,.164,0x2d403c)
    sign(z>0?14:2,f,.81,4.88,.093,1.43,.5)
    box(.32,2.68,0,.39,.86,.25,steel)
    box(.32,2.89,.146,.29,.25,.15,0x953f35)
    box(.32,2.49,.146,.29,.25,.15,dark)
    solid(x,z,.21,.21,6)
    bush(x,z,.55)
    tuft(x+.37,z,.87)
  }
  signal(-11.57,4.53,0)
  signal(11.69,-10.47,pi)
  signal(-11.31,-37.57,0)
  signal(11.32,-58.13,pi)
  signal(35.83,-37.34,half)
  signal(-35.52,-59.16,-half)
  // Cantilevered direction boards over the eastern approach.
  const f=frame(11.6,0,3.1,0,metal)
  metal.pipe(f.at(0,0,0),f.at(0,6.96,0),.14,steel,.1)
  f.box(-3.6,6.45,0,7.35,.23,.22,steel)
  f.box(-3.6,5.64,0,7.35,.14,.14,steel)
  f.box(-4.2,6.01,.16,4.89,1.77,.26,dark)
  sign(2,f,-4.2,6.01,.32,4.77,1.66)
  solid(11.6,3.1,.27,.27,6)

  // Minato Terminal. The central shutter and illuminated ribs cap the
  // northern boundary without occluding the broken communications tower.
  beam(0,2.71,-85.4,7.37,5.35,1.1,0x4d4e49)
  for(let i=0;i<14;i++) beam(0,.29+i*.35,-84.78,7.15,.07,.13,steel)
  const gate=frame(0,0,-84.57,0,stone)
  sign(13,gate,0,2.42,.11,3.18,1.72)
  beam(0,7.92,-84.7,13.8,.18,3.61,0x6d7369)
  beam(0,5.09,-84.4,13.55,.24,3.06,steel)
  beam(0,4.91,-83.26,7.4,.16,.41,0xb17944)
  for(let s of [-1,1]) {
    beam(s*3.42,2.54,-84.39,.48,5.07,.91,steel)
    lamps.box(s*3.42,2.65,-83.91,.106,4.03,.066,0xff5827)
    beam(s*4.1,3.33,-83.92,.96,6.66,.62,0x6a6e6f)
    for(let j=0;j<4;j++) beam(s*4.1,.46+j*.73,-83.56,.97,.24,.1,0xd19843)
    for(let k=0;k<4;k++) {
      const u=s*(8.56+k*7.15)
      for(let j=-2;j<=2;j++) beam(u+j*1.17,3.38,-84.96,.121,6.43,.19,steel)
      for(let j=1;j<=3;j++) beam(u,.38+1.42*j,-84.95,6.54,.12,.21,steel)
      beam(u,.59,-84.78,6.52,.93,.47,0x6c6b66)
      beam(u,4.41,-84.7,6.74,.26,1.34,0x92928a)
      lamps.box(u,4.25,-84.28,2.11,.048,.12,0xffd08c)
    }
    metal.pipe([s*5.25,7.78,-84],[s*5.25,10.03,-84],.087,steel)
    lamps.box(s*5.25,10.12,-84,.14,.22,.14,0xff4433)
    cable(metal,[s*5.25,9.68,-84],[s*15.4,8.27,-85],.73,.042)
    cable(metal,[s*5.25,9.62,-84],[s*15.4,8.52,-85],1.38,.038)
    ao.decal(s*4,.024,-83.92,7,3,0xffffff)
    for(let j=0;j<5;j++) markings.decal(s*(6.8+1.78*j),.016,-80.4,.14,5.65,0xffda84)
    markings.decal(s*10.36,.016,-77.6,7.1,.14,0xffda84)
  }
  for(let n=-7;n<=7;n++) {
    const u=n*.71
    markings.quad([u,.017,-81.61],[u+.38,.017,-81.61],[u+.89,.017,-82.37],[u+.51,.017,-82.37],0xe6b560)
  }
  // Retaining walls and shop lots on the parallel streets.
  for(let s of [-1,1]) {
    const wall=frame(s*54.28,0,-24,-s*half,stone)
    wall.box(0,1.69,0,124,3.41,.62,0x85877d)
    wall.box(0,3.52,0,124,.31,.78,0x999b90)
    for(let i=-10;i<=10;i++) {
      wall.box(i*6,1.85,.28,.61,3.62,.52,0xbdb9a5)
      if(i%2) {
        const u=i*6-3
        wall.box(u,1.83,.34,4.21,1.81,.17,steel)
        sign([9,3,8,6][Math.abs(i+3)/2%4],wall,u,1.83,.44,4.03,1.67)
      }
    }
    for(let i=0;i<6;i++) {
      const x=s*(4.5+9*i)
      beam(x,1.97,38.66,8.9,3.96,1,0x82867e)
      beam(x,3.94,38.54,9.01,.23,1.22,concrete)
      beam(x-3.88,2.2,38.24,.62,4.43,.85,0xb4b3a7)
      const ad=frame(x,2.21,38.1,pi,stone)
      sign(i%2?13:9,ad,0,0,.01,i%2?2.28:3,1.31)
    }
  }
  // Emergency broadcast mast over the western pillars.
  const antenna=-49.1
  for(let k=0;k<4;k++) {
    const p=(j,y)=>[antenna+Math.cos(j*half+.78)*(1.65-y*.059),y,-48+Math.sin(j*half+.78)*(1.65-y*.059)]
    metal.pipe(p(k,0),p(k,23),.18,steel,.064)
    for(let y=0;y<21;y+=3) {
      metal.pipe(p(k,y),p(k+1,y+3),.072,rust)
      metal.pipe(p(k,y),p(k+1,y),.073,steel)
    }
  }
  for(let j=0;j<3;j++) beam(antenna,7+j*6,-48,2.97-j*.54,.39,2.97-j*.54,0xc6beb1)
  beam(antenna,1.54,-48,2.61,3.08,2.61,steel)
  lamps.box(antenna,23.07,-48,.26,.23,.26,0xff5e34)
  solid(antenna,-48,2.61,2.61,23)

  // Rain garden terraces behind the southern row of shops.
  for(let i=0;i<4;i++) {
    const x=29+i*6.3
    beam(x,.38,34.57,5.34,.78,2.74,0xa4a498)
    beam(x,.84,34.57,5.51,.16,2.91,concrete)
    beam(x,.96,34.57,5.04,.12,2.52,0x4d4534)
    solid(x,34.57,5.4,2.82,1)
    for(let u=-2;u<=2;u++) bush(x+u,34.37,1.47,1)
    ivy(frame(x,.86,33,pi,stone),0,0,.12,4,.86)
  }
}
