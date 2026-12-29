import * as THREE from 'three';
import type { AnimState } from '../models';
import { barrelPivot, box, cylinder, factionColors, gableRoof, glowBox, mounted, registerModel, setRig } from '../models';
import { ownMount, tracks } from './units';

/*
 * The Ironclad's models (game/ironclad.ts): Behemoth's land cruiser, which
 * the Ironclad shares, the stamped tanks, and the Sovereign with its three
 * factory decks. Models registered as 'key~a', 'key~b' are variants for the
 * owner to pick from in the model viewer; the plain key is what battles use.
 */

const DARK = 0x2b2b2e;
const METAL = 0x5d6066;
const GLASS = 0x9fe3ff;
/** Planked steel decks. */
const DECK = 0x6e665c;
/** A burnt-out deck. */
const BURNT = 0x2a2623;
/**
 * The three lamps over a deck's doors, by what it's stamping (see deckLook in game/ironclad.ts), and where each sits
 * along the bar: one lit at a time, none while the deck retools.
 */
const DIE_LIGHT: Record<string, [number, number]> = { t: [0xffa630, 0.3], f: [0x5ad0ff, 0], r: [0xff4a3a, -0.3] };

// Behemoth's land cruiser, shared with the Ironclad: a land battleship on long tracks with a fore turret, a second turret
// raised behind it, a bridge, a funnel or two and an aft turret, all on a deck with a boot-topping stripe.
interface CruiserStyle {
  funnels: 1 | 2;
  mast: 'pole' | 'tripod';
  /** A ram bow, or a blunt armoured one. */
  bow: 'ram' | 'blunt';
}

function landCruiser(key: string, faction: number, style: CruiserStyle): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(4.0, 0.5, 0.55, 0.65));
  root.add(box(4.2, 0.6, 1.5, primary, 0, 0.75, 0)); // hull
  root.add(box(4.22, 0.08, 1.52, secondary, 0, 1.02, 0)); // stripe
  root.add(box(3.9, 0.1, 1.4, DECK, 0, 1.1, 0)); // deck
  if (style.bow === 'ram') {
    root.add(box(0.6, 0.55, 1.0, primary, 2.35, 0.8, 0));
    root.add(box(0.45, 0.35, 0.5, METAL, 2.75, 0.7, 0)); // the ram
  } else {
    root.add(box(0.45, 0.7, 1.46, METAL, 2.28, 0.8, 0)); // blunt armoured bow
  }
  root.add(box(0.3, 0.5, 1.3, primary, -2.2, 0.85, 0)); // stern
  // Superstructure: a barbette for the raised turret, the bridge, the funnels and the mast.
  root.add(box(0.7, 0.35, 0.7, primary, 0.55, 1.325, 0));
  root.add(box(0.7, 0.8, 1.0, primary, -0.25, 1.55, 0)); // bridge
  root.add(box(0.75, 0.08, 1.05, secondary, -0.25, 1.99, 0));
  root.add(box(0.04, 0.12, 0.8, GLASS, 0.115, 1.8, 0));
  // Two funnels: the second a little lower, clear of the aft turret's swing.
  const funnels: [number, number][] = style.funnels === 1 ? [[-0.85, 0.85]] : [[-0.72, 0.85], [-1.0, 0.7]];
  for (const [x, h] of funnels) {
    root.add(cylinder(0.19, 0.22, h, 8, primary, x, 1.15 + h / 2, 0));
    root.add(cylinder(0.2, 0.2, 0.12, 8, DARK, x, 1.15 + h + 0.04, 0)); // the sooty top
  }
  root.add(box(0.08, 1.0, 0.08, METAL, -0.35, 2.53, 0)); // mast
  if (style.mast === 'tripod') {
    for (const side of [-1, 1]) {
      const leg = box(0.05, 0.95, 0.05, METAL, -0.35 + side * 0.005, 2.48, side * 0.12);
      leg.rotation.x = side * 0.22;
      root.add(leg);
    }
    root.add(box(0.3, 0.16, 0.3, METAL, -0.35, 2.98, 0)); // spotting top
  } else {
    root.add(box(0.05, 0.05, 0.7, METAL, -0.35, 2.8, 0)); // yard
  }
  // Three alike turrets, each with twin guns.
  const body = (t: THREE.Group) => {
    t.add(box(0.8, 0.35, 0.75, primary, 0, 0.175, 0));
    t.add(box(0.35, 0.08, 0.5, secondary, -0.15, 0.39, 0));
  };
  const twin = (p: THREE.Group) => {
    for (const side of [-1, 1]) p.add(box(1.0, 0.08, 0.08, DARK, 0.5, 0, side * 0.14));
  };
  // Fore turret: the main weapon.
  const turret = new THREE.Group();
  turret.position.set(1.35, 1.15, 0);
  body(turret);
  const gun = barrelPivot(key, turret);
  twin(gun);
  root.add(turret);
  const mid = ownMount(root, `${key}#mid`, body, twin);
  const aft = ownMount(root, `${key}#aft`, body, twin);
  return setRig(root, { turret, ...mounted(key, root, turret, [gun]), mounts: [mid, aft] });
}

