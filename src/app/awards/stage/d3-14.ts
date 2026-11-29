// 출발 3차 D3-14 '금 주조' 거친 시안. 심사위원석에서 본 트로피가 단 속으로 내려가고, 위 어둠에서 쇠사슬에 매달린 도가니가 내려온다.
// 도가니가 기울어 쇳물 기둥이 떨어지고, 주형판의 Y자 탕도를 따라 흐르다 둘로 갈라져 두 액자 홈을 채운다.
// 식으며 주황빛이 금색이 되고 표면이 가라앉아 첫 판 두 포스터가 드러난 뒤, 두 액자가 경첩처럼 일어서며 대결 화면 카드 칸에 맞춰 선다.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { coverCrop } from '@/lib/awards/orbit';
import { matchCardShape, solveFinalCamera, type Rect } from '@/lib/awards/launch';

export interface CastSlot {
  /** 그림 주소(stageTextureUrl을 거친 값). null = 그림 없음(상아 표본 판) */
  url: string | null;
}

export interface CastLaunchOpts {
  compact: boolean;
  /** 대결 화면 두 카드 그림 칸(화면 px). 아직 없으면 null */
  getTargets: () => { a: Rect; b: Rect } | null;
  onHandoff: () => void;
}

export interface CastLaunch {
  setPair(a: CastSlot, b: CastSlot): void;
  dispose(): void;
}

const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const easeIn = (k: number) => k * k;
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

/** 시간표(무대 시계 초, 0 = '시작하기' 뒤 첫 프레임). hold에서 대진 응답·그림을 기다린다 */
const T = {
  sinkEnd: 0.6,
  camStart: 0.15,
  camEnd: 1.7,
  rigStart: 0.35,
  rigEnd: 1.4,
  hold: 1.4,
  tiltStart: 1.4,
  tiltEnd: 2.0,
  streamStart: 1.72,
  streamFall: 0.22,
  stemStart: 1.94,
  stemDur: 0.5,
  branchStart: 2.44,
  branchDur: 0.5,
  fillStart: 2.94,
  fillDur: 0.66,
  pourEnd: 3.45,
  coolStart: 3.6,
  coolEnd: 4.8,
  revealStart: 4.05,
  revealEnd: 4.8,
  stand: 4.8,
  standDur: 1.2,
  handoff: 6.1,
} as const;

const PLATE_Y = 1.9;
const TROPHY_SCALE = 1.93;
const HOT = new THREE.Color('#ff5a0a');
const COOL = new THREE.Color('#a02a00');
const GOLD_LIN = new THREE.Color().setRGB(1, 0.71, 0.31, THREE.LinearSRGBColorSpace);

