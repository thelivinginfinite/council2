// Janis is built in a common bind space, with smooth weights at the joints.
// Units are metres. All of the panels, piping and trim share the same rig.
import * as T from 'three'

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
const bell = x => exp(-x * x)
const C = c => c.isColor ? c : new T.Color(c)
const tint = (c, t) => C(c).clone().multiplyScalar(t)
const blend = (a, b, t) => C(a).clone().lerp(C(b), t)
const ink = 0x191c25, black = 0x090c15, steel = 0x434a56, silver = 0xb9c4cd
const ivory = 0xf2f1ec, ash = 0xa0a4aa, gold = 0xd8a260, red = 0xbb2026
const skin = 0xf2bc98, lip = 0xab4b45
const sides = [-1, 1]
const up = V(0, 1, 0), down = V(0, -1, 0)

// Each cross section can vary its width, depth, centre and shape independently.
function section(rows, y) {
  let i = 1
  while (i < rows.length - 1 && rows[i][0] < y) i++
  const a = rows[i - 1], b = rows[i], t = sat((y - a[0]) / (b[0] - a[0]))
  return a.slice(1).map((x, k) => mix(x, b[k + 1], t))
}

function rig() {
  const bones = [], bind = []
  function add(name, parent, x, y, z = 0) {
    const b = new T.Bone()
    b.name = name
    b.index = bones.length
    bones.push(b)
    bind.push(V(x, y, z))
    b.position.copy(bind[b.index])
    if (parent) {
      b.position.sub(bind[parent.index])
      parent.add(b)
    }
    return b
  }
  const hip = add('pelvis', null, 0, 1)
  const spine = add('spine', hip, 0, 1.14)
  const chest = add('chest', spine, 0, 1.33)
  const head = add('head', chest, 0, 1.565)
  const sword = add('blade', chest, 0, 0)
  const limbs = sides.map(s => {
    const arm = add('arm', chest, s * .201, 1.442)
    const elbow = add('elbow', arm, s * .201, 1.142)
    const hand = add('hand', elbow, s * .201, .872)
    const leg = add('thigh', hip, s * .099, .98)
    const shin = add('shin', leg, s * .099, .556)
    const foot = add('boot', shin, s * .099, .13)
    return { s, arm, elbow, hand, leg, shin, foot }
  })
  const tails = []
  let parent = chest
  for (let i = 0; i < 5; i++) {
    parent = add('sash', parent, -.103 - i * .085, 1.53 - i * .108, .097 + i * .043)
    tails.push(parent)
  }
  return { bones, bind, hip, spine, chest, head, sword, limbs, tails }
}

