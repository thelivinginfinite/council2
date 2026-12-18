import { clamp, gear, sites, logs, relays, distance, turn, angle } from './game.js'
import { Vector3 } from 'three'
import { labPanel } from './lab.js'
import { drawMap } from './map.js'

const $=id=>document.getElementById(id)
const icons={
  fear:'M3 10C2 4 7 1 12 6C17 1 22 4 21 10L20 12 M5 14L12 21L18 15 M1 12H7L10 8L13 16L16 12H23',
  wet:'M12 2C9 7 5 11 5 15A7 7 0 0 0 19 15C19 11 15 7 12 2ZM8 15Q8 18 11 18',
  soil:'M3 10L12 4L21 10L12 15ZM3 14L12 19L21 14M3 18L12 23L21 18',
  gear:'M2 5Q12 7 22 5L21 11Q16 11 14 19H10Q8 11 3 11ZM3 9Q12 11 21 9',
  pistol:'M2 5H22V10H14L12 14H8L6 20H2L5 10H2ZM5 10H14M9 10L8 14M6 5V3M20 5V3',
  dash:'M3 6H11L6 12L11 18H3M10 3L19 12L10 21M16 3L24 12L16 21',
  rook:'M2 4L9 7L12 14L15 7L22 4L19 11L16 13L12 21L8 13L5 11ZM12 1L13.5 5L12 8L10.5 5Z',
  mouse:'M12 1Q5 1 5 8V15A7 7 0 0 0 19 15V8Q19 1 12 1ZM5 10H19M12 2V10M9 4V8M7 6V8',
  wc:'M7 4H7.1M17 4H17.1M3 14L6 8H8L11 14H9V21H5V14ZM14 14V8H20V14H19V21H15V14Z',
  pharmacy:'M9 2H15V9H22V15H15V22H9V15H2V9H9Z',
  log:'M5 3H19V21H5ZM8 8H16M8 12H16M8 16H13',
  map:'M2 6L9 3L15 6L22 3V18L15 21L9 18L2 21ZM9 3V18M15 6V21'
}
const svg=(name)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[name]}"/></svg>`
const button=(id,text,cls='',extra='')=>`<button data-action="${id}" class="${cls}" ${extra}>${text}</button>`
const heading=(hint,title)=>`<div class="eyebrow">${hint}</div><h1>${title}</h1>`
const time=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
const pos=new Vector3()
let messageUntil=0,lastDraw=0
function text(id,value){const el=$(id);if(el.textContent!==String(value))el.textContent=value}
export function makeUI(){
  $('status').innerHTML=[['fear','Fear'],['wet','Wetness'],['soil','Soiling']].map(([id,name])=>`
    <div class="meter ${id}">${svg(id)}<b>${name}</b><div class="gauge"><i id="${id}"></i></div><small id="${id}N"></small></div>`).join('')+
    `<div class="wear">${svg('gear')}<span id="wear"></span></div>`
  $('commands').innerHTML=[['order','rook','Rook','Q'],['dodge','dash','Evade','Space'],['attack','pistol','Fire',svg('mouse')]].map(([id,icon,name,key])=>button(id,`
    <span class="actionIcon">${svg(icon)}<i id="${id}Cd"></i></span><span class="actionText"><kbd>${key}</kbd>${name}</span>`,'command')).join('')
  let markers={}
  const marker=(id,html,cls='')=>{
    const m=document.createElement('div')
    m.className='marker '+cls
    m.innerHTML=html
    $('markers').appendChild(m)
    markers[id]=m
  }
  marker('objective','<div class="gem"><i></i></div><b id="meters"></b>','objective')
  marker('rook','<i></i>ROOK','ally')
  for(let i=0;i<5;i++) marker(i,'<div></div>','hostile')
  sites.forEach((s,i)=>marker('s'+i,svg(s.kind==='bathroom'?'wc':'pharmacy'),'poi '+s.kind))
  logs.forEach((l,i)=>marker('l'+i,svg('log'),'poi log'))
  const floaters=[]
  function damage(game,info){
    const label=document.createElement('div')
    label.className='damage '+(info.who===game.rook?'teal':'')
    label.textContent=info.amount
    $('markers').appendChild(label)
    floaters.push({at:{x:info.e.x+.6*Math.random()-.3,z:info.e.z},birth:game.time,label})
  }
  function update(game,camera,yaw){
    const p=game.p
    text('health',Math.ceil(p.hp))
    $('hp').style.width=p.hp+'%'
    $('hp').style.backgroundColor=p.hp<30?'#f15e45':''
    text('district',relays[game.stage]?.name || 'Minato liberated')
    text('mission',game.mission)
    const boss=game.enemies.find(e=>e.type==='warden')
    $('warden').hidden=!game.active || !boss || !!boss.dead
    if(boss)$('bossHp').style.width=100*boss.hp/boss.maxHP+'%'
    for(const key of ['fear','wet','soil']){
      $(key).style.width=p[key]+'%'
      text(key+'N',Math.ceil(p[key])+'%')
    }
    text('wear',gear[p.gear].name)
    text('orderCd',game.command?Math.ceil(game.command):'')
    $('orderCd').parentNode.classList.toggle('waiting',game.command>0)
    $('dodgeCd').parentNode.classList.toggle('waiting',game.cool>0)
    $('helper').classList.toggle('fade',game.elapsed>12||game.active)
    $('message').classList.toggle('show',performance.now()<messageUntil)
    const near=game.nearby()
    $('use').hidden=!near
    if(near && $('use').dataset.label!==near.name){
      $('use').dataset.label=near.name
      $('use').innerHTML='<kbd>E</kbd> '+near.name
    }
    if(performance.now()-lastDraw>45){
      drawMap($('map'),game,yaw)
      lastDraw=performance.now()
    }
    function place(el,pt,h,show,edge=false){
      if(!show){el.hidden=true;return}
      pos.set(pt.x,h,pt.z).project(camera)
      let x=pos.x*.5+.5,y=.5-pos.y*.5
      const outside=pos.z>1||pos.z< -1||x<.05||x>.95||y<.04||y>.95
      el.hidden=outside&&!edge
      if(el.hidden)return
      if(edge && outside){
        const delta=turn(yaw,angle(p,pt))
        x=delta<0?.93:.07
        y=.47
      }
      el.style.transform='translate3d('+Math.round(innerWidth*x)+'px,'+Math.round(innerHeight*y)+'px,0) translate(-50%,-100%)'
    }
    const target=game.target
    if(target) text('meters',Math.max(0,Math.round(distance(p,target)))+' m')
    place(markers.objective,target,3.4,!!target&&(!game.active || game.pin)&&distance(p,target)>3.15,true)
    place(markers.rook,game.rook,2.33,distance(p,game.rook)<13 && !game.active)
    for(let i=0;i<5;i++){
      const m=markers[i], e=game.enemies[i]
      place(m,e,e?.type==='warden'?4.45:2.36,e && !e.dead && e.type!=='warden' && game.active && distance(p,e)<21)
      if(e && !m.hidden){
        m.firstChild.style.width=e.hp/e.maxHP*100+'%'
        m.classList.toggle('warning',e.attack>0&&e.attack<.5)
      }
    }
    sites.forEach((s,i)=>place(markers['s'+i],s,2.35,distance(p,s)<12.5&&game.pin!==s))
    logs.forEach((l,i)=>place(markers['l'+i],l,1.85,distance(p,l)<14&&!game.records.includes(i)&&game.pin!==l))
    for(let i=floaters.length-1;i>=0;i--){
      const {at,birth,label}=floaters[i]
      const age=game.time-birth
      if(age>.8||age<0){label.remove();floaters.splice(i,1);continue}
      place(label,at,1.7+age*1.5,true)
      label.style.opacity=clamp(2-age*2.5)
    }
  }
  return {update,damage}
}
export function toast(message){
  messageUntil=performance.now()+2600
  text('message',message)
}
export function menu(g,settings){
  const panel=g.panel
  $('hud').hidden=!!panel
  const modal=$('modal')
  modal.hidden=!panel
  modal.className=panel
  if(!panel){modal.replaceChildren();return}
  const close=button('close','×','close','aria-label="Close"')
  const tools=button('close','Return to district','primary')
  let content=''
  if(panel==='fabric'){modal.innerHTML=labPanel();return}
  if(panel==='pause'){
    content=heading('Janis the Savage  /  Sector 07','Ashen Tide')+`
    <p>Fight alongside Rook to secure three relays and destroy the Warden guarding the command core. Evade as a strike lands to reduce fear and recharge Rook’s surge.</p>
    <div class="keylist">${[['WASD','Move'],['Drag / Arrows','Look'],['Shift','Sprint'],['Space','Evade'],['Click / J','Fire'],['E','Interact'],['Q','Rook surge'],['F','Lock on'],['M','Map'],['Wheel','Zoom']].map(([k,v])=>`<div><kbd>${k}</kbd> ${v}</div>`).join('')}</div>
    <p>Fear builds in combat. At 33% Janis starts wetting her suit. Above 66% she also soils it. Both slow movement. Call Rook to reduce fear. Use a bathroom to change and a pharmacy to refill.</p>
    <div class="options">${button('quality','Graphics · '+settings.quality)}${button('audio','Sound · '+(settings.audio?'On':'Off'))}${button('new','Restart')}</div>
    <div class="options">${button('close','Resume','primary')}${button('map','District map')}${button('fabric','Fabric lab')}</div>`
  }else if(panel==='new'){
    content=heading('Reset progress','New operation')+'<p>Clear this browser’s save and return to the southern gate?</p><div class="options">'+button('restart','Start over','primary')+button('pause','Cancel')+'</div>'
  }else if(panel==='map'){
    const locs=[...sites,...logs]
    content=`<div class="mapPaper"><canvas id="districtMap" width="860" height="860"></canvas><span>N ↑</span></div><div>${heading('District map   /   07','Minato')}
      <div class="routes">${button('route',`<i class="diamond"></i>${g.mission}`,'route '+(!g.pin?'selected':''))}
      ${locs.map((s,i)=>g.records.includes(i-4)?'':button('route'+i,svg(s.kind==='bathroom'?'wc':s.kind)+' '+(i>3?'Field record':s.name)+'<small>'+Math.round(distance(s,g.p))+' m</small>','route '+(s===g.pin?'selected':''))).join('')}</div>
      <p>Select a destination to track it. Field records ${g.records.length} / 3</p>
      ${tools}</div>`
  }else if(panel==='bathroom'){
    content=`<div class="doll"><canvas id="doll"></canvas>${button('turn','↻  Rotate model','rotate')}</div><div class="loadout">${heading('Bathroom  /  Rook assisting','Change gear')}
    <p>Wearing ${gear[g.p.gear].name.toLowerCase()}<br>Wetness ${Math.ceil(g.p.wet)}% &nbsp; · &nbsp; Soiling ${Math.ceil(g.p.soil)}%</p>
    ${gear.map(({name,shield},i)=>button('gear'+i,`${svg('gear')}<span>${name}<small>Absorption ${Math.round(shield*100)}%</small></span><b>×${g.bag[i]}</b>`,'piece '+(g.selection===i?'selected':''))).join('')}
    <p>${gear[g.selection].note} Rook helps Janis clean up and change.</p>
    ${button('equip',g.bag[g.selection]?'Change with Rook':'Restock at a pharmacy','primary',g.bag[g.selection]?'':'disabled')}</div>`
  }else if(panel==='pharmacy'){
    content=heading('Self-service  /  Supplies','Pharmacy')+'<p>Refill all protection supplies and restore Janis’s health.</p>'+
      gear.map(({name},i)=>`<div class="piece">${svg('gear')}<span>${name}</span><b>${g.bag[i]} / 5</b></div>`).join('')+button('equip','Restock all','primary')
  }else if(panel==='log'){
    content=heading('Field record   /   0'+g.records.length,g.record.name)+'<p>'+g.record.text+'</p>'+tools
  }else if(panel==='dead'){
    content=heading('Signal lost','Unit down')+'<p>Deploy from your last saved relay with full health.</p>'+button('retry','Retry from checkpoint','primary')
  }else if(panel==='end'){
    content=heading('Operation complete','Minato liberated')+`<p>The Warden falls silent. Far below the city, a train starts to move. Rook turns to Janis. “You hear that, Commander? We made it.”</p>
    <div class="report"><span>${time(g.elapsed)}<small>Time</small></span><span>${g.kills}<small>Defeated</small></span><span>${g.records.length} / 3<small>Records</small></span></div>
    ${button('close','Keep exploring','primary')}`
  }
  modal.innerHTML='<article>'+(!['dead','new'].includes(panel)?close:'')+content+'</article>'
  if(panel==='map') drawMap($('districtMap'),g,0,true)
}
