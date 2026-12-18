import { bossStage, relays } from './game.js'
// The district score, wind, and combat sounds are synthesized in Web Audio.
// No network or autoplay dependency. Each row is a bar of eight eighth notes.
// Bass, two sustained voices and a felt-piano melody, all in MIDI note numbers.
const score = [
  [38,53,57, [69,0,76,0,0,74,72,0]],
  [34,53,62, [69,0,0,0,65,0,64,0]],
  [41,52,60, [65,0,69,0,72,0,0,0]],
  [36,52,55, [0,67,0,0,0,64,62,0]],
  [31,53,58, [62,0,0,65,0,69,70,0]],
  [33,53,62, [69,0,0,0,0,64,65,0]],
  [34,53,57, [62,0,60,0,0,57,0,0]],
  [33,55,60, [59,0,0,60,0,0,64,0]],
  [38,53,60, [69,0,0,76,0,77,74,0]],
  [34,53,62, [72,0,0,0,69,0,65,0]],
  [41,52,57, [64,0,0,65,0,69,0,0]],
  [36,52,55, [67,0,62,0,0,0,60,0]],
  [31,53,58, [58,0,65,0,0,69,0,0]],
  [38,53,57, [69,0,0,0,64,65,0,0]],
  [34,53,62, [65,0,0,64,0,60,0,0]],
  [33,52,55, [57,0,0,0,0,0,0,0]]
]
const pitch = n => 440 * 2 ** ((n-69)/12)
const random = (lo,hi) => lo + Math.random()*(hi-lo)
const clamp = v => Math.min(1, Math.max(0,v))

