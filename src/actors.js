import * as THREE from 'three'

const { sin, cos, PI, abs, sqrt, acos, atan2, min, max } = Math
const TAU = PI * 2
const clamp = x => Math.max(0, Math.min(1, x))
const pulse = x => sin(PI * clamp(x))
function ease(from, to, x) {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

// Paint, roughness, metalness, emission. All plates share one material.
function paint(color, roughness = .61, metal = .12, emission = 0) {
  const { r, g, b } = new THREE.Color(color)
  return [r, g, b, roughness, metal, emission]
}
const carbon = paint(0x171d21, .63, .3)
const rubber = paint(0x0d1011, .78, .09)
const metal = paint(0x41494b, .44, .59)
const rim = paint(0x858780, .4, .54)
const copper = paint(0xb27c48, .42, .56)
const brass = paint(0xd4af70, .4, .59)
const ceramic = paint(0xd5c7ad, .51, .31)
const patina = paint(0x887e6b, .66, .32)
const trim = paint(0x9e3924, .61, .26)
const signal = paint(0xe71311, .26, 0, 2.7)
const hot = paint(0xff9973, .31, 0, 3.1)
const cyan = paint(0x46f4de, .31, 0, 1.7)
const jade = paint(0x187775, .55, .32)

// Tiled wear follows bind-space positions, so scratches stay put as joints move.
let wear
function surfaceWear() {
  if (wear) return wear
  const bytes = new Uint8Array(256 * 256)
  let seed = 19
  const noise = () => ((seed = Math.imul(seed,1664525)+1013904223 | 0) >>> 0)/4294967296
  for (let i=0;i<bytes.length;i++) {
    const x = (i%256)*TAU/256, y = Math.floor(i/256)*TAU/256
    bytes[i] = 78 + noise()*112 + 23*sin(2*x+cos(5*y))*sin(3*y-x) + 14*cos(9*x+4*sin(6*y))
  }
  for(let i=0;i<460;i++){
    const x = noise()*256, y = noise()*256, slope = noise()*2-1
    const length = 2+noise()**3*39
    const color = noise()<.8 ? 29 : 240
    for(let j=0;j<length;j++) {
      if(noise()>.18) bytes[((x+j)&255)+256*((y+j*slope)&255)] = color
    }
  }
  wear = new THREE.DataTexture(bytes,256,256,THREE.RedFormat)
  wear.magFilter = THREE.LinearFilter
  wear.minFilter = THREE.LinearMipmapLinearFilter
  wear.wrapS = wear.wrapT = THREE.RepeatWrapping
  wear.generateMipmaps = true
  wear.needsUpdate = true
  return wear
}

const white = new THREE.Color(0xffebce)
function armorMaterial() {
  const uniforms = {
    charge: { value: 1 }, flash: { value: 0 }, hitColor: { value: white },
    wearMap: { value: surfaceWear() }
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true })
  material.userData = uniforms
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = 'attribute vec3 finish; varying vec3 vFinish; varying vec2 wearUV;\n' +
      shader.vertexShader.replace('#include <color_vertex>',
        '#include <color_vertex>\nvFinish = finish; wearUV = position.xy + position.z * vec2(.76,.46);')
    shader.fragmentShader = 'varying vec3 vFinish; varying vec2 wearUV; uniform sampler2D wearMap; uniform float charge, flash; uniform vec3 hitColor;\n' +
      shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',
          'float grain = (texture2D(wearMap, wearUV).r - .5) * smoothstep(.05, .3, vFinish.y);\n'+
          'diffuseColor.rgb *= 1. + .53 * grain; float roughnessFactor = vFinish.x - grain * .3;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
        .replace('#include <emissivemap_fragment>',
          'totalEmissiveRadiance = charge * vFinish.z * diffuseColor.rgb + hitColor * flash;')
  }
  return material
}

