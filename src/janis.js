import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

const { sin, cos, abs, sqrt, exp, PI, max, min } = Math
const TAU = PI * 2
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const Q = () => new T.Quaternion()
const mix = (a, b, t) => a + (b - a) * t
const sat = a => min(1, max(0, a))
function smooth(a, b, x) {
  const u = sat((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const up = V(0, 1, 0), down = V(0, -1, 0)

function section(rows, y) {
  let i = 1
  while (i < rows.length - 1 && rows[i][0] < y) i++
  const a = rows[i - 1], b = rows[i], t = sat((y - a[0]) / (b[0] - a[0]))
  return a.slice(1).map((x, k) => mix(x, b[k + 1], t))
}

// Load the local rig once. Gameplay and the equipment preview share textures
// and geometry but have independent skeletons and suit uniforms.
export async function loadJanis() {
  const url = new URL('./assets/motoko.glb', import.meta.url)
  const { scene } = await new GLTFLoader().loadAsync(url.href)
  scene.name = 'Janis'
  scene.traverse(part => {
    if (!part.isMesh) return
    part.castShadow = part.receiveShadow = true
    if (part.isSkinnedMesh) part.frustumCulled = false
    if (part.material.isMeshBasicMaterial) part.material.toneMapped = false
  })
  return options => createJanis(clone(scene), options)
}

// Keep the original suit effects in bind space so they move with the fabric.
function suitEffects(suit) {
  const condition = new T.Vector3()
  suit.material = suit.material.clone()
  suit.material.onBeforeCompile = shader => {
    shader.uniforms.condition = { value: condition }
    const declarations = 'uniform vec3 condition; varying vec4 suitPos;\n'
    shader.vertexShader = declarations + 'attribute float _fabric;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      suitPos = vec4(position, _fabric);
      vec3 d = (position - vec3(0., .945, .125)) / vec3(.14, .085, .09);
      float padding = condition.z == 2. ? .012 : condition.z * .005;
      transformed.z += padding * exp(-dot(d, d));
    `)
    shader.fragmentShader = declarations + shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      vec3 p = suitPos.xyz;
      float grain = .04 * sin(91. * p.y + 75. * p.z) + .03 * cos(135. * p.x + 182. * p.y);
      float damp = length(vec2(p.x / .135, (p.y - .878) / .16)) - max(0., .82 - p.y) * 2.8;
      float dirt = length(vec2(p.x / .12, (p.y - .915) / .10)) + max(0., .068 - p.z) * 7.;
      vec2 amount = smoothstep(vec2(-.06), vec2(.14), condition.xy - vec2(damp, dirt) + .15 + grain)
                  * min(vec2(1.), condition.xy * 6.) * suitPos.w;
      diffuseColor.rgb *= mix(vec3(1.), vec3(.61, .55, .4), amount.x);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.115, .05, .025), amount.y * .8);
      roughnessFactor *= 1. - .66 * amount.x * (1. - .42 * amount.y);
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      // Equipment level on the belt buckle and back plate.
      float row = (p.z > 0. ? (p.y - 1.398) / .014 : (p.y - 1.018) / .008) + 1.;
      float index = floor(row + .5);
      float edge = max(abs(p.x) / .019, abs(row - index) / .28);
      float aa = clamp(fwidth(edge), .01, 1.) * .5;
      if (index >= 0. && index <= condition.z)
        totalEmissiveRadiance += vec3(1.4, .64, .14) * (1. - smoothstep(1. - aa, 1. + aa, edge));
    `)
  }
  return (wet, soil, gear) => {
    condition.set((wet / 100) ** .68, (soil / 100) ** .69, gear)
  }
}

// Motoko's upper and lower limb segments each point down their local Y axis.
function solveChain(a,b,target,pole,end,rotation) {
  const lenA=b.position.length(), lenB=end.position.length()
  const d=min(lenA+lenB-.00001,max(abs(lenA-lenB)+.001,target.length()))
  const mid=(d*d+lenA*lenA-lenB*lenB)/(2*d)
  const dir=target.normalize()
  pole.addScaledVector(dir,-pole.dot(dir)).normalize().multiplyScalar(sqrt(max(0,lenA*lenA-mid*mid)))
  const p=pole.addScaledVector(dir,mid)
  const lower=dir.multiplyScalar(d).sub(p)
  a.quaternion.setFromUnitVectors(down,p.normalize())
  const q=Q().setFromUnitVectors(down,lower.normalize())
  b.quaternion.copy(a.quaternion).invert().multiply(q)
  if(rotation) end.quaternion.copy(q).invert().multiply(rotation)
  else end.quaternion.identity()
}

function createJanis(root, { resting = false } = {}) {
  const part = name => root.getObjectByName(name)
  const hip = part('pelvis'), spine = part('spine'), chest = part('chest'), head = part('head')
  const sword = part('blade'), gripRotation = sword.quaternion.clone().invert()
  const appear = suitEffects(part('Suit'))
  const standingHeight = hip.position.y
  if (resting) {
    sword.visible = false
    // Open the fingers from the grip pose in the unarmed equipment view.
    sword.parent.traverse(bone => {
      if (bone.isBone && bone !== sword.parent) bone.quaternion.identity()
    })
  }
  const limbs = ['L', 'R'].map(side => {
    const arm = part('arm' + side)
    return {
      s: side === 'R' ? 1 : -1,
      arm, elbow: part('elbow' + side), hand: part('hand' + side),
      shoulder: arm.getWorldPosition(V()),
      leg: part('thigh' + side), shin: part('shin' + side), foot: part('foot' + side),
      upperLid: part('upperLid' + side), lowerLid: part('lowerLid' + side),
      hair: part('hair' + side + '0')
    }
  })
  let cycle=0, pace=0, t=0
  const direction=V(.39,.79,.47).normalize()
  const rest=V(.354,1.138,-.303)
  // Keys are [phase, grip position, direction of the blade]. A different
  // anticipation, contact arc and follow-through for each strike in the chain.
  const attacks=[
    [[0,...rest,...direction],[.2,.51,1.31,-.017,.93,.3,.18],
      [.37,.44,1.27,-.41,.8,.11,-.61],[.51,.16,1.226,-.53,0,-.19,-1],
      [.71,-.149,1.16,-.29,-.87,-.31,-.32],[.84,.024,1.21,-.352,-.88,.35,-.3],[1,...rest,...direction]],
    [[0,...rest,...direction],[.19,-.129,1.26,-.266,-.92,.32,-.28],
      [.32,-.095,1.235,-.391,-.69,-.14,-.71],[.49,.241,1.073,-.462,.09,-.33,-1],
      [.68,.569,1.239,-.278,.81,.07,-.52],[.8,.547,1.315,-.07,.87,.36,.13],[1,...rest,...direction]],
    [[0,...rest,...direction],[.19,.341,1.765,-.137,.19,.93,.36],
      [.35,.213,1.714,-.325,.036,.93,-.29],[.51,.11,1.366,-.531,-.09,.13,-1],
      [.62,.164,1.014,-.348,-.14,-.363,-.94],[.76,.187,1.033,-.37,-.142,-.33,-.94],[1,...rest,...direction]]
  ]
  function update(dt,state={}) {
    const { speed=0, sprint=false, attack=0, combo=0, dodge=0, hurt=0, fear=0, dead=0, grounded=true, strafe=0, forward=1, wet=0, soil=0, gear=0 }=state
    t=state.time??(t+dt)
    const slash=sin(PI*attack), roll=sin(PI*dodge)
    const fearScale=sat(fear/100)
    const flinch=hurt*.83*(1-dead)+roll*.28
    const drive=sat(speed/2.6)*(grounded?1:.34)*(1-dead)
    pace=mix(pace,drive,1-exp(-dt*16))
    const run=sprint?1:sat((speed-3.2)/3.5)
    cycle=(cycle+dt*pace*(1.4+run*.45))%1
    const phase=cycle*TAU
    const breath=sin(t*(2.49+fearScale*1.7))
    const tremor=sin(27*t)*fearScale*fearScale
    const gait=pace*(1-.81*slash)*(1-roll)
    const drop=(.024-.052*cos(phase*2))*gait+.041*slash+.315*roll+.083*flinch+.496*dead
    hip.position.set(.031*gait*sin(phase)+.014*breath+.004*tremor, standingHeight-drop+.003*breath,0)
    hip.rotation.set(-roll*.29-dead*.24,-.17*gait*cos(phase)+.23*slash*(combo===1?-1:1),.044*gait*sin(phase))
    spine.rotation.set(-.044-.155*gait-.68*roll-.6*flinch-.19*fearScale-.076*slash-.63*dead,
      .19*gait*cos(phase)-.25*slash*(combo===1?-1:1),-.06*gait*sin(phase)+.04*breath)
    chest.rotation.set(-.025*breath+.024*tremor-.121*run*gait-.26*dead,
      .142*gait*cos(phase)+.067+.45*sin(attack*TAU)*(combo===1?1:-1),-.042*slash+.082*flinch)
    head.rotation.set(.067+.175*gait-.12*fearScale+.041*breath-.64*dead+.018*tremor,
      -.072-.12*gait*cos(phase)+.089*sin(.92*t),.042*sin(t*1.385))
    const inv=hip.quaternion.clone().invert()
    const move=V(strafe,0,-forward)
    if(move.lengthSq()<.04)move.z=-1
    move.normalize()
    for(const {s,leg,shin,foot} of limbs) {
      const f=(cycle+(s<0?.5:0))%1
      const stance=mix(.49,.317,sat(speed/4.35))-.056*run
      const step=(f+1-.25+.5*stance)%1
      const swing=max(0,(step-stance)/(1-stance))
      const lift=sin(PI*swing)*gait
      const travel=(step<stance?1-2*step/stance:-cos(swing*PI))*(.307+.157*run)*gait
      const ankle=V(s*(.131+.161*roll+.074*slash),.105+lift*(.175+.13*run),
        .043-.057*s+(grounded?0:s*.247)+.243*slash*s+dead*.347).addScaledVector(move,travel)
      const target=ankle.sub(hip.position).applyQuaternion(inv).sub(leg.position)
      const rot=Q().setFromEuler(new T.Euler(-lift*.74,-s*.071,0))
      solveChain(leg,shin,target,V(s*.162,0,-1),foot,inv.clone().multiply(rot))
    }
    const [gx,gy,gz,bx,by,bz]=section(attacks[combo%3]||attacks[0],attack)
    const grip=V(gx,gy,gz)
    grip.x+=.045*gait*sin(phase)+.065*gait+.13*roll
    grip.y+=.022*gait*cos(phase*2)+.009*breath+.031*flinch
    grip.z+=.035*gait*cos(phase)
    const normal=V(bx,by,bz)
    normal.x+=.023*breath+.017*tremor+.18*roll
    normal.y-=.34*gait+.36*roll
    normal.z+=.137*gait+.056*cos(phase)*gait+.044*breath
    normal.lerp(V(.949,.31,-.094),dead)
    const rot=Q().setFromUnitVectors(up,normal.normalize())
    rot.multiply(Q().setFromAxisAngle(up,-.28+.13*gait*sin(phase)+slash*.61))
    // The blade is attached to the right glove. Solve the wrist from the
    // authored grip transform so even a strike at full reach stays in hand.
    rot.multiply(gripRotation)
    grip.sub(sword.position.clone().applyQuaternion(rot))
    const blink=max(sat(1-abs((t%4.17)-3.8)/.109),smooth(.28,.95,hurt),dead)
    for(const {s,arm,elbow,hand,shoulder,upperLid,lowerLid,hair} of limbs){
      const target=s===1?grip:
        V(-.268-.28*slash-.062*roll, .897+.162*gait+.245*slash+.272*roll+.067*fearScale,
          -.09-.371*gait*cos(phase)+.205*slash-.207*roll)
      if(s<0) target.lerp(V(-.315,1.23,-.49),dead)
      if(resting) target.set(s===1?.31:-.27,.945,-.06)
      target.sub(shoulder)
      solveChain(arm,elbow,target,V(s*.63,-.72,1),hand,s===1&&!resting?rot:null)
      if(s===1&&resting) hand.rotation.x=-PI*.5
      upperLid.rotation.x=-.45*blink
      lowerLid.rotation.x=.14*blink
      hair.rotation.x=-.24*gait+.055*sin(5.21*t+s)
    }
    appear(wet,soil,gear)
  }
  update(0)
  return {root,update,swordBase:part('swordBase'),swordTip:part('swordTip')}
}
