// Realistic people (A12): rigged, animated human bodies for the humans in the city, from Quaternius's
// Universal Base Characters and Universal Animation Library (CC0; see models/people/LICENSE.txt).
// The bodies come in underwear, so the clothes are drawn on in the shader: a top (sleeveless, short or
// long sleeves), trousers or shorts, and shoes, each in its own colour, picked by the person's look.
// Animations blend smoothly: idle, talking, walk, jog, sprint, jump, sitting, dancing; the other emotes
// (wave, cheer, clap, point, heart) move the arms by hand on top of the idle.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const BASE = './models/people/';
const HEIGHT = 1.2;                 // world units, head to toe (the robots are about 1.1)
const HAIRS = ['long', 'buns', 'simpleparted', 'buzzed', 'buzzedfemale', 'beard'];
const BUILDS = ['male', 'female'];
const FADE = 0.25;

export const LOOK_OPTIONS = {
  builds: 2,
  // Two painted skins, each warmed or deepened a little: six tones in all (swatch: what the button shows).
  skins: [
    { map: 'light', tint: 0xffffff, swatch: 0xf0c8a8 }, { map: 'light', tint: 0xf2d6c0, swatch: 0xdcae8c }, { map: 'light', tint: 0xd9b08e, swatch: 0xc08c66 },
    { map: 'dark', tint: 0xffffff, swatch: 0x9a6644 }, { map: 'dark', tint: 0xcfa892, swatch: 0x7a4e34 }, { map: 'dark', tint: 0x9e806e, swatch: 0x553624 },
  ],
  hairStyles: ['simpleparted', 'buzzed', 'long', 'buns', 'buzzedfemale', 'none'],
  hairNames: ['Parted', 'Short', 'Long', 'Buns', 'Crop', 'None'],
  hairColors: [0x1c1a19, 0x3b2a1e, 0x6b4428, 0x9a6a3a, 0xd9b56a, 0x8c8c8c, 0xa8442e],
  bottoms: [0x26324a, 0x2f2f33, 0x4a4136, 0x6b5a45, 0x3e4a3a, 0x7c7f86, 0x5a2e3a],
  shoes: [0x18181a, 0xe9e6df, 0x5a3a24, 0x2a3c5a],
};

/** A look as the short code the city keeps ("b1s3h2c4d0v1l2p0f1"); the top is always in the person's colour. */
export function encodeLook(l) {
  return `b${l.build}s${l.skin}h${l.hair}c${l.hairColor}d${l.beard ? 1 : 0}v${l.sleeves}l${l.legs}p${l.bottom}f${l.shoes}`;
}
export function decodeLook(code, color) {
  const m = /^b([01])s([0-5])h([0-5])c([0-6])d([01])v([0-2])l([12])p([0-6])f([0-3])$/.exec(code ?? '');
  if (!m) return null;
  const [build, skin, hair, hairColor, beard, sleeves, legs, bottom, shoes] = m.slice(1).map(Number);
  return { build, skin, hair, hairColor, beard: beard === 1, sleeves, legs, bottom, shoes, top: color };
}

/** A look from a name, for people who have not chosen one: build, skin, hair, clothes. */
export function lookFromName(name, color) {
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const pick = (n, shift) => (h >>> shift) % n;
  const build = pick(2, 0);
  return {
    build,
    skin: pick(LOOK_OPTIONS.skins.length, 3),
    hair: build ? [2, 3, 4, 0][pick(4, 7)] : [0, 1, 2, 1][pick(4, 7)],
    beard: !build && pick(3, 10) === 0,
    hairColor: pick(LOOK_OPTIONS.hairColors.length, 12),
    top: color,
    sleeves: [1, 1, 2, 0][pick(4, 15)],
    legs: pick(5, 18) === 0 ? 1 : 2,
    bottom: pick(LOOK_OPTIONS.bottoms.length, 21),
    shoes: pick(LOOK_OPTIONS.shoes.length, 25),
  };
}