// Build once per model. Each vertex follows its link rigidly. This keeps the joint
// gaps crisp while rendering all the articulated parts in one skinned draw.
const cube = new THREE.BoxGeometry()
const orb = new THREE.SphereGeometry(1, 12, 8)
const dot = new THREE.SphereGeometry(1, 8, 5)
const templates = new Map()
const v = new THREE.Vector3(), n = new THREE.Vector3()
const rot = new THREE.Quaternion()
const transform = new THREE.Matrix4(), normalTransform = new THREE.Matrix3()
const yAxis = new THREE.Vector3(0, 1, 0)
const asVec = xyz => new THREE.Vector3(...xyz)
class Rig {
  joints = []
  position = []
  normal = []
  color = []
  finish = []
  indices = []
  skin = []
  weights = []
  joint(parent, name, x = 0, y = 0, z = 0) {
    const bind = new THREE.Matrix4().makeTranslation(x, y, z)
    if (parent) bind.premultiply(parent.bind)
    const joint = { index: this.joints.length, parent: parent?.index, name, x, y, z, bind }
    this.joints.push(joint)
    return joint
  }
  add(bone, color, geometry, xyz, size, rotation) {
    const { position, normal } = geometry.attributes
    if (rotation?.isQuaternion) rot.copy(rotation)
    else rot.setFromEuler(new THREE.Euler(...(rotation || [])))
    transform.compose(asVec(xyz), rot, asVec(size)).premultiply(bone.bind)
    normalTransform.getNormalMatrix(transform)
    const first = this.position.length / 3
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(transform)
      n.fromBufferAttribute(normal, i).applyNormalMatrix(normalTransform)
      this.position.push(v.x, v.y, v.z)
      this.normal.push(n.x, n.y, n.z)
      this.color.push(color[0], color[1], color[2])
      this.finish.push(color[3], color[4], color[5])
      this.skin.push(bone.index, 0, 0, 0)
      this.weights.push(1, 0, 0, 0)
    }
    const index = geometry.index
    const reversed = transform.determinant() < 0
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const a = first + (index ? index.getX(i) : i)
      const b = first + (index ? index.getX(i + 1) : i + 1)
      const c = first + (index ? index.getX(i + 2) : i + 2)
      this.indices.push(a, reversed ? c : b, reversed ? b : c)
    }
  }
  box(b, c, p, s, r) { this.add(b, c, cube, p, s, r) }
  ell(b, c, p, s, r, low) { this.add(b, c, low ? dot : orb, p, s, r) }
  tube(b, c, a, end, radius, tip = radius, sides = 8) {
    const direction = asVec(end).sub(asVec(a))
    const center = asVec(a).addScaledVector(direction, .5)
    const cylinder = new THREE.CylinderGeometry(tip, radius, direction.length(), sides)
    this.add(b, c, cylinder, center.toArray(), [1, 1, 1],
      new THREE.Quaternion().setFromUnitVectors(yAxis, direction.normalize()))
  }
  ring(b, c, p, radius, thick, r, arc = TAU) {
    this.add(b, c, new THREE.TorusGeometry(radius, thick, 5, Math.ceil(28 * arc / TAU) + 1, arc), p, [1, 1, 1], r)
  }
  // Convex hard-surface plate, along local Z. Chamfered edge catches the sun.
  plate(b, c, p, xy, depth, bevel = .015, r, mirror = 1) {
    const points = []
    const count = xy.length / 2
    let cx = 0, cy = 0, area = 0
    for (let i = 0; i < xy.length; i += 2) {
      cx += xy[i] / count
      cy += xy[i+1] / count
      area += xy[i] * xy[(i+3) % xy.length] - xy[i+1] * xy[(i+2) % xy.length]
    }
    const edge = min(bevel, depth * .43)
    const vertex = (idx, z, inset) => {
      const x = xy[2 * idx], y = xy[2 * idx + 1]
      const scale = inset ? min(.28, bevel / Math.hypot(x - cx, y - cy)) : 0
      return [x + (cx - x) * scale, y + (cy - y) * scale, z]
    }
    for (const side of [-1, 1]) {
      const z = side * depth / 2
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count
        const a = vertex(i, z, true), e = vertex(j, z, true)
        const h = vertex(i, z - side * edge, false), k = vertex(j, z - side * edge, false)
        const m = vertex(i, -z + side * edge, false), l = vertex(j, -z + side * edge, false)
        if (i > 0 && i < count - 1) points.push(vertex(0, z, true), a, e)
        points.push(a, h, k, a, k, e)
        if (side === 1) points.push(h, m, l, h, l, k)
      }
      if (side * area < 0) for (let i = 0; i < points.length; i += 3) {
        if (points[i][2] * side <= 0) continue
        ;[points[i], points[i+1]] = [points[i+1], points[i]]
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3))
    g.computeVertexNormals()
    this.add(b, c, g, p, [mirror, 1, 1], r)
  }
  // Horizontal elliptic sections [y, width radius, depth radius, z shift, x shift].
  loft(b, c, rings, count = 12) {
    const pos = [], index = []
    rings.forEach(([y, w, d, z = 0, x = 0], i) => {
      for (let j = 0; j < count; j++) {
        const a = j * TAU / count
        pos.push(x + w * cos(a), y, z + d * sin(a))
        const t = i * count + j, u = i * count + (j+1) % count
        if (i) index.push(t-count, t, u-count, u-count, t, u)
      }
    })
    const k = (rings.length - 1) * count
    for (let i = 1; i < count - 1; i++) index.push(0, i, i+1, k, k+i+1, k+i)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(index)
    g.computeVertexNormals()
    this.add(b, c, g, [0,0,0], [1,1,1])
  }
  bake() {
    const geometry = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color', 'finish']) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(this[name], 3))
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skin, 4))
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weights, 4))
    geometry.setIndex(this.indices)
    return { geometry, joints: this.joints }
  }
}

let flare
function lensGlow() {
  if (!flare) {
    const bytes = new Uint8Array(64 * 64 * 4)
    for (let i = 0; i < 64 * 64; i++) {
      const x = (i % 64 - 31.5) / 32, y = (Math.floor(i / 64) - 31.5) / 32
      const a = clamp(1 - Math.hypot(x, y))
      bytes.set([255, 255, 255, 255 * clamp(a ** 3 + .25 * a * Math.exp(-y * y * 350))], 4*i)
    }
    flare = new THREE.DataTexture(bytes, 64, 64)
    flare.magFilter = THREE.LinearFilter
    flare.needsUpdate = true
  }
  const mat = new THREE.SpriteMaterial({
    map: flare, color: 0xff311f, opacity: .8, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  })
  return new THREE.Sprite(mat)
}

function instantiate(type, build) {
  if (!templates.has(type)) {
    const rig = new Rig()
    build(rig)
    templates.set(type, rig.bake())
  }
  const { geometry, joints } = templates.get(type)
  const root = new THREE.Group()
  root.name = type
  const material = armorMaterial()
  const mesh = new THREE.SkinnedMesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  const bones = [], b = {}
  for (const joint of joints) {
    const bone = new THREE.Bone()
    bone.position.set(joint.x, joint.y, joint.z)
    bone.name = joint.name
    ;(bones[joint.parent] ?? mesh).add(bone)
    b[joint.name] = bone
    bones.push(bone)
  }
  mesh.bind(new THREE.Skeleton(bones))
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3.1)
  root.add(mesh)
  const glow = b.optic && lensGlow()
  if (glow) {
    b.optic.add(glow)
    glow.scale.set(1.25, .92, 1)
    glow.position.z = -.132
  }
  const uniforms = material.userData
  function lighting(hurt, energy) {
    uniforms.flash.value = hurt ** 3 * 1.15
    uniforms.charge.value = energy
    if (glow) glow.material.opacity = min(.94, .66 * energy)
  }
  function dispose() {
    material.dispose()
    mesh.skeleton.dispose()
    glow?.material.dispose()
  }
  return { root, b, mesh, lighting, dispose }
}

// Shared gimballed eye and recessed drives.
function optic(r, parent, y, z) {
  const o = r.joint(parent, 'optic', 0, y, z)
  r.tube(o, rubber, [0,0,.17], [0,0,-.02], .22, .186, 20)
  r.ring(o, rim, [0,0,0], .178, .016)
  r.ring(o, copper, [0,0,-.016], .147, .008)
  r.tube(o, metal, [0,0,-.016], [0,0,-.058], .132, .118, 20)
  r.ring(o, carbon, [0,0,-.054], .109, .022)
  r.ring(o, signal, [0,0,-.064], .091, .009)
  r.ell(o, signal, [0,0,-.072], [.081,.081,.042])
  r.ell(o, hot, [0,0,-.112], [.037,.037,.008])
  for (let i = 0; i < 8; i++) {
    const a = i * PI / 4
    r.box(o, i%2 ? brass : signal, [.158*cos(a),.158*sin(a),-.022], [.026,.017,.01], [0,0,a])
  }
}
function hub(r, b, x, y, z, size, depth, light = false) {
  r.tube(b, carbon, [x,y,z+depth], [x,y,z-depth], size, size, 12)
  for (const s of [-1,1]) {
    r.tube(b, rim, [x,y,z+s*depth], [x,y,z+s*(depth+.012)], size*.78, size*.71, 10)
    r.tube(b, light ? signal : rubber, [x,y,z+s*(depth+.012)], [x,y,z+s*(depth+.022)], size*.51, size*.42, 8)
  }
}