registerModel('landCruiser', (f) => landCruiser('landCruiser', f, { funnels: 1, mast: 'tripod', bow: 'ram' }));
registerModel('landCruiser~a', (f) => landCruiser('landCruiser~a', f, { funnels: 2, mast: 'pole', bow: 'ram' }));
registerModel('landCruiser~b', (f) => landCruiser('landCruiser~b', f, { funnels: 1, mast: 'pole', bow: 'blunt' }));

// The stamped hull: a cheap pressed-steel box on short tracks, a pressed bead along its sides and a stencilled plate
// at the back. The same hull carries a short cannon, twin flak or a rocket rack.
type HullStyle = 'box' | 'skirt' | 'wedge';

function stampedHull(root: THREE.Group, primary: number, secondary: number, style: HullStyle): void {
  root.add(...tracks(2.0, 0.35, 0.4, 0.5));
  root.add(box(1.9, 0.38, 0.95, primary, 0, 0.55, 0));
  root.add(box(1.5, 0.06, 0.98, secondary, -0.1, 0.62, 0)); // the pressed bead
  root.add(box(0.04, 0.18, 0.3, secondary, -0.96, 0.55, 0)); // stencilled plate
  if (style === 'wedge') {
    const glacis = box(0.55, 0.08, 0.93, METAL, 0.9, 0.62, 0);
    glacis.rotation.z = -0.45;
    root.add(glacis);
  } else root.add(box(0.25, 0.3, 0.97, METAL, 0.86, 0.5, 0)); // front plate
  if (style === 'skirt') for (const side of [-1, 1]) root.add(box(1.8, 0.25, 0.05, primary, 0, 0.45, side * 0.7));
}

function stampedTank(key: string, faction: number, style: HullStyle): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  stampedHull(root, primary, secondary, style);
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.74, 0);
  turret.add(box(0.75, 0.3, 0.7, primary, 0, 0.15, 0));
  turret.add(box(0.3, 0.08, 0.3, secondary, -0.12, 0.34, 0));
  const gun = barrelPivot(key, turret);
  gun.add(box(0.75, 0.12, 0.12, DARK, 0.375, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted(key, root, turret, [gun]) });
}
registerModel('stampedTank', (f) => stampedTank('stampedTank', f, 'box'));
registerModel('stampedTank~a', (f) => stampedTank('stampedTank~a', f, 'skirt'));
registerModel('stampedTank~b', (f) => stampedTank('stampedTank~b', f, 'wedge'));

registerModel('stampedFlak', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  stampedHull(root, primary, secondary, 'box');
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.74, 0);
  turret.add(box(0.7, 0.15, 0.7, DARK, 0, 0.075, 0)); // the ring
  for (const side of [-1, 1]) turret.add(box(0.5, 0.25, 0.05, primary, 0, 0.2, side * 0.3)); // side plates
  const guns = barrelPivot('stampedFlak', turret);
  guns.add(box(0.3, 0.3, 0.34, METAL, 0, 0, 0)); // breech, down onto the ring
  for (const side of [-1, 1]) guns.add(box(0.8, 0.07, 0.07, DARK, 0.4, 0, side * 0.13));
  root.add(turret);
  return setRig(root, { turret, ...mounted('stampedFlak', root, turret, [guns]) });
});

