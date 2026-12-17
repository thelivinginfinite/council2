import * as THREE from 'three'

function canvas(w,h=w) {
  const cv = document.createElement('canvas')
  cv.width=w
  cv.height=h
  return cv.getContext('2d')
}

function tex(ctx,aniso=4) {
  const image = new THREE.CanvasTexture(ctx.canvas)
  image.colorSpace=THREE.SRGBColorSpace
  image.anisotropy=aniso
  image.wrapS=image.wrapT=THREE.RepeatWrapping
  return image
}

// Tileable value noise. Sample one period, with independent seeds per octave.
function octave(field,n,cells,amount,rng) {
  const grid = new Float32Array(cells*cells)
  for(let i=0;i<grid.length;i++) grid[i]=(rng()-.5)*amount
  for(let y=0;y<n;y++) {
    const ly=y*cells/n, iy=ly|0, row=iy*cells, next=(iy+1)%cells*cells
    const dy=ly-iy, v=dy*dy*(3-2*dy)
    for(let x=0;x<n;x++) {
      const lx=x*cells/n, ix=lx|0, nx=(ix+1)%cells
      const dx=lx-ix, u=dx*dx*(3-2*dx)
      field[y*n+x]+=(grid[row+ix]*(1-u)+grid[row+nx]*u)*(1-v)
        +(grid[next+ix]*(1-u)+grid[next+nx]*u)*v
    }
  }
}

export function pavement(rng) {
  const n=1024, ctx=canvas(n)
  const img=ctx.createImageData(n,n)
  const field=new Float32Array(n*n)
  ;[36,24,18,14,11,14,22,25].forEach((gain,k)=>octave(field,n,4<<k,gain,rng))
  for(let i=0;i<field.length;i++) {
    const val=117+field[i]+(rng()-.5)*57+(rng()>.97?rng()*75:0)
    img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=val
    img.data[i*4+3]=255
  }
  ctx.putImageData(img,0,0)
  function crack(x,y,t,len,depth) {
    ctx.beginPath()
    ctx.moveTo(x,y)
    for(let k=0;k<len;k++) {
      const a=t+(rng()-.5)*1.85, size=rng()*12
      x+=Math.cos(a)*size
      y+=Math.sin(a)*size
      ctx.lineTo(x,y)
      if (depth && rng()<.10) {
        ctx.stroke()
        crack(x,y,t+(rng()-.5)*3,10+rng()*20,depth-1)
        ctx.beginPath()
        ctx.moveTo(x,y)
      }
    }
    ctx.lineWidth=.5+depth*.65
    ctx.strokeStyle='rgba(21,22,19,.71)'
    ctx.stroke()
  }
  for(let k=0;k<17;k++) crack(rng()*n,rng()*n,rng()*6.28,6+rng()*47,1)
  const asphalt=tex(ctx,8)
  // Coarse puddle mask. Repeats at a different rate to the gritty aggregate.
  const wet=canvas(512), pool=wet.createImageData(512,512)
  const noise=new Float32Array(512*512)
  ;[143,109,64,28,15,12,9].forEach((gain,k)=>octave(noise,512,4<<k,gain,rng))
  for(let i=0;i<noise.length;i++) {
    pool.data[i*4]=pool.data[i*4+1]=pool.data[i*4+2]=128+noise[i]
    pool.data[i*4+3]=255
  }
  wet.putImageData(pool,0,0)
  const water=tex(wet,4)
  water.colorSpace=THREE.NoColorSpace
  const mat=new THREE.MeshStandardMaterial({map:asphalt, color:0xbbbfc3,roughness:.8})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.water={value:water}
    shader.fragmentShader='uniform sampler2D water;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        float field = texture2D(water, vMapUv*vec2(.49,.72)).r;
        float micro = texture2D(water, vMapUv*1.87).r;
        float ripple = texture2D(water,vMapUv*vec2(2.,19.)).r;
        float s = field + micro*.31 - diffuseColor.r*.12;
        float puddle = smoothstep(.79,.83,s);
        diffuseColor.rgb *= (1.17-.62*smoothstep(.57,.80,s)) * (1.42-.74*micro);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.025,.032,.035),puddle*.85);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor = mix(.87,.12,puddle);
      `)
      .replace('#include <opaque_fragment>',`
        vec3 reflected = reflect(-normalize(vViewPosition), normal);
        vec3 ray = inverseTransformDirection(reflected,viewMatrix);
        float smear = ray.x/(abs(ray.z)+.32) + .025*ripple + .02*micro;
        float horizon = texture2D(water,vec2(smear*.9,.1)).r;
        float glitter = smoothstep(.44,.71,ray.y+.39*(1.-abs(smear))+.22*horizon-.09*ripple);
        vec3 sky = mix(vec3(.039,.066,.09),vec3(.64,.79,.82),glitter);
        // Project the receding window grid onto the rippled surface. The
        // horizon follows the camera without needing a second scene pass.
        vec2 q = vMapUv*vec2(10.,-10.)+vec2(-125.,78.);
        float hit = (15.-sign(ray.x)*clamp(q.x,-12.,12.))/max(abs(ray.x),.01);
        vec2 wall = vec2(q.y,0.)+hit*(ray.zy+vec2(.013,.058)*(ripple-.5));
        float silhouette = 22. + floor(horizon*4.)*3.5;
        float cover = (1.-smoothstep(silhouette-2.,silhouette,wall.y))
                      * (1.-smoothstep(22.,55.,hit));
        vec2 panes = abs(fract(wall*vec2(.405,.302))-.5);
        float pane = smoothstep(.31,.5,max(panes.x,panes.y));
        sky = mix(sky,vec3(.071,.098,.12)+vec3(.13,.12,.10)*pane,cover*.82);
        float spec = .2 + .62*pow(1.-max(0.,ray.y),3.);
        outgoingLight = mix(outgoingLight,sky,spec*puddle*.82);
        #include <opaque_fragment>
      `)
  }
  return mat
}

export function weather(rng) {
  const ctx=canvas(512)
  ctx.fillStyle='#f8fafb'
  ctx.fillRect(0,0,512,512)
  const field=new Float32Array(512*512)
  ;[38,23,20,15,13,12].forEach((amp,i)=>octave(field,512,4<<i,amp,rng))
  const image=ctx.getImageData(0,0,512,512)
  for(let i=0;i<field.length;i++) {
    const v=221+field[i]+(rng()-.5)*43
    image.data[4*i]=image.data[4*i+1]=image.data[4*i+2]=v
  }
  ctx.putImageData(image,0,0)
  for(let k=0;k<450;k++){
    ctx.fillStyle='rgba(40,33,30,'+(rng()*.18)+')'
    ctx.fillRect(rng()*512,rng()*512,rng()*7,14+rng()*152)
  }
  return tex(ctx)
}

export function masonry(grime) {
  return new THREE.MeshLambertMaterial({
    map:grime,
    onBeforeCompile(shader) {
      shader.vertexShader='varying vec2 vWall;\n'+shader.vertexShader
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vec3 n = abs(normal);
          vWall = (n.y>.85 ? position.xz :
                  (n.z>n.x ? position.xy : position.zy))*.205;
        `)
      shader.fragmentShader='varying vec2 vWall;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`
          diffuseColor.rgb *= texture2D(map,vWall).rgb;
        `)
    }
  })
}

export function paint(grime) {
  const mat=new THREE.MeshLambertMaterial({map:grime})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 vTarmac;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvTarmac=position.xz;')
    shader.fragmentShader='varying vec2 vTarmac;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        float fleck = texture2D(map,vTarmac*.39).r;
        float scar = texture2D(map,vTarmac*.105).r;
        if (fleck+scar<1.14) discard;
        diffuseColor.rgb *= fleck;
      `)
  }
  return mat
}

