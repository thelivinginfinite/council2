import * as T from 'three'
import { logs,relays } from './game.js'

const tau=Math.PI*2
function softDot(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')
  const g=ctx.createRadialGradient(64,64,0,64,64,64)
  for(const [offset,value] of [[0,1],[.2,.78],[.6,.22],[1,0]])g.addColorStop(offset,'rgba(255,255,255,'+value+')')
  ctx.fillStyle=g
  ctx.fillRect(0,0,128,128)
  return new T.CanvasTexture(canvas)
}
const soft=softDot()
function muzzleFlare(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')
  ctx.translate(64,64)
  const glow=ctx.createRadialGradient(0,0,2,0,0,64)
  glow.addColorStop(0,'white')
  glow.addColorStop(.23,'#ffeaa7f0')
  glow.addColorStop(.51,'#ff982f80')
  glow.addColorStop(1,'#ff6e1300')
  ctx.fillStyle=glow
  ctx.fillRect(-64,-64,128,128)
  ctx.globalCompositeOperation='lighter'
  for(const width of [62,39,49,36]){
    ctx.rotate(Math.PI/4)
    ctx.drawImage(soft.image,-width,-4,width*2,8)
  }
  return new T.Sprite(new T.SpriteMaterial({
    map:new T.CanvasTexture(canvas), color:new T.Color(3,2.1,1.25),
    transparent:true, depthWrite:false, blending:T.AdditiveBlending
  }))
}
export function contact(scale=1){
  const m=new T.Mesh(new T.PlaneGeometry(1.7*scale,1.1*scale),new T.MeshBasicMaterial({
    color:0x160e0a,opacity:.78,map:soft,transparent:true,depthWrite:false}))
  m.rotation.x=-Math.PI*.5
  m.name='Contact'
  m.position.y=.087
  return m
}
const unlit=(color,opacity=1)=>new T.MeshBasicMaterial({color,opacity,transparent:opacity<1,depthWrite:opacity===1,side:T.DoubleSide})
function ring(radius,width,color){
  const mesh=new T.Mesh(new T.RingGeometry(radius-width,radius,80),unlit(color,.84))
  mesh.rotation.x=-Math.PI*.5
  mesh.position.y=.091
  return mesh
}
export function threat(e){
  const r=ring(e.reach+.5,.054,0xff4925)
  r.material.transparent=true
  r.material.depthWrite=false
  return r
}
export function landmarks(scene){
  const groups=[]
  for(const [i,s] of [...relays,...logs].entries()){
    const isLog=i>=relays.length
    const group=new T.Group()
    group.position.set(s.x,0,s.z)
    group.scale.setScalar(isLog?.53:1)
    const light=unlit(isLog?0x75f1ff:0xffb82d)
    const iron=new T.MeshStandardMaterial({color:0x393935,metalness:.68})
    const brass=new T.MeshStandardMaterial({color:0xb58648,metalness:.5})
    for(const [h,r,y,m] of [[.22,.64,.11,iron],[.04,.55,.24,light],[.18,.49,.34,iron],[.54,.18,.67,brass],[.12,.31,.98,iron],[.055,.32,1.03,light]]){
      const mesh=new T.Mesh(new T.CylinderGeometry(r*.86,r,h,8),m)
      mesh.position.y=y
      mesh.castShadow=true
      group.add(mesh)
    }
    const spin = new T.Group()
    const shard = new T.Mesh(new T.OctahedronGeometry(.19),light)
    shard.scale.y=1.8
    spin.add(shard)
    const coil = new T.Mesh(new T.TorusGeometry(.37,.019,5,4),brass)
    coil.scale.y=1.4
    spin.add(coil)
    group.add(spin)
    const dot=new T.Sprite(new T.SpriteMaterial({map:soft,color:light.color,transparent:true,opacity:.65,depthWrite:false,blending:T.AdditiveBlending}))
    dot.scale.setScalar(1.6)
    spin.add(dot)
    group.add(contact(1.65))
    scene.add(group)
    groups.push({group,spin})
  }
  return game=>groups.forEach(({group,spin},i)=>{
    group.visible=i<relays.length?i===game.stage:!game.records.includes(i-relays.length)
    spin.rotation.y=game.time*1.55
    spin.position.y=1.69+Math.sin(game.time*2.8)*.063
  })
}