export function createAudio() {
  let ctx, master, music, effects, noise, wind, strings, keys
  let enabled = true, paused = false, pauseTimer, unavailable = false
  let listener, yaw = 0, tick = 0, nextNote = 0, tension = 0
  let step = 0, boot = 1, heart = 0, lastWarn = -1, lastHit = -1, hits = 0
  let ringUntil = 0, confirmOnResume = false

  function bus(target, level) {
    const node = ctx.createGain()
    node.gain.value = level
    node.connect(target)
    return node
  }

  function stereo(destination,pan) {
    if (!pan || !ctx.createStereoPanner) return destination
    const node=ctx.createStereoPanner()
    node.pan.value=Math.max(-1,Math.min(1,pan))
    node.connect(destination)
    return node
  }

  function setup() {
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -13
    limiter.ratio.value = 5
    limiter.knee.value = 10
    limiter.attack.value = .003
    limiter.release.value = .19
    limiter.connect(ctx.destination)
    master = bus(limiter,0)
    music = bus(master,.81)
    effects = bus(master,1)

    // A short wash of stereo reflections shared by all voices. Early silence
    // separates the attack of each note from the decaying sound of the street.
    const room = ctx.createConvolver()
    const sr = ctx.sampleRate
    const impulse = ctx.createBuffer(2, Math.ceil(sr*2.15), sr)
    for (let i=0;i<2;i++) {
      const data = impulse.getChannelData(i)
      let filtered=0
      for(let j=Math.ceil(.024*sr);j<data.length;j++) {
        filtered = .61*filtered + .39*random(-1,1)
        data[j] = filtered * (1-j/data.length)**3.2
      }
    }
    room.buffer=impulse
    room.connect(master)
    music.connect(bus(room,.48))
    effects.connect(bus(room,.17))
    const waveform = harmonics => ctx.createPeriodicWave(
      new Float32Array(harmonics.length), Float32Array.from(harmonics))
    strings = waveform([0,1,.315,.145,.048,.032,.021,.019,.008])
    keys = waveform([0,1,.24,.062,.025,.012])

    noise = ctx.createBuffer(1, Math.ceil(4.73*sr), sr)
    const samples = noise.getChannelData(0)
    for(let i=0;i<samples.length;i++) samples[i]=random(-1,1)
    wind = [-1,1].map(s=>{
      const src=ctx.createBufferSource(), filter=ctx.createBiquadFilter()
      src.buffer=noise
      src.loop=true
      src.playbackRate.value=1+.168*s
      filter.type='bandpass'
      filter.Q.value=.75
      filter.frequency.value=252
      src.connect(filter)
      filter.connect(bus(stereo(master,.66*s),.147))
      src.start(0,random(0,3))
      return filter
    })
    nextNote=ctx.currentTime+.065
  }

  // Keep an unlocked context through muting, suspend it after a short fade on
  // pause, and avoid a second initialization on subsequent input gestures.
  function route() {
    if(!master) return
    clearTimeout(pauseTimer)
    const audible = enabled && !paused
    const t = ctx.currentTime
    const tail=paused && enabled ? Math.max(0,ringUntil-t) : 0
    master.gain.cancelScheduledValues(t)
    master.gain.setTargetAtTime(audible ? .74 : 0,t+tail,audible ? .085 : tail ? .11 : .024)
    if(audible && ctx.state!=='running') ctx.resume().catch(()=>{})
    if(paused) pauseTimer=setTimeout(()=>{
      if(paused && ctx.state==='running') ctx.suspend().catch(()=>{})
    },tail ? 1000*tail+600 : 180)
    if(!paused && confirmOnResume) {
      confirmOnResume=false
      if(enabled) bell(t+.055,67,.036)
    }
  }
  function unlock() {
    if(unavailable) return
    if (!ctx) {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
      if(!Audio) return
      try {
        ctx=new Audio({latencyHint:'interactive'})
        setup()
      } catch {
        unavailable=true
        master=null
        ctx?.close().catch(()=>{})
        return
      }
      route()
    } else if(enabled && !paused && ctx.state!=='running') route()
  }
  function enable(value) {
    enabled=!!value
    route()
  }
  function suspend(value) {
    if(paused===!!value) return
    paused=!!value
    route()
  }

  // Envelopes and pitch bends are scheduled on the audio clock, independent
  // of rendering speed. A finite release prevents clicks on source stop.
  function envelope(source,out,at,length,volume,attack,pan) {
    const gain=bus(stereo(out,pan),0)
    const peak=at+Math.min(attack,length*.72)
    gain.gain.setValueAtTime(0,at)
    gain.gain.linearRampToValueAtTime(volume,peak)
    gain.gain.exponentialRampToValueAtTime(.00001,at+length)
    source.connect(gain)
  }
  function tone(at,hz,volume,length,pan=0,wave='sine',to=hz,attack=.004,out=effects) {
    const src=ctx.createOscillator()
    if(typeof wave==='string') src.type=wave
    else src.setPeriodicWave(wave)
    src.frequency.setValueAtTime(hz,at)
    if(to!==hz) src.frequency.exponentialRampToValueAtTime(to,at+length*.75)
    envelope(src,out,at,length,volume,attack,pan)
    src.start(at)
    src.stop(at+length+.005)
  }
  function air(at,hz,to,volume,length,pan=0,attack=.006,q=.74) {
    const src=ctx.createBufferSource(), filter=ctx.createBiquadFilter()
    src.buffer=noise
    src.loop=true
    filter.type='bandpass'
    filter.Q.value=q
    filter.frequency.setValueAtTime(hz,at)
    filter.frequency.exponentialRampToValueAtTime(to,at+length*.82)
    src.connect(filter)
    envelope(filter,effects,at,length,volume,attack,pan)
    src.start(at,random(0,4))
    src.stop(at+length+.003)
  }
  function bell(at,n,volume,pan=0,out=effects) {
    const f=pitch(n)
    tone(at,f,volume,3.97,pan,keys,f,.012,out)
    tone(at,f*2.004,volume*.23,1.76,pan,'sine',f*2,.018,out)
    tone(at,f*4.016,volume*.092,.67,pan,'sine',f*4,.008,out)
  }
  function bar(at,beat,drive) {
    const [bass,mid,top,melody] = score[Math.floor(beat/8)%score.length]
    const i=beat%8
    if(!i){
      tone(at,pitch(bass),.057,5.7,0,strings,pitch(bass),.49,music)
      for (const s of [-1,1]) {
        const hz=pitch(s<0 ? mid : top)
        tone(at,hz,.019,5.3,.38*s,strings,hz*1.002,.86,music)
        tone(at,hz*.997,.014,5.5,-.48*s,'sine',hz*.996,.95,music)
      }
    }
    if(melody[i]) {
      bell(at,melody[i],(i===0 ? .061 : .047)*(1-drive*.29),.24*Math.sin(.83*beat),music)
    }
    if (drive>.06 && [0,3,4,6].includes(i)) {
      const hz=pitch(bass+(i===3 ? 12 : i===6 ? 7 : 0))
      const level=(i===0 ? .096 : .056)*drive
      tone(at,hz*1.14,level,.85,.18,strings,hz,.01,music)
      tone(at,135,level*.83,.29,-.22,'sine',49,.008,music)
    }
  }

  function position(point) {
    if(!listener || !point || point.x==null) return [0,1]
    const dx=point.x-listener.x, dz=point.z-listener.z
    const d=Math.hypot(dx,dz)
    return [.77*(dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(d,2), 1/(1+.109*d)]
  }
  function event(name,data) {
    if(!master || !enabled || ctx.state==='closed') return
    if(paused) {
      if(name==='open' && !data) confirmOnResume=true
      return
    }
    const t=ctx.currentTime+.004
    const [pan,level]=position(data?.e || data)
    switch(name){
      case 'shot':
        // Keep the report close to the player. Only the impact is spatialized.
        air(t,random(3950,4650),765,.58,.117,.04,.001,.48)
        air(t+.001,834,128,.72,.28,.04,.002,.51)
        tone(t,random(167,183),.235,.23,.04,'triangle',43,.001)
        air(t+.047,2850,738,.14,.103,.11,.001,1.4)
        air(t+.097,974,105,.14,.42,-.31,.005,.61)
        break
      case 'dodge':
        air(t,1820,170,.245,.47,-.14,.051)
        air(t+.095,367,896,.13,.35,.29,.089)
        tone(t+.026,188,.061,.39,0,'sine',55,.021)
        break
      case 'order':
        air(t,518,3512,.135,.42,pan,.119)
        ;[62,69,74].forEach((n,i)=>bell(t+i*.072,n,.053,pan*.52))
        break
      case 'heavy':
        tone(t,143,.234*level,.73,pan,'sine',32)
        air(t,675,98,.54*level,.57,pan)
        if(data.special) tone(t,392,.072*level,.88,pan,'triangle',74)
        break
      case 'hit': {
        if(t-lastHit>.052) hits=0
        lastHit=t
        if(++hits>3) break
        const weight=level/Math.sqrt(hits)
        const base=(data.amount>40 ? 356 : 498)*random(.94,1.06)
        air(t,3612,524,.383*weight,.183,pan,.002)
        tone(t,167,.147*weight,.28,pan,'triangle',55)
        for(const [partial,gain,duration] of [[1,.082,.46],[1.72,.047,.74],[2.816,.031,.33],[4.12,.018,.27]]) {
          tone(t,partial*base,weight*gain,duration,pan,'sine',partial*base*.982,.002)
        }
        break
      }
      case 'burst':
        air(t+.02,355,69,.82*level,.89,pan,.013)
        tone(t+.01,106,.154*level,.931,pan,'sine',29)
        for(let i=0;i<4;i++) {
          const at=t+.045+i*.043, x=pan+random(-.33,.33)
          air(at,random(1724,4129),810,.126*level,.131,x)
          tone(at,random(499,1385),.024*level,.25,x,'triangle',210)
        }
        break
      case 'warn': {
        if(t-lastWarn<.084) break
        lastWarn=t
        const hz=data.type==='warden' ? 145 : data.type==='guard' ? 286 : 442
        const length=data.period*.5
        tone(t,hz,.049*level,length,pan,'triangle',hz*1.836,length*.53)
        air(t,321,2213,.116*level,length,pan,length*.62,1.9)
        tone(t+length*.64,hz*2,.061*level,.172,pan,'sine',hz*2.33)
        break
      }
      case 'hurt':
        tone(t,164,.214,.56,0,'triangle',41)
        air(t,932,93,.51,.386)
        tone(t+.039,47,.12,.54)
        break
      case 'alert':
        tone(t,data===bossStage ? 82 : 123,.104,2.38,0,strings,55,.095)
        air(t,168,731,.25,1.15,0,.163)
        tone(t+.06,293,.043,1.4,0,'sine',207,.124)
        break
      case 'relay':
        if(data===relays.length) ringUntil=t+2.12
        ;(data===relays.length ? [50,57,62,69,74,76,81] : [57,62,69,76]).forEach((n,i)=>
          bell(t+i*.129,n,.071,.37*Math.sin(i)))
        break
      case 'open':
        if(data==='end') break
        ringUntil=t+(data==='dead' ? 1.28 : .163)
        if(data==='dead'){
          tone(t,146,.098,2.48,0,strings,49,.126)
          bell(t+.38,57,.049)
        } else {
          bell(t,data ? 72 : 67,.035)
          tone(t+.047,data ? 784 : 392,.021,.39)
        }
        break
      case 'toast':
        tone(t,554,.026,.317)
        tone(t+.05,659,.019,.344)
        break
    }
  }

  function update(dt,game,cameraYaw=game.p.yaw) {
    listener=game.p
    yaw=cameraYaw
    if(!master || paused || !enabled || ctx.state!=='running') return
    const t=ctx.currentTime, {p}=game
    const drive = game.active && !game.panel ? 1 : 0
    tension += (drive-tension)*(1-Math.exp(-dt*2.35))
    wind[0].frequency.setTargetAtTime(264+75*Math.sin(t*.497),t,.53)
    wind[1].frequency.setTargetAtTime(459+155*Math.sin(t*.314+1.35),t,.84)
    if(nextNote<t-.13) nextNote=t+.027
    while(nextNote<t+.186) {
      bar(nextNote,tick++,tension)
      nextNote+=.4167-.112*tension
    }
    if(game.panel || p.dead) return
    if(p.speed>.72 && !p.attack && !p.dodge) {
      const run = p.sprint ? 1 : clamp((p.speed-3.2)/3.5)
      step-=dt*(2.8+.9*run)
      if(step<=0) {
        step=1+Math.max(step,-.33)
        boot=-boot
        const volume=.82+.25*run
        tone(t,random(97,128),.052*volume,.163,boot*.123,'sine',53)
        air(t,random(572,922),164,.201*volume,.139,boot*.14)
        air(t+.023,random(1235,2109),487,.071*volume,.137,boot*.17)
      }
    } else step=.29
    if(p.fear>50 && !heart) {
      const stress=clamp((p.fear-50)/50)
      tone(t,91,.103*stress,.32,0,'sine',47,.028)
      tone(t+.132,84,.071*stress,.272,0,'sine',44,.024)
      heart=.89-.38*stress
    }
    heart=Math.max(0,heart-dt)
  }
  return {unlock,enable,update,event,suspend}
}
