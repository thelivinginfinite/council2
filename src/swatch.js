import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const { abs, exp, sin, cos, min, max } = Math
const bell = (x, width) => exp(-(x*x)/(width*width))
const fold = (x, width) => bell(x,width) - .62*bell(x-1.44*width,1.13*width)
const clamp = x => min(1,max(0,x))

// Coordinates on the flat pattern in metres, measured down from the top edge.
// Folds fan out from two pinches and soften towards the free end.
function drape(x,d) {
  const t = d/.5, a = abs(x)
  const sag = max(0,1-(x/.148)**2)
  const loose = max(0,(a-.148)/.052)
  const grip = clamp((.032-abs(a-.148))/.013)*clamp((.038-d)/.021)
  const left = x+.148-.091*d/(d+.18)-.006*sin(16*d)
  const right = .148-x-.059*d/(d+.12)+.009*sin(13*d)
  const bow = d-(.022+.061*sag+.052*x)
  const width = .009+.042*t
  const z = .015*fold(left,width) + .011*fold(right,width*.84)
    + .008*fold(bow,.012+.012*sag)*sag
    - .005*fold(bow-.054*sag,.018)*sag
    + .008*fold(x+.025-.017*sin(11*d),.047)
    + .006*fold(a-.161-.015*cos(11*d+9*x),.014+.01*t)
    + .003*fold(x+.113-.45*d,.011)*bell(d-.105,.097)
    + .003*fold(x-.204+.58*d,.012)*bell(d-.161,.135)
    + .005*fold(x+.156-.42*(d-.25),.016)*bell(d-.356,.091)
    + .003*fold(x+.149-.26*(d-.25),.011)*bell(d-.31,.05)
    + .008*fold(x-.044-.015*sin(13*d),.027)*t
    + .003*fold(d-.481+.27*x+.004*cos(49*x),.014)*bell(x-.163,.045)
    + .009*fold(x+.178-.4*(d-.43),.024)*bell(d-.5,.077)
    + .002*sin(44*x+18*d)*sin(23*d-6*x)
  const edge = min(.2-a,d,.5-d)
  const channel = bell(edge-.010,.00084) + .64*bell(edge-.003,.00072)
  const hem = clamp((.012-edge)/.002)
  return [
    x*(.98+.016*t)+.003*sin(9*d+8*x)*t,
    .25-d-(.012*sag+.014*loose*loose)*(1-.57*t) + .003*t*sin(49*x+3*t),
    z*(1-grip)+.0011*hem-.00063*channel-.0014*bell(edge,.00085),
    (1-.25*channel-.12*hem-.16*bell(edge-.012,.001))*(1-.41*grip)
  ]
}

// Leave most of the grid coarse, concentrating loops at the rolled hem.
function samples(length) {
  const edge = [0,.0004,.001,.002,.003,.004,.006,.008,.009,.010,.011,.012,.013,.015]
  const values = edge.slice()
  for(let d=.018;d<length-.017;d+=.003) values.push(d)
  return values.concat(edge.reverse().map(d=>length-d))
}

function textile() {
  const positions=[],colors=[],uv=[],indices=[]
  const cols=samples(.4), rows=samples(.5)
  function vertex(x,d,h=0,tint=1){
    const [px,py,pz,ao]=drape(x,d)
    positions.push(px,py,pz+h)
    const c=ao*tint
    colors.push(c,c,c)
    uv.push(.5+x/.4,1-d/.5)
  }
  function quad(i,w){
    indices.push(i-w-1,i-1,i, i-w-1,i,i-w)
  }
  for(const d of rows) for(const u of cols){
    vertex(u-.2,d)
    if(u && d) quad(positions.length/3-1,cols.length)
  }

  // Each lockstitch rises out of its channel and tucks back into the cloth.
  // It shares the surface UVs and material so it too can absorb moisture.
  function stitch(x,y,dx,dy){
    const n=Math.round(Math.hypot(dx,dy)/.0038)
    const w=.00034
    for(let i=0;i<n;i++){
      for(const [t,h,shade] of [[.04,-.00015,.62],[.22,.00032,1.42],[.78,.00032,1.42],[.96,-.00015,.62]]){
        for(const s of [1,0,-1]){
          vertex(x+dx*(i+t)/n-Math.sign(dy)*w*s, y+dy*(i+t)/n+Math.sign(dx)*w*s,
            h+.00019*(1-abs(s)),shade)
          if(t>.04 && s<1) quad(positions.length/3-1,3)
        }
      }
    }
  }
  for(const h of [.003,.010]){
    for(const d of [h,.5-h]) stitch(h-.2,d,.4-h*2,0)
    for(const x of [h-.2,.2-h]) stitch(x,h,0,.5-h*2)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return new T.Mesh(geo,new T.MeshStandardMaterial({
    color:0xc5cdd1,vertexColors:true,side:T.DoubleSide,roughness:.79
  }))
}

function clip(){
  const jaw=new T.Group()
  const alloy=new T.MeshStandardMaterial({color:0xd2b98a,metalness:.72,roughness:.34})
  const dark=new T.MeshStandardMaterial({color:0x32383c,metalness:.62,roughness:.4})
  function part(geo,m,y,z){
    const piece=new T.Mesh(geo,m)
    piece.position.set(0,y,z)
    jaw.add(piece)
    return piece
  }
  const plate=new RoundedBoxGeometry(.038,.026,.0035,2,.0016)
  const pad=new RoundedBoxGeometry(.034,.005,.003,1,.001)
  const ridge=new RoundedBoxGeometry(.022,.0014,.002,1,.00065)
  for(const s of [-1,1]){
    part(plate,alloy,-.004,s*.005).rotation.x=s*.1
    part(pad,dark,-.016,s*.0024)
    for(const h of [-.008,-.0115]) part(ridge,alloy,h,s*(.0068+h*.1))
  }
  part(new T.CylinderGeometry(.006,.006,.04,20),dark,.009,0).rotation.z=Math.PI/2
  part(new T.CylinderGeometry(.003,.003,.041,16),alloy,.009,0).rotation.z=Math.PI/2
  part(new RoundedBoxGeometry(.013,.004,.0155,2,.0015),dark,.001,0)
  return jaw
}

export function createSwatch(){
  const root=new T.Group(), cloth=textile(), holder=clip()
  root.add(cloth)
  for(const s of [-1,1]){
    const jaw=holder.clone()
    jaw.position.set(.145*s,.25,0)
    root.add(jaw)
  }
  return {root,cloth}
}
