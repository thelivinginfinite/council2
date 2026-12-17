import {frame} from './city-mesh.js'

const pi=Math.PI
const dark=0x202829,steel=0x535551,rust=0x925032,concrete=0xb4b0a7

export function streets({batches,nature,rng,range,pick,solid}) {
  const {buildings:stone,fittings:metal,glazing:glass,shadows:ao}=batches
  const {tree,tuft,bush,ivy}=nature
  const shadow=(x,z,w,d,angle=0)=>ao.decal(x,.092,z,w,d,0xffffff,angle)

  // Wrecks built from a side profile, with a shallow crown over the roof.
  function car(x,z,yaw,tint,van=false) {
    const f=frame(x,0,z,yaw,metal), {at,box}=f
    const roof=van?1.94:1.41, back=van?-1.96:-1.07
    const co=Math.abs(Math.cos(yaw)),si=Math.abs(Math.sin(yaw))
    solid(x,z,1.69*co+3.43*si,1.69*si+3.43*co,roof)
    shadow(x,z,3.82,6.6,yaw)
    shadow(x,z,2.67,5.14,yaw)
    box(0,.42,0,1.77,.28,4.18,dark)
    const profile=[[-2.09,.48,.87],[-2.08,.91,.92],[van?-2.05:-1.7,.99,.91],
      [back,roof-.03,.77],[-.71,roof+.025,.76],[.34,roof,.77],
      [1.13,.95,.92],[2.04,.83,.89],[2.12,.69,.9],[2.08,.48,.88]]
    const point=(i,s)=>at(profile[i][2]*s,profile[i][1],profile[i][0])
    for(let k=0;k<profile.length-1;k++){
      const window=(k===2 || k===5)
      const b=window?glass:stone
      b.quad(point(k+1,-1),point(k+1,1),point(k,1),point(k,-1),window?0x42565c:tint,1,1,.52)
    }
    for(const s of [-1,1]) {
      const side=(batch,l,r,p,q,col)=>batch.quad(...(s>0?[r,l,q,p]:[l,r,p,q]),col,1,1,.39)
      const below=i=>at(.88*s,.38,profile[i][0])
      for(let k=1;k<8;k++) {
        const a=point(k,s),b=point(k+1,s)
        if(k>=2&&k<=5) {
          const lo=at(.92*s,.95,profile[k][0]),hi=at(.92*s,.95,profile[k+1][0])
          side(glass,lo,hi,b,a,0x38505a)
          side(stone,below(k),below(k+1),hi,lo,tint)
          metal.pipe(a,b,.043,tint)
          if(k===4) metal.pipe(lo,a,.056,dark)
          if(k===2||k===5) metal.pipe(a,b,.065,tint)
        } else side(stone,below(k),below(k+1),b,a,tint)
      }
      box(s*.9,.49,0,.074,.138,4,steel)
      box(s*.91,.936,-.28,.066,.054,2.69,steel)
      box(s*.98,.981,.83,.25,.117,.17,tint)
      for(let k of [-1,1]) {
        const dz=k*1.37
        metal.pipe(at(s*.69,.32,dz),at(s*.976,.32,dz),.341,dark,.341,12)
        metal.pipe(at(s*.976,.32,dz),at(s*.978,.32,dz),.345,dark,.002,12)
        metal.pipe(at(s*.981,.32,dz),at(s*.983,.32,dz),.194,steel,.047,9)
        box(s*.914,.84,k*.53,.06,.046,.19,0xb4b09c)
      }
      box(s*.648,.71,2.063,.42,.179,.141,0xc2b899)
      box(s*.63,.77,-2.099,.52,.156,.049,0x8f3327)
      box(0,.412,s*2.083,1.79,.16,.16,steel)
      box(0,.506,s*2.168,.49,.146,.053,0xd5c69e)
    }
    box(0,.733,2.122,.79,.137,.091,dark)
    for(let k=0;k<6;k++) {
      const p=at(range(-.86,.86),.71,range(-1.92,1.41))
      tuft(p[0],p[2],range(1,1.7))
    }
    const over=at(range(-.33,.33),roof,range(-.83,.16))
    const p=at(.73,0,-1.44)
    bush(p[0],p[2],range(.76,1.4))
    if(rng()<.48) bush(over[0],over[2],.77,roof-.21)
  }
  car(-7.58,7.23,.43,0xc1c4bb)
  car(9.14,-6.28,-.12,0x616c68,true)
  car(8.52,-25.69,-.21,0x96432a)
  car(-11.19,-29.18,.045,0x446373,true)
  car(8.65,22.34,-.38,0x746c5e)
  car(-27.08,.96,1.75,0xa99464)
  car(-38,14.31,-.16,0x567078)
  car(-35.42,-60,.83,0xbdc1bb)
  car(24.12,-39,1.56,0x657171)
  car(38.33,-20,.26,0x867863,true)
  car(21.63,-78.12,1.34,0xbab7ac)
  car(-6.49,-52.93,-1.14,0x976d46)
  car(47.27,10.61,.23,0x616558,true)

  function barrier(x,z,yaw) {
    const co=Math.abs(Math.cos(yaw)),si=Math.abs(Math.sin(yaw))
    solid(x,z,2.66*co+.45*si,2.66*si+.45*co,.88)
    shadow(x,z,4.34,1.83,yaw)
    const f=frame(x,0,z,yaw,stone)
    f.box(0,.146,0,2.7,.26,.66,concrete)
    f.box(0,.51,0,2.68,.72,.39,concrete)
    for(let s of [-1,1]) {
      f.box(0,.32,s*.2,2.68,.21,.16,concrete,0,.8,-s*.43)
      f.box(0,.654,s*.201,2.59,.31,.021,dark)
      for(let k=-1.19;k<1.07;k+=.41) {
        const p=(x,y)=>f.at(x*s,y,.221*s)
        metal.quad(p(k,.5),p(k+.18,.5),p(k+.34,.808),p(k+.16,.808),0xd28c42)
      }
    }
    tuft(x,z-.34)
    tuft(x+.59,z+.3)
  }
  for(const args of [[-9.8,11.19,-.15],[-6.94,11.76,-.09],[9.82,6.2,.25],[7.1,6.98,.29],
    [6.8,-16.64,-.36],[-8.61,-22.5,-.19],[-40,-7.8,-.63],[-32,-39,0],
    [35.8,-30,.29],[38.4,-31,.33],[12.9,-53.5,0],[-9.8,-68.6,.54]]) barrier(...args)

  // Ruined verges and natural regeneration. Debris drifts outwards from each
  // cluster, leaving the walkable centre of the street clear.
  function debris(x,z,r,n) {
    const palette=[0x87837f,0x706864,0xa09d92,0x5c6260,0xb6b2aa,rust]
    shadow(x,z,r*2.7,r*1.74)
    for(let i=0;i<n;i++) {
      const d=Math.sqrt(rng()), t=rng()*pi*2
      const u=x+Math.cos(t)*r*d, v=z+Math.sin(t)*r*d*.84
      const size=(.04+.53*(1-d))*range(.64,1.78)
      const tint=pick(palette), tilt=range(-.6,.6)
      if(i%2) metal.box(u,size*.15,v,size,.45*size,size*.64,tint,t,.35,tilt)
      else stone.pipe([u,0,v],[u+.16*size,size*.33,v-.1*size],size*.53,tint,size*.08,5)
      if(i%3===0) tuft(u,v,range(.47,1.35))
    }
  }
  function verge(x,z,s=1) {
    const r=1.17*s
    bush(x,z,r)
    for(let i=0;i<22;i++) {
      const u=x+range(-1.4,1.4)*s,v=z+range(-2.1,2.1)*s
      tuft(u,v,s*range(.67,1.84))
    }
    debris(x+.4,z,r*1.54,13)
  }
  for(const [x,z,h] of [
    [-9.55,13.7,8.9],[11.16,10.97,7.7],[-12.1,-9.47,9.9],[9,-14.55,11.39],
    [-10.1,-23.6,7.5],[11,-23.5,8.1],[-11.4,-34.1,12.8],[-8,-57.8,10.7],
    [9.84,-63,8.89],[-16.62,-74.8,9.9],[18.83,-72.69,10.4],[-33,-6,10.3],
    [-36.54,-23,8.2],[-47.84,-49.36,11],[22.37,4.51,8.9],[33.5,-5.42,11.2],
    [37.51,-11.9,7.7],[35.62,-54.36,11.7],[48.23,-39.31,8.6],
    [14.2,25.76,11.8],[-30,29.64,12.1],[38.11,27.6,8.34],[48.4,28.75,10.89]
  ]) {
    tree(x,z,h)
    verge(x-.34,z+.47,1.32)
  }
  for(let s of [-1,1]) {
    for(let i=0;i<17;i++) {
      const x=s*range(50,53),z=range(-82,36)
      if(i%3===0) tree(x,z,range(5,11))
      bush(x,z,range(1.4,3))
      for(let j=0;j<6;j++) tuft(x+range(-2,2),z+range(-2,2),2.1)
    }
    for(let i=0;i<14;i++) {
      const x=s*range(7.5,11.69), z=range(-68,23.5)
      if(Math.abs(z-10)<1.82||Math.abs(z+34)<1.5) continue
      verge(x,z,range(.6,1.25))
    }
    for(let i=0;i<12;i++) {
      const x=s*range(12,52)
      bush(x,-82.7,range(1.5,3))
      bush(x,36,range(1.58,3.24))
    }
  }
  for(let [x,z,r] of [[-4.8,14.56,1.78],[5.21,10.55,1.3],[-3.75,3.3,1.26],[8.71,.67,2.4],
    [-7,-4,2.3],[-9.7,-18,2.07],[2.68,-30,1.98],[6.7,-36.3,1.58],[9.3,-58.9,2.6],
    [36.21,-44,1.4],[38.11,-55,2.5],[20.64,-44,1.45],[-7.57,-79,2.5],[5.61,-68.14,1.58]])
    debris(x,z,r,24)

  // Loose leaves and scraps of weathered paper.
  const litter=[0x926831,0xdb9b48,0xa3471f,0x979347,0x857349,0xaf9f7c,0x454234]
  for(let i=0;i<2550;i++) {
    const x=range(-12,12),z=range(-84,30),s=range(.025,.099)
    const y=.018+rng()*.018,w=s*range(.23,.42),col=pick(litter)
    const f=frame(x,y,z,rng()*pi,metal)
    metal.quad(f.at(-w,0,0),f.at(.01,.003,s*.53),f.at(w,.01,-s*.13),f.at(0,.013,-s*.78),col)
  }
  for(let i=0;i<148;i++) {
    const x=range(-42,42),z=range(-81,28),yaw=rng()*pi
    const f=frame(x,range(.064,.08),z,yaw,metal)
    const p=(u,v)=>f.at(u,u>.03?.064:0,v)
    metal.quad(p(-.11,.17),p(.11,.17),p(.11,-.17),p(-.11,-.17),pick([0xb8af96,0x8f8872,0xb7b6a4]))
  }

  // Rubble fans below the sheared railway, scattered across both verges.
  // Use a rough, tapered section for each chunk of broken concrete.
  function spall(x,z,s) {
    const col=pick([0x9b9990,0xb7b4a8,0x887c6e,0xb9b8aa,0x777571,0x6d5e54])
    const f=frame(x,0,z,rng()*pi,stone)
    const h=range(.23,.51)*s
    const foot=[],rim=[]
    for(let k=0;k<5;k++) {
      const a=k*pi*.4, u=Math.cos(a)*s, v=Math.sin(a)*s*.73
      foot.push(f.at(.55*u,-.019,.59*v))
      rim.push(f.at(u*range(.29,.6),h*range(.47,1.32),v*range(.29,.55)))
    }
    for(let k=0;k<5;k++) {
      const j=(k+1)%5
      stone.quad(foot[j],foot[k],rim[k],rim[j],col,1,1,.28)
    }
    stone.quad(rim[3],rim[2],rim[1],rim[0],col)
    stone.quad(rim[0],rim[4],rim[3],rim[3],col)
    if(s>.32) shadow(x,z,s*2.4,s*1.71)
  }
  for(const [x,z,r] of [[-6.12,13.81,2.11],[6.68,14.13,2.39],[9.05,7.19,1.92],[-7.71,-1.85,2.32],
    [-5.84,21.06,1.93],[7.89,-33.86,1.72],[36.9,-37.26,1.62],[48.72,-52.87,1.72]]) {
    shadow(x,z,r*2.7,r*1.86)
    for(let i=0;i<48;i++) {
      const a=range(0,pi*2), d=Math.sqrt(rng())
      const u=x+r*d*Math.cos(a),v=z+r*d*Math.sin(a)*.7
      const size=(1-d)*range(.14,.92)+.046
      spall(u,v,size)
      if(i%4===0) tuft(u,v,range(.54,1.61))
    }
    const f=frame(x,.13,z,rng()*pi,stone)
    f.box(0,0,0,1.59,.29,.44,concrete,0,.41,.26)
    for(let d of [-1,1]) metal.pipe(f.at(.68,.01,d*.151),f.at(1.46,.21,d*.237),.019,rust)
    bush(x+r*.27,z+.44,.68)
  }
}