export function createEffects(scene,hero){
  const shock=ring(1,.042,0xff5227)
  const shockHalo=ring(1,.24,0xff5518)
  shock.material.blending=shockHalo.material.blending=T.AdditiveBlending
  scene.add(shock,shockHalo)
  const dust = new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    map:soft,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}),390)
  const leaves = new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({}),118)
  const sparks = new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({blending:T.AdditiveBlending,transparent:true,depthWrite:false}),360)
  for(const mesh of [dust,leaves,sparks]){
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
  }
  const dummy=new T.Object3D(), vec=new T.Vector3(), up=new T.Vector3(0,1,0)
  const flecks=[]
  for(let i=0;i<508;i++){
    const leaf=i>=390
    flecks.push({x:Math.random()*36,y:Math.random()*14,z:Math.random()*36,size:.025+Math.random()*.055})
    if(leaf) leaves.setColorAt(i-390,new T.Color([0xf4c482,0xa4b662,0xdb8926,0xffddc1][i%4]))
    else dust.setColorAt(i,new T.Color(0xffd697).multiplyScalar(Math.random()*2+.5))
  }
  const active=[]
  const flash=new T.PointLight(0xffac47,0,6)
  scene.add(flash)
  function burst(at,n,hue=0xff9d26,y=1){
    const p=new T.Vector3(at.x,y,at.z)
    flash.position.copy(p)
    flash.intensity=Math.min(40,n*.77)
    flash.color.set(hue)
    for(let i=0;i<n;i++){
      const a=Math.random()*tau, f=Math.random()*6, life=.2+Math.random()*.53
      const v=new T.Vector3(Math.sin(a)*f,(Math.random()-.21)*6,Math.cos(a)*f)
      active.push({p:p.clone(),v,life,color:new T.Color(i%3?hue:0xfff0d2).multiplyScalar(2+Math.random()*3)})
    }
    if(active.length>sparks.countMax) active.splice(0,active.length-sparks.countMax)
  }
  sparks.countMax=360
  const flare=muzzleFlare()
  const tracer=new T.Mesh(new T.CylinderGeometry(.012,.004,1,6,1,true),new T.MeshBasicMaterial({
    color:new T.Color(3.6,1.8,.5),transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  const muzzleLight=new T.PointLight(0xffb15d,0,2.3)
  flare.visible=tracer.visible=false
  scene.add(flare,tracer,muzzleLight)
  const start=new T.Vector3(),end=new T.Vector3()
  let pending=false,age=1,length=0
  function shot(target){
    end.copy(target)
    pending=true
    if(target.blocked) burst(target,7,0xffcc74,target.y)
  }
  function updateShot(dt){
    // Simulation fires before the rig is posed. Capture the muzzle once, then
    // keep the tracer in world space as the hand recoils.
    if(pending){
      hero.muzzle.getWorldPosition(start)
      length=vec.subVectors(end,start).length()
      tracer.quaternion.setFromUnitVectors(up,vec.normalize())
      flare.position.copy(start).addScaledVector(vec,.046)
      flare.material.rotation=Math.random()*tau
      muzzleLight.position.copy(flare.position)
      age=0
      pending=false
    }else age+=dt
    const heat=Math.max(0,1-age/.066)
    const tail=Math.max(0,1-age/.085)
    muzzleLight.intensity=3.6*heat*heat
    flare.visible=heat>0
    tracer.visible=tail>0 && length>0
    if(flare.visible){
      flare.scale.setScalar(.31+.21*(1-heat))
      flare.material.opacity=heat*heat
    }
    if(tracer.visible){
      tracer.position.lerpVectors(end,start,.5*tail)
      tracer.scale.y=length*tail
      tracer.material.opacity=tail
    }
  }
  function update(dt,game){
    const t=game.time, p=game.p
    const wave=game.pulse
    shock.visible=shockHalo.visible=!!wave
    if(wave){
      const scale=wave.r||12*(1-wave.t/1.1)
      shock.position.set(wave.x,.13,wave.z)
      shock.scale.setScalar(scale)
      shock.material.opacity=wave.r?1:.65+.22*Math.sin(t*24)
      shockHalo.position.set(wave.x,.155,wave.z)
      shockHalo.scale.setScalar(scale)
      shockHalo.material.opacity=wave.r?.48:.13
    }
    flash.intensity*=Math.exp(-dt*15)
    flecks.forEach(({x,y,z,size},i)=>{
      const leaf=i>=390
      const speed=leaf?1.9:.5
      dummy.position.set(p.x+((x+t*speed-p.x+108)%36-18),((y-t*speed*.43)%14+14)%14,p.z+((z+Math.sin(t*.7+y)*1.5-p.z+108)%36-18))
      dummy.rotation.set(t*2+z,i+t*3,x+t)
      dummy.scale.set(size,leaf?size*.48:size,leaf?size*.09:size)
      dummy.updateMatrix()
      if(leaf) leaves.setMatrixAt(i-390,dummy.matrix)
      else dust.setMatrixAt(i,dummy.matrix)
    })
    for(let k=active.length-1;k>=0;k--){
      const a=active[k]
      a.life-=dt
      if(a.life<=0){active.splice(k,1);continue}
      a.p.addScaledVector(a.v,dt)
      a.v.y-=dt*12
      if(a.p.y<.045){a.p.y=.05;a.v.y*=-.5}
    }
    active.forEach(({p,v,life,color},i)=>{
      dummy.position.copy(p)
      dummy.scale.set(.019,.03+v.length()*.017,.019).multiplyScalar(Math.min(1,life*4))
      dummy.quaternion.setFromUnitVectors(up,vec.copy(v).normalize())
      dummy.updateMatrix()
      sparks.setMatrixAt(i,dummy.matrix)
      sparks.setColorAt(i,color)
    })
    sparks.count=active.length
    for(const m of [leaves,dust,sparks])m.instanceMatrix.needsUpdate=true
    if(sparks.instanceColor) sparks.instanceColor.needsUpdate=true
    updateShot(dt)
  }
  return {update,burst,shot}
}
