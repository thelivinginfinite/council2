import * as THREE from 'three'
import {Batch} from './city-mesh.js'
import {foliage} from './city-textures.js'

const pi = Math.PI
const leaves = [0x8aab53,0x8aa449,0xa1b759,0x65945d,0xa9bb50,0x6f8b44]
const turf = [0xb9b66e,0x95be63,0xc4cf89,0x9ba958,0xb4c672,0x89a84b]

export function vegetation(scene,rng,timber,ao,solid) {
  const canopy = new Batch(foliage(rng,'leaf'))
  const grass = new Batch(foliage(rng,'grass'),false)
  const vines = new Batch(foliage(rng,'ivy'),false)
  const choose = arr=>arr[Math.floor(rng()*arr.length)]
  const span = length=>(rng()-.5)*length
  const phase={value:0}

  function tuft(x,z,size=1,base=0) {
    const h=(.16+rng()*.46)*size, w=h*(1.37+rng()*.77)
    const yaw=rng()*pi
    for(let i=0;i<2;i++) grass.card(x,base+h*.43,z,w,h,yaw+i*pi*.5,choose(turf),.22,span(.34))
  }

  function bush(x,z,r=1,base=0) {
    if(!base) ao.decal(x,.084,z,3*r,2.33*r,0xffffff)
    const density=4+Math.floor(r*3)
    for(let k=0;k<density;k++) {
      const d=span(.9*r), y=(.28+rng()*.31)*r
      canopy.card(x+d,base+y,z+span(.85*r),r*1.43,r*1.33,rng()*pi,
        choose(leaves),.24,span(1.2))
    }
  }

  function tree(x,z,height=7,base=0) {
    const scale=height/7
    const trunk=choose([0x605144,0x463a33,0x544d41,0x3a342f])
    const crown=[x+span(scale),base+.46*height,z+span(scale)]
    timber.pipe([x,base-.1,z],crown,.32*scale,trunk,.19*scale,7)
    if(!base) {
      solid(x,z,.48*scale,.48*scale,height)
      ao.decal(x,.094,z,5*scale,4*scale,0xffffff)
      for(let k=0;k<6;k++) {
        const a=rng()*pi*2
        timber.pipe([x,.7,z],[x+Math.cos(a)*scale,.015,z+Math.sin(a)*scale],
          .21*scale,trunk,.043*scale,4)
        tuft(x+span(1.9),z+span(1.9),1.5)
      }
      bush(x+.4,z-.1,.85*scale)
    }
    let tint=choose(leaves), highlight=choose([0xcce679,0xb5cb69,0xd8c468,0xbfd080])
    if(!base && (Math.abs(z+14.55)<.01 || Math.abs(z-27.6)<.01 || z===-49.36)) {
      tint=0xb25824
      highlight=0xe89147
    }
    const limbs=height>5?8:5
    for(let i=0;i<limbs;i++) {
      const a=i*2.39+rng()*.57
      const rise=(i+rng()*.45)/limbs
      const reach=(.41-rise*.23)*height
      const elbow=[crown[0]+Math.cos(a)*reach*.57, crown[1]+height*(.04+rise*.21),
        crown[2]+Math.sin(a)*reach*.46]
      timber.pipe(crown,elbow,scale*.145,trunk,.09*scale)
      for(let k=0;k<2;k++) {
        const angle=a+span(.89)
        const ex=crown[0]+Math.cos(angle)*reach
        const ey=crown[1]+height*(.12+rise*.4)+span(height*.075)
        const ez=crown[2]+Math.sin(angle)*reach
        timber.pipe(elbow,[ex,ey,ez],scale*.115,trunk,.035*scale,4)
        for(let j=0;j<5;j++) {
          const w=(.32+rng()*.17)*height
          const h=w*(.67+rng()*.29)
          const dy=span(.51*h)
          canopy.card(ex+span(.41*w),ey+dy,ez+span(.45*w),w,h,rng()*pi,
            dy>0 ? highlight:tint,.42,span(2.6))
        }
      }
    }
  }

  function ivy(f,x,y,z,w,h) {
    const count=2+Math.floor(w*.9)
    for(let i=0;i<count;i++) {
      const u=x+span(w*.92)
      const height=(.22+rng()*.78)*h
      const p=f.at(u,y-height*.48,z+.1+rng()*.22)
      vines.card(...p,1.1+rng()*2.1,height,f.yaw+span(.35),choose(leaves),.58,span(.09))
      if(i%2===0) bush(p[0],p[2],.86,y-.2)
    }
  }

  // Card-level wind on both the branch tips and the blades below the trees.
  function finish() {
    for (const [name,b] of [['Tree canopies',canopy],['Hanging ivy',vines],['Grass',grass]]) {
      b.mat.onBeforeCompile=shader=>{
        shader.uniforms.cityTime=phase
        shader.vertexShader='uniform float cityTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          transformed.x += (.029+.034*uv.y)*sin(cityTime*1.8+position.z*.63+position.x*.4);
          transformed.z += .022*uv.y*cos(cityTime*2.1+position.z*2.+position.x*.7);
        `)
      }
      b.mat.shadowSide=THREE.DoubleSide
      b.bake(scene,name)
    }
  }

  return {tree,tuft,bush,ivy,finish,update:(dt,time)=>{ phase.value=time }}
}
