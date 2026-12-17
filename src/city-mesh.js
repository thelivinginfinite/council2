import * as THREE from 'three'

// Bake the static scenery into a handful of indexed meshes. The component's
// local +Z axis points out of the shop window or vehicle front.
const pos = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3()
const c = new THREE.Color()
const boxFaces = [
  [4,5,7,6], [1,0,2,3], [5,1,3,7], [0,4,6,2], [6,7,3,2], [0,1,5,4]
]
const vertex = (origin, x, y, z, co, si) =>
  [origin[0] + co*x + si*z, origin[1] + y, origin[2] - si*x + co*z]

export class Batch {
  constructor(material, shadows = true) {
    this.mat = material
    this.mat.vertexColors = true
    this.shadows = shadows
    this.p = []
    this.uv = []
    this.c = []
    this.i = []
  }

  // Bottom left, bottom right, top right, top left (facing viewer).
  quad(a,b,d,e,tint, u = 1, v = 1, ao = 1, u0 = 0, v0 = 0) {
    const n = this.p.length / 3
    this.p.push(...a,...b,...d,...e)
    this.i.push(n,n+1,n+2,n,n+2,n+3)
    this.uv.push(u0,v0,u,v0,u,v,u0,v)
    const { r, g, b:blue } = c.set(tint)
    this.c.push(r*ao,g*ao,blue*ao,r*ao,g*ao,blue*ao,r,g,blue,r,g,blue)
  }

  box(x,y,z,w,h,d,tint,yaw = 0,ao = .83,tilt = 0) {
    const verts = [], co = Math.cos(yaw), si = Math.sin(yaw)
    const cs = Math.cos(tilt), sn = Math.sin(tilt)
    for (let k = 0; k < 8; k++) {
      const dx = (k & 1 ? .5 : -.5) * w, dy = (k & 2 ? .5 : -.5) * h
      const dz = (k & 4 ? .5 : -.5) * d
      verts.push(vertex([x,y,z], dx, dy*cs - dz*sn, dy*sn + dz*cs, co, si))
    }
    for (let k = 0; k < 6; k++) {
      const [a,b,d,e] = boxFaces[k]
      this.quad(verts[a],verts[b],verts[d],verts[e],tint,1,1,k>3 ? 1 : ao)
    }
  }

  pipe(a,b,r,tint,rt=r,sides=5) {
    const dir = pos.fromArray(b).sub(v1.fromArray(a)).normalize()
    if (Math.abs(dir.y) < .9) v1.set(0,1,0)
    else v1.set(1,0,0)
    v1.cross(dir).normalize()
    v2.crossVectors(dir,v1)
    let first, end
    for (let k=0; k<=sides; k++) {
      const angle = k*2*Math.PI/sides, co = Math.cos(angle), si = Math.sin(angle)
      const dx = v1.x*co + v2.x*si, dy = v1.y*co + v2.y*si, dz = v1.z*co + v2.z*si
      const f = [a[0]+dx*r, a[1]+dy*r, a[2]+dz*r]
      const e = [b[0]+dx*rt, b[1]+dy*rt, b[2]+dz*rt]
      if (k) this.quad(first,f,e,end,tint)
      first = f
      end = e
    }
  }

  card(x,y,z,w,h,yaw,tint,ao=.6,tilt=0) {
    const co = Math.cos(yaw), si = Math.sin(yaw)
    const dy = Math.cos(tilt)*h*.5, dz = Math.sin(tilt)*h*.5
    const corner = (u,v) => vertex([x,y,z],w*.5*u,dy*v,dz*v,co,si)
    this.quad(corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1),tint,1,1,ao)
  }

  decal(x,y,z,w,d,tint,yaw=0) {
    this.card(x,y,z,w,d,yaw,tint,1,-Math.PI*.5)
  }

  bake(scene, name) {
    if (!this.i.length) return
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3))
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2))
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3))
    geo.setIndex(this.i)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo,this.mat)
    mesh.matrixAutoUpdate = false
    mesh.name = name
    mesh.castShadow = this.shadows
    mesh.receiveShadow = true
    scene.add(mesh)
    this.p = this.c = this.i = this.uv = null
    return mesh
  }
}

export function frame(x,y,z,yaw,batch) {
  const co = Math.cos(yaw), si = Math.sin(yaw)
  const at = (dx,dy,dz) => vertex([x,y,z],dx,dy,dz,co,si)
  const box = (dx,dy,dz,w,h,d,tint,rot=0,ao=.85,tilt=0) =>
    batch.box(...at(dx,dy,dz),w,h,d,tint,yaw+rot,ao,tilt)
  return { at,box,yaw }
}