function buildScout(r) {
  const core = r.joint(null, 'core')
  r.ell(core, metal, [0,0,.09], [.313,.326,.444])
  r.ell(core, ceramic, [0,.12,.069], [.323,.24,.395])
  r.ring(core, carbon, [0,0,.295], .268, .026)
  r.ring(core, trim, [0,0,.342], .244, .03)
  r.tube(core, carbon, [0,0,.29], [0,0,.59], .21, .139, 12)
  r.ring(core, rim, [0,0,.58], .13, .018)
  r.ring(core, signal, [0,0,.595], .086, .01)
  r.tube(core, rubber, [0,0,-.06], [0,0,-.26], .335, .291, 16)
  r.ring(core, ceramic, [0,0,-.254], .277, .026)
  r.ring(core, patina, [0,0,-.22], .291, .016)
  optic(r, core, 0, -.259)
  const iris = r.joint(core, 'iris', 0, 0, -.28)
  for (let i = 0; i < 3; i++) {
    const angle = i * TAU / 3
    r.ring(iris, signal, [0,0,0], .223, .006, [0,0,angle], .75)
    r.ring(iris, copper, [0,0,.005], .245, .015, [0,0,angle+.82], 1.21)
  }
  for (const side of [-1, 1]) {
    const b = r.joint(core, 'wing'+side, side*.25, 0, 0)
    r.tube(b, rubber, [0,0,0], [.29*side,0,0], .078)
    r.tube(b, copper, [.099*side,0,0], [.23*side,0,0], .084, .087)
    const shell = [.1,.012, .207,.15, .638,.36, .824,.32, .613,-.104, .286,-.162, .13,-.08]
    r.plate(b, metal, [0,0,0], shell, .208, .024, null, side)
    r.plate(b, ceramic, [0,.025,-.05], shell, .171, .023, null, side)
    r.plate(b, trim, [0,0,-.142], [.478,.253,.571,.301,.447,-.107,.347,-.12], .012,.006,null,side)
    r.plate(b, carbon, [0,0,-.152], [.56,.129,.729,.3,.601,.014,.508,-.034], .018,.006,null,side)
    for (let i = 0; i < 3; i++) {
      r.box(b, i ? metal : signal, [(i*.041+.56)*side, .034+.043*i,-.168], [.014,.058,.009], [0,0,-.4*side])
    }
    r.tube(b, carbon, [.3*side,-.31,0], [.43*side,.08,0], .091,.117,10)
    r.tube(b, rim, [.3*side,-.3,0], [.32*side,-.251,0], .11,.112,10)
    r.tube(b, signal, [.3*side,-.325,0], [.3*side,-.3,0], .062,.072)
    hub(r, b, side*.259, -.021, 0, .105, .145, true)
    const f = r.joint(core, 'fin'+side, .149*side, -.203, .093)
    r.plate(f, metal, [0,0,0], [-.056,0,.05,.072,.18,-.045,.217,-.493,.081,-.313], .082,.015,null,side)
    r.plate(f, ceramic, [0,0,-.026], [.035,-.114,.167,-.11,.235,-.59,.114,-.355],.062,.011,null,side)
    r.plate(f, signal, [0,0,-.057], [.1,-.133,.122,-.131,.181,-.372],.009,.002,null,side)
  }
}

function scout() {
  const { root, b, lighting, dispose } = instantiate('scout', buildScout)
  const phase = root.id % 37
  function update(dt, { time = 0, speed = 0, attack = 0, hurt = 0, dead = 0, alert = false } = {}) {
    const t = time * 3 + phase
    const charge = pulse(attack / .41), dive = pulse((attack-.29) / .5)
    const drift = min(1, speed / 4)
    b.core.position.set(.05*sin(.6*t), (1.47+.088*sin(t)+.215*charge-.413*dive)*(1-dead) + .155*dead, .212*charge-.79*dive+.24*hurt)
    b.core.rotation.set(-.09-.196*drift+.14*charge-.27*dive+.42*hurt+1.23*dead, .14*sin(.52*t), .109*sin(.66*t)+dead*4.85)
    b.iris.rotation.z = t*.43 + attack*TAU
    b.optic.rotation.y = .18 * sin(.91*t)
    for (const s of [-1,1]) {
      b['wing'+s].rotation.set(.092*sin(t), s*(-.15+.38*charge-.93*dive), s*(.08+.129*sin(t+1)-.42*dive+.46*charge-.96*dead))
      b['fin'+s].rotation.set(-.2-.2*drift+.12*cos(t)+1.58*dive, -.527*s, s*(.086*sin(t)+.5*charge))
    }
    lighting(hurt, ((alert ? 1.14 : .76) + .119*sin(t) + 1.7*charge)*(1-dead))
  }
  update(0)
  return { root, update, dispose }
}