function batcher() {
  function batch() {
    return { points: [], indices: [], colors: [], joints: [], weights: [], stains: [], lids: [] }
  }
  const cloth = batch(), armor = batch(), light = batch()
  const indicators = []
  // Group by surface, not body part. The entire character costs three draws.
  function grid(batch, joint, nu, nv, fn, wrap = false) {
    const { points, indices, colors, joints, weights, stains, lids } = batch
    const start = points.length / 3, cols = wrap ? nu : nu + 1
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i < cols; i++) {
        const [p, color, dynamic, blink] = fn(i / nu, j / nv, i, j)
        const { x, y, z } = p
        let bone = typeof joint === 'function' ? joint(p) : joint
        let w = 0, other = 0
        if (Array.isArray(bone)) {
          w = bone[2]
          other = bone[1].index
          bone = bone[0]
        }
        if (dynamic) stains.push([points.length, ...dynamic])
        if (blink) lids.push([points.length + 1, y, blink])
        points.push(x, y, z)
        const c = C(color)
        colors.push(c.r, c.g, c.b)
        joints.push(bone.index, other, 0, 0)
        weights.push(1 - w, w, 0, 0)
        if (j && (i || wrap)) {
          const a = start + j * cols + i, b = i ? a - 1 : a + cols - 1
          indices.push(b - cols, b, a, b - cols, a, a - cols)
        }
      }
    }
  }
  function shell(batch, joint, color, rows, n = 18, deform) {
    grid(batch, joint, n, rows.length - 1, (u, v, i, k) => {
      const [y, w, d, x = 0, z = 0] = rows[k], a = u * TAU
      const p = V(x + w * sin(a), y, z - d * cos(a))
      if (deform) deform(p, a, v)
      return [p, typeof color === 'function' ? color(p, a, v) : color]
    }, true)
  }
  function oval(batch, joint, color, pos, size, n = 12, rotation = null) {
    const center = V(...pos)
    const e = rotation && new T.Euler(...rotation)
    grid(batch, joint, n, max(4, n >> 1), (u, v) => {
      const a = TAU * u, b = PI * (v - .5)
      const p = V(size[0] * sin(a) * cos(b), size[1] * sin(b), -size[2] * cos(a) * cos(b))
      if (e) p.applyEuler(e)
      return [p.add(center), color]
    }, true)
  }
  // A tapered elliptical sweep with smoothly varying local frame.
  function stroke(batch, joint, color, controls, radius, n = 6, depth = 1, ref = [0,0,1], steps = 0) {
    const path = controls.map(p => p.isVector3 ? p : V(...p))
    const pts = steps ? new T.CatmullRomCurve3(path).getPoints(steps) : path
    const normal = V(...ref)
    let across, out, r
    grid(batch, joint, n, pts.length - 1, (u, t, i, j) => {
      if (!i) {
        const along = pts[min(j + 1, pts.length - 1)].clone().sub(pts[max(0, j - 1)]).normalize()
        across = V().crossVectors(along, normal)
        if (across.lengthSq() < .00001) across.crossVectors(along, V(1, 0, 0))
        across.normalize()
        out = V().crossVectors(across, along).normalize()
        normal.copy(out)
        r = typeof radius === 'function' ? radius(t) : radius
      }
      const p = pts[j].clone().addScaledVector(across, r * sin(TAU * u))
        .addScaledVector(out, -r * depth * cos(TAU * u))
      return [p, typeof color === 'function' ? color(u, t) : color]
    }, true)
  }
  function plate(batch, joint, color, center, size, rot = [0, 0, 0], b = .002) {
    const e = new T.Euler(...rot)
    const h = size[1] / 2
    const bevel = min(b, h * .95, size[0] * .4, size[2] * .4)
    grid(batch, joint, 8, 5, (u, t, i, j) => {
      const cut = (j === 1 || j === 4) ? bevel : 0
      const x = size[0] * .5 - cut, z = size[2] * .5 - cut
      const y = [-h, -h, -h + bevel, h - bevel, h, h][j]
      const p = V(0, y, 0)
      if (j && j < 5) {
        const k = min(x * .45, z * .45, b)
        p.x = [x-k, x, x, x-k, k-x, -x, -x, k-x][i]
        p.z = [-z, k-z, z-k, z, z, z-k, k-z, -z][i]
      }
      return [p.applyEuler(e).add(V(...center)), color]
    }, true)
  }
  function build(root, skeleton) {
    function mesh(batch, material) {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(batch.points, 3))
      geo.setAttribute('color', new T.Float32BufferAttribute(batch.colors, 3))
      geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(batch.joints, 4))
      geo.setAttribute('skinWeight', new T.Float32BufferAttribute(batch.weights, 4))
      geo.setIndex(batch.indices)
      geo.computeVertexNormals()
      material.side = T.DoubleSide
      material.vertexColors = true
      const model = new T.SkinnedMesh(geo, material)
      model.frustumCulled = false
      model.castShadow = model.receiveShadow = true
      model.bind(skeleton, new T.Matrix4())
      root.add(model)
      return geo
    }
    // A tiny linear lookup texture controls the local sheen of damp fabric.
    const sheen = new T.DataTexture(new Uint8Array([255,255,255,255, 63,63,63,255]), 2, 1)
    sheen.minFilter = sheen.magFilter = T.LinearFilter
    sheen.needsUpdate = true
    const fabric = mesh(cloth, new T.MeshStandardMaterial({ roughness: .62, roughnessMap: sheen }))
    const attr = fabric.attributes
    const uv = new T.Float32BufferAttribute(new Float32Array(2 * attr.position.count), 2)
    fabric.setAttribute('uv', uv)
    mesh(armor, new T.MeshStandardMaterial({ roughness: .31, metalness: .42 }))
    const leds = mesh(light, new T.MeshBasicMaterial({ toneMapped: false })).attributes.color
    const rain = C(0xa39a79), soil = C(0x73513b)
    const pos = attr.position.array, colors = attr.color.array
    const base = colors.slice()
    let lastW = -1, lastS = -1, lastG = -1, lastBlink = -1
    return (wet, dirt, gear, blink) => {
      wet = Math.round(wet * 2) / 2
      dirt = Math.round(dirt * 2) / 2
      if (wet !== lastW || dirt !== lastS || gear !== lastG) {
        // Absorption is already reflected in the simulation's two meters.
        const w = Math.pow(wet / 100, .68)
        const s = Math.pow(dirt / 100, .69)
        for (const [k, distW, distS, noise, bulk] of cloth.stains) {
          const f = smooth(-.05, .17, w - distW) * (1 - noise * .31) * min(1, w * 6)
          const g = smooth(-.035, .14, s - distS) * (1 - noise * .23) * min(1, s * 5)
          colors[k]   = mix(mix(base[k], rain.r, f), soil.r, g)
          colors[k+1] = mix(mix(base[k+1], rain.g, f), soil.g, g)
          colors[k+2] = mix(mix(base[k+2], rain.b, f), soil.b, g)
          uv.setX(k / 3, .25 + .5 * f * (1 - .42 * g))
          pos[k+2] = cloth.points[k+2] + bulk * (gear === 2 ? .012 : gear === 1 ? .005 : 0)
        }
        uv.needsUpdate = true
        attr.color.needsUpdate = true
        if (gear !== lastG) {
          attr.position.needsUpdate = true
          for (const [start,end,index] of indicators) {
            const c = C(index <= gear ? 0xffbb57 : 0x4b4b50)
            for (let i=start; i<end; i++) leds.setXYZ(i,c.r,c.g,c.b)
          }
          leds.needsUpdate = true
        }
        lastW = wet
        lastS = dirt
        lastG = gear
      }
      if (lastBlink !== blink) {
        for (const [k, y, close] of cloth.lids) pos[k] = mix(y, close, blink)
        attr.position.needsUpdate = true
        lastBlink = blink
      }
    }
  }
  return { cloth, armor, light, grid, shell, oval, stroke, plate, indicators, build }
}
function lowerSuit(m, r) {
  const { grid, shell, stroke, oval, plate, cloth, armor, light } = m
  const thigh = [
    [.51,.058,.065,-.009,.099], [.572,.062,.067,-.006,.099],
    [.61,.067,.071,-.007,.098], [.69,.078,.088,-.012,.101],
    [.753,.088,.1,-.013,.106], [.815,.098,.108,-.012,.107],
    [.858,.104,.11,-.006,.108], [.889,.105,.119,.007,.108],
    [.928,.106,.13,.016,.105], [.978,.114,.134,.021,.1],
  ]
  const pelvis = [
    [.852,.204,.107,.139], [.883,.211,.115,.16], [.908,.218,.12,.178],
    [.934,.223,.123,.187], [.966,.225,.126,.188], [.996,.22,.126,.181],
    [1.034,.206,.122,.161], [1.069,.185,.116,.14], [1.12,.154,.106,.122],
    [1.166,.14,.099,.112]
  ]
  for (const { s, leg, shin, foot } of r.limbs) {
    const weight = p => p.y <= .66
      ? [shin, leg, smooth(.517,.623,p.y)]
      : [leg, r.hip, smooth(.865,1.042,p.y + .03 * bell(p.x/.052))]
    const legPos = (a, y, inflate = 0) => {
      const [w, d, z, x] = section(thigh,y)
      return V(s * (x + (w + inflate) * sin(a)), y, z - (d + inflate) * cos(a))
    }
    grid(cloth, weight, 48, 53, (u,v) => {
      const y = mix(.51,1.112,v)
      const ang = u * TAU - PI * .25
      const p = legPos(ang,y)
      const split = smooth(.848,.955,y)
      const [w, f, b] = section(pelvis,y)
      const a = min(1,u / .75) * PI
      const x = w * sin(a)
      const rear = b * (1 - .29 * bell(x/.044) * bell((y - .929)/.087))
      const z = u > .75 ? mix(rear, -f, (u-.75) * 4)
        : -cos(a) * (cos(a) > 0 ? f : rear * (1 + .16 * sin(a) ** 2))
      p.lerp(V(x*s, y, z), split)
      p.x *= 1 - .16 * smooth(1.08,1.112,y)
      p.z *= 1 - .16 * smooth(1.08,1.112,y)
      const px = abs(p.x), pz = p.z
      const seam = bell((px - .012)/.033) * bell((y - .93)/.085)
      const ao = 1 - .48 * seam - .39 * smooth(1.011,1.075,y) - .28 * bell((y - .589)/.037)
        - .16 * bell((y-.85)/.043)*smooth(.076,.108,pz) - .19 * bell((px-.029)/.042)
        - (s<0 ? .22*bell((y-.762)/.062) : 0)
      const noise = .46 + .21*sin(91*y + 75*pz) + .17*cos(135*p.x + 182*y) + .15*sin(388*y - 318*p.x)
      const trail = max(0,.82-y)
      const dW = Math.hypot(px/.141, (y - .879)/.181) - trail*2.82 +
        max(0, y-.91) * 2.9 + noise * .159 - .24 - .079 * sin(y*45 + 20*p.x)
      const dS = Math.hypot((px-.016)/.12, (y-.904)/.114) + max(0,.068-pz)*7 +
        noise * .18 - .26 + .045*sin(y*45 - 60*p.x)
      const bulk = bell((y-.946)/.077) * bell(px/.146) * smooth(.02,.123,pz)
      return [p, tint(ivory,ao), [dW,dS,noise,bulk]]
    },true)
    // Curved seams join the side panels to the harness.
    for (const k of [-1,1]) {
      const points = []
      for (let i=0; i<=18; i++) {
        const t=i/18, y=mix(.56,1.094,t)
        const a=PI*.5+k*(.59-.28*sin(t*PI))
        const p=legPos(a,y,.001)
        const [w,f,b]=section(pelvis,y)
        const a2=PI*.5+k*(.33+.22*smooth(.8,1.08,y))
        p.lerp(V(s*(w+.002)*sin(a2),y,-cos(a2)*(k>0?b*1.14:f)),smooth(.848,.97,y))
        points.push(p)
      }
      stroke(cloth,weight,ash,points,.00195,5)
    }
    const inset = [[.59,.04],[.65,.11],[.814,.17],[.885,.075]]
    grid(armor,weight,4,10,(u,t)=>{
      const y=mix(.59,.885,t), a=PI*.5+(u-.5)*section(inset,y)[0]*2
      return [legPos(a,y,.002),u===.5?steel:ink]
    })
    for(let i=0;i<3;i++){
      const y=.681+.009*i
      const p=legPos(PI*.5,y,.003)
      plate(armor,weight,i===2?gold:silver,p.toArray(),[.003,.004,.012+i*.003])
    }
    const band = (y, h, color, d = .005) => {
      grid(armor,weight,24,3,(u,t) => {
        const p=legPos(TAU*u, y+h*(t-.5) + s*.015*sin(TAU*u), d)
        return [p,color]
      },true)
    }
    band(.616,.032,ink)
    band(.623,.003,gold,.006)
    if(s<0) {
      band(.747,.045,black)
      band(.823,.023,steel)
      plate(armor,leg,ink,[-.206,.772,.001],[.044,.159,.112],[.09,0,.091],.009)
      plate(armor,leg,steel,[-.229,.811,-.003],[.014,.067,.094],[.09,0,.091],.004)
      plate(armor,leg,black,[-.233,.777,-.012],[.014,.074,.025],[.09,0,.091])
      plate(armor,leg,gold,[-.241,.788,-.013],[.005,.017,.022])
      for(let i=0;i<3;i++) plate(armor,leg,ash,[-.221,.75+i*.01,.055],[.014,.006,.008])
    }
    const x = s * .099
    // Long armored boots with fitted spats, heel, toe cap and rear spine.
    const boot = (color, rows, n=18) => shell(armor,weight,color,rows.map(([y,w,d,z=0])=>[y,w,d,x,z]),n)
    boot((p,a)=> abs(sin(a))>.8 ? steel : ink,[
      [.082,.05,.073,-.015],[.126,.047,.064,-.005],[.167,.043,.055],
      [.198,.044,.058],[.26,.049,.061,.006],[.339,.063,.073,.015],
      [.406,.069,.077,.014],[.458,.066,.072,.007],[.506,.062,.072,-.003],
      [.56,.066,.071,-.006],[.586,.068,.075,-.007],[.59,.059,.065,-.007]
    ],24)
    for(const y of [.183,.216,.484,.58]) {
      const a=y>.47?.069:.05
      boot(y>.57?gold:black,[[y-.006,a,a+.008,y>.47?-.005:0],[y+.006,a,a+.008,y>.47?-.005:0]])
    }
    oval(armor,weight,steel,[x,.55,-.071],[.057,.076,.022],14)
    plate(armor,weight,ink,[x,.545,-.087],[.069,.063,.014],[.14,0,0],.009)
    plate(armor,weight,gold,[x,.555,-.096],[.029,.005,.003])
    stroke(armor,shin,black,[[x,.143,.056],[x,.214,.058],[x,.333,.091],[x,.405,.095],[x,.5,.066]],.014,7,.41)
    stroke(armor,shin,gold,[[x,.188,.064],[x,.215,.065],[x,.33,.098],[x,.403,.1]],.0023,6)
    plate(armor,shin,ink,[x,.43,.088],[.041,.069,.017],[-.255,0,0],.006)
    plate(light,shin,0xff5534,[x,.437,.096],[.023,.006,.004],[-.255,0,0])
    const shoe = (color,rows) => shell(armor,foot,color,rows.map(([y,w,d,z])=>[y,w,d,x,z]),20)
    shoe(black,[[.003,.043,.068,-.14],[.011,.056,.076,-.135],[.033,.056,.078,-.133],
      [.05,.055,.12,-.084],[.072,.053,.125,-.065],[.113,.051,.094,-.032],[.157,.045,.061,-.005]])
    shoe(ink,[[.002,.027,.025,.027],[.008,.035,.033,.026],[.059,.043,.043,.018],[.091,.046,.046,.012]])
    shoe(steel,[[.021,.057,.061,-.157],[.04,.057,.06,-.156],[.06,.049,.049,-.15],[.074,.028,.023,-.145]])
    shoe(gold,[[.084,.052,.057,.003],[.093,.052,.058,.003]])
    for (let i=0;i<3;i++) {
      plate(armor,foot,steel,[x,.083+.019*i,-.117+.029*i],[.09,.014,.028],[.51,0,0])
    }
  }
}