export function facade(rng,style,grime) {
  const ctx=canvas(768,1024)
  const frames=['#bcbcb1','#8e938e','#606864','#ad9d88']
  ctx.fillStyle=frames[style]
  ctx.fillRect(0,0,768,1024)
  for(let col=0;col<6;col++) for(let row=0;row<6;row++) {
    const x=col*128, y=row*171
    const pad=[11,2,4,21][style], w=128-pad*2, h=[103,142,164,113][style]
    ctx.fillStyle='#0003'
    ctx.fillRect(x,y,128,3)
    ctx.fillRect(x,y,1.5,171)
    ctx.fillStyle='#151b1d'
    ctx.fillRect(x+pad-2,y+7,w+4,h+4)
    const shade=rng()
    const glass=ctx.createLinearGradient(x,y,x+w*.22,y+h)
    glass.addColorStop(0,shade>.56?'#273539':'#19242b')
    glass.addColorStop(.56,shade>.56?'#46595c':'#2b393f')
    glass.addColorStop(1,shade>.56?'#758990':'#445457')
    ctx.fillStyle=glass
    ctx.fillRect(x+pad,y+11,w,h-3)
    if(shade<.18) { // dusty blinds behind the glass
      const drop=12+rng()*h*.79
      ctx.fillStyle='#b7ac9377'
      ctx.fillRect(x+pad,y+11,w,drop)
      for (let v=0;v<drop;v+=3) {
        ctx.fillStyle='#1f1e203b'
        ctx.fillRect(x+pad,y+11+v,w,1)
      }
    } else if(shade<.32) {
      ctx.fillStyle='#0e181b'
      ctx.beginPath()
      ctx.moveTo(x+pad,y+11)
      ctx.lineTo(x+pad+w,y+11)
      for(let u=1;u>=0;u-=.1) ctx.lineTo(x+pad+u*w,y+11+h*(.42+.53*rng()))
      ctx.lineTo(x+pad,y+h+6)
      ctx.fill()
    } else if(shade>.965) {
      ctx.fillStyle='#ffd08b'
      ctx.fillRect(x+pad+8,y+h*.34,w-20,3)
    }
    ctx.fillStyle='#21282a'
    ctx.fillRect(x+pad,y+h*.74,w,4)
    ctx.fillRect(x+pad+w*.48,y+11,5,h-3)
    ctx.fillStyle='#b8b8b5'
    ctx.fillRect(x+pad,y+h+11,w,2)
    for(let j=0;j<18;j++) {
      ctx.fillStyle='rgba(33,27,21,'+(rng()*.24)+')'
      ctx.fillRect(x+pad+rng()*w,y+h+14,1+rng()*5,rng()*44)
    }
  }
  ctx.globalCompositeOperation='multiply'
  ctx.drawImage(grime.image,0,0,768,1024)
  return new THREE.MeshLambertMaterial({map:tex(ctx)})
}

