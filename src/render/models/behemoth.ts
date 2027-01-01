import * as THREE from 'three';
import { barrelPivot, box, cylinder, factionColors, mounted, registerModel, setRig } from '../models';
import { ownMount, tracks, wheels } from './units';

/*
 * Behemoth's models (game/behemoth.ts): the gun truck and the Flagship. Its
 * land cruiser is in models/ironclad.ts (the Ironclad shares it), its
 * marines are sprites in models/units.ts and its dry dock is in
 * models/buildings.ts.
 */

const DARK = 0x2b2b2e;
const METAL = 0x5d6066;
const GLASS = 0x9fe3ff;
/** Planked steel decks, as on the cruisers. */
const DECK = 0x6e665c;

// The gun truck: a bonneted truck with an open bed, a pom-pom on a pedestal in it behind a curved gun shield.
registerModel('gunTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.6, 0.6], 0.44, 0.44));
  root.add(box(1.9, 0.25, 0.84, METAL, 0, 0.5, 0)); // chassis
  root.add(box(0.45, 0.35, 0.7, primary, 0.72, 0.78, 0)); // bonnet
  root.add(box(0.5, 0.6, 0.82, primary, 0.25, 0.95, 0)); // cab
  root.add(box(0.06, 0.24, 0.66, GLASS, 0.5, 1.07, 0));
  root.add(box(1.0, 0.18, 0.86, secondary, -0.4, 0.715, 0)); // bed
  for (const z of [-0.4, 0.4]) root.add(box(0.96, 0.16, 0.04, primary, -0.4, 0.88, z)); // its sides
  const turret = new THREE.Group();
  turret.position.set(-0.4, 0.84, 0);
  turret.add(cylinder(0.08, 0.12, 0.4, 8, DARK, 0, 0.16, 0)); // pedestal, down into the bed
  turret.add(box(0.22, 0.22, 0.26, METAL, 0.05, 0.34, 0)); // the yoke the gun pitches in
  const gun = barrelPivot('gunTruck', turret);
  gun.add(box(0.36, 0.16, 0.16, DARK, 0.1, 0, 0)); // breech
  gun.add(box(0.5, 0.06, 0.06, DARK, 0.5, 0, 0)); // barrel
  gun.add(box(0.08, 0.08, 0.08, METAL, 0.7, 0, 0)); // its flash hider
  gun.add(box(0.06, 0.3, 0.46, primary, 0.2, 0.03, 0)); // gun shield
  root.add(turret);
  return setRig(root, { turret, ...mounted('gunTruck', root, turret, [gun]) });
});

// The Flagship: a land battleship twice a cruiser's length on long tracks, a ram bow, A and B turrets forward (B raised
// on a barbette to fire over A), a tall bridge with a tripod mast and a spotting top, two funnels, Y turret aft, and a
// pom-pom on each beam by the funnels. The cruisers' boot-topping stripe, and an admiral's pennant at the masthead.
registerModel('flagship', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(6.8, 0.7, 0.7, 0.95));
  root.add(box(7.0, 0.78, 2.1, primary, 0, 0.95, 0)); // hull
  root.add(box(7.02, 0.1, 2.12, secondary, 0, 1.3, 0)); // stripe
  root.add(box(6.7, 0.12, 1.96, DECK, 0, 1.41, 0)); // deck
  root.add(box(0.7, 0.66, 1.4, primary, 3.8, 1.0, 0)); // bow
  root.add(box(0.5, 0.4, 0.6, METAL, 4.3, 0.85, 0)); // the ram
  root.add(box(0.4, 0.6, 1.8, primary, -3.6, 1.02, 0)); // stern
  // B turret's barbette and the bridge tower.
  root.add(box(1.0, 0.45, 1.0, primary, 1.15, 1.695, 0));
  root.add(box(1.1, 1.2, 1.4, primary, -0.05, 2.07, 0)); // bridge
  root.add(box(1.16, 0.1, 1.46, secondary, -0.05, 2.72, 0));
  root.add(box(0.05, 0.16, 1.1, GLASS, 0.5, 2.5, 0));
  root.add(box(0.7, 0.5, 0.9, primary, -0.1, 2.98, 0)); // the compass platform on top
  // Tripod mast behind the bridge, a spotting top and the pennant.
  root.add(box(0.1, 1.9, 0.1, METAL, -0.45, 4.15, 0));
  for (const side of [-1, 1]) {
    const leg = box(0.07, 2.0, 0.07, METAL, -0.5 + side * 0.01, 3.5, side * 0.16);
    leg.rotation.x = side * 0.2;
    root.add(leg);
  }
  root.add(box(0.44, 0.24, 0.44, METAL, -0.45, 4.6, 0)); // spotting top
  root.add(box(0.5, 0.14, 0.03, secondary, -0.68, 5.0, 0)); // pennant
  // Two funnels, the second lower, clear of Y turret's guns.
  for (const [x, h] of [[-1.2, 1.5], [-1.95, 1.25]] as const) {
    root.add(cylinder(0.27, 0.3, h, 10, primary, x, 1.47 + h / 2, 0));
    root.add(cylinder(0.28, 0.28, 0.14, 10, DARK, x, 1.47 + h + 0.05, 0)); // the sooty top
    root.add(cylinder(0.31, 0.31, 0.1, 10, secondary, x, 1.47 + h * 0.7, 0)); // a band
  }
  // Three alike big turrets, each with twin guns.
  const body = (t: THREE.Group) => {
    t.add(box(1.1, 0.45, 1.0, primary, 0, 0.225, 0));
    t.add(box(0.5, 0.1, 0.7, secondary, -0.2, 0.5, 0));
    t.add(box(0.1, 0.12, 0.9, METAL, 0.42, 0.5, 0)); // rangefinder hood
  };
  const twin = (p: THREE.Group) => {
    for (const side of [-1, 1]) p.add(box(1.5, 0.12, 0.12, DARK, 0.75, 0, side * 0.2));
  };
  const turret = new THREE.Group();
  turret.position.set(2.3, 1.47, 0);
  body(turret);
  const gun = barrelPivot('flagship', turret);
  twin(gun);
  root.add(turret);
  const b = ownMount(root, 'flagship#b', body, twin);
  const y = ownMount(root, 'flagship#y', body, twin);
  // Pom-poms: a pedestal, a shield and a short barrel.
  const pedestal = (t: THREE.Group) => {
    t.add(cylinder(0.12, 0.16, 0.3, 8, DARK, 0, 0.15, 0));
  };
  const pom = (p: THREE.Group) => {
    p.add(box(0.3, 0.14, 0.16, DARK, 0.05, 0, 0));
    p.add(box(0.36, 0.05, 0.05, DARK, 0.35, 0, 0));
    p.add(box(0.05, 0.24, 0.36, primary, 0.15, 0.03, 0));
  };
  const port = ownMount(root, 'flagship#port', pedestal, pom);
  const starboard = ownMount(root, 'flagship#starboard', pedestal, pom);
  return setRig(root, { turret, ...mounted('flagship', root, turret, [gun]), mounts: [b, y, port, starboard] });
});