function tunic(m,r) {
  const { shell, grid, plate, oval, stroke, cloth, armor, light }=m
  const { chest, spine, hip, head, tails }=r
  const body=p=>p.y<1.22?[hip,spine,smooth(1.08,1.21,p.y)]:[spine,chest,smooth(1.22,1.37,p.y)]
  const torso=[
    [1.078,.171,.113,.138],[1.113,.157,.108,.124],[1.151,.144,.103,.112],
    [1.191,.135,.098,.108],[1.24,.149,.104,.112],[1.276,.16,.113,.119],
    [1.31,.168,.145,.123],[1.342,.175,.162,.121],[1.373,.177,.168,.117],
    [1.401,.176,.153,.112],[1.431,.179,.127,.106],[1.456,.194,.111,.093],
    [1.477,.186,.095,.083],[1.49,.172,.081,.072],[1.512,.091,.063,.061],
    [1.523,.061,.053,.052]
  ]
  function torsoPos(a,y,d=0) {
    const [w,f,b]=section(torso,y)
    const x=sin(a)*w, front=cos(a)>0
    const z=front ? -f*(1-.113*bell(x/.039)*bell((y-1.355)/.052)) : b
    return V((w+d)*sin(a),y,(z+(front?-d:d))*abs(cos(a))**.78)
  }
  grid(cloth,body,52,35,(u,t)=>{
    const p=torsoPos(TAU*u,mix(1.078,1.523,t))
    const shadow=1-.245*bell((p.y-1.294)/.022)*bell((p.z+.11)/.051)
      -.39*bell((p.y-1.105)/.058)-.42*bell((p.y-1.51)/.043)
      -.27*bell(p.x/.058)*smooth(.03,.11,p.z)
      -.32*bell((abs(p.x)-.138)/.043)*bell((p.y-1.395)/.104)
    return [p,tint(ivory,shadow)]
  },true)
  for(const s of sides) {
    const trim=(t)=>.85+.23*t-.38*bell((t-.41)/.21)
    grid(cloth,body,12,18,(u,t)=>{
      const a=PI*.5+(u-.5)*trim(t)
      return [torsoPos(s*a,1.102+.349*t,.004),u<.12||u>.88?steel:ink]
    })
    for(const k of sides) {
      const p=[]
      for(let i=0;i<=16;i++) {
        const t=i/16
        p.push(torsoPos(s*(PI*.5+k*(trim(t)*.5+.042)),1.102+.35*t,.003))
      }
      stroke(armor,body,k>0?gold:ash,p,.0027)
    }
    // Yoke straps wrap up over the shoulders.
    const strap=[
      [s*.114,1.281,-.092],[s*.135,1.362,-.123],[s*.14,1.439,-.091],
      [s*.142,1.489,-.047],[s*.137,1.506,.004],[s*.122,1.488,.064],
      [s*.095,1.438,.099],[s*.052,1.395,.118],[s*.02,1.378,.124]
    ]
    stroke(armor,body,ink,strap,.026,8,.26,[0,0,-1],18)
    plate(armor,chest,steel,[s*.139,1.421,-.11],[.048,.05,.014],[-.42,s*(-.58),0],.004)
    plate(armor,chest,gold,[s*.143,1.418,-.12],[.03,.009,.009],[-.42,s*(-.58),0])
    for(let i=0;i<3;i++) {
      const y=1.177+i*.032
      stroke(armor,body,steel,Array.from({length:7},(_,k)=>torsoPos(s*(1.9-.107*k),y+k*.004,.008)),.0039,5)
    }
    stroke(armor,body,steel,[[s*.123,1.475,.072],[s*.067,1.455,.094],[s*.048,1.432,.108]],.003,5)
    stroke(armor,body,ink,[[s*.024,1.334,.125],[s*.023,1.284,.121],[s*.019,1.231,.11],[s*.014,1.132,.119]],.0065,6)
    stroke(cloth,body,ash,[[s*.099,1.103,.099],[s*.066,1.175,.098],[s*.055,1.272,.119],[s*.028,1.344,.123]],.0024)
    stroke(cloth,body,ash,[[s*.119,1.109,-.072],[s*.076,1.196,-.091],[s*.07,1.272,-.112],[s*.089,1.319,-.132]],.0022)
  }
  // Fasteners, spine armor and unit insignia.
  stroke(armor,body,steel,torso.map(row=>torsoPos(0,row[0],.002)),.004)
  plate(armor,chest,gold,[0,1.451,-.119],[.012,.035,.007],[.52,0,0])
  plate(armor,chest,ink,[0,1.398,.119],[.11,.137,.027],[-.104,0,0],.015)
  plate(armor,chest,steel,[0,1.407,.134],[.093,.098,.012],[-.104,0,0],.012)
  for(const s of sides) {
    plate(armor,chest,silver,[s*.018,1.411,.142],[.013,.066,.006],[-.096,0,-s*.49])
    plate(armor,chest,gold,[s*.011,1.431,.143],[.009,.036,.005],[-.096,0,-s*.49])
    for(const y of [1.37,1.441]) oval(armor,chest,gold,[s*.039,y,.14-(y-1.407)*.11],[.0038,.0038,.002],7)
  }
  plate(light,chest,0xff6b37,[0,1.36,.14],[.036,.007,.006])
  for(let i=0;i<6;i++){
    const y=1.159+.028*i
    plate(armor,body,i===0?gold:ink,[0,y,section(torso,y)[2]+.001],[.039+i*.005,.023,.013],[0,0,0],.006)
  }
  // Low slung utility belt.
  const belt=(rows,color)=>shell(armor,body,color,rows,36,(p)=>{p.y-=p.x*.055})
  belt([[1.058,.202,.16,0,.013],[1.064,.204,.161,0,.013],[1.115,.176,.134,0,.009],[1.12,.169,.129,0,.007]],ink)
  belt([[1.062,.205,.162,0,.013],[1.066,.203,.161,0,.013]],gold)
  for (const s of sides) {
    plate(armor,hip,steel,[s*.084,1.09-s*.006,.146],[.05,.062,.018],[-.35,s*.44,-s*.08],.006)
    plate(armor,hip,black,[s*.152,1.09-s*.008,.101],[.068,.092,.046],[-.39,s*.9,-s*.03],.008)
    plate(armor,hip,steel,[s*.161,1.112-s*.008,.111],[.07,.032,.035],[-.39,s*.9,-s*.03],.008)
    plate(armor,hip,gold,[s*.173,1.103-s*.008,.118],[.02,.016,.009],[-.39,s*.9,0])
    plate(armor,hip,steel,[s*.092,1.09-s*.006,-.116],[.033,.063,.017],[.35,-s*.42,0],.003)
  }
  plate(armor,hip,gold,[0,1.09,-.14],[.083,.05,.02],[.38,0,0],.006)
  plate(armor,hip,black,[0,1.09,-.15],[.06,.031,.013],[.38,0,0])
  plate(armor,hip,steel,[0,1.09,.161],[.093,.058,.024],[-.42,0,0],.008)
  for(let i=0;i<3;i++){
    const start=light.points.length/3
    plate(light,hip,0xffbb57,[(i-1)*.017,1.086,.175],[.012,.017,.004],[-.42,0,0])
    plate(light,hip,0xffbb57,[(1-i)*.017,1.09,-.158],[.012,.017,.004],[.38,0,0])
    m.indicators.push([start,light.points.length/3,i])
  }
  shell(cloth,p=>[chest,head,smooth(1.515,1.615,p.y)],skin,[
    [1.476,.07,.074],[1.53,.055,.054],[1.585,.05,.051],[1.63,.061,.07]
  ])
  shell(armor,chest,ink,[[1.497,.093,.085],[1.521,.077,.07],[1.558,.072,.067],[1.561,.061,.058]])
  // Draped command scarf with independently animated folds.
  shell(cloth,chest,(p,a,t)=>tint(red,.68+.21*cos(t*18+a)),[
    [1.486,.104,.084],[1.496,.113,.098],[1.514,.105,.093],
    [1.525,.092,.082],[1.54,.09,.082],[1.551,.076,.073],[1.552,.063,.06]
  ],32,(p,a,t)=>{p.y+=.006*sin(2*a+t*3)-.015*cos(a)*(1-t)})
  oval(cloth,chest,red,[-.092,1.517,.066],[.043,.03,.04])
  for(const layer of [0,1]) {
    grid(cloth,p=>{
      const idx=min(3,max(0,Math.floor(p.sash)))
      return [tails[idx],tails[idx+1],sat(p.sash-idx)]
    },8,23,(u,t)=>{
      const k=t*(layer?3.53:4.85)
      const f=(u-.5)*(layer?.059:.09)
      const p=V(-.095-k*(layer?.064:.085)+f,1.526-k*.108-.56*f,.069+k*.043+layer*.027+.008*sin(u*7+k*2))
      p.y+=.038*(1-abs(2*u-1))*smooth(.86,1,t)
      p.sash=k
      return [p,t>.81&&t<.87?gold:tint(layer?0x911821:red,.88+.18*sin(u*8+k*1.8))]
    })
  }
}