// Transparent branch/grass cards, drawn once then shared across each canopy.
export function foliage(rng,style) {
  const ctx=canvas(256)
  function leaf(x,y,a,w,h) {
    const q=154+Math.floor(101*rng())
    ctx.fillStyle='rgb('+q+','+q+','+q+')'
    const s=Math.sin(a),c=Math.cos(a)
    ctx.beginPath()
    ctx.moveTo(x-s*h,y-c*h)
    ctx.quadraticCurveTo(x+c*w*1.5,y-s*w*1.5,x+s*h,y+c*h)
    ctx.quadraticCurveTo(x-c*w*1.4,y+s*w*1.4,x-s*h,y-c*h)
    ctx.fill()
  }
  if(style==='grass') {
    for(let i=0;i<120;i++) {
      const x=64+rng()*128
      const y=14+rng()*182, lean=(x-128)*.49+(rng()-.5)*74
      ctx.fillStyle=['#91938f','#c9cdbe','#fff','#c9c0ac'][i%4]
      ctx.beginPath()
      ctx.moveTo(x-1.7,256)
      ctx.quadraticCurveTo(x-2.1,y+35,x+lean,y)
      ctx.quadraticCurveTo(x+2.1,y+41,x+1.7,256)
      ctx.fill()
      if(i%12===0) leaf(x+lean,y,lean*.016,2,12)
    }
  } else if(style==='ivy') {
    for(let j=0;j<9;j++) {
      const x=14+j*28, y=45+rng()*196
      ctx.strokeStyle='#9c9d79'
      ctx.lineWidth=2
      ctx.beginPath()
      ctx.moveTo(x,0)
      ctx.lineTo(x,y)
      ctx.stroke()
      for(let t=0;t<y;t+=4) {
        const f=(1.2-.6*t/y)
        leaf(x+(rng()-.5)*23,t,(rng()-.5)*2,6*f,9*f)
      }
    }
  } else {
    for(let j=0;j<40;j++) {
      const a=2.4*j, r=11+Math.sqrt(j)*13
      const x=128+r*Math.cos(a), y=128+r*Math.sin(a)
      ctx.beginPath()
      ctx.moveTo(128+.57*r*Math.cos(a),127+.58*r*Math.sin(a))
      ctx.lineTo(x,y)
      ctx.strokeStyle='rgba(113,107,96,.67)'
      ctx.lineWidth=1.1
      ctx.stroke()
      for(let i=0;i<40;i++) {
        const radius=rng()*31, angle=rng()*6.28
        leaf(x+radius*Math.sin(angle),y+radius*Math.cos(angle),angle,2+rng()*3,3+rng()*6)
      }
    }
  }
  const map=tex(ctx,2)
  map.wrapS=map.wrapT=THREE.ClampToEdgeWrapping
  return new THREE.MeshLambertMaterial({map,side:THREE.DoubleSide,alphaTest:.42})
}

export function ambient() {
  const ctx=canvas(128)
  const g=ctx.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'#000e')
  g.addColorStop(.45,'#0008')
  g.addColorStop(1,'#0000')
  ctx.fillStyle=g
  ctx.fillRect(0,0,128,128)
  return new THREE.MeshBasicMaterial({map:tex(ctx,1),transparent:true,depthWrite:false,opacity:.76})
}