function buildWalker(r, boss) {
  const hips = r.joint(null, 'hips')
  const c = r.joint(hips, 'chassis', 0, .247, -.061)
  r.ell(hips, carbon, [0,.02,.03], [.494,.247,.434])
  r.tube(hips, metal, [0,-.146,0], [0,.2,0], .263,.31,12)
  r.ring(hips, copper, [0,-.161,0], .221,.027,[PI/2,0,0])
  r.ell(c, metal, [0,.012,.153], [.527,.474,.591])
  r.ell(c, ceramic, [0,.127,.202], [.541,.404,.532])
  r.ring(c, patina, [0,.041,.41], .445,.035)
  r.tube(c, carbon, [0,.087,.445], [0,.087,.85], .31,.24,12)
  for (let i = 0; i < 3; i++) {
    r.ring(c, i === 1 ? copper : rim, [0,.087,.71+.059*i], .251-.011*i,.021)
  }
  r.ring(c, signal, [0,.087,.854], .184,.014)
  r.tube(c, rubber, [0,0,-.11], [0,0,-.471], .446,.352,16)
  r.ring(c, rim, [0,0,-.46], .344, .029)
  r.ring(c, trim, [0,0,-.491], .302, .023)
  optic(r, c, .01, -.483)
  r.plate(c, boss ? trim : ceramic, [0,0,-.289], [-.433,.256,-.283,.481,.283,.481,.433,.256,0,.176], .479,.055)
  r.plate(c, carbon, [0,0,-.459], [-.25,-.176,-.099,-.244,.099,-.244,.25,-.176,0,-.447], .224,.039)
  for (const s of [-1,1]) {
    r.plate(c, ceramic, [0,0,-.299], [.271,.133,.423,.224,.507,.031,.328,-.356,.192,-.248], .421,.043,null,s)
    for (let j = 0; j < 4; j++) {
      r.box(c, j === 3 ? signal : rubber, [s*(.391-.021*j),-.012-.051*j,-.517], [.097,.027,.03],[0,0,-s*.321])
    }
    r.box(c, patina,[.098*s,.424,-.533],[.036,.094,.016],[0,0,.34*s])
    r.tube(c, carbon, [.364*s,.201,.233],[.703*s,.751,.381], .071,.023)
    r.tube(c, trim, [.681*s,.703,.361],[.811*s,.977,.424], .032,.013)
    const arm = r.joint(c, 'arm'+s, s*.469, .032, -.137)
    r.ell(arm, carbon, [0,0,0], [.227,.224,.207], null, true)
    r.tube(arm, metal,[0,0,0],[.226*s,-.12,-.395], .133,.087)
    r.tube(arm, brass,[.15*s,-.04,-.084],[.299*s,-.099,-.371], .031,.024)
    r.plate(arm, boss ? trim : ceramic, [0,.021,0], [-.136,-.084,-.14,.15,.206,.277,.33,.087,.213,-.097],.467,.041,null,s)
    const claw = r.joint(arm, 'claw'+s, .235*s, -.117,-.396)
    hub(r, claw, 0, 0, 0, .153, .175)
    r.plate(claw, metal, [0,0,0], [-.104,.024,.111,.108,.182,-.187,.013,-.93,-.149,-.255],.232,.031,null,s)
    r.plate(claw, ceramic,[0,0,-.133],[-.139,-.161,.176,-.134,.176,-.341,.023,-.843,-.103,-.413],.091,.025,null,s)
    r.plate(claw, trim,[0,0,-.184],[-.109,-.311,.163,-.266,.142,-.34,-.097,-.388],.018,.004,null,s)
    r.plate(claw, signal,[0,0,-.185],[-.057,-.432,.074,-.414,.027,-.689],.016,.003,null,s)
    if (boss) {
      r.plate(claw, copper,[0,0,.033],[.127,-.081,.377,.051,.198,-.535,.034,-.927],.104,.016,null,s)
      r.plate(c, carbon, [0,.297,.305], [.211,-.051,.222,.283,.689,1.029,.644,.151,.373,-.142], .24,.048,null,s)
      r.plate(c, trim, [0,.297,.161], [.269,.318,.654,.961,.536,.337,.301,.114], .093,.024,null,s)
      r.box(c, signal, [.479*s,.786,.102], [.023,.479,.019], [0,0,-s*.482])
      r.ell(c, signal, [.212*s,.068,-.502],[.036,.036,.026],null,true)
    }
  }
  const count = boss ? 6 : 4
  for (let i = 0; i < count; i++) {
    const s = i%2 ? 1 : -1
    const f = 4 * Math.floor(i/2) / (count-2) - 1
    const femur = r.joint(hips, 'upper'+i, s*.266, 0, f*.244)
    hub(r, femur, 0, 0, 0, .129, .144)
    r.tube(femur, metal, [.048,0,0],[.774,0,0], .116,.084)
    r.tube(femur, carbon, [.105,-.103,0],[.457,-.114,0], .042,.051)
    r.tube(femur, brass, [.448,-.114,0],[.737,-.081,0],.032,.034)
    r.plate(femur, ceramic, [0,0,0], [.104,.134,.22,.201,.641,.156,.717,.023,.594,-.069,.207,-.074],.252,.044)
    r.box(femur, trim, [.497,.051,0],[.065,.232,.255],[0,0,-.22])
    const leg = r.joint(femur, 'lower'+i, .78)
    hub(r, leg, 0, 0, 0, .159, .178, boss)
    r.tube(leg, rubber, [.03,0,0],[1.221,0,0], .105,.041)
    r.tube(leg, copper, [.224,-.096,0],[.878,-.077,0], .027,.017)
    r.plate(leg, metal, [0,0,0], [.079,.122,.276,.191,.794,.071,.986,-.029,.177,-.081], .19,.027)
    r.plate(leg, ceramic, [0,0,0], [-.163,.192,.031,.246,.439,.212,.801,.093,.271,.012,.102,.018], .241,.033)
    r.plate(leg, patina, [0,0,0], [.773,.077,.991,.047,1.174,.006,.879,-.073], .134,.015)
    r.plate(leg, metal, [0,0,0], [1.104,.041,1.218,.061,1.284,-.059,1.11,-.063],.103,.013)
  }
  if (boss) {
    const halo = r.joint(c, 'halo', 0, .187, .422)
    for (let i = 0; i < 8; i++) {
      const a = i * PI / 4
      r.ring(halo, carbon, [0,0,0], 1.071,.079,[0,0,a],.69)
      r.ring(halo, rim, [0,0,0], 1.148,.016,[0,0,a],.682)
      r.ring(halo, signal, [0,0,-.076], 1.092,.015,[0,0,a],.61)
      r.box(halo, ceramic, [1.076*cos(a),1.076*sin(a),0], [.23,.124,.226],[0,0,a])
      r.box(halo, copper, [.876*cos(a),.876*sin(a),0], [.229,.042,.06],[0,0,a])
    }
  }
}

