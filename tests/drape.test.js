import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { prepareDrape, drapeWeights } from '../src/drape.js'

function panel(top, bottom, sample = false) {
  const mesh = new T.Mesh(new T.PlaneGeometry(.3,top-bottom,2,1))
  mesh.geometry.translate(0,(top+bottom)/2,.1)
  prepareDrape(mesh,sample)
  return (gear,soil,wet=0,drying=0) => {
    drapeWeights(mesh.morphTargetInfluences,sample,gear,soil,wet,drying)
    return [1,4].map(i=>mesh.getVertexPosition(i,new T.Vector3()))
  }
}

test('protection changes depth while the waist stays anchored',()=>{
  const suit = panel(1.09,.9)
  const [waist,regular] = suit(0,0)
  const [,pullUp] = suit(1,0)
  const [,brief] = suit(2,0)
  const [anchor,loaded] = suit(2,100)
  assert.ok(regular.z < pullUp.z && pullUp.z < brief.z)
  assert.deepEqual(anchor,waist)
  assert.ok(loaded.y < brief.y-.025)
  assert.deepEqual(suit(0,0)[1],regular)
})

test('clips hold the swatch and evaporation removes only water weight',()=>{
  const sample = panel(.25,-.25,true)
  const [top,clean] = sample(0,0)
  const [anchor,wet] = sample(0,60,100)
  const [,dry] = sample(0,60,100,1)
  assert.deepEqual(anchor,top)
  assert.ok(wet.y < dry.y && dry.y < clean.y)
  assert.deepEqual(dry,sample(0,60)[1])
})
