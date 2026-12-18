import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { loadFabric } from './fabric.js'
import { prepareDrape } from './drape.js'
import { shotPhase, clamp } from './game.js'

const { sin, cos, abs, sqrt, exp, PI, max, min } = Math
const TAU = PI * 2
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const Q = () => new T.Quaternion()
const mix = T.MathUtils.lerp
const smooth = T.MathUtils.smoothstep
const down = V(0, -1, 0)

// Each preview gets independent bones, finger poses and material uniforms.
export async function loadJanis() {
  const loader = new GLTFLoader()
  const [{scene}, pistol, fitFabric] = await Promise.all([
    loader.loadAsync(new URL('./assets/motoko.glb', import.meta.url).href),
    loader.loadAsync(new URL('./assets/sidearm.glb', import.meta.url).href),
    loadFabric()
  ])
  const gun = pistol.scene
  gun.name = 'Sidearm'
  gun.position.set(-.038, -.018, -.073)
  scene.getObjectByName('handR').add(gun)
  scene.name = 'Janis'
  prepareDrape(scene.getObjectByName('Suit'))
  prepareDrape(scene.getObjectByName('Holstered'))
  scene.traverse(part => {
    if (!part.isMesh) return
    part.castShadow = part.receiveShadow = true
    if (part.isSkinnedMesh) part.frustumCulled = false
  })
  const createJanis = options => poseJanis(clone(scene), fitFabric, options)
  return { createJanis, fitFabric }
}

// All two-joint segments point along local -Y. The pole sets the plane
// of the bend, and the end effector can hold a fixed orientation.
function solveChain(a, b, target, pole, end, rotation) {
  const lenA = b.position.length(), lenB = end.position.length()
  const d = clamp(target.length(), abs(lenA-lenB)+.001, lenA+lenB-.00001)
  const mid = (d*d+lenA*lenA-lenB*lenB)/(2*d)
  const dir = target.normalize()
  pole.addScaledVector(dir,-pole.dot(dir)).normalize().multiplyScalar(sqrt(max(0,lenA*lenA-mid*mid)))
  const p = pole.addScaledVector(dir,mid)
  const lower = dir.multiplyScalar(d).sub(p)
  a.quaternion.setFromUnitVectors(down,p.normalize())
  const q = Q().setFromUnitVectors(down,lower.normalize())
  b.quaternion.copy(a.quaternion).invert().multiply(q)
  if (rotation) end.quaternion.copy(q).invert().multiply(rotation)
  else end.quaternion.identity()
}