registerModel('stampedRocket', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  stampedHull(root, primary, secondary, 'box');
  const turret = new THREE.Group();
  turret.position.set(-0.2, 0.74, 0);
  turret.add(box(0.5, 0.15, 0.5, DARK, 0, 0.075, 0));
  turret.add(box(0.12, 0.25, 0.3, METAL, 0, 0.25, 0)); // bracket
  const rack = barrelPivot('stampedRocket', turret);
  rack.add(box(0.75, 0.36, 0.56, primary, 0.35, 0, 0));
  rack.add(box(0.04, 0.3, 0.5, DARK, 0.72, 0, 0)); // the tubes' mouths
  root.add(turret);
  return setRig(root, { turret, ...mounted('stampedRocket', root, turret, [rack]) });
});

// The Ironclad Sovereign: a land dreadnought on rows of road wheels. Bow guns in a turret on the prow, a bridge tower with a
// deck turret on its roof, then three factory halls along the hull, each with doors on both sides, a light bar over the
// doors in the colour of the die it's stamping with, a crane, and smokestacks. A knocked-out deck is a burnt shell.
interface SovereignStyle {
  roof: 'flat' | 'gable';
  stacks: number;
  /** Stack height. */
  tall: number;
  /** Armoured sponsons along the hull's sides. */
  sponsons: boolean;
}

/** Where the decks are along the hull (must match UnitDef.decks.at). */
const DECKS = [0.55, -1.1, -2.75];