function walker(boss) {
  const { root, mesh, b, lighting, dispose } = instantiate(boss ? 'warden' : 'guard', r => buildWalker(r, boss))
  const size = boss ? 1.62 : 1
  const count = boss ? 6 : 4
  mesh.scale.setScalar(size)
  const offset = root.id % 37
  let phase = offset
  function update(dt, { time = 0, speed = 0, attack = 0, hurt = 0, dead = 0, alert = false } = {}) {
    const t = 2.4*time + offset
    const windup = pulse(attack/.44)
    const strike = pulse((attack-.32)/.413)
    const settle = pulse((attack-.48)/.51)
    const stride = clamp(speed / size / 1.68)
    phase += dt * (5.9 + speed / size * 2.42)
    const lift = dead * dead
    const y = 1.023 + .031*sin(t) + .041*stride*cos(2*phase) + .178*windup - .217*strike - .16*settle - .716*lift
    b.hips.position.set(.043*stride*sin(phase), y, 0)
    b.chassis.position.z = -.074 + .103*windup - .224*strike + .093*hurt
    b.chassis.rotation.set(-.133+.047*cos(t)+.206*windup-.261*settle+.314*hurt-.651*dead,
      .086*sin(t) + .48*windup - .42*settle,
      .056*cos(t*.7) - .166*strike + dead*.64)
    b.optic.rotation.set(.089*sin(t), .143*cos(t*.66), 0)
    if (boss) b.halo.rotation.z = .79*time + attack*TAU + dead*2
    for (const s of [-1,1]) {
      b['arm'+s].rotation.set(-.226+.098*sin(t+s)+.81*windup+.396*strike-.579*settle-.636*dead,
        s*(-.417-.764*windup+.736*strike+.46*settle), s*.089)
      b['claw'+s].rotation.set(.861+.134*cos(t-s)-.961*windup+.786*strike-.197*settle+.974*dead, 0, .071*s)
    }
    // Alternating diagonal pairs (tripods on the Warden). Solve both links to
    // keep the feet grounded even when the torso compresses after a strike.
    for (let i = 0; i < count; i++) {
      const s = i%2 ? 1 : -1
      const f = 4*Math.floor(i/2)/(count-2) - 1
      const cycle = phase + ((i+Math.floor(i/2))%2)*PI
      const x = (1.24-.291*abs(f)+.482*dead)*s
      const z = f*.911 + stride*.422*cos(cycle)
      const h = y - stride*.273*max(0,sin(cycle)) - .043
      const d = sqrt(x*x+z*z)
      const hyp = min(2.047, sqrt(h*h+d*d))
      const upper = acos((hyp*hyp+.78**2-1.27**2)/(1.56*hyp)) - atan2(h, d)
      const lower = acos((hyp*hyp-.78**2-1.27**2)/(2*.78*1.27))
      b['upper'+i].rotation.set(0,-atan2(z,x),upper,'YXZ')
      b['lower'+i].rotation.z = -lower
    }
    lighting(hurt, ((alert ? 1.05 : .74) + .106*sin(t) + 1.4*windup)*(1-dead))
  }
  update(0)
  return { root, update, dispose }
}

export function createEnemy(type) {
  return type === 'scout' ? scout() : walker(type === 'warden')
}

const weave = paint(0x22272c, .86, .02)
const graphite = paint(0x343f46, .36, .41)
const scarf = paint(0x0b6d71, .92, .01)
const shade = paint(0x083d46, .88, .01)
const silk = paint(0x3ba39f, .64, .06)
const skin = paint(0xc88a64, .76, .01)
const lip = paint(0x85543c, .72, .01)
const hair = paint(0xc4bdac, .78, .01)
const ash = paint(0x988f81, .73, .01)
const silver = paint(0xded8ca, .68, .08)

function buildHead(r, chest) {
  r.tube(chest, skin, [0,.581,0], [0,.769,-.016], .091,.074,14)
  const h = r.joint(chest, 'head', 0, .705, -.015)
  r.loft(h, skin, [
    [.003,.028,.028,-.073], [.013,.056,.049,-.055],
    [.037,.079,.078,-.028], [.083,.095,.105,-.003],
    [.113,.094,.103,-.002], [.128,.096,.108,-.005],
    [.171,.097,.108,-.001], [.222,.089,.09,.005],
    [.25,.057,.065,.009], [.263,.023,.029,.016]
  ], 24)
  r.loft(h, skin, [[.068,.013,.019,-.108],[.082,.014,.025,-.113],[.133,.009,.009,-.102]],8)
  r.ell(h,lip,[0,.048,-.105],[.026,.0028,.003])
  r.ell(h,lip,[0,.029,-.106],[.012,.0015,.002])
  const beard = paint(0x775443, .76, .01)
  const brows = paint(0x463d36, .73, .01)
  r.loft(h,beard,[[.001,.031,.029,-.073],[.008,.055,.051,-.055],[.018,.063,.051,-.055]],16)
  for (const s of [-1, 1]) {
    const turn = [0,-.35*s, .07*s]
    r.ell(h,skin,[.096*s,.087,.002],[.018,.033,.02],[.21,0,0],true)
    r.ell(h,lip,[.106*s,.089,-.006],[.009,.019,.012],[.21,0,0],true)
    r.tube(h,brass,[.106*s,.061,-.005],[.106*s,.054,-.005],.006)
    r.ell(h,silver,[.037*s,.107,-.097],[.021,.0067,.004],turn)
    r.ell(h,jade,[.035*s,.107,-.102],[.007,.007,.003],turn,true)
    r.ell(h,rubber,[.034*s,.107,-.104],[.0039,.005,.002],turn,true)
    r.ell(h,silver,[.034*s,.109,-.106],[.0018,.0017,.001],turn,true)
    r.ell(h,brows,[.038*s,.113,-.098],[.023,.0021,.003],turn)
    r.ell(h,brows,[.039*s,.128,-.104],[.031,.0051,.004],[0,-.405*s,.19*s])
    r.tube(h,beard,[.048*s,.014,-.074],[.079*s,.04,-.039], .013,.005)
    r.tube(h,beard,[.079*s,.04,-.039],[.09*s,.082,-.021], .005,.003)
  }
  // Close-cut sides, brushed silver locks swept up and back.
  r.ell(h,ash,[0,.158,.05],[.104,.112,.084],[-.21,0,0])
  r.ell(h,hair,[0,.211,.01],[.104,.076,.122],[.12,0,0])
  const lock = (color, a, b, c, width) => {
    const path = new THREE.QuadraticBezierCurve3(asVec(a),asVec(b),asVec(c))
    const g = new THREE.TubeGeometry(path, 6, width, 6)
    const positions = g.attributes.position
    for(let i = 0; i <= 6; i++) {
      const mid = path.getPointAt(i / 6)
      for(let j = 0; j <= 6; j++) {
        const k = i*7+j
        v.fromBufferAttribute(positions,k).sub(mid).multiplyScalar(.99 - .971 * (i/6)**2).add(mid)
        positions.setXYZ(k, v.x,v.y,v.z)
      }
    }
    g.computeVertexNormals()
    r.add(h, color, g, [0,0,0], [1,1,1])
  }
  for (let i = -5; i <= 5; i++) {
    const x = i*.016, m = abs(i)
    lock(i%3 === 0 ? silver : hair,
      [x,.184-.002*m,-.081+.008*m], [x-.042,.326-.007*m,-.116+.008*m],
      [x-.01,.262-.006*m+.012*sin(5*i),.121+.027*cos(i)], .027)
  }
  for (const s of [-1,1]) {
    lock(ash,[.087*s,.162,-.03],[.095*s,.115,-.036],[.092*s,.072,-.019],.013)
    for (let i=0;i<5;i++) {
      lock(i%2 ? ash : hair,[.075*s,.142+i*.015,-.039],
        [.116*s,.14+i*.025,.021],[.08*s,.135+i*.026,.116],.013)
      lock(ash,[.03*s,.149,.075],[.069*s,.099,.117],[.053*s,.043+.021*cos(i),.112-.015*i],.021)
    }
  }
  lock(silver,[-.037,.248,-.066],[-.061,.206,-.129],[-.054,.124,-.105],.016)
}

