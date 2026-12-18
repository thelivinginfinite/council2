import * as T from 'three'

const { smoothstep } = T.MathUtils
const { abs, exp, sin } = Math

// Relative targets are applied before skinning, including in the shadow pass.
// Subtract the same mesh's computed rest normals to preserve the authored
// smoothing across texture seams.
export function prepareDrape(mesh, sample = false) {
  const geo = mesh.geometry
  const pos = geo.attributes.position
  const surface = new T.BufferGeometry()
  surface.setIndex(geo.index)
  surface.setAttribute('position', pos)
  surface.computeVertexNormals()
  const rest = surface.attributes.normal.array.slice()
  geo.morphTargetsRelative = true
  geo.morphAttributes.position = []
  geo.morphAttributes.normal = []
  const delta = new T.Vector3()
  const rigid = mesh.name === 'Holstered'
  for (const shape of sample ? [hanging] : [padding, sag]) {
    const offset = new T.Float32BufferAttribute(new Float32Array(pos.count*3),3)
    const displaced = pos.clone()
    for (let i=0; i<pos.count; ++i) {
      const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
      // The pistol follows one point on its mount as a rigid piece.
      const mount = geo.attributes._fabric?.getX(i) === 0 &&
        z>.12 && y>.97 && y<1.145 && abs(x)<.125
      if (rigid || mount) shape(delta,.045,1.004,.14)
      else shape(delta,x,y,z)
      offset.setXYZ(i,delta.x,delta.y,delta.z)
      displaced.setXYZ(i,x+delta.x,y+delta.y,z+delta.z)
    }
    surface.setAttribute('position', displaced)
    surface.computeVertexNormals()
    const normals = surface.attributes.normal.clone()
    for (let i=0; i<rest.length; ++i) normals.array[i]-=rest[i]
    geo.morphAttributes.position.push(offset)
    geo.morphAttributes.normal.push(normals)
  }
  mesh.updateMorphTargets()
}

// Move the stitched straps with the panels. Anchor the waist and thigh bands.
function padding(out,x,y,z) {
  const panel = smoothstep(y,.826,.92)*(1-smoothstep(y,.968,1.065))
  const side = 1-smoothstep(abs(x),.165,.215)
  const core = 1-smoothstep(abs(x),.05,.18)
  const back = smoothstep(z,-.07,.11)
  const width = x*.095*side
  out.set(width, -.025*core*(1-smoothstep(y,.9,1)),
    (.073*back-.024)*(.55+.45*core)*side).multiplyScalar(panel)
}

function sag(out,x,y,z) {
  const center = exp(-((x/.102)**2))
  const load = center*smoothstep(y,.75,.893)*(1-smoothstep(y,.909,1.025))
  const back = smoothstep(z,-.045,.094)
  out.set(-.10*x, -.059*(.68+.32*back), .036*back-.004).multiplyScalar(load)
}

function hanging(out,x,y) {
  const length = smoothstep(.25-y,.038,.52)
  const center = exp(-((x/.135)**2))
  out.set(-.052*x, -.016-.032*center,
    .012*center+.004*sin(56*x+4*y)).multiplyScalar(length)
}

export function drapeWeights(weights, sample, gear, soil, wet, drying) {
  const moisture = wet/100*(1-drying)
  const load = (soil/100)**.8
  if (sample) {
    weights[0] = .77*load+.23*moisture
  } else {
    const bulk = [0,.46,1][gear]
    weights[0] = bulk*(1+.11*moisture)
    weights[1] = load*(1-.18*bulk)+.12*moisture
  }
}
