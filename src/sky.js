import * as T from 'three'
import { Batch } from './city-mesh.js'

const sunVector = new T.Vector3(-22,54,-53)
// A low-resolution panorama adds broad, moving skyline reflections to the armour.
export function streetReflections(){
  const source=document.createElement('canvas')
  source.width=512
  source.height=256
  const ctx=source.getContext('2d')
  const sky=ctx.createLinearGradient(0,0,0,256)
  for(const [i,c] of [[0,'#85a8c9'],[.37,'#fff6dc'],[.5,'#dedbd4'],[.53,'#574f48'],[1,'#363d40']])sky.addColorStop(i,c)
  ctx.fillStyle=sky
  ctx.fillRect(0,0,512,256)
  for(let k=0;k<16;k++){
    const h=38+Math.cos(k*3.26)*35
    ctx.fillStyle=k%3?'#424341':'#5c605f'
    ctx.fillRect(k*32,128-h,30,h)
    ctx.fillStyle='#ada691'
    for(let y=124;y>130-h;y-=5)ctx.fillRect(k*32+1,y,28,1)
  }
  const panorama=new T.CanvasTexture(source)
  panorama.mapping=T.EquirectangularReflectionMapping
  panorama.colorSpace=T.SRGBColorSpace
  return model=>model.root.traverse(o=>{
    if(o.material?.isMeshStandardMaterial){
      o.material.envMap=panorama
      o.material.envMapIntensity=.87
    }
  })
}
export function makeLight(scene) {
  scene.background = new T.Color(0xf2e5c8)
  scene.fog = new T.FogExp2(0xe7dfcb,.011)
  const hemi = new T.HemisphereLight(0xeff6ff,0xffe4d0,1.7)
  const sun = new T.DirectionalLight(0xffe4b5,3.45)
  sun.position.copy(sunVector)
  sun.castShadow=true
  const shadow=sun.shadow
  shadow.mapSize.set(2048,2048)
  shadow.bias=-.00018
  shadow.normalBias=.029
  Object.assign(shadow.camera,{near:2,far:151,left:-23,right:23,top:23,bottom:-23})
  shadow.camera.updateProjectionMatrix()
  const fill = new T.DirectionalLight(0xd1e1ff,.62)
  fill.position.set(4,2,6)
  scene.add(hemi,sun,sun.target,fill)
  const sky = new T.Mesh(new T.SphereGeometry(225,32,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{sun:{value:sunVector.clone().normalize()}},
    vertexShader:`
      varying vec3 vRay;
      void main(){
        vRay=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 vRay;
      uniform vec3 sun;
      float rnd(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float fog(vec2 p){
        vec2 i=floor(p);vec2 f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+vec2(1,1)),f.x),f.y);
      }
      void main(){
        vec3 d=normalize(vRay);
        float a=max(0.,dot(d,sun)), y=max(.001,d.y);
        vec3 bg=mix(vec3(1.56,1.30,.97),vec3(.135,.42,.66),smoothstep(.0,.57,sqrt(y)));
        vec2 uv=d.xz*2.5/(.10+y);
        float c=0.;float n=.53;
        for(int i=0;i<5;i++){c+=fog(uv)*n;uv=mat2(1.76,1.14,-1.14,1.76)*uv;n*=.52;}
        c=smoothstep(.38,.78,c)*smoothstep(-.02,.16,y);
        bg=mix(bg,vec3(1.6,1.46,1.25),c);
        bg+=vec3(1.,.83,.51)*(.55*pow(a,3.)+3.*pow(a,16.)+17.*pow(a,660.));
        gl_FragColor=vec4(bg,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  sky.renderOrder=-12
  scene.add(sky)
  return (camera,p)=>{
    sky.position.copy(camera.position)
    sun.target.position.set(Math.round(p.x),0,Math.round(p.z))
    sun.position.copy(sun.target.position).add(sunVector)
  }
}

// The broken coastal transmitter, visible from both ends of the avenue.
export function transmitter(scene){
  const steel=new Batch(new T.MeshStandardMaterial({roughness:.75}),false)
  const point=(x,y,z)=>[8+x+y*.09,y,z-139]
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+.33,b=a+Math.PI/2
    const on=(yaw,level)=>point(Math.cos(yaw)*(12-level*.15),level,Math.sin(yaw)*(12-level*.15))
    for(let j=0;j<7;j++){
      steel.pipe(on(a,j*8),on(a,j*8+8),.82,0xaf6043,.7,7)
      steel.pipe(on(a,j*8),on(b,j*8+8),.29,0x8d4437,.27,5)
      steel.pipe(on(b,j*8),on(a,j*8+8),.27,0x7b5247,.29,5)
      steel.pipe(on(a,j*8),on(b,j*8),.4,0x6c554a,.36,5)
    }
  }
  for (const [h,r,d,c] of [[32,11,3,0x49484b],[35,10,1,0xb7ada1],[54,8,4,0x696059],[56,8.4,.4,0x9e4a31],[55,3,8,0x534f4c],[61,1.3,14,0xd6c3a9],[74,.64,7,0x904434],[80,.3,6,0x322d2a]]) {
    steel.pipe(point(0,h,0),point(0,h+d,0),r,c,r,16)
  }
  steel.bake(scene,'Coastal transmitter')
}

// Full-screen linear lighting pass. Contact darkening, soft highlights and grain.
export function composite(renderer){
  const depth=new T.DepthTexture(1,1)
  const hdr=renderer.extensions.has('EXT_color_buffer_float')
  const target = new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType,depthTexture:depth})
  const screen=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const uniforms={frame:{value:target.texture},zBuffer:{value:depth},pixel:{value:new T.Vector2()},impact:{value:0},panic:{value:0},
    shafts:{value:false},shadowDepth:{value:null},shadowView:{value:new T.Matrix4()},viewScale:{value:new T.Vector2()}}
  const mat=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 tx;
    void main(){tx=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 tx;
    uniform vec2 pixel;
    uniform sampler2D frame,zBuffer;
    uniform sampler2D shadowDepth;
    uniform bool shafts;
    uniform mat4 shadowView;
    uniform vec2 viewScale;
    uniform float impact,panic;
    float zAt(vec2 uv){return .055/(1.-texture2D(zBuffer,uv).r*.99980357);}
    float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
    void main(){
      vec2 q=tx-.5;
      float edge=dot(q,q);
      vec3 color=texture2D(frame,tx).rgb;
      vec3 n=texture2D(frame,tx+vec2(0.,pixel.y)).rgb;
      vec3 s=texture2D(frame,tx-vec2(0.,pixel.y)).rgb;
      vec3 w=texture2D(frame,tx-vec2(pixel.x,0.)).rgb;
      vec3 e=texture2D(frame,tx+vec2(pixel.x,0.)).rgb;
      vec2 slope=vec2(luma(s)-luma(n),luma(e)-luma(w));
      vec2 axis=clamp(slope/(.045+min(abs(slope.x),abs(slope.y))),-3.,3.)*pixel*.36;
      vec3 smoothC=.5*(texture2D(frame,tx+axis).rgb+texture2D(frame,tx-axis).rgb);
      color=mix(color,smoothC,.7*smoothstep(.04,.24,length(slope)));
      float d=zAt(tx);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      // Integrate sunlit air along the view ray with the existing directional shadow map.
      float mist=0.;
      if(shafts){
        vec3 delta=(shadowView*vec4(q*viewScale,-1.,0.)).xyz*min(30.,d)/14.;
        vec3 p=shadowView[3].xyz+delta*grain;
        for(int i=0;i<14;i++){
          float z=dot(texture2D(shadowDepth,p.xy),vec4(.99609375,.00389099,.0000151992,.0000000596));
          vec2 edgeUV=abs(p.xy-.5);
          mist+=step(p.z,z)*(1.-smoothstep(.39,.50,max(edgeUV.x,edgeUV.y)));
          p+=delta;
        }
        mist*=min(30.,d)*.00019;
      }
      float occ=0.;
      vec3 light=vec3(0.);
      for(int i=0;i<8;i++){
        float f=float(i);
        vec2 v=vec2(sin(f*2.39996),cos(f*2.39996));
        vec2 ofs=pixel*v*(1.65+f*1.4);
        float diff=(d-zAt(tx+ofs))/max(.85,d);
        occ+=smoothstep(.002,.04,diff)*(1.-smoothstep(.045,.19,diff));
        vec3 sampleColor=texture2D(frame,tx+ofs*2.).rgb;
        light+=max(vec3(0.),sampleColor-.88);
      }
      color*=1.-occ*.045;
      color=mix(color,vec3(1.18,.94,.64),mist);
      color+=light*.022;
      color*=1.-edge*.75;
      color=mix(color,vec3(.43,.018,.007),edge*(1.85*impact+.34*panic));
      color=mix(vec3(luma(color)),color,1.09);
      color=max(color,vec3(0.));
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(grain-.5)*.021;
    }`})
  screen.add(new T.Mesh(new T.PlaneGeometry(2,2),mat))
  return (world,cam,p,quality)=>{
    if(quality==='Low'){renderer.render(world,cam);return}
    const samples=quality==='High' ? 4 : 0
    if(target.samples!==samples){target.dispose();target.samples=samples}
    const {width,height}=renderer.domElement
    if(target.width!==width||target.height!==height)target.setSize(width,height)
    uniforms.pixel.value.set(1/width,1/height)
    uniforms.impact.value=p.hurt
    uniforms.panic.value=Math.max(0,(p.fear-75)/25)
    renderer.setRenderTarget(target)
    renderer.render(world,cam)
    const shadow=world.children.find(c=>c.isDirectionalLight&&c.castShadow).shadow
    uniforms.shafts.value=quality==='High'
    uniforms.shadowDepth.value=shadow.map.texture
    uniforms.shadowView.value.multiplyMatrices(shadow.matrix,cam.matrixWorld)
    uniforms.viewScale.value.set(2/cam.projectionMatrix.elements[0],2/cam.projectionMatrix.elements[5])
    renderer.setRenderTarget(null)
    renderer.render(screen,camera)
  }
}