function sleeves(m,r) {
  const { shell, plate, oval, stroke, cloth, armor, light }=m
  for(const { s, arm, elbow, hand } of r.limbs){
    const x=.201*s
    const weight=p=>p.y>1.31?[arm,r.chest,smooth(1.42,1.5,p.y)*smooth(.24,.14,abs(p.x))]:
      p.y<1?[elbow,hand,smooth(.927,.849,p.y)]:[elbow,arm,smooth(1.08,1.2,p.y)]
    const sleeve=(batch,color,rows,joint=weight)=>shell(batch,joint,color,rows.map(([y,w,d=w,z=0])=>[y,w,d,x,z]),16)
    sleeve(cloth,ivory,[[1.15,.042],[1.18,.046],[1.237,.049,.055],[1.297,.052,.061],
      [1.35,.055,.059],[1.41,.071,.075],[1.455,.068,.072],[1.484,.047,.053],[1.496,.013]])
    sleeve(armor,ink,[[1.085,.052],[1.152,.049],[1.218,.051,.058]])
    sleeve(armor,gold,[[1.202,.053,.061],[1.213,.052,.06]])
    sleeve(armor,ink,[[1.32,.056,.062],[1.347,.058,.063]])
    oval(armor,arm,ink,[x,1.439,0],[.072,.064,.077])
    const cap=s<0?.092:.081
    sleeve(armor,s<0?ink:silver,[[1.396,cap*.95,cap],[1.43,cap,cap*1.07],[1.48,cap*.85,cap*.91],
      [1.509,cap*.58,cap*.63],[1.52,.009]],arm)
    sleeve(armor,gold,[[1.398,cap*.97,cap*1.01],[1.41,cap*.995,cap*1.06]],arm)
    if(s<0) {
      for(let i=-1;i<=1;i++) plate(armor,arm,i?ivory:red,[x-.087,1.447,i*.019],[.006,.04,.011],[.24,i*.21,-.21])
    }
    sleeve(armor,steel,[[1.424,cap,cap*1.05],[1.43,cap*1.012,cap*1.09]],arm)
    sleeve(cloth,ink,[[.847,.031],[.908,.033],[.988,.043],[1.061,.052],[1.105,.048],[1.15,.041]])
    sleeve(armor,steel,[[.902,.035,.042],[.952,.045,.048],[1.051,.058,.057],[1.086,.057],[1.096,.044]])
    sleeve(armor,black,[[.896,.038,.042],[.925,.042,.046]])
    sleeve(armor,gold,[[.921,.043,.046],[.929,.043,.046]])
    plate(armor,elbow,ink,[x+s*.045,1.006,0],[.024,.13,.057],[0,0,-s*.14],.008)
    plate(light,elbow,0xff5031,[x+s*.058,1.031,0],[.005,.046,.009],[0,0,-s*.14])
    oval(armor,elbow,ink,[x,1.142,.041],[.042,.048,.019])
    if (s<0) {
      oval(cloth,hand,ink,[x,.837,0],[.034,.061,.046])
      for(let i=0;i<4;i++){
        const z=-.03+i*.021
        stroke(cloth,hand,ink,[[x,.82,z],[x+.003,.786,z],[x+.018,.753+i*.004,z],[x+.034,.745+i*.004,z]],t=>.011-t*.003,7)
        oval(armor,hand,steel,[x-.022,.801,z],[.013,.014,.011],8)
      }
      stroke(cloth,hand,black,[[x,.853,-.033],[x+.029,.823,-.056],[x+.045,.797,-.051]],.014,7)
    } else {
      // Grip is in sword space, separate from the forearm.
      oval(cloth,r.sword,ink,[.026,0,.013],[.035,.057,.045])
      for(let i=0;i<4;i++){
        const y=.037-i*.023
        stroke(cloth,r.sword,ink,[[.033,y,.01],[.031,y,-.026],[0,y,-.038],[-.026,y,-.018],[-.023,y,.002]],.014,7)
        oval(armor,r.sword,steel,[.043,y,-.018],[.013,.012,.012],8)
      }
      stroke(cloth,r.sword,black,[[.024,-.03,.037],[-.018,-.022,.028],[-.038,.021,.012]],.015,7)
    }
  }
}