function sovereign(key: string, faction: number, style: SovereignStyle): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  // Rows of road wheels under a skirt, and the track belt under them.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const w = cylinder(0.32, 0.32, 0.25, 10, DARK, -3.4 + i * 0.62, 0.32, side * 1.5);
      w.rotation.x = Math.PI / 2;
      root.add(w);
    }
    root.add(box(7.4, 0.12, 0.3, DARK, 0, 0.06, side * 1.5));
    root.add(box(7.2, 0.45, 0.12, METAL, 0, 0.55, side * 1.62));
  }
  root.add(box(7.0, 0.9, 3.0, primary, 0, 1.05, 0)); // hull
  root.add(box(1.0, 0.8, 2.4, METAL, 3.7, 1.0, 0)); // prow
  root.add(box(0.5, 0.4, 1.2, METAL, 4.3, 0.75, 0)); // ram
  root.add(box(0.5, 0.65, 2.8, primary, -3.7, 1.125, 0)); // stern
  root.add(box(7.05, 0.12, 3.04, secondary, 0, 1.45, 0)); // stripe
  root.add(box(7.0, 0.1, 2.9, DECK, 0, 1.55, 0)); // deck
  if (style.sponsons) for (const side of [-1, 1]) root.add(box(5.0, 0.5, 0.3, primary, -0.6, 1.2, side * 1.62));
  // Bow guns.
  const turret = new THREE.Group();
  turret.position.set(3.0, 1.6, 0);
  turret.add(box(1.1, 0.6, 1.2, primary, 0, 0.3, 0));
  turret.add(box(0.6, 0.1, 0.9, secondary, -0.2, 0.65, 0));
  const guns = barrelPivot(key, turret);
  for (const side of [-1, 1]) guns.add(box(1.6, 0.16, 0.16, DARK, 0.8, 0, side * 0.32));
  root.add(turret);
  // Bridge tower, a mast, and a deck turret on its roof.
  root.add(box(0.8, 1.6, 1.6, primary, 1.75, 2.4, 0));
  root.add(box(0.04, 0.18, 1.3, GLASS, 2.17, 2.95, 0));
  root.add(box(0.9, 0.1, 1.7, secondary, 1.75, 3.25, 0));
  root.add(box(0.1, 1.2, 0.1, METAL, 1.45, 3.9, 0));
  root.add(box(0.06, 0.06, 0.9, METAL, 1.45, 4.2, 0));
  const deckGun = (t: THREE.Group) => {
    t.add(box(0.4, 0.22, 0.4, DARK, 0, 0.11, 0));
    for (const side of [-1, 1]) t.add(box(0.5, 0.06, 0.06, DARK, 0.3, 0.14, side * 0.08));
  };
  const fore = ownMount(root, `${key}#fore`, deckGun);
  // The factory decks.
  const lights: Record<string, THREE.Object3D[]>[] = [];
  const scorch: THREE.Object3D[] = [];
  const jibs: THREE.Object3D[] = [];
  const intact: THREE.Object3D[][] = [];
  DECKS.forEach((x, i) => {
    const hall = new THREE.Group();
    root.add(hall);
    hall.add(box(1.5, 1.4, 2.8, primary, x, 2.3, 0));
    for (const side of [-1, 1]) {
      hall.add(box(0.9, 0.9, 0.04, DARK, x, 2.05, side * 1.42)); // doors, which drop like ramps
      hall.add(box(0.94, 0.14, 0.04, DARK, x, 2.62, side * 1.42)); // the lamp bar
    }
    const own: Record<string, THREE.Object3D[]> = {};
    for (const [die, [color, along]] of Object.entries(DIE_LIGHT)) {
      own[die] = [-1, 1].map((side) => {
        hall.add(box(0.2, 0.08, 0.03, METAL, x + along, 2.62, side * 1.455)); // the lamp, unlit
        const m = glowBox(0.22, 0.1, 0.05, color);
        m.position.set(x + along, 2.62, side * 1.455);
        m.visible = die === 't';
        hall.add(m);
        return m;
      });
    }
    lights.push(own);
    let top = 3.1;
    if (style.roof === 'gable') {
      const roof = gableRoof(1.5, 2.9, 0.6, secondary, 3.0);
      roof.position.x = x;
      hall.add(roof);
      top = 3.2;
    } else {
      hall.add(box(1.6, 0.1, 2.9, secondary, x, 3.05, 0));
      hall.add(box(0.5, 0.25, 1.2, primary, x, 3.2, 0)); // roof monitor
      hall.add(box(0.52, 0.08, 1.0, GLASS, x, 3.2, 0));
    }
    // Smokestacks on the right side of the roof (none on the last deck, where the aft gun turns).
    const stacks: THREE.Object3D[] = [];
    if (i < 2) {
      for (let s = 0; s < style.stacks; s++) {
        const sx = x + 0.45 - s * 0.5;
        stacks.push(cylinder(0.16, 0.2, style.tall, 8, METAL, sx, top + style.tall / 2 - 0.05, 0.95));
        stacks.push(cylinder(0.17, 0.17, 0.12, 8, DARK, sx, top + style.tall - 0.05, 0.95));
      }
      for (const s of stacks) hall.add(s);
    }
    // A crane on the left side of the roof, which swings while the deck retools.
    const mast = box(0.1, 0.8, 0.1, METAL, x - 0.35, top + 0.35, -0.85);
    hall.add(mast);
    const jib = new THREE.Group();
    jib.position.set(x - 0.35, top + 0.72, -0.85);
    jib.add(box(0.9, 0.07, 0.07, METAL, 0.45, 0, 0));
    jib.add(box(0.04, 0.3, 0.04, DARK, 0.82, -0.18, 0)); // its hook
    hall.add(jib);
    jibs.push(jib);
    intact.push(stacks);
    // Burnt out: a charred shell over the hall, shown once the deck's knocked out.
    const burnt = box(1.62, 1.5, 2.86, BURNT, x, 2.3, 0);
    burnt.visible = false;
    hall.add(burnt);
    scorch.push(burnt);
  });
  const aft = ownMount(root, `${key}#aft`, deckGun);
  let shown = '';
  return setRig(root, {
    turret,
    ...mounted(key, root, turret, [guns]),
    mounts: [fore, aft],
    decks(look: string, time: number) {
      for (let i = 0; i < DECKS.length; i++) {
        const c = look[i] ?? 't';
        if (c === '~') jibs[i].rotation.y = Math.sin(time * 1.6 + i) * 1.2;
        if (look === shown) continue;
        for (const [die, pair] of Object.entries(lights[i])) for (const m of pair) m.visible = c === die;
        scorch[i].visible = c === 'x';
        for (const s of intact[i]) s.visible = c !== 'x';
        jibs[i].rotation.z = c === 'x' ? -0.5 : 0;
        if (c !== '~') jibs[i].rotation.y = 0;
      }
      shown = look;
    },
  });
}

