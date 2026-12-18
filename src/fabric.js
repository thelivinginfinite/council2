import * as T from 'three'

// The two halves of the travel map are the back and front of the garment.
// R and G store the arrival times of water and pigment. B is local porosity.
export async function loadFabric() {
  const loader = new T.TextureLoader()
  const [travel, twill] = await Promise.all([
    loader.loadAsync(new URL('./assets/wicking.png', import.meta.url).href),
    loader.loadAsync(new URL('./assets/twill.png', import.meta.url).href)
  ])
  travel.flipY = false
  twill.wrapS = twill.wrapT = T.RepeatWrapping
  twill.anisotropy = 4

  return function fitFabric(mesh, sample = false) {
    const source = mesh.material
    const material = new T.MeshPhysicalMaterial({
      map: source.map, normalMap: source.normalMap, normalScale: source.normalScale,
      emissive: source.emissive, emissiveMap: source.emissiveMap,
      color: source.color, vertexColors: source.vertexColors, side: source.side,
      roughness: source.roughness, metalness: source.metalness,
      clearcoat: 1, sheen: 1, sheenColor: 0x524e46, sheenRoughness: .83
    })
    mesh.material = material
    if (sample) material.defines.SWATCH = 1
    const condition = new T.Vector4()
    material.onBeforeCompile = shader => {
      shader.uniforms.condition = { value: condition }
      shader.uniforms.travelMap = { value: travel }
      shader.uniforms.twillMap = { value: twill }
      const common = 'uniform vec4 condition; varying vec4 clothPos;\n'
      shader.vertexShader = common + 'attribute float _fabric;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', vertex)
      shader.fragmentShader = common + fragment + shader.fragmentShader
        .replace('#include <metalnessmap_fragment>', coloring)
        .replace('#include <clearcoat_normal_fragment_maps>', relief)
        .replace('#include <lights_physical_fragment>', finish)
    }
    return (water, pigment, gear = 0, drying = 0) => {
      condition.set(Math.pow(water / 100, .7), Math.pow(pigment / 100, .68), gear, drying)
    }
  }
}

const vertex = /* glsl */ `
#include <begin_vertex>
#ifdef SWATCH
  clothPos = vec4(position.xy + vec2(0., .87), .12, 1.);
#else
  // Bind space keeps the wet front continuous across UV seams, including
  // mirrored panels. Straps and hard parts have zero fabric weight.
  clothPos = vec4(position, _fabric);
  vec3 d = (position - vec3(0., .945, .125)) / vec3(.14, .085, .09);
  float padding = condition.z == 2. ? .012 : condition.z * .005;
  transformed.z += padding * exp(-dot(d, d));
#endif
`

