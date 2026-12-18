# Janis the Savage · Ashen Tide

[Play the game](https://thelivinginfinite.github.io/council2/)

Lead Janis and Rook through Minato, a deserted waterfront district. Activate the relays at Shinbashi Crossing, East Viaduct and West Market to expose the Warden at Minato Terminal. Press **E** at each gold beacon once its guards fall. Check the district map for three optional field records.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Move and sprint | WASD and Shift |
| Look and zoom | Drag the mouse or use arrow keys, scroll to zoom |
| Pistol | Click to fire, hold J for repeated shots |
| Fabric lab | V or choose Fabric lab from the pause menu |
| Evade | Space and a direction |
| Lock onto an enemy | F |
| Call Rook's surge | Q |
| Use a relay, enter a bathroom, restock or read a record | E |
| District map and waypoint selection | M |
| Pause, change graphics or sound, restart | Esc |

On touchscreens, play in landscape. Use the left stick to move, drag the view to turn, and tap the action icons. Push the stick to the edge to sprint. Tap the minimap to track a destination.

Rook attacks automatically. His surge increases hammer damage and reduces fear. Evading an incoming hit reduces fear and shortens his cooldown. When the Warden charges its pulse, dodge through the expanding ring.

Fear increases in battle. At 33% Janis begins to wet her suit. Above 66% she can also soil it. Both conditions slow movement and persist after the fight. A bathroom change with Rook resets both meters. Choose between regular underwear, pull-ups and heavy-duty briefs. More protection slightly reduces sprint speed. Pharmacies replenish supplies and health.

Progress is local to your browser. Relays set checkpoints. Equipment changes, pharmacy visits and field records also save inventory and progress. Use **Esc → Restart** to begin a new run.

## Local development

Use Node.js 24 and a WebGL 2 browser. Install with `npm ci`, start with `npm run dev` and run the simulation tests with `npm test`. The game uses Three.js, procedural geometry and textures, skeletal animation and Web Audio. Sound starts on the first interaction. All runtime assets are served locally.

Janis uses [a self-contained GLB](src/assets/motoko.glb) converted from `motoko/generic_item.mesh.ascii` and its textures. Gameplay and the equipment preview share the model with separate poses. The rig faces −Z, with limb segments along local −Y. Keep the `_FABRIC` attribute for suit effects. The [sidearm](src/assets/sidearm.glb) uses the grip and rear slide from the holstered pistol in `motoko/motoko.blend`. The hidden parts were reconstructed. The pistol targets one enemy within 23 metres and walls block shots.

## Fabric lab

Press **V** or append `?fabric` to the game URL. Switch between the hanging sample and the suit, drag to rotate, scroll to zoom and move the light to inspect highlights. Adjust wetness and stain independently, then increase drying to see the surface sheen fade while pigment remains. Play the cycle for an automatic comparison. The lab leaves the game meters unchanged.

Select **On suit** to compare regular underwear, pull-ups and heavy-duty briefs. Staining increases the sag on both samples. Evaporation removes the weight of the moisture while deposited material continues to weigh the fabric down. **Clean** resets the fabric while preserving the selected fit. **Match game** also restores your equipped fit.

The shader samples baked liquid and pigment spread maps and a twill texture. Run `node tools/bake-fabric.mjs` to regenerate `src/assets/wicking.png` and `src/assets/twill.png`.

## Testing GitHub Pages

Run `npm run build` and `npm run preview`. With Chrome installed, run `npm run test:browser` from a second terminal. Pass a URL after `--` to check a deployed copy. The build uses relative asset paths so it works under a repository subdirectory.

The Pages workflow runs the simulation tests and publishes only `dist/` on pushes to `main`. The repository's Pages source is GitHub Actions. License notices for Three.js, Barlow Condensed and Manrope are in [public/licenses](public/licenses/).