const VERTEX_HEAD = /* glsl */`
attribute vec4 clothA; // torso, upper arm, lower arm, hips
attribute vec4 clothB; // thigh, calf, foot
uniform float uSleeve;
uniform float uLegs;
varying vec3 vCloth;
`;
const VERTEX_BODY = /* glsl */`
float topW = clothA.x + clothA.y * step(0.5, uSleeve) + clothA.z * step(1.5, uSleeve);
float botW = clothA.w + clothB.x + clothB.y * step(1.5, uLegs);
vCloth = vec3(topW, botW, clothB.z);
// Cloth sits off the skin a little (trousers a touch looser than the top), so it reads as clothing.
transformed += normal * (0.011 * clamp(topW, 0.0, 1.0) + 0.014 * clamp(botW, 0.0, 1.0) + 0.008 * clamp(clothB.z, 0.0, 1.0));
`;
const FRAGMENT_HEAD = /* glsl */`
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec3 uShoe;
uniform vec3 uSkin;
varying vec3 vCloth;
`;
const FRAGMENT_COLOR = /* glsl */`
float cTop = smoothstep(0.42, 0.58, vCloth.x);
float cBot = smoothstep(0.42, 0.58, vCloth.y) * (1.0 - cTop);
float cShoe = smoothstep(0.42, 0.58, vCloth.z) * (1.0 - cTop) * (1.0 - cBot);
float clothMask = cTop + cBot + cShoe;
float shade = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
// A little of the painted shading shows as soft folds; not enough to show the muscles under the cloth.
vec3 fabric = (uTop * cTop + uBottom * cBot + uShoe * cShoe) * (0.9 + 0.2 * shade);
// Hems where sleeves, trouser legs and shoes end, and a belt at the waist: small cues that say "clothes".
float hem = max(max(smoothstep(0.5, 0.54, vCloth.x) * (1.0 - smoothstep(0.58, 0.68, vCloth.x)),
                    smoothstep(0.5, 0.54, vCloth.y) * (1.0 - smoothstep(0.58, 0.68, vCloth.y))),
                    smoothstep(0.5, 0.54, vCloth.z) * (1.0 - smoothstep(0.58, 0.68, vCloth.z)));
float belt = (1.0 - smoothstep(0.08, 0.2, abs(vCloth.x - vCloth.y))) * step(0.85, vCloth.x + vCloth.y);
fabric *= 1.0 - 0.32 * hem;
fabric = mix(fabric, vec3(0.035, 0.026, 0.02), belt * 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb * uSkin, fabric, clothMask);
`;

/** Which part of the clothes each vertex belongs to, from the bones that move it. */
function addClothRegions(mesh) {
  const g = mesh.geometry;
  if (g.attributes.clothA) return;
  const names = mesh.skeleton.bones.map((b) => b.name);
  const group = names.map((n) => (/^spine_0[123]$|^clavicle_/.test(n) ? 0 : /^upperarm_/.test(n) ? 1 : /^lowerarm_/.test(n) ? 2 : n === 'pelvis' ? 3
    : /^thigh_/.test(n) ? 4 : /^calf_/.test(n) ? 5 : /^(foot|ball)_/.test(n) ? 6 : -1));
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const a = new Float32Array(si.count * 4), b = new Float32Array(si.count * 4);
  for (let i = 0; i < si.count; i++) {
    for (let k = 0; k < 4; k++) {
      const part = group[si.getComponent(i, k)];
      if (part < 0) continue;
      const w = sw.getComponent(i, k);
      if (part < 4) a[i * 4 + part] += w; else b[i * 4 + part - 4] += w;
    }
  }
  g.setAttribute('clothA', new THREE.BufferAttribute(a, 4));
  g.setAttribute('clothB', new THREE.BufferAttribute(b, 4));
  // For the robots (L4): how much each vertex belongs to the hands and to the head and neck.
  const extra = names.map((n) => (/^(hand|index|middle|pinky|ring|thumb)_/.test(n) ? 0 : /^(Head|neck_01)$/.test(n) ? 1 : -1));
  const c = new Float32Array(si.count * 2);
  for (let i = 0; i < si.count; i++) {
    for (let k = 0; k < 4; k++) {
      const part = extra[si.getComponent(i, k)];
      if (part >= 0) c[i * 2 + part] += sw.getComponent(i, k);
    }
  }
  g.setAttribute('robo', new THREE.BufferAttribute(c, 2));
}

/**
 * A robot-human's finish (L4): agents are robots shaped like people, on the same body and skeleton, so they walk,
 * run, sit and use things exactly as people do. Light metal plating (the body's sculpting reads as panels), dark
 * joints where the limbs meet, dark gloved hands, a dark glass face plate, thin seams glowing in the agent's own
 * colour, and a little of that colour on the chest.
 */
