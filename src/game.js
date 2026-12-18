// Fixed-step gameplay in metres. Rendering and input live outside the simulation.
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
export const distance = (a,b) => Math.hypot(b.x-a.x,b.z-a.z)
export const angle = (a,b) => Math.atan2(a.x-b.x,a.z-b.z)
export const turn = (a,b) => Math.atan2(Math.sin(b-a),Math.cos(b-a))
export const gear = [
  {name:'Regular underwear', shield:0, note:'Standard issue. No absorption, full sprint speed.', pace:1},
  {name:'Pull-up training pants', shield:.48, note:'Absorbs 48% of each leak. Sprint speed reduced by 4%.', pace:.96},
  {name:'Heavy-duty briefs', shield:.8, note:'Heavy-duty incontinence briefs absorb 80% of each leak. Sprint speed reduced by 9%.', pace:.91}
]
export const relays = [
  {x:0,z:-9, name:'Shinbashi Crossing', title:'Reach the first relay', wave:[[-3,-3,'scout'],[3,1,'guard'],[-1,-6,'scout']]},
  {x:42,z:-45, name:'East Viaduct', title:'Reach the eastern relay', wave:[[0,-5,'guard'],[-4,-3,'scout'],[3,4,'guard'],[4,-2,'scout']]},
  {x:-43,z:-24, name:'West Market', title:'Restore the west line', wave:[[-4,-5,'guard'],[2,-3,'scout'],[-5,4,'guard'],[1,7,'scout'],[-1,12,'guard']]},
  {x:0,z:-72, name:'Minato Terminal', title:'Reach the command core', wave:[[1,-5,'warden'],[-5,2,'guard'],[6,-1,'scout']]}
]
export const bossStage=relays.length-1
export const sites = [
  {x:-12.5,z:10,kind:'pharmacy',name:'Pharmacy'},
  {x:12.5,z:9,kind:'bathroom',name:'Bathroom'},
  {x:12.5,z:-34,kind:'pharmacy',name:'Pharmacy'},
  {x:-12.5,z:-62,kind:'bathroom',name:'Bathroom'}
]
export const logs = [
  {x:-42,z:0,kind:'log',name:'Last departure',text:'The last northbound departed empty. Someone had taught the carriages to wait for a signal that never came.'},
  {x:44,z:28,kind:'log',name:'Rain garden',text:'Her rooftop garden survived the evacuation. Now the roots cover the street, and every summer the station turns green.'},
  {x:-44,z:-49,kind:'log',name:'Emergency band',text:'“Commander, it’s Rook. Keep your receiver on. When the sirens stop, follow my voice.” The transmission has been looping for nine years.'}
]
const fresh = () => ({x:0,z:0,yaw:0,speed:0,attack:0,hurt:0,dead:0,cd:0})
export const shotPhase = 1/3
export const pistolRange = 23
const shotDuration = .30, recovery = .03
const forces = {
  scout:{hp:112,r:.52,reach:2.3,speed:3.65,damage:8,period:1.05,coreY:1.47},
  guard:{hp:192,r:.65,reach:2.22,speed:2.4,damage:13,period:1.35,coreY:1.27},
  warden:{hp:810,r:1.2,reach:3.85,speed:2.55,damage:19,period:1.6,coreY:2.06}
}
export class Game {
  constructor(colliders=[],notify=()=>{},save) {
    this.emit = notify
    this.blocks = colliders.filter(b=>b.h>.08).map(b=>({...b,l:b.x-b.w/2,r:b.x+b.w/2,t:b.z-b.d/2,b:b.z+b.d/2}))
    this.p = {...fresh(),x:0,z:19,hp:100,fear:0,wet:0,soil:0,gear:0,combo:0,inv:0,dodge:0,sprint:false,
      aim:0,aimPitch:0,forward:1,strafe:0}
    this.rook = {...fresh(),x:2.8,z:16.5,special:0}
    this.time = this.elapsed = this.kills = this.stage = this.command = this.cool = this.chain = 0
    this.clear = false
    this.active = false
    this.bag = [3,2,1]
    this.records = []
    this.enemies = []
    this.panel = ''
    this.ended = false
    this.pin = null
    this.anchor = {x:0,z:19}
    const valid=save?.v===1 && Number.isInteger(save.stage) && save.stage>=0 && save.stage<=relays.length &&
      Number.isFinite(save.anchor?.x) && Number.isFinite(save.anchor?.z) &&
      Number.isFinite(save.elapsed) && Number.isInteger(save.kills) &&
      Array.isArray(save.bag) && save.bag.length===3 && save.bag.every(n=>Number.isInteger(n)&&n>=0&&n<=5) &&
      Array.isArray(save.records) && save.records.every(i=>Number.isInteger(i)&&logs[i]) &&
      Number.isInteger(save.suit?.gear) && gear[save.suit.gear] &&
      Number.isFinite(save.suit.wet) && Number.isFinite(save.suit.soil)
    if (valid) {
      for (const key of ['stage','kills','elapsed']) this[key] = save[key]
      this.bag=save.bag.slice()
      this.records=save.records.slice()
      this.anchor={x:save.anchor.x,z:save.anchor.z}
      Object.assign(this.p,save.suit,this.anchor)
      Object.assign(this.rook,this.anchor,{x:this.anchor.x+1.5})
    }
    this.spawn()
    if(valid && Array.isArray(save.defeated) && this.enemies.length){
      for(const e of this.enemies) if(save.defeated.includes(e.index)){e.hp=0;e.dead=1}
      this.clear=this.enemies.every(e=>e.dead)
    }
  }
  snapshot(){
    const {gear,wet,soil} = this.p
    const defeated=this.enemies.filter(e=>e.dead).map(e=>e.index)
    return {v:1,stage:this.stage,kills:this.kills,elapsed:this.elapsed,bag:this.bag.slice(),records:this.records.slice(),anchor:{...this.anchor},suit:{gear,wet,soil},defeated}
  }
  get target(){return this.pin || relays[this.stage]}
  get mission(){
    const r = relays[this.stage]
    return !r ? 'Explore the district' : this.active ? (this.stage===bossStage && !this.enemies[0].dead?'Destroy the Warden':'Eliminate the machines') : this.clear ? (this.stage===bossStage?'Shut down the core':'Activate the relay') : r.title
  }
  spawn(){
    this.enemies = []
    this.pulse=null
    this.pulseDelay=3.5
    this.active = this.clear = false
    const site = relays[this.stage]
    if (!site) return
    site.wave.forEach(([x,z,type],i)=>{
      const stats = forces[type]
      const e = {...fresh(),...stats,maxHP:stats.hp,rate:stats.speed,speed:0,type,index:i,
        x:site.x+x,z:site.z+z,yaw:Math.PI,cd:.55+i*.32}
      this.move(e,0,0,e.r)
      this.enemies.push(e)
    })
  }
  // Resolve a capsule's footprint against each nearby wall, sliding along its face.
  move(a,dx,dz,r=.36){
    a.x = clamp(a.x+dx,-53,53)
    a.z = clamp(a.z+dz,-84,37)
    for (const b of this.blocks) {
      if (a.x<b.l-r || a.x>b.r+r || a.z<b.t-r || a.z>b.b+r) continue
      const x = a.x-clamp(a.x,b.l,b.r), z = a.z-clamp(a.z,b.t,b.b)
      const dist=Math.hypot(x,z)
      if (dist>0 && dist<r) {a.x+=x*(r/dist-1); a.z+=z*(r/dist-1)}
      if (!dist) {
        const k=Math.min(a.x-b.l,b.r-a.x,a.z-b.t,b.b-a.z)
        if(k===a.x-b.l) a.x=b.l-r
        else if(k===b.r-a.x) a.x=b.r+r
        else if(k===a.z-b.t) a.z=b.t-r
        else a.z=b.b+r
      }
    }
  }
  // First intersection with a padded box on the segment. Also used for the camera boom.
  obstruction(a,b,pad=.18,high=.15) {
    const dx=b.x-a.x || 1e-7, dz=b.z-a.z || 1e-7
    let result=1
    for(const box of this.blocks){
      if (box.h<high) continue
      const l=(box.l-pad-a.x)/dx, r=(box.r+pad-a.x)/dx
      const t=(box.t-pad-a.z)/dz, u=(box.b+pad-a.z)/dz
      const entry=Math.max(Math.min(l,r),Math.min(t,u),0)
      if(entry<result && entry<Math.min(Math.max(l,r),Math.max(t,u))) result=entry
    }
    return result
  }
  nearest(a=this.p,range=Infinity){
    let best=null
    for(const e of this.enemies){
      const d=distance(a,e)
      if(!e.dead && d<range && this.obstruction(a,e,.01,.85)===1){range=d;best=e}
    }
    return best
  }
  approach(a,to,speed,dt,r=.37){
    const yaw=angle(a,to)
    const step=speed*dt
    const x=a.x,z=a.z
    let direction=yaw
    if(a.detour>this.time) direction=a.course
    this.move(a,-Math.sin(direction)*step,-Math.cos(direction)*step,r)
    if (distance(a,{x,z}) < step*.28) {
      let score=-1e5
      for (const side of [1,-1]) for(const shift of [1.35,1.8,2.4]){
        const dir=yaw+side*shift
        const at={x:x-2.8*Math.sin(dir),z:z-2.8*Math.cos(dir)}
        const value=4*this.obstruction(a,at,r*.92)+this.obstruction(at,to,.1)-distance(at,to)
        if(value>score){score=value;a.course=dir}
      }
      a.detour=this.time+.68
    }
    a.yaw+=turn(a.yaw,direction)*clamp(dt*13)
    a.speed=speed
  }
  strike(yaw=this.p.yaw,lock=null){
    const p=this.p
    if(p.dodge || this.panel || p.dead) return
    if(p.attack || p.cd>0) {this.queued=shotDuration+recovery;return}
    this.queued=0
    p.combo=this.chain>0?(p.combo+1)%3:0
    p.attack=.001
    this.shotYaw=yaw
    this.shotLock=lock
  }
  pistolTarget(){
    const p=this.p
    let best=null,score=Infinity
    for(const e of this.enemies){
      if(e.dead) continue
      const d=distance(p,e)
      if(d>pistolRange || this.obstruction(p,e,0,.85)<1) continue
      if(e===this.shotLock) return e
      // Prefer the camera's line of sight, but allow a quick pivot in close quarters.
      const offset=Math.abs(turn(this.shotYaw,angle(p,e)))
      if(d>5 && offset>1.05) continue
      const cost=d+offset*6
      if(cost<score){best=e;score=cost}
    }
    return best
  }
  fire(target){
    const p=this.p
    if(target){
      this.emit('shot',{x:target.x,y:target.coreY,z:target.z,blocked:false})
      this.damage(target,[20,20,30][p.combo],p)
      if(!this.clear && !this.active) this.engage()
    }else{
      const dx=-Math.sin(p.yaw)*pistolRange, dz=-Math.cos(p.yaw)*pistolRange
      const t=this.obstruction(p,{x:p.x+dx,z:p.z+dz},0,.85)
      this.emit('shot',{x:p.x+dx*t,y:1.45,z:p.z+dz*t,blocked:t<1})
    }
  }
  engage(){
    this.active=true
    this.pin=null
    this.emit('alert',this.stage)
  }
  evade(x,z){
    const p=this.p
    if(this.panel || p.dead || p.dodge || this.cool>0) return
    if(x||z) p.yaw=Math.atan2(-x,-z)
    this.queued=p.attack=p.aim=0
    p.dodge=.001
    this.cool=.79
    p.inv=.47
    this.emit('dodge',p)
  }
  order(){
    if(this.panel || this.command>0 || this.p.dead) return
    if(!this.active){this.emit('toast','Rook is standing by');return}
    this.rook.special=2.4
    this.rook.cd=this.rook.attack=0
    this.command=11
    this.p.fear=Math.max(0,this.p.fear-25)
    this.emit('order',this.rook)
  }
  damage(e,amount,who){
    if(!e || e.dead) return
    e.hurt=1
    e.hp=Math.max(0,e.hp-amount)
    this.emit('hit',{e,amount,who})
    if(!e.hp){
      e.dead=.001
      this.kills++
      this.emit('burst',e)
      if(this.enemies.every(other=>other.dead)){
        this.active=false
        this.clear=true
        this.pin=null
        this.emit('toast',this.stage===bossStage?'Core exposed  /  Shut it down':'Area clear  /  Activate the relay')
      }
    }
  }
  fright(dt,pressure){
    const p=this.p
    p.fear=clamp(p.fear+dt*(this.active ? 12+pressure*5 : -11),0,100)
    // Dampness starts earlier than soiling. Protection slows both, but does not erase distress.
    const factor=1-gear[p.gear].shield
    const wet=p.wet, soil=p.soil
    if(this.active){
      p.wet=Math.min(100,p.wet+dt*clamp((p.fear-33)/37)*10*factor)
      p.soil=Math.min(100,p.soil+dt*clamp((p.fear-66)/23)*7.6*factor)
    }
    if(!wet && p.wet) this.emit('toast','High fear  /  Bladder leak')
    if(!soil && p.soil) this.emit('toast','Panic  /  Bowel accident')
  }
  nearby(){
    const p=this.p
    if(this.clear && distance(p,relays[this.stage])<3.2) return {kind:'relay',name:this.stage===bossStage?'Shut down core':'Activate relay'}
    for (const site of sites) if(distance(p,site)<3.2) return site
    for (const [i,site] of logs.entries()) if(!this.records.includes(i)&&distance(p,site)<3) return site
    return null
  }
  interact(){
    if(this.panel || this.p.dead) return
    const at=this.nearby()
    if(!at) return
    if(this.active && this.nearest(this.p,7)){this.emit('toast','Move clear of the machines first');return}
    this.pin=null
    if(at.kind==='relay'){
      this.stage++
      this.p.hp=100
      this.p.fear=this.command=0
      this.anchor={x:this.p.x,z:this.p.z}
      this.spawn()
      if(this.stage===relays.length) this.panel='end'
      this.emit('relay',this.stage)
      this.emit('save')
    }else if(at.kind==='log'){
      this.record=at
      this.records.push(logs.indexOf(at))
      this.panel='log'
      this.p.hp=100
      this.emit('save')
    }else{
      this.panel=at.kind
      this.selection=this.p.gear
      this.rook.special=0
      this.rook.attack=0
      Object.assign(this.rook,{x:at.x-Math.sign(at.x)*1.45,z:at.z-.7})
      this.move(this.rook,0,0)
      this.rook.yaw=angle(this.rook,this.p)
    }
    this.emit('open',this.panel)
  }
  service(){
    if(this.panel==='bathroom'){
      if(!this.bag[this.selection]) return
      this.bag[this.selection]--
      Object.assign(this.p,{wet:0,soil:0,fear:0,gear:this.selection})
      this.emit('toast','Rook assisted  /  Clean suit equipped')
    }else if(this.panel==='pharmacy'){
      this.bag=[5,5,5]
      this.p.hp=100
      this.emit('toast','Medical supplies and health restored')
    }else return
    this.panel=''
    this.emit('save')
    this.emit('open','')
  }
  incoming(damage){
    const p=this.p
    if(p.inv){
      if(p.dodge && !p.perfect){
        p.perfect=true
        p.fear=Math.max(0,p.fear-18)
        this.command=Math.max(0,this.command-3)
        this.emit('perfect',p)
      }
      return
    }
    p.hp=Math.max(0,p.hp-damage)
    p.fear=Math.min(100,p.fear+17)
    p.hurt=1
    p.inv=.52
    this.emit('hurt',p)
    if(!p.hp){p.dead=.001;p.attack=p.aim=0}
  }
  shockwave(dt){
    const boss=this.enemies[0]
    if(this.stage!==bossStage || !this.active || boss?.dead){this.pulse=null;return}
    this.pulseDelay-=dt
    if(this.pulseDelay<=0){
      this.pulseDelay=5.5
      this.pulse={x:boss.x,z:boss.z,t:0,r:0,passed:false}
      this.emit('toast','Evade the shockwave')
      this.emit('warn',boss)
    }
    const pulse=this.pulse
    if(!pulse)return
    pulse.t+=dt
    if(pulse.t<1.1)return
    pulse.r=(pulse.t-1.1)*12
    const gap=distance(pulse,this.p)-pulse.r
    if(!pulse.passed && gap<.38){
      pulse.passed=true
      if(gap>-.7 && this.obstruction(pulse,this.p,.05,1)===1)this.incoming(14)
    }
    if(pulse.r>12)this.pulse=null
  }
  step(dt,input){
    if(this.panel) return
    this.time+=dt
    const {p,rook}=this
    if(p.dead){
      p.dead=clamp(p.dead+dt*.72)
      if(p.dead===1){this.panel='dead'; this.emit('open','dead')}
      return
    }
    if(input.started) this.elapsed+=dt
    for(const key of ['cool','chain','command','queued']) this[key]=Math.max(0,(this[key]||0)-dt)
    for(const a of [p,rook,...this.enemies]) {
      a.cd=Math.max(0,a.cd-dt)
      a.hurt=clamp(a.hurt-dt*4)
      a.speed=0
      if(a.dead) a.dead=clamp(a.dead+dt*.95)
    }
    p.inv=Math.max(0,p.inv-dt)
    const mag=Math.min(1,Math.hypot(input.x,input.z))
    const stride=1-(p.wet*.00065+p.soil*.0011)
    // Only explicit taps buffer a follow-up. Releasing a held button stops fire.
    if(!p.attack && !p.cd && (input.swing || this.queued)) this.strike(input.yaw,input.lock)
    p.aim=clamp(p.aim+dt*(p.attack ? 1/(shotPhase*shotDuration) : this.chain>.55 ? 0 : -4))
    p.sprint=!!(mag && input.sprint && !p.aim && !p.dodge)
    if(p.dodge){
      p.dodge+=dt/.46
      this.move(p,-Math.sin(p.yaw)*dt*9,-Math.cos(p.yaw)*dt*9)
      if(p.dodge>=1) {p.dodge=0;p.perfect=false}
    }else if(mag){
      const speed=(p.sprint?7.7*gear[p.gear].pace:4.35-1.45*p.aim)*stride
      if(!p.aim) p.yaw+=turn(p.yaw,Math.atan2(-input.x,-input.z))*clamp(dt*16)
      const prev={x:p.x,z:p.z}
      this.move(p,input.x*dt*speed,input.z*dt*speed)
      p.speed=distance(p,prev)/dt
    }
    if(p.attack){
      const old=p.attack
      p.attack+=dt/shotDuration
      if(old<shotPhase){
        // Track a moving target until the actual firing frame, then hold through recoil.
        const target=this.pistolTarget()
        const yaw=target?angle(p,target):this.shotYaw
        p.yaw+=turn(p.yaw,yaw)*clamp((p.attack-old)/(shotPhase-old))
        p.aimPitch=target?Math.atan2(target.coreY-1.45,Math.max(1,distance(p,target))):0
        if(p.attack>=shotPhase) this.fire(target)
      }
      if(p.attack>=1){p.attack=0;p.cd=recovery;this.chain=.74}
    }
    if(mag){
      p.forward=-input.x*Math.sin(p.yaw)-input.z*Math.cos(p.yaw)
      p.strafe=input.x*Math.cos(p.yaw)-input.z*Math.sin(p.yaw)
    }
    if(!this.active&& !this.clear && this.stage<relays.length && (distance(p,relays[this.stage])<14 || this.nearest(p,11.5))){
      this.engage()
    }
    this.shockwave(dt)
    if(p.dead)return
    let pressure=0
    for(const e of this.enemies){
      if(e.dead)continue
      e.alert=this.active
      if(!this.active) continue
      const dp=distance(p,e)
      if(dp<6.5)pressure++
      if(e.attack){
        const old=e.attack
        e.attack+=dt/e.period
        if(old<.5 && e.attack>=.5 && dp<e.reach+.55 && this.obstruction(e,p,0,.88)===1){
          this.incoming(e.damage)
          if(p.dead)return
        }
        if(e.attack>=1){e.attack=0;e.cd=.75+e.index*.14}
      }else if(dp<e.reach && this.obstruction(e,p,0,.86)===1){
        e.yaw=angle(e,p)
        if(!e.cd){e.attack=.001;this.emit('warn',e)}
      }else this.approach(e,p,e.rate,dt,e.r)
      for(const a of [p,rook,...this.enemies]){
        if(a===e||a.dead) continue
        const d=distance(a,e)||.001,force=Math.min(.14,((a.r||.49)+e.r-d)*.5)
        if(force>0)this.move(e,(e.x-a.x)*force/d,(e.z-a.z)*force/d,e.r)
      }
    }
    this.fright(dt,pressure)
    rook.special=Math.max(0,rook.special-dt)
    const mark=this.active&&this.nearest(rook,19)
    if(rook.attack){
      const old=rook.attack
      rook.attack+=dt/(rook.special?.54:.85)
      if(old<.5&&rook.attack>=.5){
        this.emit('heavy',rook)
        for(const e of this.enemies) if(distance(rook,e)<(rook.special?5.8:3.1)+e.r && this.obstruction(rook,e,0,.86)===1) this.damage(e,rook.special?94:72,rook)
      }
      if(rook.attack>=1){rook.attack=0;rook.cd=rook.special?.06:.42}
    }else if(mark && distance(mark,rook)<2+mark.r){
      rook.yaw=angle(rook,mark)
      if(!rook.cd)rook.attack=.001
    }else if(mark){
      this.approach(rook,mark,rook.special?12:6.2,dt)
    }else if(input.started && (distance(p,rook)>3.6 || distance(p,rook)<1.2 || p.speed>1)){
      const slot={x:p.x+2.4*Math.cos(input.yaw)-1.9*Math.sin(input.yaw),z:p.z-2.4*Math.sin(input.yaw)-1.9*Math.cos(input.yaw)}
      if(distance(rook,slot)>.48)this.approach(rook,slot,clamp(distance(rook,slot)*2.5,1,9),dt)
    }else if(!this.active) rook.yaw+=turn(rook.yaw,p.yaw)*dt*3
    if(distance(p,rook)>16){
      Object.assign(rook,{x:p.x+1.8,z:p.z+1.1})
      this.move(rook,0,0)
    }
    if(!this.active) p.hp=Math.min(100,p.hp+dt*2)
  }
}
