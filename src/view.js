import { createLab } from './lab.js'
import * as T from 'three'
import { loadJanis } from './janis.js'
import { createPartner,createEnemy } from './actors.js'
import { makeLight,transmitter,composite,streetReflections } from './sky.js'
import { createEffects,contact,landmarks,threat } from './fx.js'
import { createCity } from './city.js'
import { createBathroom } from './city-wc.js'
import { clamp,turn,angle,distance } from './game.js'

const traits={High:[1.5,2048],Balanced:[1,1024],Low:[.78,512]}
export async function createView(settings){
  const {createJanis,fitFabric}=await loadJanis()
  const canvas=document.getElementById('world')
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:true})
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.enabled=true
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.05
  const camera=new T.PerspectiveCamera(56,innerWidth/innerHeight,.055,280)
  const scene=new T.Scene()
  const light=makeLight(scene)
  const compositePass=composite(renderer)
  const city=createCity(scene)
  transmitter(scene)
  const markers=landmarks(scene)
  const hero=createJanis(),partner=createPartner()
  const reflect=streetReflections()
  reflect(hero)
  reflect(partner)
  hero.root.add(contact(.9))
  partner.root.add(contact(1.1))
  scene.add(hero.root,partner.root)
  const fx=createEffects(scene,hero)
  const orbit={yaw:0,pitch:.102,distance:3.58,lock:null,shake:0}
  let crowd=[],cameraRange=orbit.distance,dollView=null,dollAngle=2.89
  const follow=new T.Vector3(),eye=new T.Vector3(),boom=new T.Vector3()
  function resize(){
    camera.aspect=innerWidth/innerHeight
    camera.updateProjectionMatrix()
    const [ratio,size]=traits[settings.quality]
    const pixels=Math.sqrt(2860000/(innerWidth*innerHeight))
    renderer.setPixelRatio(Math.min(devicePixelRatio,ratio,pixels))
    renderer.setSize(innerWidth,innerHeight,false)
    const sun=scene.children.find(c=>c.castShadow && c.isDirectionalLight)
    if(sun.shadow.mapSize.width!==size){
      sun.shadow.mapSize.set(size,size)
      sun.shadow.map?.dispose()
      sun.shadow.map=null
    }
  }
  function reset(game){
    orbit.yaw=0
    orbit.pitch=.102
    orbit.lock=null
    follow.set(game.p.x,1.49,game.p.z)
  }
  function positionCamera(dt,game){
    const p=game.p
    const tracking=orbit.lock
    const ease=k=>1-Math.exp(-dt*k)
    if(tracking){
      if(tracking.dead || distance(tracking,p)>21)orbit.lock=game.nearest(p,17)
      else{
        orbit.yaw+=turn(orbit.yaw,angle(p,tracking))*ease(7)
        orbit.pitch+=(.22-orbit.pitch)*ease(5)
      }
    }
    follow.lerp(eye.set(p.x,1.49,p.z),ease(21))
    const {yaw,pitch}=orbit
    const x=Math.sin(yaw), z=Math.cos(yaw)
    const offset=Math.min(.51,camera.aspect*.42)
    // Retract the boom before it passes through architecture.
    const retreat=orbit.distance+(game.active?1.36:0)+(p.sprint&&p.speed>5?.41:0)
    cameraRange+=(retreat-cameraRange)*ease(5)
    const r=cameraRange*Math.cos(pitch)
    boom.copy(follow)
    boom.x+=x*r+z*offset
    boom.z+=z*r-x*offset
    boom.y+=Math.sin(pitch)*cameraRange
    const limit=game.obstruction(follow,boom,.17,Math.min(boom.y,1.32))
    camera.position.lerpVectors(follow,boom,Math.max(.095,limit))
    const amount=orbit.shake
    if(amount>.0005){
      camera.position.y+=amount*(Math.random()-.5)
      camera.position.x+=amount*(Math.random()-.5)
      orbit.shake*=Math.exp(-dt*13)
    }
    camera.rotation.set(-pitch,yaw,0,'YXZ')
    camera.updateMatrixWorld()
  }
  function render(dt,game,ui){
    const {p,rook,enemies,time}=game
    if(crowd[0]?.actor!==enemies[0]){
      for(const {model,warning} of crowd){
        scene.remove(model.root,warning)
        const shadow=model.root.getObjectByName('Contact')
        shadow.geometry.dispose()
        shadow.material.dispose()
        model.dispose()
        warning.geometry.dispose()
        warning.material.dispose()
      }
      crowd=enemies.map(actor=>{
        const model=createEnemy(actor.type),warning=threat(actor)
        reflect(model)
        model.root.add(contact(actor.r*2.28))
        scene.add(model.root,warning)
        return {model,actor,warning}
      })
    }
    function pose(model,state){
      model.root.position.set(state.x,0,state.z)
      model.root.rotation.y=state.yaw
      model.root.visible=state.dead<1
      if(model.root.visible)model.update(dt,{...state,time})
    }
    pose(hero,p);pose(partner,rook)
    for(const {model,actor,warning} of crowd){
      pose(model,actor)
      warning.visible=!actor.dead && actor.attack>0 && actor.attack<.52
      if(warning.visible){
        warning.position.set(actor.x,.086,actor.z)
        warning.material.opacity=.33+actor.attack
        warning.scale.setScalar(.65+actor.attack*.69)
      }
    }
    positionCamera(dt,game)
    hero.root.visible=camera.position.distanceTo(follow)>.68 && p.dead<1
    light(camera,follow)
    markers(game)
    city.update(dt,time,camera)
    fx.update(dt,game)
    compositePass(scene,camera,p,settings.quality)
    ui.update(game,camera,orbit.yaw)
  }
  function paperDoll(dt,game){
    const dest=document.getElementById('doll')
    if(!dest||!dest.clientWidth)return
    if(!dollView){
      const scene=new T.Scene(),cam=new T.PerspectiveCamera(34,1,.05,12),model=createJanis({resting:true}),helper=createPartner()
      createBathroom(scene)
      helper.root.position.set(.64,0,-1.1)
      helper.root.rotation.y=2.72
      helper.root.getObjectByName('hammer').scale.setScalar(.00001)
      const pack=new T.Group()
      for(const [w,h,d,y,z,c] of [[.38,.24,.18,0,0,0xe7e3cd],[.32,.17,.05,0,-.1,0x294442],[.04,.13,.015,0,-.132,0xa8eedc],[.13,.04,.015,0,-.132,0xa8eedc],[.26,.032,.13,.14,0,0x313534]]){
        const part=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:c}))
        part.position.set(0,y,z)
        pack.add(part)
      }
      pack.position.set(0,1.25,-.34)
      helper.root.add(pack)
      reflect(model)
      reflect(helper)
      const key=new T.DirectionalLight(0xffead6,2.5)
      const rim=new T.DirectionalLight(0xffdfa7,3)
      key.position.set(2,3,3)
      rim.position.set(-2,2,-2)
      scene.add(new T.HemisphereLight(0xfff6ef,0xc3d2dc,1.8),key,rim,model.root,helper.root)
      dollView={scene,cam,model,helper}
    }
    const {scene:studio,cam,model,helper}=dollView
    model.root.rotation.y=dollAngle
    const time=performance.now()*.001
    model.update(dt,{time,gear:game.selection,wet:game.p.wet,soil:game.p.soil})
    helper.update(dt,{time})
    for(const s of [-1,1]){
      helper.root.getObjectByName('arm'+s).rotation.set(.13,0,-s*.085)
      helper.root.getObjectByName('fore'+s).rotation.set(1.46,s*.17,0)
    }
    const ratio=Math.min(1.5,devicePixelRatio)
    const w=Math.floor(dest.clientWidth*ratio),h=Math.floor(dest.clientHeight*ratio)
    if(dest.width!==w||dest.height!==h){dest.width=w;dest.height=h}
    cam.aspect=w/h
    cam.position.set(.06,.94,Math.max(3.83,3.05/cam.aspect))
    cam.updateProjectionMatrix()
    // Reuse the same GPU context while the field is paused.
    if(canvas.width!==w||canvas.height!==h){renderer.setPixelRatio(1);renderer.setSize(w,h,false)}
    renderer.render(studio,cam)
    const ctx=dest.getContext('2d')
    ctx.clearRect(0,0,w,h)
    ctx.drawImage(canvas,0,0)
  }
  resize()
  let studio
  function lab(dt, game){
    studio ??= createLab(renderer,createJanis,fitFabric,reflect)
    studio(dt,game.p)
  }
  return {lab,colliders:city.colliders,render,orbit,resize,reset,fx,paperDoll,rotateDoll:delta=>{dollAngle+=delta}}
}
