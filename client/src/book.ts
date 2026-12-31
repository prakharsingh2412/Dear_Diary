import * as THREE from 'three';
import gsap from 'gsap';

const W = 3, H = 4, SEG = 64;

function texture(c: HTMLCanvasElement, mirror = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (mirror) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; }
  return t;
}

function wood() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  for (let p = 0; p < 6; p++) {
    g.fillStyle = `hsl(22 48% ${15 + Math.random() * 6}%)`;
    g.fillRect(0, p * 171, 1024, 171);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(${Math.random() < .5 ? '10,4,0' : '160,100,55'},.18)`;
      g.lineWidth = Math.random() * 3;
      const y = p * 171 + Math.random() * 171;
      g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(340, y + Math.random() * 20 - 10, 680, y + Math.random() * 20 - 10, 1024, y);
      g.stroke();
    }
    g.fillStyle = '#0d0603'; g.fillRect(0, p * 171, 1024, 4);
  }
  return texture(c);
}

const flat = (w: number, h: number) => new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2);
const paper = (side: THREE.Side = THREE.FrontSide) => new THREE.MeshLambertMaterial({ side });

export function createBook(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 100);
  const cameraTarget = new THREE.Vector3(0, 0, .2);
  const basePosition = new THREE.Vector3();
  const baseTarget = new THREE.Vector3(0, 0, .2);
  const readingTarget = new THREE.Vector3(0, 0, -.1);
  let viewMode: 'default' | 'writing' | 'reading' = 'default';

  const lamp = new THREE.SpotLight(0xffd99b, 70, 18, .52, .8, 2);
  lamp.position.set(-3, 7, 3); lamp.castShadow = true;
  lamp.shadow.mapSize.set(512, 512);
  scene.add(new THREE.AmbientLight(0x584638, .45), lamp);

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.receiveShadow = true; scene.add(m);
    return m;
  };
  const solid = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: .7 });

  add(flat(30, 20), new THREE.MeshStandardMaterial({ map: wood(), roughness: .85 }), 0, -.45);
  const leather = solid(0x1f3a2e), edges = solid(0xd9c695), brass = solid(0xb8944f);
  add(new THREE.BoxGeometry(W * 2 + .35, .14, H + .3), leather, 0, -.36).castShadow = true;
  add(new THREE.CylinderGeometry(.13, .13, H + .3, 16).rotateX(Math.PI / 2), leather, 0, -.33);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(W, .28, H), edges, s * W / 2, -.15).castShadow = true;
    for (const z of [-1, 1]) add(new THREE.BoxGeometry(.25, .16, .25), brass, s * (W + .08), -.34, z * (H / 2 + .06));
  }
  add(flat(.12, 1), solid(0x8c1f28), .15, -.28, H / 2 + .4);

  const left = add(flat(W, H), paper(), -W / 2, .001);
  const right = add(flat(W, H), paper(), W / 2, .001);

  const leafGeo = new THREE.PlaneGeometry(W, H, SEG, 1).translate(W / 2, 0, 0).rotateX(-Math.PI / 2);
  const front = add(leafGeo, paper()), back = add(leafGeo, paper(THREE.BackSide));
  front.castShadow = true;
  front.visible = back.visible = false;
  front.frustumCulled = back.frustumCulled = false;

  const show = (mesh: THREE.Mesh, c: HTMLCanvasElement, mirror = false) => {
    const m = mesh.material as THREE.MeshLambertMaterial;
    m.map?.dispose(); m.map = texture(c, mirror); m.needsUpdate = true;
  };

  /** theta 0 = lying on the right, PI = lying on the left. The free edge lags to curl. */
  function bend(theta: number, dir: 1 | -1) {
    const pos = leafGeo.attributes.position;
    let x = 0, y = 0;
    for (let i = 0; i <= SEG; i++) {
      if (i > 0) {
        const a = theta - dir * .9 * Math.sin(theta) * (i / SEG);
        x += Math.cos(a) * W / SEG; y += Math.sin(a) * W / SEG;
      }
      for (const k of [i, i + SEG + 1]) { pos.setX(k, x); pos.setY(k, y + .01); }
    }
    pos.needsUpdate = true;
    leafGeo.computeVertexNormals();
  }

  let current: [HTMLCanvasElement, HTMLCanvasElement];

  function set(spread: typeof current) {
    current = spread;
    show(left, spread[0]); show(right, spread[1]);
  }

  async function flip(next: typeof current, dir: 1 | -1) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return set(next);
    const state = { t: dir === 1 ? 0 : Math.PI };
    show(front, dir === 1 ? current[1] : current[0]);
    show(back, dir === 1 ? next[0] : next[1], true);
    bend(state.t, dir);
    front.visible = back.visible = true;
    if (dir === 1) show(right, next[1]);
    else show(left, next[0]);
    let destinationSideUpdated = false;
    await gsap.to(state, {
      t: Math.PI - state.t,
      duration: 1.25,
      ease: 'power3.inOut',
      onUpdate: () => {
        bend(state.t, dir);
        const reachedDestination = dir === 1 ? state.t >= Math.PI * 0.96 : state.t <= Math.PI * 0.04;
        if (!destinationSideUpdated && reachedDestination) {
          if (dir === 1) show(left, next[0]);
          else show(right, next[1]);
          destinationSideUpdated = true;
        }
      },
    });
    set(next);
    front.visible = back.visible = false;
  }

  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    const d = Math.max(7.5, 3.5 / (.364 * camera.aspect));
    basePosition.set(0, d * .92, d * .4);
    const focus = viewMode === 'writing' ? new THREE.Vector3(-1.5, 0, 0) : viewMode === 'reading' ? readingTarget : baseTarget;
    const zoom = viewMode === 'writing' ? .62 : viewMode === 'reading' ? .92 : 1;
    const direction = basePosition.clone().sub(baseTarget).normalize();
    if (viewMode === 'reading') {
      camera.position.copy(focus).add(new THREE.Vector3(0, basePosition.distanceTo(baseTarget) * zoom, 0));
      camera.up.set(0, 0, -1);
    } else {
      camera.position.copy(focus).addScaledVector(direction, basePosition.distanceTo(baseTarget) * zoom);
      camera.up.set(0, 1, 0);
    }
    cameraTarget.copy(focus);
    camera.lookAt(cameraTarget);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();
  renderer.setAnimationLoop(() => renderer.render(scene, camera));

  function animateView(mode: 'default' | 'writing' | 'reading') {
    viewMode = mode;
    const fromPosition = camera.position.clone();
    const fromTarget = cameraTarget.clone();
    const fromUp = camera.up.clone();
    const toTarget = mode === 'writing' ? new THREE.Vector3(-1.5, 0, 0) : mode === 'reading' ? readingTarget.clone() : baseTarget.clone();
    const zoom = mode === 'writing' ? .62 : mode === 'reading' ? .92 : 1;
    const direction = basePosition.clone().sub(baseTarget).normalize();
    const toPosition = mode === 'reading'
      ? toTarget.clone().add(new THREE.Vector3(0, basePosition.distanceTo(baseTarget) * zoom, 0))
      : toTarget.clone().addScaledVector(direction, basePosition.distanceTo(baseTarget) * zoom);
    const toUp = mode === 'reading' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    const progress = { value: 0 };
    return new Promise<void>(resolve => {
      gsap.to(progress, {
        value: 1,
        duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : .9,
        ease: 'power2.inOut',
        onUpdate: () => {
          camera.position.lerpVectors(fromPosition, toPosition, progress.value);
          cameraTarget.lerpVectors(fromTarget, toTarget, progress.value);
          camera.up.lerpVectors(fromUp, toUp, progress.value).normalize();
          camera.lookAt(cameraTarget);
        },
        onComplete: () => resolve(),
      });
    });
  }

  return { set, flip, animateView };
}