export function createCastLaunch(canvas: HTMLCanvasElement, opts: CastLaunchOpts): CastLaunch {
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(d: T) => (disposables.push(d), d);
  const vw0 = window.innerWidth;
  const vh0 = window.innerHeight;
  const shape = matchCardShape(vw0, vh0);

  // ── 치수: 액자(테 b) 안 포스터 칸이 대결 카드 그림 칸 비율 ──
  const W = 2.1; // 액자 바깥 폭
  const B = 0.16; // 테 굵기
  const PW = W - 2 * B;
  const PH = PW * shape.aspect;
  const H = PH + 2 * B;
  const G = 1.0; // 두 액자 사이(주형판). 일어서며 대결 카드 자리로 옮긴다
  const ZB = 3.2; // 액자 아래 변(경첩) z
  const AX = W / 2 + G / 2;
  const topZ = ZB - H;
  const S = new THREE.Vector3(0, PLATE_Y + 0.05, topZ - 1.0); // Y 갈림점
  const C = new THREE.Vector3(0, PLATE_Y + 0.05, S.z - 1.7); // 받는 컵
  const gateA = new THREE.Vector3(-AX, PLATE_Y + 0.05, topZ + 0.02);
  const gateB = new THREE.Vector3(AX, PLATE_Y + 0.05, topZ + 0.02);
  // 도가니: 기울었을 때 주둥이가 컵 위에 오도록 걸이 축(rig) 자리를 정한다
  const PIVOT_LIP = new THREE.Vector2(0.6, 1.2); // 축 기준 주둥이 앞(y, z)
  const TILT = 1.22;
  const lipZ = PIVOT_LIP.x * Math.sin(TILT) + PIVOT_LIP.y * Math.cos(TILT);
  const lipY = PIVOT_LIP.x * Math.cos(TILT) - PIVOT_LIP.y * Math.sin(TILT);
  const HANG_Y = PLATE_Y + 3.7;
  const RIG_Z = C.z - lipZ;
  const TZ = RIG_Z; // 트로피는 도가니가 내려올 자리에 서 있다가 내려간다

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(vw0, vh0, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#080605');
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();

  const fov = opts.compact ? 52 : 34;
  const camera = new THREE.PerspectiveCamera(fov, vw0 / vh0, 0.1, 200);

  // ── 무대: 검은 단 + 그 위 주형판(어두운 모래) ──
  const plateMinZ = RIG_Z - 2.2;
  const plateMaxZ = ZB + 1.1;
  const plateW = 2 * (W + G / 2) + 2.6;
  const plateD = plateMaxZ - plateMinZ;
  const plateCz = (plateMinZ + plateMaxZ) / 2;
  const stoneMat = track(new THREE.MeshStandardMaterial({ color: '#0f0e10', roughness: 0.45, metalness: 0.1 }));
  const stage = new THREE.Mesh(track(new THREE.BoxGeometry(plateW + 3, PLATE_Y - 0.3, plateD + 3)), stoneMat);
  stage.position.set(0, (PLATE_Y - 0.3) / 2, plateCz);
  stage.receiveShadow = true;
  scene.add(stage);
  const sandMat = track(new THREE.MeshStandardMaterial({ color: '#4a3a2c', roughness: 0.96, metalness: 0 }));
  const plate = new THREE.Mesh(track(new THREE.BoxGeometry(plateW, 0.3, plateD)), sandMat);
  plate.position.set(0, PLATE_Y - 0.15, plateCz);
  plate.receiveShadow = true;
  scene.add(plate);
  // 주형판 쇠 테
  const ironMat = track(new THREE.MeshStandardMaterial({ color: '#3a332d', roughness: 0.5, metalness: 0.8 }));
  const unit = track(new THREE.BoxGeometry(1, 1, 1));
  for (const [w, d, x, z] of [
    [plateW + 0.2, 0.1, 0, plateMinZ],
    [plateW + 0.2, 0.1, 0, plateMaxZ],
    [0.1, plateD, -plateW / 2, plateCz],
    [0.1, plateD, plateW / 2, plateCz],
  ] as const) {
    const m = new THREE.Mesh(unit, ironMat);
    m.scale.set(w, 0.42, d);
    m.position.set(x, PLATE_Y - 0.15, z);
    scene.add(m);
  }
  const hall = new THREE.Mesh(track(new THREE.PlaneGeometry(200, 200)), track(new THREE.MeshStandardMaterial({ color: '#0b0908', roughness: 0.3, metalness: 0.3 })));
  hall.rotation.x = -Math.PI / 2;
  hall.receiveShadow = true;
  scene.add(hall);
  // 뒤 벽(쇳물 빛을 받는 어두운 붉은 휘장)
  const wallMat = track(new THREE.MeshStandardMaterial({ color: '#3a1c12', roughness: 0.9 }));
  const wall = new THREE.Mesh(track(new THREE.PlaneGeometry(80, 40)), wallMat);
  wall.position.set(0, 20, plateMinZ - 6);
  wall.receiveShadow = true;
  scene.add(wall);

  // ── 탕도 홈: 어두운 홈 + 양옆 모래 둑 ──
  const grooveMat = track(new THREE.MeshStandardMaterial({ color: '#1c140e', roughness: 1 }));
  const addGroove = (a: THREE.Vector3, b: THREE.Vector3) => {
    const len = a.distanceTo(b);
    const ang = Math.atan2(b.x - a.x, b.z - a.z);
    const g = new THREE.Group();
    g.position.set((a.x + b.x) / 2, PLATE_Y, (a.z + b.z) / 2);
    g.rotation.y = ang;
    const floor = new THREE.Mesh(unit, grooveMat);
    floor.scale.set(0.38, 0.01, len + 0.3);
    floor.position.y = 0.005;
    g.add(floor);
    for (const s of [-1, 1]) {
      const bank = new THREE.Mesh(unit, sandMat);
      bank.scale.set(0.1, 0.09, len + 0.3);
      bank.position.set(s * 0.24, 0.045, 0);
      bank.castShadow = true;
      g.add(bank);
    }
    scene.add(g);
  };
  addGroove(C, S);
  addGroove(S, gateA);
  addGroove(S, gateB);

  // ── 쇳물 재질: 금 금속 + 주황 발광(식으며 꺼진다) ──
  const moltenMat = () =>
    track(new THREE.MeshStandardMaterial({ color: GOLD_LIN, metalness: 1, roughness: 0.22, emissive: HOT.clone(), emissiveIntensity: 3.2 }));
  const runMat = moltenMat();
  const fillMat = moltenMat();
  fillMat.transparent = true;
  const borderMat = moltenMat();
  borderMat.emissiveIntensity = 0;

  // 탕도 쇳물(관을 앞에서부터 그린다)
  const TUBE_SEG = 48;
  const RAD_SEG = 10;
  const mkTube = (a: THREE.Vector3, b: THREE.Vector3) => {
    const geo = track(new THREE.TubeGeometry(new THREE.LineCurve3(a.clone().setY(PLATE_Y + 0.05), b.clone().setY(PLATE_Y + 0.05)), TUBE_SEG, 0.13, RAD_SEG, false));
    geo.setDrawRange(0, 0);
    const m = new THREE.Mesh(geo, runMat);
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const stem = mkTube(C, S);
  const brA = mkTube(S, gateA);
  const brB = mkTube(S, gateB);
  const growTube = (m: THREE.Mesh, k: number) => m.geometry.setDrawRange(0, Math.floor(k * TUBE_SEG) * RAD_SEG * 6);
  // 앞머리(굵기 노이즈)
  const blobGeo = track(new THREE.SphereGeometry(0.2, 20, 14));
  const blobs = [0, 1].map(() => {
    const m = new THREE.Mesh(blobGeo, runMat);
    m.visible = false;
    scene.add(m);
    return m;
  });
  // 받는 컵
  const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.34, 0.26, 28, 1, true)), sandMat);
  cup.position.set(C.x, PLATE_Y + 0.13, C.z);
  scene.add(cup);
  const pool = new THREE.Mesh(track(new THREE.CircleGeometry(0.4, 28)), runMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(C.x, PLATE_Y + 0.2, C.z);
  pool.scale.setScalar(0.001);
  scene.add(pool);

  // ── 두 액자(경첩 = 아래 변). 그룹은 서 있는 모양(XY면, 아래 변 y=0, 앞 +z)으로 만들고 눕혀 둔다 ──
  type Frame = { group: THREE.Group; home: THREE.Vector3; fill: THREE.Mesh; poster: THREE.MeshBasicMaterial; pm: THREE.Mesh };
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const fillGeo = track(new THREE.PlaneGeometry(PW, PH));
  fillGeo.translate(0, -PH / 2, 0); // 위 변이 원점: 아래로 자란다
  const posterGeo = track(new THREE.PlaneGeometry(PW, PH));
  const backGeo = track(new THREE.BoxGeometry(W, H, 0.06));
  const recessMat = track(new THREE.MeshStandardMaterial({ color: '#120d09', roughness: 1 }));
  const frames: Frame[] = [-1, 1].map((sx) => {
    const g = new THREE.Group();
    const home = new THREE.Vector3(sx * AX, PLATE_Y, ZB);
    g.position.copy(home);
    g.rotation.x = -Math.PI / 2;
    const back = new THREE.Mesh(backGeo, recessMat);
    back.position.set(0, H / 2, -0.03);
    back.receiveShadow = true;
    g.add(back);
    const poster = track(new THREE.MeshBasicMaterial({ color: '#0d0a08' }));
    const pm = new THREE.Mesh(posterGeo, poster);
    pm.visible = false; // 쇳물 표면이 가라앉을 때 드러난다
    pm.position.set(0, B + PH / 2, 0.012);
    g.add(pm);
    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.position.set(0, B + PH, 0.035);
    fill.scale.y = 0.0001;
    g.add(fill);
    for (const [w, h, x, y] of [
      [W, B, 0, B / 2],
      [W, B, 0, H - B / 2],
      [B, H, -W / 2 + B / 2, H / 2],
      [B, H, W / 2 - B / 2, H / 2],
    ] as const) {
      const m = new THREE.Mesh(unit, borderMat);
      m.scale.set(w, h, 0.12);
      m.position.set(x, y, 0.06);
      m.castShadow = true;
      g.add(m);
    }
    scene.add(g);
    return { group: g, home, fill, poster, pm };
  });

  // ── 도가니: 걸이 축(rig) → 반원 걸이 + 쇠사슬, 도가니 몸통은 축에서 기운다 ──
  const rig = new THREE.Group();
  rig.position.set(0, HANG_Y + 12, RIG_Z);
  scene.add(rig);
  const cruMat = track(new THREE.MeshStandardMaterial({ color: '#2c2622', roughness: 0.55, metalness: 0.7, side: THREE.DoubleSide }));
  const prof = [
    [0, -0.9],
    [0.72, -0.9],
    [0.98, -0.45],
    [1.08, 0.3],
    [1.2, 0.95],
    [1.14, 1.02],
    [1.0, 0.92],
    [0.9, 0.3],
    [0.68, -0.62],
    [0, -0.72],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const crucible = new THREE.Group();
  rig.add(crucible);
  const body = new THREE.Mesh(track(new THREE.LatheGeometry(prof, 48)), cruMat);
  body.position.y = -0.4;
  body.castShadow = true;
  crucible.add(body);
  // 달아오른 주둥이 테
  const rimMat = track(new THREE.MeshStandardMaterial({ color: '#3a2a20', roughness: 0.4, metalness: 0.6, emissive: '#ff4a08', emissiveIntensity: 0 }));
  const rim = new THREE.Mesh(track(new THREE.TorusGeometry(1.17, 0.05, 8, 48)), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.0 - 0.4;
  crucible.add(rim);
  // 안의 쇳물 면
  const meltMat = track(new THREE.MeshStandardMaterial({ color: GOLD_LIN, metalness: 1, roughness: 0.3, emissive: HOT.clone(), emissiveIntensity: 0 }));
  const melt = new THREE.Mesh(track(new THREE.CircleGeometry(1.0, 40)), meltMat);
  melt.rotation.x = -Math.PI / 2;
  melt.position.y = 0.78 - 0.4;
  crucible.add(melt);
  const cruLight = new THREE.PointLight('#ff7a20', 0, 0, 1.6);
  cruLight.position.set(0, 1.1, 0);
  crucible.add(cruLight);
  // 걸이(반원)와 축 꼭지
  const bail = new THREE.Mesh(track(new THREE.TorusGeometry(1.38, 0.07, 10, 40, Math.PI)), ironMat);
  rig.add(bail);
  for (const s of [-1, 1]) {
    const lug = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 16)), ironMat);
    lug.rotation.z = Math.PI / 2;
    lug.position.x = s * 1.25;
    rig.add(lug);
  }
  // 쇠사슬
  const LINKS = 90;
  const linkGeo = track(new THREE.TorusGeometry(0.12, 0.035, 8, 18));
  const chain = new THREE.InstancedMesh(linkGeo, ironMat, LINKS);
  {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < LINKS; i++) {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i % 2 === 0 ? 0 : Math.PI / 2);
      m4.compose(new THREE.Vector3(0, 1.5 + i * 0.27, 0), q, new THREE.Vector3(1, 1.55, 1));
      chain.setMatrixAt(i, m4);
    }
  }
  chain.castShadow = true;
  rig.add(chain);

  // 쇳물 기둥(주둥이 → 컵)
  const streamGeo = track(new THREE.CylinderGeometry(0.1, 0.15, 1, 14, 6, true));
  streamGeo.translate(0, -0.5, 0);
  const stream = new THREE.Mesh(streamGeo, runMat);
  stream.visible = false;
  scene.add(stream);

  // ── 트로피(glb) ──
  const trophy = new THREE.Group();
  trophy.position.set(0, PLATE_Y, TZ);
  scene.add(trophy);
  const stoneBlack = track(new THREE.MeshStandardMaterial({ color: 0x121216, roughness: 0.72, metalness: 0 }));
  const goldMatte = track(new THREE.MeshPhysicalMaterial({ color: GOLD_LIN, metalness: 1, roughness: 0.5 }));
  const goldEdge = track(new THREE.MeshPhysicalMaterial({ color: GOLD_LIN, metalness: 1, roughness: 0.25 }));
  const gltf = new GLTFLoader();
  gltf.setMeshoptDecoder(MeshoptDecoder);
  gltf.load('/stage/v2/trophy.glb', (g) => {
    const byName: Record<string, THREE.Material> = { gold: goldMatte, kkul: goldMatte, edge: goldEdge, black: stoneBlack };
    g.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      disposables.push(mesh.geometry);
      const name = (mesh.material as THREE.Material).name;
      if (byName[name]) mesh.material = byName[name];
      mesh.castShadow = true;
    });
    g.scene.scale.setScalar(TROPHY_SCALE);
    trophy.add(g.scene);
  });

  // ── 조명 ──
  const hemi = new THREE.HemisphereLight('#ffe4c4', '#1a110b', 0.15);
  scene.add(hemi);
  // 트로피를 비추던 위 조명(트로피가 내려가며 꺼진다)
  const tSpot = new THREE.SpotLight('#fff0d8', 900, 0, 0.32, 0.5, 2);
  tSpot.position.set(0, 18, TZ + 6);
  tSpot.target.position.set(0, PLATE_Y + 3, TZ);
  scene.add(tSpot, tSpot.target);
  // 주형판 위 키(도가니가 내려오며 켜진다)
  const key = new THREE.SpotLight('#ffe2bc', 0, 0, 0.62, 0.6, 2);
  key.position.set(0, 20, plateCz + 7);
  key.target.position.set(0, PLATE_Y, plateCz);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.camera.near = 5;
  key.shadow.camera.far = 60;
  scene.add(key, key.target);
  const KEY_I = 260;
  // 쇳물 앞머리 빛 둘(줄기 → 갈래 → 액자 안)
  const fronts = [0, 1].map(() => {
    const l = new THREE.PointLight('#ff8a2a', 0, 0, 1.7);
    scene.add(l);
    return l;
  });
  // 컵 빛
  const cupLight = new THREE.PointLight('#ff8a2a', 0, 0, 1.8);
  cupLight.position.set(C.x, PLATE_Y + 0.8, C.z);
  scene.add(cupLight);
  // 끝 장면 앞 키(일어선 두 액자를 정면에서)
  const front = new THREE.SpotLight('#fff3e0', 0, 0, 0.55, 0.6, 2);
  scene.add(front, front.target);

  // ── 카메라 ──
  const camA = new THREE.Vector3(0, 5.0, 19.8);
  const lookA = new THREE.Vector3(0, 4.85, TZ);
  const camB = new THREE.Vector3();
  const lookB = new THREE.Vector3();
  const fitMid = () => {
    const aspect = window.innerWidth / window.innerHeight;
    const el = (opts.compact ? 34 : 30) * (Math.PI / 180);
    const tH = Math.tan((fov * Math.PI) / 360);
    const halfW = W + G / 2 + 0.7;
    const midZ = (RIG_Z + ZB) / 2;
    lookB.set(0, PLATE_Y + (opts.compact ? 2.0 : 1.9), midZ);
    const dW = halfW / (tH * aspect);
    const dH = (HANG_Y + 1.6 - PLATE_Y + (ZB - RIG_Z) * Math.sin(el)) / (2 * tH * 0.95);
    const d = Math.max(dW, dH, 9);
    camB.set(0, lookB.y + Math.sin(el) * d, lookB.z + Math.cos(el) * d);
  };
  fitMid();
  camera.position.copy(camA);
  camera.lookAt(lookA);
  const camB2 = new THREE.Vector3();

  const finalPos = new THREE.Vector3();
  const finalLook = new THREE.Vector3();
  let finalTargets: { ax: number; bx: number; sx: number; sy: number } | null = null;
  const solveFinal = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const t = opts.getTargets();
    if (t === null) {
      const d = (2 * W + G) / (0.6 * 2 * Math.tan((fov * Math.PI) / 360) * (vw / vh));
      finalPos.set(0, PLATE_Y + H / 2, ZB + d);
      finalTargets = null;
    } else {
      const s = solveFinalCamera({ vw, vh, fovDeg: fov, a: t.a, b: t.b, cardW: PW, cardH: PH, centerX: 0, floorY: PLATE_Y + B, plane: ZB + 0.012 });
      finalPos.set(s.x, s.y, s.z);
      const k = s.pxPerUnit;
      const toX = (r: Rect) => s.x + (r.x + r.w / 2 - vw / 2) / k;
      finalTargets = { ax: toX(t.a), bx: toX(t.b), sx: (t.a.w + t.b.w) / 2 / k / PW, sy: (t.a.h + t.b.h) / 2 / k / PH };
    }
    finalLook.set(finalPos.x, finalPos.y, finalPos.z - 10);
    front.position.set(finalPos.x, finalPos.y + 3, finalPos.z + 1);
    front.target.position.set(0, PLATE_Y + H / 2, ZB);
  };

  // ── 그림 ──
  let pairAt = -1;
  let pending = 0;
  const setPair = (a: CastSlot, b: CastSlot) => {
    pairAt = performance.now();
    [a, b].forEach((s, i) => {
      const mat = frames[i].poster;
      if (s.url === null) {
        mat.color.set('#e9dfcc');
        return;
      }
      pending++;
      loader.load(
        s.url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 8;
          const img = tex.image as { width: number; height: number };
          const crop = coverCrop(img.width, img.height, PW / PH);
          tex.repeat.set(crop.repeatX, crop.repeatY);
          tex.offset.set(crop.offsetX, crop.offsetY);
          track(tex);
          mat.map = tex;
          mat.color.set('#ffffff');
          mat.needsUpdate = true;
          pending--;
        },
        undefined,
        () => {
          mat.color.set('#e9dfcc');
          pending--;
        },
      );
    });
  };

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setSize(vw0, vh0);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(vw0, vh0), 0.55, 0.35, 0.95);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let phase: 'run' | 'stand' | 'done' = 'run';
  let stopped = false;
  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitMid();
    if (phase !== 'run') solveFinal();
    if (stopped) composer.render();
  };
  window.addEventListener('resize', onResize);

  const lipWorld = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let clock = 0;
  let last = -1;
  let handedAt = -1;
  let raf = 0;

  const step = (now: number) => {
    const dt = last < 0 ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    const ready = pairAt >= 0 && (pending === 0 || performance.now() - pairAt > 700);
    if (!(clock >= T.hold && !ready)) clock += dt;
    const t = clock;
    const wall = now / 1000;

    // 트로피가 단 속으로
    trophy.position.y = PLATE_Y - 8 * easeIn(span(t, 0, T.sinkEnd));
    trophy.visible = t < T.sinkEnd + 0.05;
    tSpot.intensity = 900 * (1 - span(t, 0.1, 0.7));

    // 도가니가 내려와 멈춤(살짝 흔들리며 가라앉음)
    const rk = easeOut(span(t, T.rigStart, T.rigEnd));
    rig.position.y = HANG_Y + 12 * (1 - rk);
    const sway = Math.exp(-Math.max(0, t - T.rigEnd) * 2.5) * (t > T.rigStart ? 1 : 0);
    rig.rotation.z = 0.05 * Math.sin(t * 5.5) * sway;
    // 끓음(안의 쇳물이 달아오름)
    const boil = span(t, T.rigStart + 0.2, T.rigEnd);
    const flicker = 1 + 0.12 * Math.sin(wall * 23) + 0.08 * Math.sin(wall * 37 + 1);
    meltMat.emissiveIntensity = 2.4 * boil * flicker;
    rimMat.emissiveIntensity = 1.6 * boil;
    melt.scale.setScalar(1 + 0.015 * Math.sin(wall * 30));
    key.intensity = KEY_I * span(t, 0.3, 1.2);

    // 기울임(따른 뒤 되돌림)
    const tilt = TILT * (easeInOut(span(t, T.tiltStart, T.tiltEnd)) - easeInOut(span(t, T.pourEnd, T.pourEnd + 0.7)) * 0.75);
    crucible.rotation.x = tilt;
    const pouring = t >= T.streamStart && t < T.pourEnd + 0.35;
    // 쏟은 만큼 안이 비고 빛이 줄어든다
    const drained = span(t, T.streamStart, T.pourEnd);
    cruLight.intensity = 14 * boil * flicker * (1 - 0.6 * drained);

    // 쇳물 기둥
    crucible.updateWorldMatrix(true, false);
    lipWorld.set(0, PIVOT_LIP.x, PIVOT_LIP.y).applyMatrix4(crucible.matrixWorld);
    if (pouring) {
      stream.visible = true;
      const fall = easeIn(span(t, T.streamStart, T.streamStart + T.streamFall));
      const endTail = span(t, T.pourEnd, T.pourEnd + 0.35); // 끝: 위에서 끊겨 떨어진다
      const top = lipWorld.y - (lipWorld.y - (PLATE_Y + 0.15)) * easeIn(endTail);
      const len = Math.max(0.001, (top - (PLATE_Y + 0.15)) * (endTail > 0 ? 1 : fall) + (endTail > 0 ? 0 : 0));
      const full = lipWorld.y - (PLATE_Y + 0.15);
      stream.position.set(lipWorld.x, top, lipWorld.z + 0.05);
      const thin = 1 - 0.5 * endTail;
      const wob = 1 + 0.08 * Math.sin(wall * 40);
      stream.scale.set(thin * wob, endTail > 0 ? len : full * fall, thin / wob);
    } else stream.visible = false;

    // 컵이 차고, 줄기 → 갈래 → 액자로 흐른다
    pool.scale.setScalar(Math.max(0.001, easeOut(span(t, T.stemStart - 0.05, T.stemStart + 0.15))));
    cupLight.intensity = 5 * span(t, T.stemStart - 0.05, T.stemStart + 0.1) * (1 - 0.7 * span(t, T.coolStart, T.coolEnd));
    const ks = easeInOut(span(t, T.stemStart, T.stemStart + T.stemDur));
    const kb = easeInOut(span(t, T.branchStart, T.branchStart + T.branchDur));
    const kf = easeInOut(span(t, T.fillStart, T.fillStart + T.fillDur));
    growTube(stem, ks);
    growTube(brA, kb);
    growTube(brB, kb);
    const heat = 1 - span(t, T.coolStart, T.coolEnd);
    for (let i = 0; i < 2; i++) {
      const gate = i === 0 ? gateA : gateB;
      const b = blobs[i];
      const l = fronts[i];
      let p: THREE.Vector3 | null = null;
      if (t >= T.stemStart && t < T.branchStart) p = tmp.lerpVectors(C, S, ks);
      else if (t >= T.branchStart && t < T.fillStart) p = tmp.lerpVectors(S, gate, kb);
      if (p !== null) {
        b.visible = true;
        b.position.copy(p).setY(PLATE_Y + 0.07);
        const n = 1 + 0.25 * Math.sin(wall * 31 + i * 2) + 0.15 * Math.sin(wall * 17 + i);
        b.scale.set(n, 0.75, 1.3 / n);
        l.position.copy(p).setY(PLATE_Y + 0.7);
      } else {
        b.visible = false;
        // 액자 안: 채워지는 앞선을 따라 내려간다
        l.position.set(gate.x, PLATE_Y + 0.9, topZ + B + PH * kf);
      }
      l.intensity = (t >= T.stemStart ? 7 : 0) * (0.35 + 0.65 * heat) * (t >= T.stand ? 1 - span(t, T.stand, T.stand + 0.5) : 1);
    }
    // 액자 채움 + 테 달아오름
    for (const f of frames) f.fill.scale.y = Math.max(0.0001, kf);
    borderMat.emissiveIntensity = 3.2 * span(t, T.fillStart + 0.1, T.fillStart + T.fillDur) * Math.pow(heat, 1.4);
    // 식음: 주황 발광 → 꺼진 금
    const coolK = span(t, T.coolStart, T.coolEnd);
    const emi = 3.2 * Math.pow(1 - coolK, 1.6) + 0.05;
    for (const m of [runMat, fillMat]) {
      m.emissive.copy(HOT).lerp(COOL, coolK);
      m.emissiveIntensity = emi;
      m.roughness = 0.22 + 0.1 * coolK;
    }
    borderMat.emissive.copy(HOT).lerp(COOL, coolK);
    // 표면이 가라앉아 포스터가 드러난다
    const rv = span(t, T.revealStart, T.revealEnd);
    fillMat.opacity = 1 - easeInOut(rv);
    for (const f of frames) {
      f.fill.position.z = 0.035 - 0.02 * rv;
      f.fill.visible = rv < 1;
      f.pm.visible = rv > 0;
    }
    // 화면 밝기: 흐를 때 한 단 오른다
    renderer.toneMappingExposure = phase === 'done' ? renderer.toneMappingExposure : 1.0 + 0.12 * span(t, T.stemStart, T.fillStart + 0.3) - 0.1 * span(t, T.coolStart, T.coolEnd);

    // 카메라: 심사위원석 → 주형판 3/4 → (흐름 동안 조금씩 밀기) → 일어선 두 액자 정면
    const ck = easeInOut(span(t, T.camStart, T.camEnd));
    const push = easeInOut(span(t, T.camEnd, T.stand)) * 0.1;
    camB2.copy(camB).lerp(lookB, push);
    if (phase === 'run') {
      camera.position.lerpVectors(camA, camB2, ck);
      camera.lookAt(tmp.lerpVectors(lookA, lookB, ck));
    }
    if (t >= T.stand && phase === 'run') {
      phase = 'stand';
      solveFinal();
    }
    if (phase !== 'run') {
      const sk = easeInOut(span(t, T.stand, T.stand + T.standDur));
      frames.forEach((f, i) => {
        f.group.rotation.x = -Math.PI / 2 * (1 - sk);
        if (finalTargets !== null) {
          const tx = i === 0 ? finalTargets.ax : finalTargets.bx;
          f.group.position.x = f.home.x + (tx - f.home.x) * sk;
          f.group.scale.set(1 + (finalTargets.sx - 1) * sk, 1 + (finalTargets.sy - 1) * sk, 1);
        }
      });
      camera.position.lerpVectors(camB2, finalPos, sk);
      camera.lookAt(tmp.lerpVectors(lookB, finalLook, sk));
      front.intensity = 9 * span(t, T.stand + 0.3, T.stand + 1.0);
    }
    if (phase === 'stand' && t >= T.handoff) {
      phase = 'done';
      handedAt = t;
      opts.onHandoff();
    }
    if (phase === 'done') {
      const k = span(t, handedAt, handedAt + 0.9);
      if (t - handedAt > 0.6) for (const f of frames) f.group.visible = false;
      renderer.toneMappingExposure = 1.0 - 0.72 * k;
      bloom.strength = 0.55 * (1 - 0.6 * k);
      if (k >= 1) stopped = true;
    }
    composer.render();
    if (!stopped) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);

  return {
    setPair,
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      for (const d of disposables) d.dispose();
      envTex.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
