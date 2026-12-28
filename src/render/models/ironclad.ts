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

// The Ironclad's own look for the crawlers, camps and yard it borrows from Nomad (Doctrine.looks): the same rigs and
// footprints, the turret where Nomad's is, but built like the Sovereign: a planked deck, a gabled press shed with a
// funnel and a die lamp over its doors, and a jib crane.
const LAMP = 0xffa630;

/** A crawler's press shed, sitting on a deck whose top is at `deckY`: hall, roof, doors, lamp and funnel. */
function pressShed(root: THREE.Group, primary: number, secondary: number, deckY: number): void {
  root.add(box(2.6, 1.1, 2.5, primary, -0.6, deckY + 0.55, 0)); // the press shed
  root.add(box(2.64, 0.1, 2.54, secondary, -0.6, deckY + 0.2, 0)); // riveted band
  root.add(gableRoof(2.72, 2.62, 0.55, METAL, deckY + 1.1));
  root.add(box(0.06, 0.8, 1.3, DARK, -1.93, deckY + 0.42, 0)); // its doors at the back
  root.add(box(0.06, 0.16, 0.34, METAL, -1.93, deckY + 0.96, 0)); // the lamp's socket over them
  const lamp = glowBox(0.06, 0.08, 0.1, LAMP);
  lamp.position.set(-1.98, deckY + 0.96, 0);
  root.add(lamp);
  root.add(cylinder(0.2, 0.24, 1.2, 8, DARK, -0.1, deckY + 1.4, 0.7)); // funnel through the roof
}

registerModel('crawler@ironclad', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(4.2, 0.8, 0.8, 1.5));
  root.add(box(4.0, 0.6, 2.8, METAL, 0, 1.0, 0)); // chassis
  root.add(box(4.06, 0.12, 2.86, secondary, 0, 0.86, 0)); // boot-topping stripe
  root.add(box(3.9, 0.05, 2.7, DECK, 0, 1.325, 0)); // planked deck
  pressShed(root, primary, secondary, 1.35);
  root.add(box(0.14, 1.55, 0.14, METAL, 0.85, 2.12, -1.05)); // crane post
  root.add(box(2.66, 0.12, 0.12, METAL, -0.43, 2.95, -1.05)); // the jib, laid back along the shed
  root.add(box(1.1, 0.8, 2.4, primary, 1.45, 1.7, 0)); // cab
  root.add(box(0.06, 0.3, 1.8, GLASS, 2.01, 1.85, 0));
  const turret = new THREE.Group();
  turret.position.set(1.45, 2.1, 0);
  turret.add(box(0.6, 0.3, 0.6, DARK, 0, 0.15, 0));
  const guns = barrelPivot('crawler', turret);
  for (const side of [-1, 1]) guns.add(box(0.6, 0.07, 0.07, DARK, 0.3, 0, side * 0.12));
  root.add(turret);
  return setRig(root, { turret, ...mounted('crawler', root, turret, [guns]) });
});

// Set up as a camp: the rig on its jacks, the shed's sides swung out as loading ramps, the jib raised over a stack of
// fresh hull plates, and lamp posts in the side's trim round its ground.
registerModel('bld:crawlerCamp@ironclad', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(4.0, 0.6, 2.8, METAL, 0, 0.75, 0)); // chassis, lowered
  g.add(box(4.06, 0.12, 2.86, secondary, 0, 0.6, 0));
  for (const x of [-1.7, 1.7]) for (const z of [-1.45, 1.45]) g.add(box(0.3, 0.6, 0.3, DARK, x, 0.3, z)); // jacks
  g.add(box(3.9, 0.05, 2.7, DECK, 0, 1.075, 0));
  pressShed(g, primary, secondary, 1.1);
  // Ramps swung down from the shed's sides to the ground.
  for (const side of [-1, 1]) {
    const ramp = box(2.2, 0.07, 1.5, DECK, -0.6, 0.62, side * 1.95);
    ramp.rotation.x = side * 0.62;
    g.add(ramp);
  }
  // The jib raised, and a stack of hull plates by the cab waiting for the press.
  g.add(box(0.14, 1.55, 0.14, METAL, 0.85, 1.87, -1.05));
  const jib = box(2.4, 0.12, 0.12, METAL, 0.2, 3.05, -1.05);
  jib.rotation.z = 0.55;
  g.add(jib);
  for (let i = 0; i < 3; i++) g.add(box(0.9 - i * 0.08, 0.1, 0.7 - i * 0.06, i % 2 ? METAL : 0x4a4d52, 2.7, 0.05 + i * 0.1, 1.9));
  g.add(box(1.1, 0.8, 2.4, primary, 1.45, 1.45, 0)); // cab
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    g.add(box(0.07, 1.1, 0.07, DARK, Math.cos(a) * 3.6, 0.55, Math.sin(a) * 3.6)); // lamp posts marking its ground
    g.add(box(0.14, 0.1, 0.14, secondary, Math.cos(a) * 3.6, 1.15, Math.sin(a) * 3.6));
  }
  const turret = new THREE.Group();
  turret.position.set(1.45, 1.85, 0);
  turret.add(box(0.6, 0.3, 0.6, DARK, 0, 0.15, 0));
  const guns = barrelPivot('bld:crawlerCamp', turret);
  for (const side of [-1, 1]) guns.add(box(0.6, 0.07, 0.07, DARK, 0.3, 0, side * 0.12));
  g.add(turret);
  return setRig(g, { turret, ...mounted('bld:crawlerCamp', g, turret, [guns]) });
});

// The yard: a slipway with a crawler hull half built on it, under a travelling gantry crane, and the sheds behind.
registerModel('bld:crawlerYard@ironclad', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(6.4, 0.25, 5.6, 0x77736c, 0, 0.12, 0)); // yard floor
  g.add(box(5.6, 0.1, 2.4, DECK, 0.2, 0.3, 0)); // the slipway
  g.add(box(3.4, 0.6, 2.0, METAL, 0.6, 0.65, 0)); // a hull on the slip, plates still going on
  g.add(box(1.4, 0.6, 2.04, secondary, -0.4, 1.25, 0));
  g.add(box(4.6, 2.2, 1.3, primary, -0.6, 1.35, 2.05)); // sheds either side
  g.add(box(4.6, 2.2, 1.3, primary, -0.6, 1.35, -2.05));
  g.add(gableRoof(4.7, 1.4, 0.5, METAL, 2.45).translateZ(2.05));
  g.add(gableRoof(4.7, 1.4, 0.5, METAL, 2.45).translateZ(-2.05));
  g.add(cylinder(0.25, 0.3, 1.8, 8, DARK, -2.3, 3.2, 2.05)); // a funnel on one shed
  // The gantry: legs on the shed roofs' ends, a girder across with the crab in the side's trim.
  for (const z of [-2.05, 2.05]) g.add(box(0.3, 1.6, 0.3, METAL, 1.9, 3.25, z));
  g.add(box(0.4, 0.4, 4.5, DARK, 1.9, 4.2, 0));
  g.add(box(0.6, 0.36, 0.6, secondary, 1.9, 3.82, 0.4));
  const lamp = glowBox(0.1, 0.08, 0.1, LAMP);
  lamp.position.set(1.9, 3.6, 0.4);
  g.add(lamp);
  return g;
});