// In-world wayfinding, shop lettering and faded media on one sheet.
const boards = [
  ['#076864','PHARMACY','救 急 薬 局  /  24H'],
  ['#16465d','WC','公 衆 ト イ レ   /   PUBLIC'],
  ['#31484b','MINATO   ↑','港 区    /    CENTRAL'],
  ['#a34428','SECTOR  07','第 七 地 区    /    港 区'],
  ['#824837','喫 茶　凪','N A G I   •   K I S S A'],
  ['#233b41','松 本 銀 行','MATSUMOTO  BANK'],
  ['#cf623a','KŌYŌ','光 陽 電 気'],
  ['#585e42','古 書　灯','USED BOOKS'],
  ['#222a32','新 港 線','SHIN-MINATO LINE'],
  ['#a97436','立 入 禁 止','NO ENTRY'],
  ['#6a3334','月 見','TSUKIMI   /   HOTEL'],
  ['#485862','ロ ー タ ス','LOTUS  /  STUDIO'],
  ['#353833','守','TOKYO  TRANSPORT'],
  ['#bc4a2a','０７','SECTOR'],
  ['#235147','↑  240 m','新 橋　SHIMBASHI'],
  ['#424950','P   ↗','PARKING'],
]

export function signs(rng) {
  const ctx=canvas(1024,2048)
  const kanji=ctx.measureText('薬').width!==ctx.measureText('□').width ||
              ctx.measureText('薬').width!==ctx.measureText('\uffff').width
  for(let i=0;i<boards.length;i++) {
    const [bg,main,sub]=boards[i]
    const x=i%2*512, y=Math.floor(i/2)*192
    ctx.fillStyle=bg
    ctx.fillRect(x,y,512,192)
    ctx.strokeStyle='#ede5d2'
    ctx.lineWidth=3
    ctx.strokeRect(x+12,y+12,488,168)
    ctx.fillStyle='#fff7e1'
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    const shift=i<2?59:0
    const latin=/^[\x20-\xff↗↑]+$/u.test(main)
    ctx.font='bold 95px Arial, sans-serif'
    ctx.fillText(kanji||latin?main:sub,x+256+shift,y+80,431-shift*2)
    ctx.font='bold 31px Arial, sans-serif'
    ctx.fillText(kanji?sub:'M I N A T O    /    0 7',x+256+shift,y+148,420-shift*2)
    if(i===0) {
      ctx.fillStyle='#a6ffb9'
      ctx.fillRect(x+64,y+43,37,106)
      ctx.fillRect(x+30,y+78,106,37)
    }
    if(i===1) for(let j=0;j<2;j++) {
      ctx.fillStyle=j?'#ffae96':'#a9e3ef'
      const px=x+57+j*56
      ctx.beginPath()
      ctx.arc(px,y+58,14,0,Math.PI*2)
      ctx.fill()
      ctx.fillRect(px-15,y+75,30,36)
      ctx.fillRect(px-11,y+108,9,32)
      ctx.fillRect(px+2,y+108,9,32)
    }
  }
  const banners=['港区駅前','珈琲店','松本銀行','新港通り','古書市場','月見旅館','光陽電気','青空新聞']
  for(let i=0;i<8;i++) {
    const x=i*128
    ctx.fillStyle=boards[i+2][0]
    ctx.fillRect(x,1536,128,512)
    ctx.fillStyle='#f3e4c7'
    ctx.font='bold 91px Arial, sans-serif'
    const str=kanji?banners[i]:['RAIL','CAFE','BANK','TAXI','BOOK','INN','KŌYŌ','POST'][i]
    for(let j=0;j<str.length;j++) ctx.fillText(str[j],x+64,1536+(j+.5)*512/str.length,102)
  }
  for(let i=0;i<10500;i++) {
    ctx.fillStyle='rgba(30,20,15,'+(rng()*.18)+')'
    ctx.fillRect(rng()*1024,rng()*2048,1+rng()*2,rng()*34)
  }
  const map=tex(ctx)
  return new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.25,roughness:.72})
}

export function putSign(batch,id,f,x,y,z,w,h) {
  const left=id<16?id%2*512:(id-16)*128
  const top=id<16?Math.floor(id/2)*192:1536
  const right=left+(id<16?512:128), bottom=top+(id<16?192:512)
  const point=(i,j)=>f.at(x+i*w*.5,y+j*h*.5,z)
  batch.quad(point(-1,-1),point(1,-1),point(1,1),point(-1,1),
    0xffffff,(right-3)/1024,1-(top+3)/2048,1,(left+3)/1024,1-(bottom-3)/2048)
}