const ROBOT_VERTEX_HEAD = /* glsl */`
attribute vec4 clothA;
attribute vec4 clothB;
attribute vec2 robo;
varying vec4 vRA;
varying vec3 vRB;
varying vec2 vRobo;
varying vec3 vBind;
`;
const ROBOT_VERTEX_BODY = /* glsl */`
vRA = clothA; vRB = clothB.xyz; vRobo = robo; vBind = position;
`;
const ROBOT_FRAGMENT_HEAD = /* glsl */`
uniform vec3 uShell;
uniform vec3 uFrame;
uniform vec3 uGlow;
varying vec4 vRA;
varying vec3 vRB;
varying vec2 vRobo;
varying vec3 vBind;
float band(float w) { return smoothstep(0.12, 0.32, w) * (1.0 - smoothstep(0.68, 0.88, w)); }
float line(float w) { return 1.0 - smoothstep(0.0, 0.035, abs(w - 0.5)); }
`;
const ROBOT_FRAGMENT_COLOR = /* glsl */`
float shadeR = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
// The core (chest, back and hips): graphite plating, like a robot's frame; the limbs and head in light metal.
float core = clamp(smoothstep(0.55, 0.75, vRA.x) + smoothstep(0.55, 0.75, vRA.w), 0.0, 1.0);
// Joints: shoulders, elbows, wrists, knees and ankles.
float joint = clamp(band(vRA.z) + band(vRB.y) + band(vRA.y) * 0.6, 0.0, 1.0);
// Glowing seams at the neck, the shoulders, the elbows and wrists, the knees and ankles, and round the waist.
float seam = clamp(line(vRobo.y) + line(vRA.y) + line(vRA.z) + line(vRB.y) + line(vRB.z) + line(vRA.x) * step(0.2, vRA.w), 0.0, 1.0);
float hands = smoothstep(0.3, 0.6, vRobo.x);
float boots = smoothstep(0.45, 0.6, vRB.z);
float face = smoothstep(0.5, 0.8, vRobo.y) * smoothstep(0.045, 0.075, vBind.z) * smoothstep(1.6, 1.64, vBind.y) * (1.0 - smoothstep(1.74, 1.77, vBind.y));
float darkR = clamp(max(max(joint * 0.85, boots), max(hands, face)), 0.0, 1.0);
vec3 plate = mix(uShell * (0.78 + 0.3 * shadeR), vec3(0.24, 0.27, 0.31) * (0.85 + 0.3 * shadeR), core);
diffuseColor.rgb = mix(plate, uFrame, darkR);
// A small light in the chest, in its colour.
float heart = (1.0 - smoothstep(0.022, 0.03, length(vBind.xy - vec2(0.0, 1.4)))) * step(0.06, vBind.z);
float glowR = seam * (1.0 - face) * 0.9 + heart * 1.4;
`;
function robotMaterial(base, map, robot) {
  const m = base.clone();
  m.map = map;
  m.metalness = 0.55;
  m.roughness = 0.32;
  const uniforms = {
    uShell: { value: new THREE.Color(robot.shell ?? 0xd8dee4) },
    uFrame: { value: new THREE.Color(0x1b2128) },
    uGlow: { value: new THREE.Color(robot.color) },
  };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = ROBOT_VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${ROBOT_VERTEX_BODY}`);
    shader.fragmentShader = ROBOT_FRAGMENT_HEAD + shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>\n${ROBOT_FRAGMENT_COLOR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.3, 0.5, darkR) * (1.0 - face * 0.8);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.6, 0.25, darkR);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlow * glowR * 1.6;')
      // Smooth plating: most of the body's sculpted muscle is ironed out.
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, 0.8));');
  };
  m.customProgramCacheKey = () => 'ai-city-robot-body';
  return m;
}

function bodyMaterial(base, map, look) {
  const m = base.clone();
  m.map = map;
  const uniforms = {
    uTop: { value: new THREE.Color(look.top) },
    uBottom: { value: new THREE.Color(LOOK_OPTIONS.bottoms[look.bottom] ?? LOOK_OPTIONS.bottoms[0]) },
    uShoe: { value: new THREE.Color(LOOK_OPTIONS.shoes[look.shoes] ?? LOOK_OPTIONS.shoes[0]) },
    uSkin: { value: new THREE.Color((LOOK_OPTIONS.skins[look.skin] ?? LOOK_OPTIONS.skins[0]).tint) },
    uSleeve: { value: look.sleeves },
    uLegs: { value: look.legs },
  };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = FRAGMENT_HEAD + shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>\n${FRAGMENT_COLOR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, mix(0.9, 0.5, cShoe), clothMask);')
      // The painted muscles stay on the skin; cloth lies smooth over them.
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, clothMask * 0.95));');
  };
  m.customProgramCacheKey = () => 'ai-city-avatar-body';
  return m;
}

export function createAvatars() {
  const kits = {};
  const hairs = {};
  let clips = {};
  let ready = false;
  let loading = null;
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Quaternion(), tmpR = new THREE.Quaternion();

  function load() {
    if (loading) return loading;
    const loader = new GLTFLoader();
    const textures = new THREE.TextureLoader();
    const tex = (file) => textures.loadAsync(BASE + file).then((t) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
    loading = Promise.all([
      ...BUILDS.map((b) => loader.loadAsync(`${BASE}${b}.gltf`)),
      loader.loadAsync(`${BASE}anims.gltf`),
      ...HAIRS.map((h) => loader.loadAsync(`${BASE}hair_${h}.gltf`)),
      ...BUILDS.map((b) => tex(`${b}_light.jpg`)),
    ]).then((all) => {
      const [male, female, anims, ...rest] = all;
      const hairScenes = rest.slice(0, HAIRS.length);
      const lights = rest.slice(HAIRS.length);
      [male, female].forEach((gltf, i) => {
        let body = null;
        gltf.scene.traverse((o) => {
          if (!o.isSkinnedMesh) return;
          o.userData.shared = true;
          if (/Superhero/i.test(o.material.name)) body = o;
        });
        addClothRegions(body);
        body.geometry.computeBoundingBox();
        kits[BUILDS[i]] = { scene: gltf.scene, scale: HEIGHT / body.geometry.boundingBox.max.y, dark: body.material.map, light: lights[i] };
      });
      HAIRS.forEach((h, i) => {
        let mesh = null;
        hairScenes[i].scene.updateMatrixWorld(true);
        hairScenes[i].scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
        // Some pieces (Buns, Crop) were modelled in centimetres and lying on their side: bake their own
        // transform into the shape, or they are drawn a hundred times too big, high over their owner's head.
        const geometry = mesh.geometry.clone();
        geometry.applyMatrix4(mesh.matrixWorld);
        geometry.computeBoundingSphere();
        mesh.geometry = geometry;
        hairs[h] = mesh;
      });
      clips = Object.fromEntries(anims.animations.map((c) => [c.name, c]));
      ready = true;
    });
    return loading;
  }

  /**
   * What tells robots apart (L4), from the six looks an owner can pick: a plain head, a fin over the head, an antenna
   * with a glowing tip, a cap in its colour, a scarf, a backpack. Each rides on its bone, modelled in the body's own
   * space (metres, facing +z), like the hair.
   */
  function robotParts(robot, bones, body) {
    const shell = new THREE.MeshStandardMaterial({ color: robot.shell ?? 0xd8dee4, metalness: 0.6, roughness: 0.3 });
    const accent = new THREE.MeshStandardMaterial({ color: robot.color, metalness: 0.2, roughness: 0.45, emissive: robot.color, emissiveIntensity: 0.15 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b2128, metalness: 0.4, roughness: 0.5 });
    const on = (boneName, mesh) => {
      const bone = bones[boneName];
      const i = body.skeleton.bones.indexOf(bone);
      if (i < 0) return;
      mesh.matrixAutoUpdate = false;
      const at = mesh.matrix.clone(); // where it sits on the body, before the bone's own space is put in front of it
      mesh.matrix.copy(body.skeleton.boneInverses[i]).multiply(body.bindMatrix).multiply(at);
      mesh.castShadow = true;
      bone.add(mesh);
    };
    const place = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.matrix.makeTranslation(x, y, z); return m; };
    // Ear discs: a little glow each side of the head, on every robot.
    for (const side of [-1, 1]) {
      const ear = place(new THREE.CylinderGeometry(0.034, 0.034, 0.02, 16).rotateZ(Math.PI / 2), accent, side * 0.083, 1.69, 0.0);
      on('Head', ear);
    }
    switch (robot.look) {
      case 1: on('Head', place(new THREE.BoxGeometry(0.022, 0.05, 0.2), accent, 0, 1.79, -0.01)); break; // a fin over the head
      case 2: { // an antenna with a glowing tip
        on('Head', place(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 8), dark, 0.03, 1.88, -0.02));
        const tip = place(new THREE.SphereGeometry(0.022, 12, 10), new THREE.MeshBasicMaterial({ color: robot.color, toneMapped: false }), 0.03, 1.97, -0.02);
        tip.userData.tip = true;
        on('Head', tip);
        break;
      }
      case 3: { // a cap
        on('Head', place(new THREE.SphereGeometry(0.105, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), accent, 0, 1.745, -0.005));
        on('Head', place(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 18).scale(1, 1, 1.3), accent, 0, 1.75, 0.085));
        break;
      }
      case 4: on('neck_01', place(new THREE.TorusGeometry(0.072, 0.022, 8, 22).rotateX(Math.PI / 2), accent, 0, 1.5, 0)); break; // a scarf
      case 5: on('spine_03', place(new THREE.BoxGeometry(0.28, 0.34, 0.13), accent, 0, 1.3, -0.17)); break; // a backpack
      default: break;
    }
  }

  /**
   * A new person. update(dt, state) each frame with { moving, speed, back, air, sitting, talking, emote, asleep }.
   * Returns { root, hand, update, setTop }.
   */
  function make(look, robot = null) {
    const kit = kits[BUILDS[look.build] ?? 'male'];
    const root = SkeletonUtils.clone(kit.scene);
    root.scale.setScalar(kit.scale);
    const hairColor = new THREE.Color(LOOK_OPTIONS.hairColors[look.hairColor] ?? LOOK_OPTIONS.hairColors[0]);
    let body = null;
    let glow = null;
    root.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.castShadow = /Superhero/i.test(o.material.name); // the body's shadow is the person's; eyes and hair add nothing to it (C3)
      o.frustumCulled = false; // animated poses can leave the bind-pose bounds
      o.userData.shared = true;
      if (/Superhero/i.test(o.material.name)) {
        body = o;
        o.material = robot ? robotMaterial(o.material, kit.light, robot)
          : bodyMaterial(o.material, (LOOK_OPTIONS.skins[look.skin] ?? LOOK_OPTIONS.skins[0]).map === 'light' ? kit.light : kit.dark, look);
      } else if (/Hair/i.test(o.material.name)) {
        if (robot) { o.visible = false; return; } // a robot has no brows
        o.material = o.material.clone();
        o.material.color.copy(hairColor);
      } else if (robot && /Eye/i.test(o.material.name)) {
        // A robot's eyes glow in its own colour (dimmed while it sleeps).
        glow = new THREE.MeshBasicMaterial({ color: robot.color, toneMapped: false });
        o.material = glow;
      }
    });
    // Hair and beard ride on the head bone, placed as they were modelled on the body.
    const bones = Object.fromEntries(body.skeleton.bones.map((b) => [b.name, b]));
    const head = bones.Head;
    const onHead = new THREE.Matrix4().copy(body.skeleton.boneInverses[body.skeleton.bones.indexOf(head)]).multiply(body.bindMatrix);
    const style = robot ? 'none' : LOOK_OPTIONS.hairStyles[look.hair];
    if (robot) robotParts(robot, bones, body);
    for (const h of [style !== 'none' && style, !robot && look.beard && 'beard']) {
      if (!h || !hairs[h]) continue;
      const mat = hairs[h].material.clone();
      mat.color.copy(hairColor);
      const m = new THREE.Mesh(hairs[h].geometry, mat);
      m.userData.shared = true;
      m.matrixAutoUpdate = false;
      m.matrix.copy(onHead);
      head.add(m);
    }

    const mixer = new THREE.AnimationMixer(root);
    const actions = {};
    const action = (name) => (actions[name] ??= clips[name] ? mixer.clipAction(clips[name]) : null);
    let current = null;
    let poseWeight = 0;
    let poseName = null;
    let clock = Math.random() * 10;
    let pedal = Math.random() * 6;

    function play(name, fade = FADE) {
      if (name === current) return;
      const next = action(name);
      if (!next) return;
      next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
      if (current) action(current).fadeOut(fade);
      current = name;
    }

    /** Points a bone along a direction given in the person's own space (x: their left, y: up, z: forward), by a weight. */
    function aim(bone, child, dir, weight) {
      bone.getWorldPosition(tmpA);
      child.getWorldPosition(tmpB);
      const now = tmpB.sub(tmpA).normalize();
      root.getWorldQuaternion(tmpR);
      const want = tmpA.copy(dir).normalize().applyQuaternion(tmpR);
      tmpQ.setFromUnitVectors(now, want);
      bone.parent.getWorldQuaternion(tmpP);
      // delta in the parent's space: P^-1 · Q · P
      const delta = tmpP.clone().invert().multiply(tmpQ).multiply(tmpP);
      const target = bone.quaternion.clone().premultiply(delta);
      bone.quaternion.slerp(target, weight);
      bone.updateMatrixWorld(true);
    }

    /**
     * Two-bone reach (Q19): upper -> lower -> end so that the end lands on `target` (world), the joint between bending
     * toward `pole` (a direction in the body's own space: elbows out and back, knees forward). Lengths are the body's
     * own; a target out of reach is reached as far as the limb goes.
     */
    const rs = new THREE.Vector3(), re = new THREE.Vector3(), rh = new THREE.Vector3(), rq = new THREE.Quaternion();
    function reach(upper, lower, end, target, pole) {
      upper.getWorldPosition(rs); lower.getWorldPosition(re); end.getWorldPosition(rh);
      const a = rs.distanceTo(re), b = re.distanceTo(rh);
      const n = target.clone().sub(rs);
      const d = THREE.MathUtils.clamp(n.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.999);
      n.normalize();
      root.getWorldQuaternion(rq);
      const p = pole.clone().applyQuaternion(rq);
      p.sub(n.clone().multiplyScalar(p.dot(n))).normalize();
      const cosA = (a * a + d * d - b * b) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
      const upDir = n.clone().multiplyScalar(cosA).add(p.multiplyScalar(sinA));
      const joint = rs.clone().add(upDir.clone().multiplyScalar(a));
      const loDir = target.clone().sub(joint).normalize();
      rq.invert();
      aim(upper, lower, upDir.applyQuaternion(rq), 1);
      aim(lower, end, loDir.applyQuaternion(rq), 1);
    }

    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    /**
     * Hand-made poses for what the library has no clip for: the emotes, and the things people do in the street and at
     * home (L2): drinking, a phone to the ear or in the hands, reading, washing their hair, eating, brushing, posting,
     * throwing into a bin, carrying a box, typing, painting, looking up at a sign, asleep. Left is +x, right is -x
     * (they face +z); the head and the back bend by aiming the neck and the spine.
     */
    function pose(name, w, t) {
      const R = (u, l) => { aim(bones.upperarm_r, bones.lowerarm_r, u, w); aim(bones.lowerarm_r, bones.hand_r, l, w); };
      const L = (u, l) => { aim(bones.upperarm_l, bones.lowerarm_l, u, w); aim(bones.lowerarm_l, bones.hand_l, l, w); };
      const head = (d) => aim(bones.neck_01, bones.Head, d, w);
      const lean = (d) => aim(bones.spine_02, bones.spine_03, d, w);
      const both = (u, l) => { R(V(-u.x, u.y, u.z), V(-l.x, l.y, l.z)); L(u, l); };
      switch (name) {
        // A can or a cup to the lips, head tipped back a little.
        case 'drink': R(V(-0.3, -0.45, 0.55), V(0.45, 0.85, 0.2)); head(V(0, 0.97, -0.22)); break;
        // Bent over a drinking fountain, hands on its rim.
        case 'sip': lean(V(0, 0.62, 0.78)); head(V(0, 0.55, 0.83)); both(V(0.25, -0.75, 0.6), V(0.05, -0.55, 0.85)); break;
        // A phone to the ear.
        case 'phone': R(V(-0.45, -0.55, 0.3), V(0.3, 0.95, 0.05)); head(V(-0.12, 0.98, 0.05)); break;
        // Looking at a phone (or a tablet) held in front, the other hand steadying it.
        case 'text': R(V(-0.2, -0.85, 0.45), V(0.2, 0.3, 0.93)); L(V(0.2, -0.85, 0.45), V(-0.25, 0.3, 0.93)); head(V(0, 0.86, 0.5)); break;
        // A book open in both hands.
        case 'read': both(V(0.22, -0.82, 0.45), V(-0.12, 0.4, 0.9)); head(V(0, 0.84, 0.54)); break;
        // Hands in the hair under the shower, rubbing.
        case 'wash': { const k = Math.sin(t * 7) * 0.15; R(V(-0.65, 0.6, 0.1), V(0.55 + k, 0.7, -0.15)); L(V(0.65, 0.6, 0.1), V(-0.55 + k, 0.7, -0.15)); head(V(0, 0.98, -0.18)); break; }
        // Bites from a plate or a snack: the hand comes up to the mouth and down again.
        case 'eat': { const up = Math.max(0, Math.sin(t * 2.4)); R(V(-0.3, -0.6 + up * 0.15, 0.6), V(0.25 * up, 0.25 + up * 0.7, 0.9 - up * 0.7)); head(V(0, 0.9, 0.4)); break; }
        // Brushing teeth (or hair): the hand at the mouth, moving.
        case 'brush': R(V(-0.4, -0.5, 0.45), V(0.4 + Math.sin(t * 12) * 0.12, 0.9, 0.2)); break;
        // A letter through a post box's slot, at chest height.
        case 'post': R(V(-0.2, -0.15, 1), V(-0.05, 0.05, 1)); head(V(0, 0.9, 0.4)); break;
        // Tossing a bag into a bin: the arm swings up and forward.
        case 'toss': { const s = (Math.sin(t * 4) + 1) / 2; R(V(-0.3, -0.6 + s * 0.8, 0.5 + s * 0.4), V(-0.1, -0.2 + s * 0.9, 0.9)); break; }
        // A box carried in front with both arms.
        case 'carry': both(V(0.28, -0.82, 0.45), V(-0.35, 0.05, 0.95)); break;
        // Typing at a keyboard.
        case 'type': { const k = Math.sin(t * 16) * 0.05; R(V(-0.22, -0.85, 0.4), V(0.05, -0.12 + k, 1)); L(V(0.22, -0.85, 0.4), V(-0.05, -0.12 - k, 1)); head(V(0, 0.9, 0.42)); break; }
        // A brush on a canvas: up and down strokes.
        case 'paint': R(V(-0.3, -0.25, 0.9), V(-0.1, 0.15 + Math.sin(t * 3) * 0.35, 0.95)); head(V(0, 0.95, 0.3)); break;
        // Looking up at a sign or a screen up high.
        case 'lookup': head(V(0, 0.9, -0.42)); break;
        // Reading a screen at eye height, a hand up to it now and then.
        case 'screen': R(V(-0.25, -0.3, 0.9), V(-0.05, 0.35 + Math.max(0, Math.sin(t * 1.7)) * 0.2, 0.95)); head(V(0, 0.96, 0.25)); break;
        // Asleep on their back: one arm across the chest, the head turned to one side.
        case 'sleep': R(V(-0.35, -0.9, 0.2), V(0.95, 0.05, 0.3)); head(V(0.4, 0.92, 0)); break;
        case 'wave': R(V(-0.75, 0.55, 0.2), V(-0.35 + Math.sin(t * 9) * 0.45, 1, 0.15)); break;
        case 'cheer': { const pump = Math.sin(t * 8) * 0.12; R(V(-0.35, 1, 0.1), V(-0.15, 1, 0.1 + pump)); L(V(0.35, 1, 0.1), V(0.15, 1, 0.1 + pump)); break; }
        case 'clap': { const c = Math.max(0, Math.sin(t * 14)) * 0.25; R(V(-0.3, -0.35, 1), V(0.55 - c, 0.2, 0.8)); L(V(0.3, -0.35, 1), V(-0.55 + c, 0.2, 0.8)); break; }
        case 'point': R(V(-0.2, 0.1, 1), V(-0.15, 0.12, 1)); break;
        case 'heart': R(V(-0.8, 0.75, 0.15), V(0.75, 0.75, 0.1)); L(V(0.8, 0.75, 0.15), V(-0.75, 0.75, 0.1)); break;
        // Thrown back by a bump: hands up in front of the face.
        case 'flinch': both(V(0.35, 0.35, 0.85), V(-0.2, 0.85, 0.45)); head(V(0, 0.9, -0.3)); break;
        // Swimming (Q12.7): face down in the water, arms reaching forward one after the other (a front crawl).
        case 'swim': { const a = Math.sin(t * 3.2); R(V(-0.25, 0.25 + a * 0.6, 0.75 - Math.abs(a) * 0.3), V(-0.1, 0.3 + a * 0.6, 0.9)); L(V(0.25, 0.25 - a * 0.6, 0.75 - Math.abs(a) * 0.3), V(0.1, 0.3 - a * 0.6, 0.9)); head(V(0, 0.6, 0.8)); break; }
        // Greetings for two (Q7), facing each other: a hand out and shaken, a hand up for a high five, arms round.
        case 'handshake': { const k = Math.sin(t * 11) * 0.12; R(V(-0.12, -0.62, 0.78), V(0.08, -0.05 + k, 1)); head(V(0, 0.96, 0.18)); break; }
        case 'highfive': { const k = Math.max(0, Math.sin(t * 6)) * 0.1; R(V(-0.25, 0.62, 0.74), V(-0.05, 0.92, 0.38 + k)); break; }
        case 'hug': both(V(0.32, 0.05, 0.95), V(-0.85, 0.12, 0.5)); head(V(0.18, 0.95, 0.2)); lean(V(0, 0.95, 0.28)); break;
      }
    }

    function update(dt, s) {
      clock += dt;
      let want = 'Idle_Loop';
      let speed = 1;
      if (s.air) want = 'Jump_Loop';
      // On a bicycle or an e-bike, seated with hands on the bars (L2); standing on a scooter or a skateboard.
      else if (s.ride) want = s.ride === 'seated' && clips.Driving_Loop ? 'Driving_Loop' : 'Idle_Loop';
      else if (s.act === 'jog') want = 'Jog_Fwd_Loop'; // on a treadmill
      else if (s.act === 'dance') want = 'Dance_Loop';
      else if (s.moving) {
        const v = Math.max(0.3, s.speed ?? 2);
        // Matching the stride to the ground speed keeps the feet from sliding.
        // (In a body's own units, 1.2 tall: a walk is about 0.95 a second, a jog 2 and a sprint 4.)
        // The walk or run is chosen by the game when it knows (L1); otherwise by the speed.
        if (s.back) { want = 'Walk_Loop'; speed = -THREE.MathUtils.clamp(v / 0.95, 0.7, 1.7); }
        else if (s.gait === 'walk') { want = 'Walk_Loop'; speed = THREE.MathUtils.clamp(v / 0.95, 0.6, 1.7); }
        else if (s.gait === 'run') { want = 'Jog_Fwd_Loop'; speed = THREE.MathUtils.clamp(v / 2, 0.75, 1.75); }
        else if (v < 1.4) { want = 'Walk_Loop'; speed = THREE.MathUtils.clamp(v / 0.95, 0.6, 1.6); }
        else if (v < 3.4) { want = 'Jog_Fwd_Loop'; speed = THREE.MathUtils.clamp(v / 2, 0.75, 1.5); }
        else { want = 'Sprint_Loop'; speed = THREE.MathUtils.clamp(v / 4, 0.85, 1.3); }
      } else if (s.sitting || s.emote === 'sit') want = s.talking ? 'Sitting_Talking_Loop' : 'Sitting_Idle_Loop';
      // At home (A15): working at the cooker or a tap, taking something out of the fridge, kneeling at the washer.
      else if (s.act === 'use') want = 'Interact';
      else if (s.act === 'pickup') want = 'PickUp_Table';
      else if (s.act === 'kneel') want = 'Fixing_Kneeling';
      // In the street and at home (L2): crouched at a charger or a hydrant, pushing (a share bike out of its dock, a
      // locker door), holding something up, working a touch screen.
      else if (s.act === 'crouch') want = 'Crouch_Idle_Loop';
      else if (s.act === 'push') want = 'Push_Loop';
      else if (s.act === 'hold') want = 'Idle_Torch_Loop';
      else if (s.act === 'tap') want = 'Spell_Simple_Idle_Loop';
      else if (s.emote === 'dance') want = 'Dance_Loop';
      else if (s.talking || s.emote === 'laugh') want = 'Idle_Talking_Loop';
      play(want, s.air ? 0.12 : FADE);
      const a = action(current);
      if (a) a.timeScale = speed;
      mixer.update(dt);
      // Hand-made poses: what they are doing (L2; carrying a box goes on while walking), or an emote; faded in and out.
      const posed = s.pose && !s.air && (!s.moving || s.pose === 'carry') ? s.pose
        : !s.moving && !s.air && !s.sitting && ['wave', 'cheer', 'clap', 'point', 'heart', 'handshake', 'highfive', 'hug'].includes(s.emote) ? s.emote : null;
      if (posed) poseName = posed;
      poseWeight += ((posed ? 1 : 0) - poseWeight) * Math.min(1, dt * 7);
      if (poseWeight > 0.01 && poseName) {
        root.updateMatrixWorld(true);
        pose(poseName, poseWeight, clock);
      }
      // On a bike or a scooter (Q19): leaning a little over the bars, hands on the grips, feet on the pedals (which the
      // caller turns with the wheels) or on the pegs; the head up, looking ahead.
      if (s.grips) {
        root.updateMatrixWorld(true);
        if (s.ride === 'seated') {
          // Bent from the hips, as a cyclist is (about 45 degrees): the whole back, not just the shoulders.
          aim(bones.spine_01, bones.spine_02, V(0, 0.68, 0.73), 1);
          aim(bones.spine_02, bones.spine_03, V(0, 0.72, 0.69), 1);
          aim(bones.neck_01, bones.Head, V(0, 0.9, 0.42), 1);
        }
        // The wrist stops short of the grip by a palm, so the hand closes round it.
        const palm = (shoulder, grip) => { const sh = shoulder.getWorldPosition(new THREE.Vector3()); return grip.clone().add(sh.sub(grip).normalize().multiplyScalar(0.028)); }; // (7 cm, in world units of 2.5 m)
        reach(bones.upperarm_l, bones.lowerarm_l, bones.hand_l, palm(bones.upperarm_l, s.grips[0]), V(0.7, -0.5, -0.5));
        reach(bones.upperarm_r, bones.lowerarm_r, bones.hand_r, palm(bones.upperarm_r, s.grips[1]), V(-0.7, -0.5, -0.5));
      }
      if (s.pedals) {
        root.updateMatrixWorld(true);
        reach(bones.thigh_l, bones.calf_l, bones.foot_l, s.pedals[0], V(0.15, 0.3, 1));
        reach(bones.thigh_r, bones.calf_r, bones.foot_r, s.pedals[1], V(-0.15, 0.3, 1));
      }
      // Pedalling on a bicycle's saddle (L2): the legs go round, faster the faster they ride; still, a foot rests down.
      // (Only where the bike's own pedals aren't known.)
      if (s.ride === 'seated' && !s.pedals) {
        root.updateMatrixWorld(true);
        pedal = s.moving ? pedal + dt * Math.min(9, 2.5 + (s.speed ?? 1) * 1.6) : pedal;
        for (const [side, phase] of [['l', 0], ['r', Math.PI]]) {
          const a = pedal + phase;
          const knee = (Math.sin(a) + 1) / 2; // 1: knee up, 0: leg down
          aim(bones[`thigh_${side}`], bones[`calf_${side}`], V(0, -0.85 + knee * 0.45, 0.5 + knee * 0.35), 1);
          aim(bones[`calf_${side}`], bones[`foot_${side}`], V(0, -1, 0.15 - knee * 0.3 + Math.cos(a) * 0.15), 1);
        }
      }
    }

    play('Idle_Loop', 0);
    action('Idle_Loop').time = Math.random() * (clips.Idle_Loop?.duration ?? 1);
    root.userData.noLabels = true; // a body holds no labels: the label renderer needn't walk its bones (Q21)
    return {
      root,
      /** The right hand, for things carried (a cup at the cafe, a can, a phone, a letter). */
      hand: bones.hand_r,
      /** The left hand. */
      handL: bones.hand_l,
      /** The hips (Q19: a rider is placed so that these sit just over the saddle). */
      pelvis: bones.pelvis,
      update,
      /** The animation playing now (for checks). */
      get clip() { return current; },
      /** A robot's glowing eyes (L4). */
      glow,
      setTop(color) { body.material.userData.uniforms.uTop.value.set(color); },
    };
  }

  return {
    load,
    make,
    /**
     * A robot-human for an agent (L4): { color, look (0-5), build (0 or 1) }. The same body, skeleton and animations as
     * a person, with a robot's finish, glowing eyes and its look's part.
     */
    makeRobot(robot) { return make({ build: robot.build ?? 0, skin: 0, hair: 5, hairColor: 0, beard: false, sleeves: 0, legs: 2, bottom: 0, shoes: 0, top: robot.color }, robot); },
    get ready() { return ready; },
  };
}