function portrait(m,{head}) {
  const { grid, stroke, plate, oval, cloth, armor, light }=m
  const face=[
    [1.576,.004,.007,-.065],[1.58,.024,.022,-.052],[1.589,.038,.038,-.042],
    [1.602,.053,.057,-.026],[1.618,.064,.068,-.018],[1.64,.074,.079,-.008],
    [1.656,.082,.089,-.002],[1.675,.084,.095,.004],[1.69,.084,.098,.005],
    [1.712,.086,.1,.005],[1.735,.087,.098,.008],[1.758,.083,.093,.01],
    [1.781,.069,.082,.011],[1.799,.046,.054,.013],[1.808,.004,.01,.014]
  ]
  function front(x,y) {
    const [w,d,z]=section(face,y), u=abs(x)
    const base=z-d*max(0,1-(u/w)**2.43)**.5
    return base - (.009*bell((y-1.668)/.028)+.018*bell((y-1.64)/.01))*bell(x/.011)
      - .004*bell(x/.025)*bell((y-1.613)/.012)
      + .004*bell((u-.038)/.025)*bell((y-1.68)/.012)
  }
  const fp=(x,y,d=.001)=>V(x,y,front(x,y)-d)
  const part=(color,pts,width,offset=.001,taper=.4)=>
    stroke(cloth,head,color,pts.map(([x,y])=>fp(x,y,offset)),t=>width*mix(1,sin(t*PI),taper),6,1,[0,0,1],9)
  grid(cloth,head,72,41,(u,t)=>{
    const a=u*TAU,y=1.576+t*.232
    const [w,d,z]=section(face,y), x=w*sin(a)
    const cheek=bell((abs(x)-.045)/.026)*bell((y-1.65)/.015)
    const eye=bell((abs(x)-.038)/.03)*bell((y-1.693)/.013)
    const col=tint(blend(skin,0xe67d70,cheek*.41),1-.34*eye-.32*smooth(1.704,1.754,y))
    return [V(x,y,cos(a)>0?front(x,y):z-d*cos(a)),col]
  },true)
  for(const s of sides){
    oval(cloth,head,skin,[s*.082,1.659,.002],[.013,.027,.014])
    oval(armor,head,gold,[s*.087,1.635,-.003],[.006,.006,.006])
    plate(armor,head,gold,[s*.087,1.612,-.003],[.004,.039,.004])
    oval(light,head,0xff631d,[s*.087,1.593,-.003],[.003,.005,.003],8)
    part(0x914c45,[[s*.005,1.632],[s*.009,1.633],[s*.012,1.632]],.0013,.0012)
    // Sculpted almond-shaped lids. Iris and lash line follow them into a blink.
    const corner=t=>1.676+.005*t-.004*sin(t*PI)
    grid(cloth,head,44,23,(u,t)=>{
      const x=.015+u*.046
      const y=corner(u)+(.018*t-.002)*sin(u*PI)**.72
      const iris=Math.hypot(x-.037,y-1.681)
      const shine=Math.hypot(x-.04,y-1.685)
      const col=shine<.00169?0xffffff:iris<.005?0x17121c:iris<.009?
        blend(0x562019,0xeaaa42,smooth(1.685,1.673,y)):iris<.0105?0x3b2118:tint(0xf9efe8,1-.25*t*t)
      return [fp(s*x,y,.0016+.003*bell((x-.037)/.014)),col,null,corner(u)]
    })
    grid(cloth,head,24,1,(u,t)=>{
      const x=.015+u*.053, k=min(1,u*1.152)
      const y=corner(k)+.016*sin(k*PI)**.72+max(0,u-.868)*.041
      const height=.005*sin(u*PI)**.58
      return [fp(s*x,y+height*(t-.27),.0048),black,null,corner(k)+height*(t-.27)]
    })
    part(0x744037,[[s*.018,1.675],[s*.032,1.671],[s*.047,1.672],[s*.06,1.68]],.0009,.002)
    part(0x37222a,[[s*.015,1.695],[s*.032,1.701],[s*.051,1.706],[s*.068,1.701]],.0034,.0019,.64)
  }
  part(lip,[[-.024,1.613],[-.008,1.615],[0,1.614],[.008,1.615],[.024,1.613]],.0025,.0018,.9)
  part(0xe58076,[[-.022,1.613],[0,1.609],[.022,1.613]],.003,.0016,.96)
  part(0x692b30,[[-.022,1.613],[0,1.612],[.022,1.613]],.00088,.0038)
  part(0x9d5348,[[.062,1.718],[.052,1.701],[.051,1.693]],.00155,.004,.65)
  part(0xa35546,[[.046,1.672],[.043,1.658],[.034,1.649],[.026,1.631]],.0016,.002,.7)
  part(0xffdcc3,[[.045,1.67],[.041,1.658],[.032,1.649],[.025,1.635]],.0009,.0021)
  part(0xad6656,[[.052,1.663],[.054,1.656],[.062,1.647]],.0011,.001)
  // Layered short bob. Each lock has a dark root, soft sheen and tapered end.
  const hair=0x191a23
  grid(cloth,head,40,14,(u,t)=>{
    const a=u*TAU
    const b=mix(-1.15+1.39*smooth(-.12,1,cos(a)),PI*.5,t)
    return [V(.1*cos(b)*sin(a),1.694+.137*sin(b),.012-.113*cos(b)*cos(a)),hair]
  },true)
  function lock(pts,size,depth,ref,col=hair) {
    stroke(cloth,head,(u,t)=>tint(col,.52+.44*sin(PI*t)+.29*sin(5*TAU*u)+.59*bell((t-.35)/.083)),
      pts,t=>size*(.013+.99*sin((.19+t*.81)*PI)**.63),9,depth,ref,11)
  }
  for(let i=0;i<26;i++){
    const a=1.018+i*.171
    const h=.016*sin(i*1.863)
    const pos=(r,y,d)=>[r*sin(a+d),y,.013-r*1.055*cos(a+d)]
    lock([[-.018,1.821,.012],pos(.079,1.788+h*.35,-.261),pos(.103,1.718+h,-.11),
      pos(.1,1.654+h,.019),pos(.086+.02*sin(i*3),1.58+h+.023*abs(sin(a)),.19)],
      .027,.42,[sin(a),0,-cos(a)],i%3===0?0x292933:hair)
    if(i%2===0) lock([[-.015,1.824,.007],pos(.075,1.799,-.29),pos(.109,1.741,.018),
      pos(.114,1.677+h,.13),pos(.121+.013*cos(i),1.632+h*1.23,.29)],.022,.38,[sin(a),0,-cos(a)],0x24252f)
    if(i%3===1) lock([pos(.086,1.785,-.3),pos(.117,1.736,.087),pos(.121,1.684,.22),
      pos(.128,1.652+h,.33)],.004,.71,[sin(a),0,-cos(a)],0x2c2c38)
  }
  for(let i=0;i<7;i++) {
    const x=-.115+i*.018
    lock([[.031,1.813,.004],[.02,1.818,-.041],[x*.4,1.783,-.086],
      [x*.78,1.732,-.11+x*x*3.8],[x,1.685+.015*sin(i*1.7),-.11+x*x*3.76]],
      .021,.4,[0,0,-1],i%3===0?0x26232b:hair)
  }
  for(let i=0;i<4;i++) {
    lock([[.012,1.818,-.023],[.058,1.79,-.066],[.068+i*.009,1.718,-.083+i*.01],
      [.083+i*.006,1.609+i*.018,-.048+i*.011]],.024,.44,[.5,0,-1])
  }
  for(let i=0;i<3;i++){
    lock([[.041,1.794,-.065],[.026,1.754,-.101],[.018-i*.01,1.723,-.106],
      [.004-i*.009,1.695+i*.008,-.107]],.012,.44,[0,0,-1])
  }
  for(const y of [1.722,1.737]){
    plate(armor,head,gold,[.097,y,-.062],[.006,.005,.059],[.54,-.43,0])
  }
}