function buildHammer(r, hand) {
  const h = r.joint(hand, 'hammer')
  r.tube(h,rubber,[0,0,-.33],[0,0,1.108],.028,.033,10)
  r.tube(h,metal,[0,0,.231],[0,0,1.044],.041,.049,10)
  r.tube(h,brass,[0,0,-.34],[0,0,-.289],.049,.043)
  for (const z of [-.183,.168,.29,.774,.872]) r.ring(h,copper,[0,0,z],.039,.008)
  r.box(h,cyan,[0,.04,.572],[.013,.012,.446])
  r.box(h,cyan,[0,-.04,.572],[.013,.012,.446])
  r.plate(h,graphite,[0,0,1.12],[-.211,.076,-.173,.154,.102,.172,.167,.104,.167,-.129,.094,-.172,-.21,-.104],.372,.036)
  for (const s of [-1,1]) {
    const flip = [0, s*PI/2, 0]
    r.plate(h,carbon,[.223*s,0,1.128],[-.236,.147,-.097,.241,.176,.191,.212,-.111,.144,-.21,-.159,-.226,-.239,-.112],.15,.026,flip)
    r.plate(h,brass,[.277*s,0,1.128],[-.218,.137,-.091,.222,.161,.174,.194,-.104,.131,-.199,-.154,-.203,-.218,-.106],.069,.015,flip)
    r.tube(h,metal,[s*.298,0,1.128],[s*.326,0,1.128],.194,.162,8)
    r.ring(h,cyan,[.325*s,0,1.128],.137,.013,flip)
    r.tube(h,carbon,[s*.326,0,1.128],[s*.345,0,1.128],.107,.086,8)
    r.box(h,cyan,[s*.196,.21,1.118],[.032,.015,.151])
  }
  hub(r,h,0,0,1.137,.128,.203)
  r.ring(h,cyan,[0,0,1.36],.106,.01)
  for (const z of [.964,1.279]) r.ring(h,jade,[0,0,z],.163,.017)
}

function buildLimbs(r, hips, chest, s) {
  const thigh = r.joint(hips,'thigh'+s,s*.116,0,.003)
  const shin = r.joint(thigh,'shin'+s,0,-.455)
  const boot = r.joint(shin,'boot'+s,0,-.44)
  r.loft(thigh,weave,[[-.466,.065,.065],[-.407,.084,.083],[-.293,.098,.113,-.018],
    [-.198,.112,.124,-.014],[-.087,.116,.121,.007],[.027,.107,.098,.015]])
  for (const y of [-.14,-.259]) {
    r.loft(thigh,rubber,[[y-.021,.116,.129,-.012],[y+.021,.12,.133,-.012]])
    r.box(thigh,copper,[s*.039,y,-.134],[.032,.029,.012])
  }
  r.plate(thigh,carbon,[s*.099,-.202,.001],[-.096,.137,.073,.12,.109,-.116,-.072,-.132],.068,.011,[0,s*PI/2,0])
  r.box(thigh,metal,[s*.137,-.166,.004],[.016,.075,.161],[.071,0,0])
  r.box(thigh,jade,[s*.143,-.203,.008],[.018,.019,.154])
  r.ell(shin,rubber,[0,-.017,0],[.087,.118,.102])
  r.loft(shin,carbon,[[-.456,.068,.066],[-.376,.069,.077,.009],[-.194,.09,.109,.017],[-.106,.086,.103,.012],[-.054,.078,.081]])
  r.plate(shin,graphite,[0,-.171,-.061],[-.078,.056,.003,.147,.078,.056,.053,-.162,0,-.212,-.052,-.162],.106,.018)
  r.plate(shin,rim,[0,0,-.075],[-.086,.023,0,.095,.086,.023,.053,-.049,0,-.083,-.053,-.049],.088,.017)
  r.plate(shin,graphite,[0,0,-.108],[-.071,.017,0,.08,.071,.017,.04,-.039,0,-.063,-.04,-.039],.046,.01)
  r.box(shin,jade,[0,-.191,-.116],[.016,.191,.008])
  r.loft(shin,rubber,[[-.39,.077,.088],[-.371,.078,.094],[-.344,.081,.094]])
  r.box(shin,brass,[s*.072,-.364,0],[.021,.029,.058])
  r.loft(boot,carbon,[[-.108,.087,.164,-.071],[-.066,.088,.171,-.071],[-.023,.081,.161,-.062],[.046,.07,.083,-.01]])
  r.loft(boot,rubber,[[-.121,.088,.167,-.071],[-.094,.093,.171,-.071]])
  r.ell(boot,metal,[0,-.067,-.158],[.081,.052,.094])
  for (let i=0;i<4;i++) r.box(boot,rim,[0,-.004+i*.011,-.145+.021*i],[.084,.009,.012])

  const arm = r.joint(chest,'arm'+s,.271*s,.562,0)
  const fore = r.joint(arm,'fore'+s,0,-.319)
  const hand = r.joint(fore,'hand'+s,0,-.313)
  r.loft(arm,weave,[[-.328,.068,.065],[-.279,.07,.073],[-.167,.086,.102],[-.051,.113,.121],[.031,.105,.11],[.082,.066,.087]])
  r.loft(arm,jade,[[-.228,.089,.094],[-.188,.091,.103]])
  r.loft(arm,carbon,[[-.121,.129,.135],[-.067,.146,.169],[.049,.139,.157],[.1,.108,.124],[.132,.037,.072]])
  r.loft(arm,graphite,[[-.072,.151,.174],[.023,.146,.166],[.101,.117,.128],[.139,.044,.075]])
  r.loft(arm,brass,[[-.073,.151,.174],[-.056,.153,.176]])
  r.box(arm,jade,[.142*s,.014,0],[.021,.1,.067],[0,0,s*.145])
  r.box(arm,cyan,[0,.015,-.167],[.076,.018,.012])
  r.box(arm,cyan,[0,.015,.167],[.076,.018,.012])
  r.ell(fore,rubber,[0,0,0],[.076,.081,.077])
  r.loft(fore,carbon,[[-.321,.061,.056],[-.229,.069,.074],[-.116,.092,.088],[-.035,.082,.08],[-.017,.073,.073]])
  r.plate(fore,graphite,[.071*s,-.135,0],[-.061,.142,.074,.071,.057,-.099,0,-.164,-.051,-.093],.057,.014,[0,s*PI/2,0])
  r.box(fore,jade,[.101*s,-.136,0],[.013,.139,.029])
  r.loft(fore,copper,[[-.273,.073,.07],[-.252,.078,.076]])
  r.ell(hand,rubber,[0,0,0],[.057,.071,.069])
  r.ell(hand,graphite,[s*.035,.006,0],[.029,.061,.064])
  for(let i=0;i<4;i++) r.ell(hand,weave,[-.01*s,-.046,(i-1.5)*.027],[.053,.031,.017],[0,0,s*.11],true)
  r.ell(hand,weave,[-.039*s,.001,-.048],[.026,.045,.024],[.42,0,-.22*s],true)
  if (s === 1) buildHammer(r, hand)
}

