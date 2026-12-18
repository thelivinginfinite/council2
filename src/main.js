import './style.css'
import { Game,clamp,sites,logs,bossStage,pistolRange } from './game.js'
import { createView } from './view.js'
import { makeUI,toast,menu } from './ui.js'
import { createAudio } from './audio.js'

const $=id=>document.getElementById(id)
const SAVE='ashen-tide-v1'
const PREFS='ashen-tide-controls-v1'
function read(key){
  try{return JSON.parse(localStorage.getItem(key))}catch{return null}
}
function write(key,data){
  try{localStorage.setItem(key,JSON.stringify(data))}
  catch{toast('Local saving unavailable')}
}
async function boot(){
  const settings={audio:true,quality:matchMedia('(pointer:coarse)').matches?'Balanced':'High',...read(PREFS)}
  if(!['High','Balanced','Low'].includes(settings.quality))settings.quality='High'
  const view=await createView(settings),audio=createAudio(),ui=makeUI(),o=view.orbit
  audio.enable(settings.audio)
  let checkpoint=read(SAVE)
  let game=new Game(view.colliders,onEvent,checkpoint)
  view.reset(game)
  $('hud').hidden=false
  const input={x:0,z:0,yaw:0,sprint:false,swing:false,started:false}
  const keys=new Set()
  const pad={x:0,y:0,id:null}
  let previous=performance.now(),acc=0,drag=null,held=null,freeze=0,ready=false,dirty=true
  function onEvent(event,data){
    audio.event(event,data)
    switch(event){
      case 'save':
        checkpoint=game.snapshot()
        write(SAVE,checkpoint)
        break
      case 'open': show(data);break
      case 'toast':toast(data);break
      case 'shot':view.fx.shot(data);o.shake=.025;break
      case 'hit':
        view.fx.burst(data.e,15,data.who===game.rook?0x62f1fc:0xffb343)
        ui.damage(game,data)
        o.shake=.067
        freeze=data.who===game.p?.009:.031
        break
      case 'heavy':view.fx.burst(data,18,0x6decfa,.18);break
      case 'burst':view.fx.burst(data,80);o.shake=.175;break
      case 'hurt':o.shake=.26;view.fx.burst(data,15,0xff6540);break
      case 'alert':toast(data===bossStage?'Warden online':'Hostiles detected');break
      case 'perfect':toast('Perfect evade  /  Fear reduced');view.fx.burst(data,24,0x9bf8fb,.7);break
      case 'order':toast('Rook  /  Overdrive');view.fx.burst(data,34,0x59ebed,.15);break
      case 'relay':o.lock=null;toast('Relay online  /  Checkpoint saved');view.fx.burst(game.p,68,0xffd166);break
    }
  }
  function release(){
    keys.clear()
    input.swing=false
    held=drag=null
    pad.id=null
    pad.x=pad.y=0
    $('pad').firstChild.style.transform=''
  }
  function show(panel){
    release()
    if($('modal').classList.contains('fabric')||game.panel==='bathroom'||$('modal').classList.contains('bathroom')){
      view.resize()
    }
    game.panel=panel
    document.body.classList.toggle('dressing',panel==='bathroom'||panel==='fabric')
    menu(game,settings)
    audio.suspend(!!panel)
    dirty=true
  }
  function activate(){
    input.started=true
    audio.unlock()
  }
  function action(id){
    activate()
    if(id==='restart'||id==='retry'){
      if(id==='restart'){checkpoint=null;write(SAVE,null)}
      game=new Game(view.colliders,onEvent,checkpoint)
      input.started=false
      view.reset(game)
      show('')
    }else if(id==='close'){
      if(game.panel==='dead')return
      show(game.panel==='new'?'pause':'')
    }else if(id==='map'||id==='pause'){
      if(game.panel!=='dead')show(id===game.panel?'':id)
    }else if(id==='fabric'){
      if(!game.panel||game.panel==='pause')show('fabric')
    }else if(id==='quality'){
      const options=['High','Balanced','Low']
      settings.quality=options[(options.indexOf(settings.quality)+1)%3]
      write(PREFS,settings)
      view.resize()
      show('pause')
    }else if(id==='audio'){
      settings.audio=!settings.audio
      write(PREFS,settings)
      audio.enable(settings.audio)
      show('pause')
    }else if(id==='new') show('new')
    else if(id==='equip') game.service()
    else if(id==='turn') view.rotateDoll(Math.PI)
    else if(id.startsWith('gear')){
      game.selection=Number(id.slice(-1))
      menu(game,settings)
    }else if(id.startsWith('route')){
      game.pin=id==='route'?null:[...sites,...logs][Number(id.slice(-1))]
      show('')
    }else if(!game.panel){
      if(id==='order') game.order()
      else if(id==='use') game.interact()
      else if(id==='attack') game.strike(o.yaw,o.lock)
      else if(id==='dodge'){
        directions()
        game.evade(input.x,input.z)
      }else if(id==='lock'){
        o.lock=o.lock?null:game.nearest(game.p,pistolRange)
        toast(o.lock?'Target locked':'Free camera')
      }
    }
  }
  function directions(){
    const x=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))+pad.x
    const z=Number(keys.has('KeyS'))-Number(keys.has('KeyW'))+pad.y
    const m=Math.max(1,Math.hypot(x,z))
    input.x=(x*Math.cos(o.yaw)+z*Math.sin(o.yaw))/m
    input.z=(z*Math.cos(o.yaw)-x*Math.sin(o.yaw))/m
    input.lock=o.lock
    input.yaw=o.yaw
    input.sprint=keys.has('ShiftLeft')||keys.has('ShiftRight')||Math.hypot(pad.x,pad.y)>.92
    input.swing=keys.has('KeyJ')||held!==null
  }
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return
    const code=e.code
    if(code==='KeyV'){action(game.panel==='fabric'?'close':'fabric');return}
    if(game.panel==='fabric' && code!=='Escape')return
    if(code==='Tab'||code==='Space'||code.startsWith('Arrow'))e.preventDefault()
    if(code==='Escape'||code==='KeyP'){action(game.panel?'close':'pause');return}
    if(code==='KeyM'||code==='Tab'){action('map');return}
    if(game.panel){
      if(['Enter','KeyE'].includes(code)){
        e.preventDefault()
        action(({pharmacy:'equip',bathroom:'equip',dead:'retry'})[game.panel]||'close')
      }else if(game.panel==='bathroom'){
        if(['ArrowDown','ArrowUp'].includes(code))action('gear'+((game.selection+(code==='ArrowUp'?2:1))%3))
        if(code==='KeyR')action('turn')
      }
      return
    }
    activate()
    keys.add(code)
    const id={KeyE:'use',KeyQ:'order',Space:'dodge',KeyF:'lock',KeyJ:'attack'}[code]
    if(id)action(id)
  })
  window.addEventListener('keyup',e=>keys.delete(e.code))
  $('world').addEventListener('contextmenu',e=>e.preventDefault())
  $('world').addEventListener('wheel',e=>{
    o.distance=clamp(o.distance+e.deltaY*.003,2.52,6)
  },{passive:true})
  document.addEventListener('click',e=>{
    const id=e.target.closest('[data-action]')?.dataset.action
    if(id&&id!=='attack')action(id)
  })
  function joystick(e){
    const r=$('pad').getBoundingClientRect()
    let x=(e.clientX-r.left-r.width*.5)/(.38*r.width)
    let y=(e.clientY-r.top-r.height*.5)/(.38*r.height)
    const m=Math.max(1,Math.hypot(x,y))
    pad.x=x/m;pad.y=y/m
    $('pad').firstChild.style.transform='translate('+pad.x*80+'%,'+pad.y*80+'%)'
  }
  document.addEventListener('pointerdown',e=>{
    activate()
    const dest=e.target
    if(dest.closest('#pad')){
      pad.id=e.pointerId
      $('pad').setPointerCapture(pad.id)
      joystick(e)
    }else if(dest.closest('[data-action="attack"]')){
      held=e.pointerId
      game.strike(o.yaw,o.lock)
    }else if(dest.id==='world'||dest.id==='doll'){
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,travel:0,button:e.button,doll:dest.id==='doll'}
      dest.setPointerCapture(e.pointerId)
    }
  })
  document.addEventListener('pointermove',e=>{
    if(e.pointerId===pad.id){joystick(e);return}
    if(e.pointerId!==drag?.id)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    drag.x=e.clientX
    drag.y=e.clientY
    drag.travel+=Math.abs(dx)+Math.abs(dy)
    if(drag.doll)view.rotateDoll(dx*.016)
    else{
      if(drag.travel>6)o.lock=null
      o.yaw-=dx*.006
      o.pitch=clamp(o.pitch+dy*.004,-.2,.92)
    }
  })
  document.addEventListener('pointerup',e=>{
    if(e.pointerId===pad.id){
      pad.id=null
      pad.x=pad.y=0
      $('pad').firstChild.style.transform=''
    }
    if(e.pointerId===held)held=null
    if(e.pointerId!==drag?.id)return
    if(!drag.doll&&drag.button===0&&drag.travel<6)game.strike(o.yaw,o.lock)
    drag=null
  })
  document.addEventListener('pointercancel',release)
  window.addEventListener('blur',()=>{
    release()
    if(input.started&&!game.panel&&!game.p.dead)show('pause')
  })
  window.addEventListener('resize',()=>{view.resize();dirty=true})
  function frame(now){
    const dt=clamp((now-previous)/1000,0,.095)
    previous=now
    if(!game.panel){
      if(keys.has('ArrowLeft'))o.yaw+=dt*2.33
      if(keys.has('ArrowRight'))o.yaw-=dt*2.33
      if(keys.has('ArrowDown'))o.pitch+=dt*1.12
      if(keys.has('ArrowUp'))o.pitch-=dt*1.12
      o.pitch=clamp(o.pitch,-.2,.92)
      directions()
      acc+=Math.max(0,dt-freeze)
      freeze=Math.max(0,freeze-dt)
      while(acc>=1/60 && !game.panel){
        game.step(1/60,input)
        acc-=1/60
      }
      view.render(dt,game,ui)
      audio.update(dt,game,o.yaw)
      if(!ready){
        ready=true
        if(new URLSearchParams(location.search).has('fabric'))show('fabric')
        document.body.dataset.ready='true'
        $('loading').style.opacity=0
        setTimeout(()=>$('loading').hidden=true,410)
      }
    }else if(game.panel==='bathroom')view.paperDoll(dt,game)
    else if(game.panel==='fabric')view.lab(dt,game)
    else if(dirty){view.render(0,game,ui);dirty=false}
    requestAnimationFrame(frame)
  }
  if(import.meta.env.DEV && location.hash==='#inspect'){
    window.debugGame={get game(){return game},view,action,show,input}
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(()=>requestAnimationFrame(async ()=>{
  try{await boot()}catch(e){
    $('loadingText').textContent='Unable to load the game. Check your connection and WebGL 2, then reload.'
    console.error(e)
  }
}))