function greatsword(m,{sword}) {
  const { grid, plate, oval, stroke, shell, armor, light } = m
  const bar=(a,b,r,c)=>shell(armor,sword,c,[[a,r,r],[b,r,r]],12)
  bar(-.308,.194,.021,ink)
  for(let i=0;i<13;i++) bar(-.284+i*.035,-.278+i*.035,.023,i%4===0?gold:steel)
  bar(-.323,-.28,.034,gold)
  oval(armor,sword,ink,[0,-.325,0],[.034,.055,.034])
  bar(.133,.187,.041,gold)
  // Split ceremonial guard and inlaid enamel.
  for(const s of sides){
    plate(armor,sword,steel,[s*.109,.192,0],[.178,.054,.074],[0,0,s*.26],.013)
    plate(armor,sword,gold,[s*.119,.206,0],[.169,.024,.078],[0,0,s*.26],.005)
    plate(armor,sword,ink,[s*.187,.246,0],[.036,.117,.068],[0,0,-s*.42],.009)
    plate(armor,sword,silver,[s*.209,.298,0],[.036,.026,.068],[0,0,-s*.42],.005)
  }
  const width=[[.205,.092],[.312,.123],[.394,.124],[.45,.106],[1.495,.092],[1.581,.088],[1.828,.001]]
  const edge=(k,y)=>V(k*section(width,y)[0] + .064*smooth(1.58,1.828,y), y, 0)
  // Faceted planes cut a sharp silhouette against the skyline.
  for(const s of sides) {
    for(const [a,b,za,zb,c] of [
      [-1,-.81,0,.017,0xe9e6dc],[-.81,-.51,.017,.025,steel],[-.51,-.34,.025,.02,ink],
      [-.34,.27,.02,.02,black],[.27,.36,.02,.029,steel],[.36,.78,.029,.021,ink],[.78,1,.021,0,silver]
    ]) {
      grid(armor,sword,1,width.length-1,(u,t,i,j)=>{
        const y=width[j][0], p=edge(mix(a,b,u),y)
        p.z=s*mix(za,zb,u)*(1-smooth(1.58,1.828,y))
        return [p,c]
      })
    }
    plate(armor,sword,ink,[0,.29,s*.026],[.153,.175,.036],[0,0,0],.014)
    plate(armor,sword,gold,[0,.28,s*.047],[.083,.083,.012],[0,0,.785],.006)
    plate(armor,sword,black,[0,.28,s*.055],[.065,.065,.012],[0,0,.785],.004)
    plate(light,sword,0xff6022,[0,.28,s*.062],[.042,.042,.006],[0,0,.785])
    for(const d of sides){
      stroke(armor,sword,gold,[[d*.057,.345,s*.042],[d*.04,.415,s*.029],[d*.029,.661,s*.025],
        [d*.023,1.516,s*.023],[.035+d*.008,1.708,s*.013]],.0036,5)
    }
    plate(light,sword,0xff653b,[0,.906,s*.021],[.009,1.026,.003])
    for(let i=0;i<7;i++){
      plate(armor,sword,gold,[-.065,.53+i*.046,s*.026],[.021,.01,.005],[0,0,.31])
    }
    for(const j of [1.465,1.503,1.541]) plate(light,sword,0xffb075,[0,j,s*.022],[.016,.016,.003],[0,0,.785])
  }
}