const fragment = /* glsl */ `
uniform sampler2D travelMap, twillMap;

// Apply heights in metres to the deformed tangent plane. The same fibres
// produce a much smaller slope under a continuous film of water.
vec3 textileNormal(vec3 N, vec3 pos, float height) {
  vec3 x = dFdx(pos), y = dFdy(pos);
  vec3 a = cross(y, N), b = cross(N, x);
  float det = dot(x, a);
  vec3 gradient = dFdx(height) * a + dFdy(height) * b;
  return normalize(N - sign(det) * gradient / max(abs(det), 1.e-10));
}
`
const coloring = /* glsl */ `
#include <metalnessmap_fragment>
vec3 p = clothPos.xyz;
vec2 coords = vec2(p.x / .42 + .5, (1.14 - p.y) / .56);
vec2 sheet = clamp(coords, .005, .995) * vec2(.5, 1.);
vec3 field = texture2D(travelMap, sheet).rgb;
float cloth = clothPos.w;
vec3 indicator = vec3(0.);
#ifndef SWATCH
  float back = smoothstep(-.018, .062, p.z);
  vec3 front = texture2D(travelMap, sheet + vec2(.5, 0.)).rgb;
  field = mix(front, field, back);
  // The light trouser panels end at the top of the armored boots.
  cloth *= smoothstep(.57, .63, p.y) * (1. - smoothstep(1.09, 1.125, p.y));
  #endif
  // Equipment indicators are mounted on the buckle and the back plate.
  #ifndef SWATCH
  float row = (p.z > 0. ? (p.y - 1.398) / .014 : (p.y - 1.018) / .008) + 1.;
  float level = floor(row + .5);
  float edge = max(abs(p.x) / .019, abs(row - level) / .28);
  float aa = clamp(fwidth(edge), .01, 1.) * .5;
  if (level >= 0. && level <= condition.z)
    indicator = vec3(1.4,.64,.14) * (1. - smoothstep(1.-aa,1.+aa,edge));
#endif

vec2 surface = p.xy + p.z * vec2(.27,.16);
vec2 yarn = texture2D(twillMap, surface / .046).rg - .5;
float pores = field.b - .5;
float fleck = texture2D(twillMap, surface * 5.3).g - .5;
vec2 reach = condition.xy - field.rg * 1.3;
reach += .055 * fleck + .045 * yarn.y;
vec2 load = smoothstep(vec2(0.),vec2(.14),condition.xy) * cloth;

// Damp fibres advance beyond the surface film. Evaporation exposes the
// deposited pigment first at the fringe, then in the deeper valleys.
float fringe = smoothstep(-.106, .014, reach.x) * load.x;
float saturation = smoothstep(-.018, .32, reach.x + .06 * pores) * load.x;
float remaining = 1. - smoothstep(0., 1., condition.w * (1.7 - .7 * saturation));
float moisture = (.53 * fringe + .47 * saturation) * remaining;
float film = smoothstep(.1, .63, reach.x + .19 * pores + .13 * fleck) * load.x * remaining;
float wick = smoothstep(-.115,.062,reach.y + .09 * moisture) * load.y;
float pigment = smoothstep(-.025,.18,reach.y + .115 * pores) * load.y;
float rim = (1. - smoothstep(.005,.063,abs(reach.y - .018))) * load.y;
float deposit = clamp(.26 * wick + .71 * pigment + .28 * rim, 0., 1.);
vec3 dye = mix(vec3(.49,.275,.14),vec3(.32,.122,.047),pigment);
dye *= 1. + .66 * pores + .43 * fleck;
diffuseColor.rgb *= 1. + cloth * (.22 * yarn.x + .14 * yarn.y + .09 * pores);
diffuseColor.rgb = mix(diffuseColor.rgb, dye * (.19 + .63 * diffuseColor.rgb), deposit);
diffuseColor.rgb *= mix(vec3(1.), vec3(.25,.275,.30), moisture);
diffuseColor.rgb *= 1. - .16 * (fringe - saturation) * remaining;
metalnessFactor *= 1. - cloth;
roughnessFactor = mix(roughnessFactor, .77 + .14 * pores + .06 * yarn.x, cloth);
roughnessFactor = mix(roughnessFactor, .34 + .16 * pores, moisture);
`

const relief = /* glsl */ `
#include <clearcoat_normal_fragment_maps>
vec2 beadUV = surface / .113 + .027 * vec2(pores, fleck);
float beadHeight = texture2D(twillMap, beadUV).b;
float bead = smoothstep(.035, .24, beadHeight) * film;
float threads = (.00017*yarn.x + .00006*yarn.y) * cloth;
float sediment = .00028 * deposit * (.58 + pores);
normal = textileNormal(normal, -vViewPosition, threads * (1. - .58 * film) + sediment);
clearcoatNormal = textileNormal(normalize(mix(normal, nonPerturbedNormal, .56 * film)),
  -vViewPosition, .00014 * film + .00122 * beadHeight * film);
`

const finish = /* glsl */ `
#include <lights_physical_fragment>
totalEmissiveRadiance += indicator;
material.sheenColor *= cloth * (1. - .94 * moisture);
material.clearcoat = clamp(.065 * moisture + .58 * film + .65 * bead, 0., 1.);
material.clearcoatRoughness = max(.07, .32 - .12 * film - .13 * bead + .085 * pores);
material.clearcoatF0 = vec3(.021);
`
