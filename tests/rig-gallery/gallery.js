// Dev harness: renders the character rig in a grid of poses so the
// animation can be judged without playing. Built by tests/rig-gallery/run.cjs.
import * as THREE from 'three';
import { Rig, restPose, poseIdle, poseLocomotion, posePush, poseAir, poseLand, poseSwim, poseCast, poseSelf, applyEmote } from '../../src/render/rig.js';

const W = 1600, H = 900;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6a5a58);
scene.add(new THREE.HemisphereLight(0xffe8d0, 0x302830, 1.2));
const sun = new THREE.DirectionalLight(0xfff0dd, 2.2);
sun.position.set(-4, 8, 6);
scene.add(sun);
const cols = +(new URLSearchParams(location.search).get('cols') || 6);
const params = new URLSearchParams(location.search);
const cells = JSON.parse(decodeURIComponent(params.get('cells') || '[]'));
const rows = Math.ceil(cells.length / cols);
const cw = W / cols, ch = H / rows;
const cam = new THREE.PerspectiveCamera(32, cw / ch, 0.1, 100);
cam.position.set(0, 1.2, +(new URLSearchParams(location.search).get('dist') || 3.2));
cam.lookAt(0, 0.72, 0);
const ground = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32), new THREE.MeshStandardMaterial({ color: 0x5a6a3a }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
renderer.setScissorTest(true);
const items = cells.map((c) => {
  const rig = new Rig(c.style || 'wren');
  rig.root.rotation.y = c.face != null ? c.face : -0.75;
  rig.root.visible = false;
  scene.add(rig.root);
  return { rig, c };
});
window.items = items;
window.THREE = THREE;
function draw() {
  items.forEach(({ rig }, i) => {
    const x = (i % cols) * cw, y = H - (Math.floor(i / cols) + 1) * ch;
    for (const it of items) it.rig.root.visible = it.rig === rig;
    renderer.setViewport(x, y, cw, ch); renderer.setScissor(x, y, cw - 2, ch - 2);
    renderer.render(scene, cam);
  });
}
const fns = { poseIdle, poseLocomotion, posePush, poseAir, poseLand, poseSwim, poseCast, poseSelf };
let t = 0;
function frame(dt) {
  t += dt;
  for (const { rig, c } of items) {
    const P = restPose();
    const args = (c.args || []).map((a) => (a === 't' ? t : a));
    fns[c.pose](P, ...args);
    if (c.land) poseLand(P, c.land);
    if (c.emote) applyEmote(P, { name: c.emote, t0: 0 }, t);
    rig.apply(P, dt);
  }
}
window.settle = (secs) => { for (let i = 0; i < secs * 60; i++) frame(1 / 60); draw(); return true; };
