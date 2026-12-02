// Things people do, really done (L2): at the city's street tech and at home, each action is a few steps the body acts
// out (a clip from the library or a hand-made pose), with what they hold in their hands, for a set time, and what it
// shows while it happens. Your own actions and everyone else's play the same way.
import * as THREE from 'three';

/**
 * The street tech (O1), step by step. `act` is a clip (use, pickup, kneel, crouch, push, hold, tap), `pose` a
 * hand-made pose (see avatars.js), `prop` what is in their hand, `ms` how long. `progress` shows a bar while the
 * steps run; `fx` is what the thing itself does (water from the fountain, a screen lighting up).
 */
export const STREET_ACTS = {
  fountain: { steps: [{ pose: 'sip', ms: 3200 }], fx: 'water', label: 'Having a drink' },
  vending: { steps: [{ act: 'tap', ms: 1300 }, { act: 'pickup', ms: 1500 }, { pose: 'drink', prop: 'can', ms: 2600 }], fx: 'screen', label: 'Buying a cold drink', keep: 'can' },
  bankKiosk: { steps: [{ act: 'tap', ms: 1600 }, { pose: 'screen', ms: 1600 }], fx: 'screen', label: 'At the bank kiosk' },
  infoKiosk: { steps: [{ act: 'tap', ms: 1400 }, { pose: 'screen', ms: 2400 }], fx: 'screen', label: 'Reading the city news' },
  phoneCharger: { steps: [{ act: 'use', ms: 1100 }, { pose: 'text', prop: 'phone', ms: 6500 }], fx: 'screen', progress: 'Charging your phone', label: 'Charging your phone' },
  evCharger: { steps: [{ act: 'crouch', ms: 1500 }, { pose: 'screen', ms: 2500 }], fx: 'screen', label: 'Reading the charger' },
  evChargerRide: { steps: [{ act: 'crouch', ms: 1600 }, { pose: 'text', prop: 'phone', ms: 5200 }, { act: 'crouch', ms: 1200 }], fx: 'screen', progress: 'Charging your ride', label: 'Charging your ride' },
  bikeDock: { steps: [{ act: 'tap', ms: 1100 }, { act: 'push', ms: 1700 }], fx: 'screen', label: 'Taking a share bike' },
  bikeDockReturn: { steps: [{ act: 'push', ms: 1500 }, { act: 'tap', ms: 900 }], fx: 'screen', label: 'Docking the share bike' },
  parcelLockers: { steps: [{ act: 'tap', ms: 1300 }, { act: 'use', ms: 1300 }], fx: 'screen', label: 'Checking for parcels' },
  defibrillator: { steps: [{ pose: 'screen', ms: 3200 }], label: 'Reading how it works' },
  hydrant: { steps: [{ act: 'crouch', ms: 2200 }], label: 'Looking at the hydrant' },
  recycling: { steps: [{ pose: 'carry', prop: 'bag', ms: 700 }, { pose: 'toss', prop: 'bag', ms: 900 }, { ms: 500 }], label: 'Recycling' },
  solarBench: { steps: [{ pose: 'text', prop: 'phone', ms: 7000 }], sit: true, progress: 'Charging from the sun', label: 'Sitting in the sun' },
  smartPole: { steps: [{ pose: 'lookup', ms: 1600 }, { pose: 'text', prop: 'phone', ms: 2200 }], fx: 'screen', label: 'Checking the air' },
  postBox: { steps: [{ pose: 'post', prop: 'letter', ms: 1700 }, { ms: 400 }], label: 'Posting a letter' },
  weatherStation: { steps: [{ pose: 'lookup', ms: 2800 }], fx: 'screen', label: 'Reading the weather' },
};

/** Activities at places (Q12.7): done where you stand (a swim: in the water off the quay), for their while. */
export const ACTIVITY_ACTS = {
  activity_picnic: { steps: [{ pose: 'eat', prop: 'bag', ms: 11000 }, { pose: 'drink', prop: 'cup', ms: 7000 }, { ms: 4000 }, { pose: 'eat', prop: 'bag', ms: 10000 }, { pose: 'phone', prop: 'phone', ms: 8000 }],
    sit: true, place: true, progress: 'A picnic on the grass', label: 'Having a picnic' },
  activity_kickabout: { steps: [{ act: 'jog', ms: 6000 }, { pose: 'point', ms: 2000 }, { act: 'jog', ms: 6500 }, { pose: 'cheer', ms: 2500 }, { act: 'jog', ms: 7000 }, { pose: 'clap', ms: 2500 }, { act: 'jog', ms: 3500 }],
    place: true, progress: 'A kick-about', label: 'Playing football' },
  activity_workout: { steps: [{ act: 'jog', ms: 7000 }, { act: 'crouch', ms: 4000 }, { pose: 'cheer', ms: 4000 }, { act: 'crouch', ms: 4000 }, { act: 'jog', ms: 7000 }, { pose: 'cheer', ms: 4000 }],
    place: true, progress: 'Working out', label: 'Working out' },
  activity_swim: { steps: [{ pose: 'swim', prone: true, lift: -0.13, ms: 30000 }], place: true, water: true, progress: 'Swimming in the bay', label: 'Swimming' },
};