function poseJanis(root, fitFabric, { resting = false } = {}) {
  const part = name => root.getObjectByName(name)
  const hip = part('pelvis'), spine = part('spine'), chest = part('chest'), head = part('head')
  const gun = part('Sidearm'), slide = part('slide'), trigger = part('arm_right_finger_2b')
  const support = ['2a','2b','2c','3a','3b','3c'].map(id => part('arm_left_finger_'+id))
  const suit = part('Suit'), holstered = part('Holstered')
  const appear = fitFabric(suit)
  const standingHeight = hip.position.y
  holstered.visible = resting
  if (resting) holstered.morphTargetInfluences = suit.morphTargetInfluences
  gun.visible = !resting
  if (!resting) part('arm_right_finger_2a').rotation.x=.20
  if (resting) {
    gun.parent.traverse(bone => {
      if (bone.isBone && bone !== gun.parent) bone.quaternion.identity()
    })
  }
  const limbs = ['L','R'].map(side => {
    const arm = part('arm'+side)
    return {
      s: side === 'R' ? 1 : -1,
      arm, elbow: part('elbow'+side), hand: part('hand'+side),
      shoulder: arm.parent.position.clone().add(arm.position),
      leg: part('thigh'+side), shin: part('shin'+side), foot: part('foot'+side),
      upperLid: part('upperLid'+side), lowerLid: part('lowerLid'+side),
      hair: [0,1,2,3].map(k => part('hair'+side+k))
    }
  })
  let cycle=0, pace=0, stride=0, t=0
  function update(dt, state={}) {
    const { speed=0, attack=0, aim=0, aimPitch=0, dodge=0, hurt=0, fear=0,
      dead=0, strafe=0, forward=1, wet=0, soil=0, gear=0, drying=0 } = state
    t = state.time ?? t+dt
    const roll = sin(PI*dodge), fearScale = clamp(fear/100)
    const brace = smooth(aim,0,1)*(1-dead)*(1-roll)
    const kickTime = max(0,attack-shotPhase)
    const kick = smooth(kickTime,0,.105)*(1-smooth(kickTime,.105,.62))
    const flinch = hurt*(1-dead)+roll*.24
    const rate = 1-exp(-dt*16)
    pace = mix(pace,clamp(speed/2.5),rate)
    stride = mix(stride,speed,rate)
    const run = smooth(stride,3.1,7.5)
    const gait = pace*(1-roll)*(1-dead)
    const cadence = 1.42+.58*run
    cycle = (cycle+dt*pace*cadence)%1
    const phase = cycle*TAU
    const breath = sin(t*(2.49+fearScale*1.7))
    const tremor = sin(27*t)*fearScale*fearScale
    const sway = sin(phase)*gait
    const twist = cos(phase)*gait*(1-.76*brace)
    const drop = (.026+.039*cos(phase*2))*gait+.033*brace+.29*roll+.068*flinch+.49*dead
    hip.position.set(.028*sway+.012*breath+.003*tremor, standingHeight-drop+.003*breath, 0)
    hip.rotation.set(-roll*.27-dead*.24,-.17*twist-.1*brace,.045*sway)
    spine.rotation.set(-.034-.13*gait-.56*roll-.38*flinch-.15*fearScale-.055*brace-.58*dead,
      .21*twist+.09*brace,-.061*sway+.03*breath)
    chest.rotation.set(-.022*breath+.024*tremor-.115*run*gait-.24*dead+.038*kick,
      .145*twist+.082+.055*brace+.036*kick,.082*flinch-.025*brace)
    head.rotation.set(.05+.158*gait-.13*fearScale+.03*breath-.64*dead+.018*tremor+brace*(aimPitch-.04),
      -.08-.125*twist-.045*brace+.089*sin(.92*t)*(1-brace),.037*sin(t*1.385)+.052*brace)

    // While the boot is planted, match its travel to world speed. The
    // returning foot lifts heel first and rolls back flat for contact.
    const inv = hip.quaternion.clone().invert()
    const move = V(strafe,0,-forward)
    if (move.lengthSq()<.04) move.z=-1
    move.normalize()
    const stance = mix(.43,.235,run)
    const reach = min(.44,stride*stance/(2*cadence))*(1-roll)*(1-dead)
    for (const {s,leg,shin,foot} of limbs) {
      const step=(cycle+(s<0?.5:0)+stance*.5)%1
      const swing=max(0,(step-stance)/(1-stance))
      const lift=sin(PI*swing)*gait
      const travel=(step<stance ? 1-2*step/stance : -cos(swing*PI))*reach
      const ankle=V(s*(.135+.145*roll+.045*brace),.105+lift*(.158+.135*run)*(1+.26*sin(TAU*swing)),
        .044-.054*s+.118*brace*s+dead*.35)
      // Shorten the crossing step while firing sideways.
      ankle.z+=travel*move.z
      ankle.x+=max(-.093,travel*move.x*s)*s
      const target=ankle.sub(hip.position).applyQuaternion(inv).sub(leg.position)
      const rotation=Q().setFromEuler(new T.Euler(-lift*(.52+.44*cos(PI*swing)),-s*.09,0))
      solveChain(leg,shin,target,V(s*.17,0,-1),foot,inv.clone().multiply(rotation))
    }

    // Aim in character space, cancelling torso movement at the wrists.
    // Both hands follow the same grip through slide travel and recovery.
    const local = hip.quaternion.clone().multiply(spine.quaternion).multiply(chest.quaternion).invert()
    const sight = local.multiply(Q().setFromEuler(new T.Euler(aimPitch+kick*.17,.007,-.025*kick)))
    const ready = V(.085,.065+.405*sin(aimPitch)+.024*kick,-.411+.042*kick)
    const left = V(-.091,-.019,-.018).applyQuaternion(sight).add(ready)
    const blink = max(clamp(1-abs((t%4.17)-3.8)/.109),smooth(hurt,.28,.95),dead)
    if (!resting) {
      slide.position.z = .018*smooth(kickTime,0,.055)*(1-smooth(kickTime,.055,.28))
      trigger.rotation.y = .11 + .04*brace + .12*kick
      support.forEach((bone,i) => { bone.rotation.z = [.37,.76,.48,.24,.51,.34][i]*brace })
    }
    for (const {s,arm,elbow,hand,shoulder,upperLid,lowerLid,hair} of limbs) {
      let wrist, rotation
      if (resting) {
        wrist=V(s===1?.31:-.27,-.38,-.06)
      } else if (s>0) {
        wrist=V(.289+.032*roll,-.26+.146*gait+.13*roll+.024*sway,-.23-.105*gait-.063*twist)
        wrist.lerp(V(.28,-.34,-.175),dead).lerp(ready,brace)
        rotation=Q().setFromEuler(new T.Euler(-.84+.57*gait+.3*roll+.022*breath,-.09,.09+.071*sway))
        rotation.slerp(sight,brace)
      } else {
        wrist=V(-.255-.068*roll,-.376+.164*gait+.24*roll+.056*fearScale,-.079-.346*twist-.17*roll)
        wrist.lerp(V(-.31,-.1,-.42),dead).lerp(left,brace)
      }
      solveChain(arm,elbow,wrist.sub(shoulder),V(s*.67,-.84,1),hand,rotation)
      if (s>0 && resting) hand.rotation.x=-PI*.5
      if (s<0 && brace) {
        rotation=sight.clone().multiply(Q().setFromEuler(new T.Euler(PI*.5,-.1,.14)))
        const forearm=arm.quaternion.clone().multiply(elbow.quaternion).invert()
        hand.quaternion.slerp(forearm.multiply(rotation),brace)
      }
      upperLid.rotation.x=-.45*blink
      lowerLid.rotation.x=.14*blink
      hair.forEach((joint,i) => {
        joint.rotation.x=-.087*gait+.025*sin(5.21*t+s-i*.62)+.049*gait*sin(phase*2-i*.68)+.071*kick
        joint.rotation.z=.026*sway+.015*sin(3*t-i*.51)
      })
    }
    appear(wet,soil,gear,drying)
  }
  update(0)
  return {root,update,muzzle:part('muzzle')}
}
