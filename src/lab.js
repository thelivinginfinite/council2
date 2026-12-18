import * as T from 'three'
import { createSwatch } from './swatch.js'
import './lab.css'

const slider = (id,label,value,max=100,min=0) => `
  <label>${label}<output for="${id}"></output>
    <input type="range" id="${id}" min="${min}" max="${max}" value="${value}">
  </label>`

export function labPanel(){
  return `<div class="lab-stage">
    <canvas id="sample" aria-label="Rotatable fabric sample"></canvas>
    <div class="lab-caption">Drag to rotate &nbsp; / &nbsp; Scroll to zoom</div>
  </div>
  <aside id="lab">
    <button data-action="close" class="close" aria-label="Close fabric lab">×</button>
    <div class="eyebrow">Ashen Tide &nbsp; / &nbsp; Materials</div>
    <h1>Fabric lab</h1>
    <div class="lab-row">
      <button id="swatch" aria-pressed="true">Twill sample</button>
      <button id="suit" aria-pressed="false">On suit</button>
    </div>
    ${slider('water','Wetness',74)}
    ${slider('pigment','Staining',32)}
    ${slider('drying','Evaporation',0)}
    <div class="lab-row" id="fit" role="group" aria-label="Preview protection" hidden>
      <button>Regular</button><button>Pull-ups</button><button>Heavy-duty</button>
    </div>
    <div class="lab-row">
      <button id="cycle">Play cycle</button>
      <button id="clean">Clean</button>
      <button id="current">Match game</button>
    </div>
    <div class="lab-optics">
      ${slider('lightAngle','Light angle',-38,135,-135)}
      ${slider('zoom','Zoom',100,600,100)}
    </div>
    <small>Preview only. Your equipment and save stay unchanged.</small>
  </aside>`
}

// The lab borrows the paused world's renderer. Only the pose and slider
// values belong to this view. Both samples use the gameplay material.
export function createLab(renderer,createJanis,fitFabric,reflect){
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.01,12)
  const sample=createSwatch(), model=createJanis({resting:true})
  const color=fitFabric(sample.cloth,true)
  reflect(model)
  reflect(sample)
  const key=new T.DirectionalLight(0xffead2,2.8)
  const rim=new T.DirectionalLight(0xa7dcff,2.3)
  rim.position.set(2,1,-2)
  scene.add(sample.root,model.root,key,rim,new T.HemisphereLight(0xecf4ff,0xb7c0c2,1.15))
  camera.position.z=3
  let canvas, controls, elapsed, onSuit, angle, gear
  function setup(dest,player){
    canvas=dest
    controls=document.getElementById('lab')
    const get=id=>controls.querySelector('#'+id)
    const play=get('cycle')
    const fit=get('fit')
    function select(index){
      gear=index
      Array.from(fit.children).forEach((button,i)=>button.setAttribute('aria-pressed',i===gear))
    }
    Array.from(fit.children).forEach((button,i)=>button.onclick=()=>select(i))
    select(player.gear)
    const stop=()=>{elapsed=null;play.textContent='Play cycle'}
    const display=()=>{
      for(const input of controls.querySelectorAll('input')){
        const unit=input.id==='lightAngle'?'°':'%'
        input.previousElementSibling.value=input.value+unit
      }
    }
    function change(suit){
      onSuit=suit
      fit.hidden=!suit
      get('swatch').setAttribute('aria-pressed',!suit)
      get('suit').setAttribute('aria-pressed',suit)
      sample.root.visible=!suit
      model.root.visible=suit
      angle=suit?.28:-.1
      get('zoom').value=100
      get('zoom').max=suit?300:600
      display()
    }
    function set(water,pigment,drying){
      get('water').value=water
      get('pigment').value=pigment
      get('drying').value=drying
      display()
    }
    get('swatch').onclick=()=>change(false)
    get('suit').onclick=()=>change(true)
    get('clean').onclick=()=>{stop();set(0,0,0)}
    get('current').onclick=()=>{stop();select(player.gear);set(player.wet,player.soil,0)}
    play.onclick=()=>{
      if(elapsed!==null){stop();return}
      elapsed=0
      play.textContent='Stop'
    }
    controls.oninput=e=>{
      if(['water','pigment','drying'].includes(e.target.id))stop()
      display()
    }
    canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId)
    canvas.onpointermove=e=>{
      if(canvas.hasPointerCapture(e.pointerId))angle+=e.movementX*.009
    }
    canvas.onwheel=e=>{
      e.preventDefault()
      get('zoom').value=+get('zoom').value*Math.exp(-e.deltaY*.0015)
      display()
    }
    change(false)
    stop()
    return {get,set,stop}
  }
  let ui
  return (dt,player)=>{
    const dest=document.getElementById('sample')
    if(!dest?.clientWidth)return
    if(canvas!==dest)ui=setup(dest,player)
    const value=id=>+ui.get(id).value
    if(elapsed!==null){
      elapsed+=dt
      ui.set(elapsed*14,(elapsed-2.6)*12,(elapsed-9)*16)
      if(elapsed>=15.25)ui.stop()
    }
    const wet=value('water'), soil=value('pigment'), drying=value('drying')/100
    const light=value('lightAngle')*Math.PI/180
    key.position.set(Math.sin(light),.44,Math.cos(light))
    const w=canvas.clientWidth, h=canvas.clientHeight
    const ratio=Math.min(2,Math.max(1,devicePixelRatio),Math.sqrt(2800000/(w*h)))
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio)
      canvas.height=Math.round(h*ratio)
      renderer.setPixelRatio(1)
      renderer.setSize(canvas.width,canvas.height,false)
    }
    const span=onSuit?Math.max(2.04,.85*h/w):Math.max(.67,.49*h/w)
    camera.top=span*50/value('zoom')
    camera.bottom=-camera.top
    camera.right=camera.top*w/h
    camera.left=-camera.right
    camera.position.y=onSuit?.89:.045*(1-100/value('zoom'))
    camera.updateProjectionMatrix()
    if(onSuit){
      model.root.rotation.y=angle
      model.update(dt,{wet,soil,drying,gear})
    }else{
      sample.root.rotation.y=angle
      color(wet,soil,0,drying)
    }
    renderer.render(scene,camera)
    const ctx=canvas.getContext('2d')
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(renderer.domElement,0,0)
  }
}