/** How long an action takes from start to end, in ms. */
export const actLength = (spec) => spec.steps.reduce((n, s) => n + s.ms, 0);

/** The step of an action at `ms` since it started (the last one once it is over). */
export function stepAt(spec, ms) {
  let t = 0;
  for (const s of spec.steps) { t += s.ms; if (ms < t) return s; }
  return spec.steps.at(-1);
}

/**
 * At home (L2): the pose each use is acted out with, on top of its clip (a book read, a phone call, a film watched
 * on a tablet, a canvas painted...). Keys are the uses of the things of daily life (things.ts THING_USES).
 */
export const HOME_POSES = {
  read: { pose: 'read', prop: 'book' }, study: { pose: 'read', prop: 'book' }, call: { pose: 'phone', prop: 'phone' },
  browse: { pose: 'text', prop: 'phone' }, paint: { pose: 'paint', prop: 'brush' }, make: { pose: 'type' }, groom: { pose: 'brush' },
  drink: { pose: 'drink', prop: 'cup' }, eat: { pose: 'eat' }, stargaze: { pose: 'lookup' }, health: { pose: 'text' }, admire: { pose: 'lookup' },
  charge: { pose: 'text', prop: 'phone' }, check: { pose: 'screen' },
};

const mats = {};
const mat = (key, make) => (mats[key] ??= make());
/**
 * Something held, at its real size (in metres; the caller scales it to the world). Built once per kind and cloned.
 * Each faces +z, upright, centred on where the hand holds it.
 */
const protos = {};
export function makeProp(kind) {
  if (!protos[kind]) {
    const g = new THREE.Group();
    const box = (w, h, d, m, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(0, y, z); g.add(b); return b; };
    switch (kind) {
      case 'can': {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.122, 16), mat('can', () => new THREE.MeshStandardMaterial({ color: 0xd8382e, metalness: 0.6, roughness: 0.3 })));
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.033, 0.006, 16), mat('alu', () => new THREE.MeshStandardMaterial({ color: 0xcfd4d8, metalness: 0.9, roughness: 0.25 })));
        lid.position.y = 0.064;
        g.add(c, lid);
        break;
      }
      case 'cup': {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.1, 16), mat('cup', () => new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.5 })));
        g.add(c);
        break;
      }
      case 'phone': {
        box(0.072, 0.15, 0.008, mat('phone', () => new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.35, metalness: 0.4 })));
        // The screen, lit.
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.138), mat('screen', () => new THREE.MeshBasicMaterial({ color: 0x8fd9ff, toneMapped: false })));
        screen.position.z = 0.0042;
        screen.userData.screen = true;
        g.add(screen);
        break;
      }
      case 'letter': box(0.22, 0.11, 0.004, mat('paper', () => new THREE.MeshStandardMaterial({ color: 0xf6f1e4, roughness: 0.9 }))); break;
      case 'book': {
        box(0.3, 0.22, 0.02, mat('pages', () => new THREE.MeshStandardMaterial({ color: 0xf2ecdc, roughness: 0.95 })));
        box(0.31, 0.23, 0.006, mat('cover', () => new THREE.MeshStandardMaterial({ color: 0x8a3b2e, roughness: 0.7 })), 0, -0.013);
        break;
      }
      case 'parcel': {
        box(0.34, 0.22, 0.26, mat('card', () => new THREE.MeshStandardMaterial({ color: 0xb98a52, roughness: 0.9 })));
        box(0.35, 0.03, 0.05, mat('tape', () => new THREE.MeshStandardMaterial({ color: 0xd9c69a, roughness: 0.6 })), 0.112);
        break;
      }
      case 'bag': {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), mat('bag', () => new THREE.MeshStandardMaterial({ color: 0x2f7a4f, roughness: 0.55 })));
        b.scale.set(1, 1.25, 0.9);
        b.position.y = -0.14;
        g.add(b);
        break;
      }
      case 'brush': {
        const h = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.22, 8), mat('wood', () => new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: 0.7 })));
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.04, 8), mat('paint', () => new THREE.MeshStandardMaterial({ color: 0x2f6fd6, roughness: 0.6 })));
        tip.position.y = 0.13;
        g.add(h, tip);
        break;
      }
      default: return null;
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.shared = true; } });
    protos[kind] = g;
  }
  const out = protos[kind].clone();
  out.userData.prop = kind;
  return out;
}

/** Poses that hold what is in the hands out in front of the chest (read, looked at, carried), rather than in one hand. */
export const HELD_IN_FRONT = new Set(['text', 'read', 'carry']);