function buildPartner(r) {
  const hips = r.joint(null,'hips')
  const chest = r.joint(hips,'chest',0,.042)
  r.loft(hips,weave,[[-.102,.109,.093],[-.049,.204,.124],[.041,.202,.136],[.146,.176,.123]])
  r.loft(chest,weave,[[.035,.174,.117],[.193,.178,.117],[.321,.196,.129],[.442,.237,.158],[.554,.262,.145],[.622,.184,.113],[.681,.081,.086]])
  for(let i=0;i<3;i++) {
    const y = .154+i*.068
    r.loft(chest, i%2 ? carbon : graphite, [[y-.036,.173,.131],[y+.012,.19,.143],[y+.031,.186,.138]])
  }
  r.loft(chest,carbon,[[.302,.169,.131],[.402,.243,.173],[.535,.257,.178],[.595,.227,.154],[.632,.177,.108]])
  for (const s of [-1, 1]) {
    r.plate(chest,graphite,[0,0,-.135],[.011,.407,.037,.569,.156,.606,.241,.523,.186,.411,.038,.369],.131,.021,null,s)
    r.plate(chest,metal,[0,0,-.201],[.024,.44,.177,.573,.204,.529,.069,.426],.012,.005,null,s)
    r.plate(chest,brass,[0,0,-.208],[.046,.449,.191,.56,.196,.546,.052,.433],.009,.002,null,s)
    r.box(chest,carbon,[.157*s,.57,.004],[.054,.134,.295],[0,0,-s*.214])
    r.box(chest,rim,[.145*s,.564,-.164],[.067,.032,.064])
    r.tube(chest,copper,[.175*s,.537,.11],[.153*s,.33,.136],.015,.019)
    r.plate(chest,graphite,[0,.032,.121],[.043,.298,.126,.277,.225,.433,.136,.542,.063,.501],.11,.018,null,s)
    r.box(chest,jade,[.142*s,.467,.181],[.032,.151,.016],[0,0,-s*.53])
    r.box(chest,cyan,[.098*s,.407,.189],[.018,.087,.011],[0,0,-s*.53])
  }
  r.plate(chest,carbon,[0,.433,.176],[-.084,.109,.084,.109,.067,-.082,0,-.149,-.067,-.082],.094,.017)
  r.box(chest,cyan,[0,.428,.227],[.017,.153,.009])
  for(let j=0;j<3;j++) r.box(chest,brass,[0,.451-.044*j,.233],[.071,.007,.01])
  r.plate(chest,metal,[0,.491,-.182],[-.031,.041,.031,.041,.033,-.039,0,-.079,-.033,-.039],.077,.011)
  r.box(chest,cyan,[0,.481,-.227],[.014,.083,.009])
  r.loft(hips,rubber,[[.056,.207,.148],[.068,.214,.154],[.127,.218,.155],[.137,.21,.15]])
  for(let j=-3;j<=3;j++) {
    const a=j*.67
    r.box(hips,j===0 ? brass : carbon,[.207*sin(a),.096,-.155*cos(a)],[.105,.078,.045],[0,-a,0])
    r.box(hips,j===0 ? graphite : rim,[.235*sin(a),.097,-.181*cos(a)],[.067,.021,.008],[0,-a,0])
  }
  r.box(hips,graphite,[0,.082,.148],[.221,.116,.073])
  r.box(hips,copper,[.069,.082,.189],[.029,.118,.014])
  r.box(hips,copper,[-.069,.082,.189],[.029,.118,.014])
  for(const s of [-1,1]) buildLimbs(r, hips, chest, s)
  buildHead(r, chest)
  r.loft(chest,shade,[[.561,.139,.147,-.018],[.641,.188,.18,-.018],[.721,.131,.13]])
  r.ell(chest,scarf,[0,.668,.003],[.173,.066,.153],[-.294,0,.135])
  r.ell(chest,scarf,[0,.633,-.016],[.179,.051,.171],[-.228,0,-.207])
  r.ring(chest,jade,[0,.674,-.012],.137,.015,[1.262,.141,.03])
  r.ell(chest,shade,[-.107,.631,.134],[.081,.069,.071])
  // A split silk streamer. Each row is skinned to the link at its hem.
  for (const s of [-1,1]) {
    const length = s<0 ? .136 : .109
    let prev = r.joint(chest, 'tail'+s+'0', -.107,.63,.176)
    for(let i=1;i<=6;i++) {
      const next = r.joint(prev, 'tail'+s+i, 0,-length)
      const w0 = .078-.005*i
      const w1 = i === 6 ? .019 : w0-.005
      const first = r.position.length / 3
      r.plate(prev, i===6 ? jade : scarf,[0,0,0],[-w0,0,w0,0,w1,-length,-w1,-length],.009,0)
      r.box(prev, silk, [w1-.009,-length/2,-.001], [.007,length,.01])
      for (let k=first;k<r.position.length/3;k++) {
        if(r.position[k*3+1] < prev.bind.elements[13]-length/2) r.skin[k*4]=next.index
      }
      prev=next
    }
  }
}