registerModel('sovereign', (f) => sovereign('sovereign', f, { roof: 'flat', stacks: 1, tall: 1.4, sponsons: false }));
registerModel('sovereign~a', (f) => sovereign('sovereign~a', f, { roof: 'gable', stacks: 2, tall: 1.9, sponsons: false }));
registerModel('sovereign~b', (f) => sovereign('sovereign~b', f, { roof: 'flat', stacks: 2, tall: 1.1, sponsons: true }));

// The stamped fighter: a stubby propeller monoplane pressed out of the same steel, with straight wings, a gun in each,
// a round engine cowl in the side's trim and a spinning propeller.
registerModel('stampedPlane', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(1.5, 0.3, 0.36, primary, -0.05, 0.3, 0)); // fuselage
  root.add(box(0.28, 0.34, 0.42, secondary, 0.78, 0.3, 0)); // engine cowl
  root.add(box(0.36, 0.16, 0.26, GLASS, 0.2, 0.5, 0)); // canopy
  root.add(box(0.5, 0.05, 2.3, primary, 0.15, 0.2, 0)); // wing, under the fuselage
  root.add(box(0.12, 0.06, 0.6, secondary, 0.15, 0.23, 0.82)); // wing-tip stripes
  root.add(box(0.12, 0.06, 0.6, secondary, 0.15, 0.23, -0.82));
  root.add(box(0.36, 0.04, 0.9, primary, -0.72, 0.33, 0)); // tailplane
  root.add(box(0.34, 0.36, 0.05, secondary, -0.72, 0.6, 0)); // fin
  for (const side of [-1, 1]) root.add(box(0.36, 0.05, 0.05, DARK, 0.42, 0.22, side * 0.55)); // wing guns
  const prop = new THREE.Group();
  prop.position.set(0.95, 0.3, 0);
  prop.add(box(0.06, 0.7, 0.07, DARK, 0, 0, 0));
  prop.add(box(0.06, 0.07, 0.7, DARK, 0.005, 0, 0));
  root.add(prop);
  const animate = (st: AnimState) => {
    prop.rotation.x += 40 * st.dt;
  };
  return setRig(root, { ...mounted('stampedPlane', root, null), bank: 0.6, flies: true, animate });
});

// The Ironclad's own look for the crawlers, camps and yard it borrows from Nomad (Doctrine.looks). Same rigs and
// footprints (the turret where Nomad's is), built like a one-deck Sovereign: road wheels under a skirt, a hull with a
// metal prow, the trim stripe and a planked deck; one factory hall with doors in its sides, the lamp bar over them, a
// flat roof with a glass monitor, a smokestack and a roof crane; and a little bridge forward carrying the gun.
const LAMP = DIE_LIGHT.t[0];

/** Road wheels under a skirt, each side, for a rig `length` long with its wheels `gap` out and their middles at `y`. */
function roadWheels(root: THREE.Group, length: number, gap: number, y: number, belt: boolean): void {
  const n = 6;
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const w = cylinder(0.3, 0.3, 0.22, 10, DARK, -length / 2 + 0.35 + (i * (length - 0.7)) / (n - 1), y, side * gap);
      w.rotation.x = Math.PI / 2;
      root.add(w);
    }
    if (belt) root.add(box(length + 0.1, 0.1, 0.28, DARK, 0, 0.05, side * gap));
    root.add(box(length - 0.1, 0.4, 0.1, METAL, 0, y + 0.32, side * (gap + 0.13))); // skirt
  }
}

/** The rig's hull from `bottom` up, with its prow, stern, stripe and deck; returns the deck's top. */
function ironHull(root: THREE.Group, primary: number, secondary: number, bottom: number): number {
  root.add(box(4.0, 0.7, 2.6, primary, 0, bottom + 0.35, 0)); // hull
  root.add(box(0.6, 0.6, 2.0, METAL, 2.25, bottom + 0.3, 0)); // prow
  root.add(box(0.3, 0.5, 2.4, primary, -2.1, bottom + 0.35, 0)); // stern
  root.add(box(4.04, 0.12, 2.64, secondary, 0, bottom + 0.65, 0)); // stripe
  root.add(box(3.9, 0.1, 2.5, DECK, 0, bottom + 0.75, 0)); // deck
  return bottom + 0.8;
}