function solveChain(a,b,target,pole,lenA,lenB,end,rotation) {
  const d=min(lenA+lenB-.00001,max(abs(lenA-lenB)+.001,target.length()))
  const mid=(d*d+lenA*lenA-lenB*lenB)/(2*d)
  const dir=target.normalize()
  pole.addScaledVector(dir,-pole.dot(dir)).normalize().multiplyScalar(sqrt(max(0,lenA*lenA-mid*mid)))
  const p=pole.addScaledVector(dir,mid)
  const lower=dir.multiplyScalar(d).sub(p)
  a.quaternion.setFromUnitVectors(down,p.normalize())
  const q=Q().setFromUnitVectors(down,lower.normalize())
  b.quaternion.copy(a.quaternion).invert().multiply(q)
  end.quaternion.copy(q).invert().multiply(rotation)
}

function animate(r,appear){
  const { hip,spine,chest,head,sword,limbs,tails }=r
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
  return (dt,state={})=>{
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
    hip.position.set(.031*gait*sin(phase)+.014*breath+.004*tremor, .995-drop+.003*breath,0)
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
      const ankle=V(s*(.131+.161*roll+.074*slash),.128+lift*(.175+.13*run),
        -.057*s+(grounded?0:s*.247)+.243*slash*s+dead*.347).addScaledVector(move,travel)
      const target=ankle.sub(hip.position).applyQuaternion(inv).sub(leg.position)
      const rot=Q().setFromEuler(new T.Euler(-lift*.74,-s*.071,0))
      solveChain(leg,shin,target,V(s*.162,0,-1),.424,.426,foot,inv.clone().multiply(rot))
    }
    const [gx,gy,gz,bx,by,bz]=section(attacks[combo%3]||attacks[0],attack)
    const grip=V(gx,gy,gz)
    if(state.resting)grip.set(.268,.9,-.09)
    grip.x+=.045*gait*sin(phase)+.063*roll
    grip.y+=.022*gait*cos(phase*2)+.009*breath+.031*flinch
    grip.z+=.035*gait*cos(phase)
    const normal=V(bx,by,bz)
    normal.x+=.023*breath+.017*tremor+.18*roll
    normal.y-=.34*gait+.36*roll
    normal.z+=.137*gait+.056*cos(phase)*gait+.044*breath
    normal.lerp(V(.949,.31,-.094),dead)
    const rot=Q().setFromUnitVectors(up,normal.normalize())
    rot.multiply(Q().setFromAxisAngle(up,-.28+.13*gait*sin(phase)+slash*.61))
    const offset=V(.032,.001,.053).applyQuaternion(rot)
    const wrist=grip.clone().add(offset).sub(V(.201,1.442,0))
    if(wrist.length()>.569) grip.copy(wrist.setLength(.569)).add(V(.201,1.442,0)).sub(offset)
    sword.position.copy(grip).y-=1.33
    sword.quaternion.copy(rot)
    for(const {s,arm,elbow,hand} of limbs){
      const target=s===1?grip.clone().add(offset):
        V(-.268-.28*slash-.062*roll, .897+.162*gait+.245*slash+.272*roll+.067*fearScale,
          -.09-.371*gait*cos(phase)+.205*slash-.207*roll)
      if(s<0) target.lerp(V(-.315,1.23,-.49),dead)
      target.sub(V(.201*s,1.442,0))
      solveChain(arm,elbow,target,V(s*.63,-.72,1),.3,.27,hand,s===1?rot:
        Q().setFromEuler(new T.Euler(.17+.7*gait*cos(phase)+.34*roll,.12,-.16)))
    }
    for(let i=0;i<tails.length;i++){
      const wind=sin(5.21*t-i*.85)
      tails[i].rotation.set((i===0?-.9*pace:-.05)+.103*wind,.047*cos(t*4-i*.95)+.055*slash,
        (i===0?-.21:0)+.082*sin(3*t-i*.73))
    }
    const close=sat(1-abs((t%4.17)-3.8)/.109)
    appear(wet,soil,gear,max(close,smooth(.28,.95,hurt),dead))
  }
}

export function createJanis() {
  const root=new T.Group()
  root.name='Janis'
  const r=rig(), m=batcher()
  lowerSuit(m,r)
  tunic(m,r)
  sleeves(m,r)
  portrait(m,r)
  greatsword(m,r)
  const swordBase=new T.Object3D(), swordTip=new T.Object3D()
  swordBase.position.y=.21
  swordTip.position.set(.064,1.825,0)
  r.sword.add(swordTip,swordBase)
  root.add(r.hip)
  root.updateMatrixWorld(true)
  const skeleton=new T.Skeleton(r.bones)
  const update=animate(r,m.build(root,skeleton))
  update(0)
  return {root,update,swordBase,swordTip}
}