// Trail samples in actor space. Its alpha falls off across the width of the
// hammer and towards old samples at the tail of the arc.
function hammerTrail(root, hammer) {
  const samples = 14
  const coords = new THREE.BufferAttribute(new Float32Array(samples*9),3)
  const colors = new THREE.BufferAttribute(new Float32Array(samples*12),4)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',coords)
  geometry.setAttribute('color',colors)
  const indices = []
  for(let i=0;i<samples-1;i++) {
    for(let j=i*3;j<i*3+2;j++) indices.push(j,j+3,j+1,j+1,j+3,j+4)
  }
  geometry.setIndex(indices)
  const mat = new THREE.MeshBasicMaterial({transparent:true,vertexColors:true,
    depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
    forceSinglePass:true,toneMapped:false})
  const trail = new THREE.Mesh(geometry,mat)
  trail.frustumCulled = false
  trail.visible = false
  root.add(trail)
  const matrix = new THREE.Matrix4()
  const ages = []
  function update(dt,attack,special) {
    const length = special ? .132 : .106
    for(let i=0;i<ages.length;i++) ages[i]+=dt
    while(ages.length && ages[ages.length-1]>=length) ages.pop()
    if(attack>.313 && attack<.673 && dt>0) {
      hammer.updateWorldMatrix(true,false)
      matrix.copy(root.matrixWorld).invert().multiply(hammer.matrixWorld)
      coords.array.copyWithin(9,0,coords.array.length-9)
      ages.unshift(0)
      if (ages.length>samples) ages.pop()
      for(let j=0;j<3;j++) {
        const z = j === 2 ? 1.358 : j === 1 ? 1.204 : special ? .33 : .72
        v.set(0,0,z).applyMatrix4(matrix)
        coords.setXYZ(j,v.x,v.y,v.z)
      }
    }
    trail.visible = ages.length>1
    if (!trail.visible) return
    for(let i=0;i<ages.length;i++){
      const alpha=(1-ages[i]/length)*(special ? .95 : .61)
      colors.setXYZW(3*i,.001,.83,.82,0)
      colors.setXYZW(3*i+1,.013,.96,.83,alpha)
      colors.setXYZW(3*i+2,.15,1,.97,alpha*.13)
    }
    geometry.setDrawRange(0,12*(ages.length-1))
    coords.needsUpdate = colors.needsUpdate = true
  }
  return {update,dispose(){ geometry.dispose(); mat.dispose() }}
}

export function createPartner() {
  const { root, b, lighting, dispose } = instantiate('partner', buildPartner)
  const trail = hammerTrail(root,b.hammer)
  let phase=0, running=0
  function update(dt, { time=0, speed=0, attack=0, hurt=0, dead=0, alert=false, special=0 }={}) {
    const t = time*2.52
    running += (clamp(speed/3.7)-running) * (1-Math.exp(-dt*13))
    phase += dt*(5.63+.97*min(speed,8))
    const windup = pulse(attack/.407)
    const strike = pulse((attack-.309)/.401)
    const swing = ease(.269,.697,attack) * (1-ease(.706,1,attack))
    const exertion = pulse(attack)
    const recovery = pulse((attack-.49)/.51)
    const stride = running*(1-.72*exertion)*(1-dead)
    const tilt = (alert ? .046 : 0)+.053*exertion
    const y = .998 - .033*stride*cos(phase*2) - .042*windup - .079*strike - .041*recovery - .429*dead
    const yaw = .12*stride*cos(phase)-.91*windup+.396*strike+1.082*recovery
    b.hips.position.set(.029*stride*sin(phase), y, 0)
    b.hips.rotation.y = yaw*.236
    b.chest.position.y = .042+.005*sin(t)
    b.chest.rotation.set(-.049-.229*stride-tilt-.149*strike+.163*hurt-.963*dead,
      yaw,.037*stride*sin(phase)-.168*exertion+.21*recovery+.296*dead)
    b.head.rotation.set(.032+.15*stride+.024*sin(.55*t)-.25*dead,
      -.687*yaw + .106*sin(.624*t), .057*sin(.347*t)-.051*windup)
    for(const s of [-1,1]) {
      const cycle = phase + (s===1 ? PI : 0)
      const front = .357*stride*cos(cycle) + s*(.057+.071*exertion)
      const lift = .247*stride*max(0,sin(cycle))
      const drop = y-.121-lift
      const distance = min(.8949, Math.hypot(front,drop))
      const hip = atan2(front,drop) + acos((distance**2+.455**2-.44**2)/(.91*distance))
      const knee = -acos((distance**2-.455**2-.44**2)/(.91*.44))
      b['thigh'+s].rotation.set(hip,0,s*(.079+.132*exertion+.177*dead))
      b['shin'+s].rotation.x = knee
      b['boot'+s].rotation.set(-hip-knee-.384*stride*max(0,sin(cycle)), -s*.087,-s*.057)
      const carrying = s === 1
      const shoulder = -.218+.035*sin(t)+.125*stride-(carrying ? .28 : .516)*stride*cos(cycle)
        + (carrying ? .291*windup+.979*strike+.628*recovery : .764*windup-.448*strike-.177*recovery)
      const elbow = .433+.468*stride + tilt*2
        + (carrying ? .57*windup+.027*strike+.118*recovery : .414*exertion)
      b['arm'+s].rotation.set(shoulder+.68*dead,0,s*(.204+.063*stride+.473*windup+.179*strike))
      b['fore'+s].rotation.x = elbow
      for (let k=0;k<6;k++) {
        const sway = sin(t*2.15-.77*k+.69*s)
        const link = b['tail'+s+k]
        if(!k) link.rotation.set(-.696-.843*running-.209*exertion+.124*sway,-.177*s,-.39+.253*s)
        else link.rotation.set(.127*(1-.131*k)+.112*sway,.106*sin(t-k),.112*cos(t*1.34-.58*k+s))
      }
    }
    const shoulder = b.arm1.rotation.x+b.fore1.rotation.x
    b.hammer.rotation.set(-shoulder-.35-.175*windup+.672*strike, .069+.63*windup+3.363*swing+.909*strike, -.129)
    trail.update(dt,attack,special)
    lighting(hurt,(1+.105*sin(t)+.772*exertion+(special ? 2.4+.6*cos(9*t) : 0))*(1-dead))
  }
  update(0)
  return { root, update, dispose(){ trail.dispose(); dispose() } }
}