/** The factory hall on a deck whose top is at `d`, centred at x = -0.6; `ramps` drops its doors down as ramps. */
function rigHall(root: THREE.Group, primary: number, secondary: number, d: number, ramps: boolean): void {
  const x = -0.6;
  root.add(box(2.0, 1.0, 2.4, primary, x, d + 0.5, 0));
  for (const side of [-1, 1]) {
    if (ramps) {
      const ramp = box(0.8, 0.05, 1.0, DECK, x, d * 0.5, side * 1.62);
      ramp.rotation.x = side * Math.atan2(d, 0.9);
      root.add(ramp);
      root.add(box(0.8, 0.7, 0.03, DARK, x, d + 0.35, side * 1.215)); // the open doorway
    } else root.add(box(0.8, 0.7, 0.04, DARK, x, d + 0.35, side * 1.22)); // doors
    root.add(box(0.84, 0.12, 0.04, DARK, x, d + 0.8, side * 1.22)); // the lamp bar
    for (const [, along] of Object.values(DIE_LIGHT)) root.add(box(0.2, 0.08, 0.03, METAL, x + along, d + 0.8, side * 1.245));
    const lamp = glowBox(0.22, 0.1, 0.05, LAMP); // lit for tank hulls
    lamp.position.set(x + DIE_LIGHT.t[1], d + 0.8, side * 1.245);
    root.add(lamp);
  }
  root.add(box(2.1, 0.1, 2.5, secondary, x, d + 1.05, 0)); // roof
  root.add(box(0.5, 0.22, 1.0, primary, x, d + 1.2, 0)); // roof monitor
  root.add(box(0.52, 0.08, 0.8, GLASS, x, d + 1.2, 0));
  root.add(cylinder(0.15, 0.18, 1.1, 8, METAL, x - 0.65, d + 1.6, 0.75)); // smokestack
  root.add(cylinder(0.16, 0.16, 0.1, 8, DARK, x - 0.65, d + 2.15, 0.75));
  root.add(box(0.08, 0.7, 0.08, METAL, x + 0.55, d + 1.4, -0.8)); // crane mast
}

/** The bridge forward, its top at `d` + 0.7, where the turret sits. */
function rigBridge(root: THREE.Group, primary: number, secondary: number, d: number): void {
  root.add(box(1.1, 0.7, 2.2, primary, 1.35, d + 0.35, 0));
  root.add(box(1.15, 0.06, 2.25, secondary, 1.35, d + 0.68, 0));
  root.add(box(0.04, 0.18, 1.8, GLASS, 1.92, d + 0.45, 0));
}

function rigTurret(root: THREE.Group, key: string, y: number): { turret: THREE.Group; guns: THREE.Group } {
  const turret = new THREE.Group();
  turret.position.set(1.45, y, 0);
  turret.add(box(0.6, 0.3, 0.6, DARK, 0, 0.15, 0));
  const guns = barrelPivot(key, turret);
  for (const side of [-1, 1]) guns.add(box(0.6, 0.07, 0.07, DARK, 0.3, 0, side * 0.12));
  root.add(turret);
  return { turret, guns };
}

registerModel('crawler@ironclad', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  roadWheels(root, 4.2, 1.25, 0.3, true);
  const d = ironHull(root, primary, secondary, 0.6);
  rigHall(root, primary, secondary, d, false);
  const jib = box(0.78, 0.06, 0.06, METAL, -0.44, d + 1.75, -0.8); // the jib, laid back over the roof
  root.add(jib);
  rigBridge(root, primary, secondary, d);
  const { turret, guns } = rigTurret(root, 'crawler', 2.1);
  return setRig(root, { turret, ...mounted('crawler', root, turret, [guns]) });
});

