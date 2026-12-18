import assert from 'node:assert/strict'
import test from 'node:test'
import { Game, distance, gear, logs, pistolRange, relays, sites } from '../src/game.js'

const dt = 1 / 60
const idle = { started: true, yaw: 0, x: 0, z: 0 }
function advance(game, frames, input = {}) {
  const controls = { ...idle, ...input }
  for (let i = 0; i < frames; i++) game.step(dt, controls)
}
const place = (actor, { x, z }) => Object.assign(actor, { x, z })
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} should be close to ${b}`)
const reload = save => new Game([], undefined, save)

test('Janis and Rook can finish the campaign with player inputs and keep exploring', () => {
  // Traverse the central avenue and the gap between the two eastern blocks.
  // The route uses normal movement, pistol shots and orders. No direct damage or warps.
  const blocks = [
    { x: 24.5, z: -24, w: 19.63, d: 24.63, h: 24 },
    { x: 24.5, z: -63.5, w: 19.63, d: 7.63, h: 29 }
  ]
  const activated = [], checkpoints = []
  let janisDamage = 0, rookDamage = 0
  const game = new Game(blocks, (event, value) => {
    if (event === 'relay') activated.push(value)
    if (event === 'save') checkpoints.push(game.snapshot())
    if (event === 'hit') {
      if (value.who === game.rook) rookDamage += value.amount
      if (value.who === game.p) janisDamage += value.amount
    }
  })
  for (let i = 0; i < 60 * 180 && !game.panel; i++) {
    const { p, stage } = game
    if (game.nearby()?.kind === 'relay') {
      assert.ok(game.clear)
      game.interact()
      continue
    }
    let waypoint = relays[stage]
    if (stage === 1 && p.z > -45.4 && p.x < 12) waypoint = { x: 0, z: -46 }
    if (stage === 2 && p.x > -41) waypoint = { x: -43, z: -45 }
    if (stage === 3 && p.z > -70) waypoint = { x: -43, z: -72 }
    const d = distance(p, waypoint)
    const x = d > .3 ? (waypoint.x - p.x) / d : 0
    const z = d > .3 ? (waypoint.z - p.z) / d : 0
    const enemy = game.nearest(p, 4.1)
    if (enemy && game.active && !game.command) game.order()
    game.step(dt, { ...idle, x, z, sprint: true, swing: !!enemy })
  }
  assert.equal(game.panel, 'end')
  assert.deepEqual(activated, [1, 2, 3, 4])
  assert.equal(game.kills, relays.reduce((n, relay) => n + relay.wave.length, 0))
  assert.ok(rookDamage > janisDamage && janisDamage > 0)
  assert.deepEqual(checkpoints.map(c => c.stage), activated)
  for (const save of checkpoints) {
    const continued = reload(save)
    assert.deepEqual(continued.snapshot(), save)
    assert.equal(distance(continued.p, save.anchor), 0)
    assert.equal(continued.enemies.length, relays[save.stage]?.wave.length ?? 0)
  }
  const after = reload(checkpoints.at(-1))
  advance(after, 60, { x: 1 })
  assert.ok(after.p.x > after.anchor.x)
  assert.equal(after.active, false)
  assert.equal(after.panel, '')
})

test('distress crosses two independent thresholds, persists on the suit and slows movement', () => {
  const game = new Game()
  game.active = true
  game.p.fear = 32
  game.fright(dt, 0)
  assert.equal(game.p.wet, 0)
  game.p.fear = 33
  game.fright(dt, 0)
  assert.ok(game.p.wet > 0)
  assert.equal(game.p.soil, 0)
  game.p.fear = 66
  game.fright(dt, 0)
  assert.ok(game.p.soil > 0)
  for (let i = 0; i < 1500; i++) game.fright(dt, 2)
  const p = game.p
  assert.deepEqual([p.fear, p.wet, p.soil], [100, 100, 100])
  game.active = false
  game.fright(10, 0)
  assert.deepEqual([p.fear, p.wet, p.soil], [0, 100, 100])
  advance(game, 1, { x: 1 })
  const clean = new Game()
  advance(clean, 1, { x: 1 })
  assert.ok(p.speed < clean.p.speed)
})

test('all three loadouts affect both absorption and sprint speed', () => {
  const effects = gear.map((item, index) => {
    const game = new Game()
    game.p.gear = index
    advance(game, 1, { sprint: true, x: 1 })
    game.p.fear = 100
    game.active = true
    game.fright(1, 1)
    near(game.p.wet, 10 * (1 - item.shield))
    near(game.p.soil, 7.6 * (1 - item.shield))
    return game.p
  })
  assert.equal(effects.length, 3)
  for (const stat of ['wet', 'soil', 'speed']) {
    assert.ok(effects[0][stat] > effects[1][stat] && effects[1][stat] > effects[2][stat])
  }
})

test('bathrooms consume one item, block empty choices and pharmacies refill every supply', () => {
  const game = new Game()
  const bathroom = sites.find(s => s.kind === 'bathroom')
  place(game.p, bathroom)
  Object.assign(game.p, { wet: 50, soil: 30, fear: 80 })
  game.interact()
  assert.equal(game.panel, 'bathroom')
  assert.ok(distance(game.rook, bathroom) < 2)
  const paused = game.snapshot()
  advance(game, 60, { z: -1, swing: true })
  assert.deepEqual(game.snapshot(), paused)
  assert.equal(distance(game.p, bathroom), 0)
  game.selection = 2
  game.service()
  assert.equal(game.panel, '')
  assert.deepEqual(game.bag, [3, 2, 0])
  assert.deepEqual([game.p.wet, game.p.soil, game.p.fear, game.p.gear], [0, 0, 0, 2])
  game.p.wet = 29
  game.interact()
  game.service()
  assert.equal(game.panel, 'bathroom')
  assert.equal(game.p.wet, 29)
  assert.equal(game.bag[2], 0)
  game.selection = 1
  game.service()
  assert.deepEqual(game.bag, [3, 1, 0])
  assert.equal(game.p.gear, 1)
  place(game.p, sites.find(s => s.kind === 'pharmacy'))
  game.p.hp = 26
  game.interact()
  game.service()
  assert.deepEqual(game.bag, [5, 5, 5])
  assert.equal(game.p.hp, 100)
})

test('a nearby enemy prevents a supply stop, and Rook can calm Janis once per cooldown', () => {
  const game = new Game()
  place(game.p, sites[0])
  place(game.enemies[0], { x: game.p.x + 2, z: game.p.z })
  game.active = true
  game.interact()
  assert.equal(game.panel, '')
  game.p.fear = 77
  game.order()
  assert.ok(game.command > 0 && game.rook.special > 0)
  const reduced = game.p.fear
  assert.ok(reduced < 77)
  game.order()
  assert.equal(game.p.fear, reduced)
})

test('a wall blocks attacks, movement and the camera but allows sliding along its face', () => {
  const game = new Game([{ x: 0, z: 15, w: 8, d: .2, h: 2 }])
  const target = { x: 0, z: 11 }
  near(game.obstruction(game.p, target, 0), (19 - 15.1) / 8)
  assert.equal(game.obstruction(game.p, target, 0, 3), 1)
  advance(game, 60, { z: -1, sprint: true })
  near(game.p.z, 15.46)
  advance(game, 15, { x: Math.SQRT1_2, z: -Math.SQRT1_2 })
  near(game.p.z, 15.46)
  assert.ok(game.p.x > .5)
  game.evade(0, -1)
  advance(game, 32)
  near(game.p.z, 15.46)
  const enemy = place(game.enemies[0], { x: game.p.x, z: 14 })
  assert.equal(game.nearest(game.p, 3), null)
  game.strike()
  advance(game, 25)
  assert.equal(enemy.hp, enemy.maxHP)
  game.move(game.p, 300, -300)
  assert.deepEqual([game.p.x, game.p.z], [53, -84])
})

test('evading prevents an incoming hit and briefly locks out another evade', () => {
  const game = new Game()
  game.active = true
  Object.assign(game.enemies[0], { x: 0, z: 17.2, attack: .499 })
  game.evade(1, 0)
  advance(game, 30)
  assert.equal(game.p.hp, 100)
  assert.ok(game.p.x > 3)
  game.evade(1, 0)
  assert.equal(game.p.dodge, 0)
  advance(game, 25)
  game.evade(1, 0)
  assert.ok(game.p.dodge > 0)
})

test('one tap fires once, a late tap chains, and releasing held fire stops the combo', () => {
  const shots = []
  const game = new Game([], event => {
    if (event === 'shot') shots.push(game.p.combo)
  })
  // Keydown starts aiming immediately. The same key can remain down for a frame.
  game.strike()
  advance(game, 1, { swing: true })
  advance(game, 120)
  assert.deepEqual(shots, [0])

  game.strike()
  advance(game, 14)
  assert.ok(game.p.attack > 0)
  game.strike()
  advance(game, 120)
  assert.deepEqual(shots, [0, 0, 1])

  advance(game, 53, { swing: true })
  advance(game, 120)
  assert.deepEqual(shots.slice(3), [0, 1, 2])
  assert.equal(game.p.aim, 0)
})

test('a shot favors a visible threat ahead and alerts the wave at range without lunging', () => {
  const shots = []
  const game = new Game([], (event, value) => {
    if (event === 'shot') shots.push(value)
  })
  const front = place(game.enemies[0], { x: 0, z: 5 })
  const side = place(game.enemies[1], { x: -11, z: 13 })
  game.strike()
  advance(game, 5)
  assert.equal(game.active, false)
  assert.equal(shots.length, 0)
  assert.ok(game.p.aim > 0 && game.p.aim < 1)
  advance(game, 1)
  near(game.p.aim, 1)
  assert.deepEqual(shots, [{ x: 0, y: front.coreY, z: 5, blocked: false }])
  assert.equal(game.active, true)
  assert.ok(front.hp < front.maxHP)
  assert.equal(side.hp, side.maxHP)
  assert.equal(distance(game.p, game.anchor), 0)
})

test('lock overrides automatic aim and movement becomes strafing during fire', () => {
  const game = new Game()
  const front = place(game.enemies[0], { x: 0, z: 12 })
  const side = place(game.enemies[1], { x: 9, z: 19 })
  advance(game, 6, { swing: true, lock: side, z: -1, sprint: true })
  assert.equal(front.hp, front.maxHP)
  assert.ok(side.hp < side.maxHP)
  assert.ok(game.p.aimPitch < 0)
  assert.ok(game.p.strafe < -.9)
  assert.ok(game.p.z < 19 && game.p.speed > 0 && !game.p.sprint)
})

test('a wall appearing in the line of fire stops the tracer and cancels a locked hit', () => {
  const shots = []
  const game = new Game([{ x: 0, z: 15, w: 1, d: .2, h: 2 }], (event, point) => {
    if (event === 'shot') shots.push(point)
  })
  const target = place(game.enemies[0], { x: 2, z: 5 })
  game.strike(0, target)
  advance(game, 4)
  assert.ok(game.p.yaw < 0)
  target.x = 0
  advance(game, 2)
  assert.equal(target.hp, target.maxHP)
  assert.equal(shots.length, 1)
  assert.ok(shots[0].blocked)
  near(shots[0].x, 0)
  near(shots[0].z, 15.1)
})

test('open-air misses respect range and a dodge cancels a shot during aim', () => {
  const shots = []
  const game = new Game([], (event, point) => {
    if (event === 'shot') shots.push(point)
  })
  const edge = place(game.enemies[0], { x: 0, z: game.p.z - pistolRange - .1 })
  game.enemies = [edge]
  game.strike()
  advance(game, 20)
  assert.deepEqual(shots, [{ x: 0, y: 1.45, z: game.p.z - pistolRange, blocked: false }])
  assert.equal(edge.hp, edge.maxHP)
  game.strike()
  advance(game, 4)
  game.evade(1, 0)
  advance(game, 30)
  assert.equal(game.p.aim, 0)
  assert.equal(shots.length, 1)
})

test('lethal damage opens the defeat panel and the previous checkpoint is usable', () => {
  const game = new Game()
  const save = game.snapshot()
  game.p.hp = 1
  game.active = true
  Object.assign(game.enemies[0], { x: 0, z: 17.2, attack: .499 })
  advance(game, 95)
  assert.equal(game.p.hp, 0)
  assert.equal(game.panel, 'dead')
  const retry = reload(save)
  assert.equal(retry.p.hp, 100)
  assert.equal(retry.panel, '')
  assert.equal(retry.p.dead, 0)
})

test('a checkpoint keeps collected records, suit and inventory independent of future changes', () => {
  const game = new Game()
  place(game.p, logs[0])
  game.interact()
  assert.equal(game.panel, 'log')
  Object.assign(game.p, { gear: 1, wet: 16, soil: 7 })
  const save = JSON.parse(JSON.stringify(game.snapshot()))
  const resumed = reload(save)
  assert.deepEqual(resumed.snapshot(), save)
  place(resumed.p, logs[0])
  assert.equal(resumed.nearby(), null)
  place(resumed.p, sites.find(s => s.kind === 'bathroom'))
  resumed.interact()
  resumed.service()
  place(resumed.p, logs[1])
  resumed.interact()
  assert.deepEqual(resumed.records, [0, 1])
  assert.deepEqual(save.records, [0])
  assert.deepEqual(save.bag, [3, 2, 1])
  assert.deepEqual(save.suit, { gear: 1, wet: 16, soil: 7 })
})

test('reloading before activating a relay preserves partial kills and a cleared wave', () => {
  const game = new Game()
  game.damage(game.enemies[0], 1000, game.rook)
  const partial = reload(game.snapshot())
  assert.equal(partial.clear, false)
  assert.ok(partial.enemies[0].dead)
  for (const e of partial.enemies) partial.damage(e, 1000, partial.p)
  assert.equal(partial.kills, relays[0].wave.length)
  const cleared = reload(partial.snapshot())
  assert.equal(cleared.clear, true)
  assert.equal(cleared.nearest(), null)
  place(cleared.p, relays[0])
  cleared.interact()
  assert.equal(cleared.stage, 1)
  assert.ok(cleared.enemies.every(e => !e.dead))
})

test('malformed or unknown saves fall back to a playable new game', () => {
  const fresh = new Game().snapshot()
  for (const save of [
    { v: 1, stage: 1 }, { ...fresh, v: 9, stage: 2 }, { ...fresh, stage: 9 },
    { ...fresh, bag: [-1, 0, 2] }, { ...fresh, records: [99] },
    { ...fresh, suit: { gear: 3, wet: 0, soil: 0 } }
  ]) assert.deepEqual(reload(save).snapshot(), fresh)
})

test('the Warden pulse gives a warning, hits once and rewards a timed evade', () => {
  for (const evade of [false, true]) {
    const game = new Game()
    game.stage = relays.length - 1
    game.spawn()
    game.active = true
    game.pulseDelay = 0
    game.p.fear = 80
    game.command = 6
    const boss = game.enemies[0]
    place(game.p, { x: boss.x + 3, z: boss.z })
    for (let i = 0; i < 66; i++) game.shockwave(dt)
    assert.equal(game.p.hp, 100)
    assert.ok(game.pulse)
    if (evade) game.evade(1, 0)
    for (let i = 0; i < 70; i++) game.shockwave(dt)
    assert.equal(game.pulse, null)
    assert.equal(game.p.hp, evade ? 100 : 86)
    assert.equal(game.command, evade ? 3 : 6)
  }
})