// Set up as a camp: the rig let down on its jacks, the hall's doors dropped as ramps, its jib swung out over a stack of
// fresh hull plates, and bollards capped in the trim round its ground.
registerModel('bld:crawlerCamp@ironclad', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  for (const x of [-1.6, 1.6]) for (const z of [-1.0, 1.0]) g.add(box(0.3, 0.4, 0.3, DARK, x, 0.2, z)); // jacks
  roadWheels(g, 4.2, 1.25, 0.42, false);
  const d = ironHull(g, primary, secondary, 0.35);
  rigHall(g, primary, secondary, d, true);
  const jib = new THREE.Group(); // swung out and up from the mast's head
  jib.position.set(-0.05, d + 1.72, -0.8);
  jib.rotation.set(0, 0.6, 0.35);
  jib.add(box(1.4, 0.06, 0.06, METAL, 0.66, 0, 0));
  jib.add(box(0.04, 0.4, 0.04, DARK, 1.3, -0.2, 0)); // its hook
  g.add(jib);
  for (let i = 0; i < 3; i++) g.add(box(0.9 - i * 0.08, 0.1, 0.7 - i * 0.06, i % 2 ? METAL : 0x4a4d52, 2.9, 0.05 + i * 0.1, -1.9)); // hull plates
  rigBridge(g, primary, secondary, d);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    g.add(box(0.16, 0.5, 0.16, METAL, Math.cos(a) * 3.6, 0.25, Math.sin(a) * 3.6)); // bollards marking its ground
    g.add(box(0.2, 0.08, 0.2, secondary, Math.cos(a) * 3.6, 0.53, Math.sin(a) * 3.6));
  }
  const { turret, guns } = rigTurret(g, 'bld:crawlerCamp', 1.85);
  return setRig(g, { turret, ...mounted('bld:crawlerCamp', g, turret, [guns]) });
});

// The yard: a slipway with a rig half built on it, its frames still bare at the back, between two factory halls like
// the Sovereign's (lamp bars over doors facing the slip, monitors and smokestacks on the roofs), and a gantry crane.
registerModel('bld:crawlerYard@ironclad', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(6.4, 0.25, 5.6, 0x77736c, 0, 0.125, 0)); // yard floor
  g.add(box(5.4, 0.08, 2.2, DECK, 0.3, 0.29, 0)); // the slipway
  g.add(box(3.0, 0.6, 1.8, primary, 0.8, 0.63, 0)); // the rig on the slip
  g.add(box(3.04, 0.1, 1.84, secondary, 0.8, 0.86, 0));
  g.add(box(0.5, 0.45, 1.4, METAL, 2.5, 0.56, 0)); // its prow, on already
  for (const x of [-0.45, -0.05]) g.add(box(0.08, 0.6, 1.9, METAL, x, 1.23, 0)); // bare frames
  for (const side of [-1, 1]) {
    const z = side * 2.05;
    g.add(box(4.6, 2.0, 1.3, primary, -0.4, 1.25, z)); // hall
    g.add(box(4.7, 0.1, 1.4, secondary, -0.4, 2.3, z)); // roof
    for (const x of [-1.6, 0.6]) {
      g.add(box(1.0, 0.25, 0.6, primary, x, 2.45, z)); // roof monitors
      g.add(box(1.02, 0.08, 0.4, GLASS, x, 2.45, z));
      g.add(box(0.9, 1.0, 0.04, DARK, x, 0.75, side * 1.38)); // doors onto the slip
      g.add(box(0.94, 0.14, 0.04, DARK, x, 1.42, side * 1.38)); // lamp bar
      const lamp = glowBox(0.22, 0.1, 0.05, LAMP);
      lamp.position.set(x + DIE_LIGHT.t[1], 1.42, side * 1.415);
      g.add(lamp);
    }
    g.add(cylinder(0.2, 0.24, 1.6, 8, METAL, -2.35, 3.1, z)); // smokestack
    g.add(cylinder(0.21, 0.21, 0.12, 8, DARK, -2.35, 3.92, z));
    g.add(box(0.25, 2.6, 0.25, METAL, 2.4, 1.55, side * 2.0)); // gantry legs
  }
  g.add(box(0.35, 0.35, 4.5, DARK, 2.4, 3.0, 0)); // the gantry's girder
  g.add(box(0.6, 0.3, 0.6, secondary, 2.4, 2.69, 0.3)); // its crab
  g.add(box(0.05, 0.8, 0.05, DARK, 2.4, 2.15, 0.3)); // and hook
  return g;
});
