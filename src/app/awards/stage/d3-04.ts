// 출발 3차 D3-04 '대진표가 바닥에 박힌다' 거친 시안. 높은 3/4 자리에서 밝은 상아 대리석 대진판을 내려다본다.
// 16편이 짝지어 떨어져 박힐 때마다 그 짝의 금 줄이 켜지고, 8강 → 4강 → 결승 → 받침으로 점등이 굵고 밝아진다.
// 다 짜이면 첫 판 두 장이 경첩처럼 일어서고 카메라가 한 번 내려와, 대결 화면 카드 칸(DOM)과 같은 자리에서 멈춘다.
// 계산(배치·시간표·끝 카메라)은 lib/awards/launch.ts.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { coverCrop } from '@/lib/awards/orbit';
import { bracketFloorLayout, D304, matchCardShape, segTiming, solveFinalCamera, type Rect } from '@/lib/awards/launch';

export interface BracketSlot {
  /** 그림 주소(stageTextureUrl을 거친 값). null = 그림 없음(상아 표본 판) */
  url: string | null;
}

export interface BracketLaunchOpts {
  compact: boolean;
  /** 대결 화면 두 카드 그림 칸(화면 px). 아직 없으면 null */
  getTargets: () => { a: Rect; b: Rect } | null;
  onHandoff: () => void;
}

export interface BracketLaunch {
  /** 표시 칸(짝 p = 2p·2p+1)과 첫 판 짝 번호. null 칸은 부전승(카드 없음) */
  setRun(slots: (BracketSlot | null)[]): void;
  firstPair(): number;
  dispose(): void;
}

const easeIn = (k: number) => k * k;
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

const GOLD = new THREE.Color('#ff9a28');
const CARD_W = 1;
const THICK = 0.05;
const BOARD_Y = 0;

function marbleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#efe6d6';
  g.fillRect(0, 0, 1024, 1024);
  // 은은한 구름 얼룩
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = 80 + Math.random() * 220;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${200 + Math.random() * 30},${190 + Math.random() * 25},${170 + Math.random() * 20},0.12)`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 1024);
  }
  // 결(가는 회갈색 줄)
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    let x = Math.random() * 1024;
    let y = Math.random() * 1024;
    const ang = -0.6 + Math.random() * 0.5;
    g.strokeStyle = `rgba(120,104,86,${0.08 + Math.random() * 0.18})`;
    g.lineWidth = 0.6 + Math.random() * 2.2;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      x += Math.cos(ang) * 70 + (Math.random() - 0.5) * 50;
      y += Math.sin(ang) * 70 + (Math.random() - 0.5) * 50;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function createBracketLaunch(canvas: HTMLCanvasElement, opts: BracketLaunchOpts): BracketLaunch {
  const disposables: { dispose(): void }[] = [];
  // 성능 확인용 끄기(?d304=noshadow,nobloom,noarea,nophys)
  const flags = new URLSearchParams(window.location.search).get('d304') ?? '';
  const perf = { frames: 0, first: 0, last: 0 };
  (window as unknown as { __d304: typeof perf }).__d304 = perf;
  const track = <T extends { dispose(): void }>(d: T) => (disposables.push(d), d);
  const vw0 = window.innerWidth;
  const vh0 = window.innerHeight;
  const shape = matchCardShape(vw0, vh0);
  const CARD_H = CARD_W * shape.aspect;
  const GAP = CARD_W * shape.gapRatio;
  const sides = opts.compact ? 2 : 1;
  const layout = bracketFloorLayout(16, { sides, cardW: CARD_W, cardH: CARD_H, gap: GAP, pairGap: 0.55, level: 0.75 });
  const fp = layout.firstPair;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(vw0, vh0, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !flags.includes('noshadow');
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  RectAreaLightUniformsLib.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b0908');
  scene.fog = new THREE.Fog('#0b0908', 30, 70);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const fov = opts.compact ? 50 : 36;
  const camera = new THREE.PerspectiveCamera(fov, vw0 / vh0, 0.1, 200);

  // ── 바닥: 어두운 홀 바닥 위에 밝은 상아 대리석 대진판(두께 있는 판) ──
  const b = layout.bounds;
  const boardW = b.maxX - b.minX + 1.6;
  const boardD = b.maxZ - b.minZ + 1.6;
  const boardCz = (b.maxZ + b.minZ) / 2;
  const marble = track(marbleTexture());
  marble.repeat.set(boardW / 8, boardD / 8);
  const boardMat = track(
    flags.includes('nophys')
      ? new THREE.MeshStandardMaterial({ map: marble, roughness: 0.3, color: '#ffffff' })
      : new THREE.MeshPhysicalMaterial({ map: marble, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.12, color: '#ffffff' }),
  );
  const board = new THREE.Mesh(track(new THREE.BoxGeometry(boardW, 0.4, boardD)), boardMat);
  board.position.set(0, BOARD_Y - 0.2, boardCz);
  board.receiveShadow = true;
  scene.add(board);
  // 판 둘레 금 테
  const rimMat = track(new THREE.MeshStandardMaterial({ color: '#c9973f', metalness: 1, roughness: 0.28 }));
  const rimGeo = track(new THREE.BoxGeometry(1, 0.42, 1));
  for (const [w, d, x, z] of [
    [boardW + 0.12, 0.06, 0, boardCz + boardD / 2],
    [boardW + 0.12, 0.06, 0, boardCz - boardD / 2],
    [0.06, boardD, boardW / 2, boardCz],
    [0.06, boardD, -boardW / 2, boardCz],
  ] as const) {
    const m = new THREE.Mesh(rimGeo, rimMat);
    m.scale.set(w, 1, d);
    m.position.set(x, BOARD_Y - 0.19, z);
    scene.add(m);
  }
  const hall = new THREE.Mesh(
    track(new THREE.PlaneGeometry(200, 200)),
    track(new THREE.MeshStandardMaterial({ color: '#14110e', roughness: 0.35, metalness: 0.2 })),
  );
  hall.rotation.x = -Math.PI / 2;
  hall.position.y = BOARD_Y - 0.4;
  hall.receiveShadow = true;
  scene.add(hall);

  // ── 조명: 위 키 스폿(그림자) + 넓은 면광 둘 + 약한 반구광. 라운드가 오를수록 세진다 ──
  const hemi = new THREE.HemisphereLight('#fff4e2', '#2a2018', 0.35);
  scene.add(hemi);
  const key = new THREE.SpotLight('#fff1dc', 0, 0, 0.62, 0.55, 2);
  key.position.set(0, 22, boardCz + 9);
  key.target.position.set(0, 0, boardCz);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.camera.near = 5;
  key.shadow.camera.far = 60;
  scene.add(key, key.target);
  const KEY_BASE = 380;
  const areas: THREE.RectAreaLight[] = [];
  for (const sx of flags.includes('noarea') ? [] : [-1, 1]) {
    const a = new THREE.RectAreaLight('#ffe9c8', 1.6, boardW * 0.45, 3);
    a.position.set(sx * boardW * 0.22, 9, boardCz + 1);
    a.lookAt(sx * boardW * 0.22, 0, boardCz);
    scene.add(a);
    areas.push(a);
  }
  // 착지 빛(짝이 박힐 때 그 자리에서 잠깐 금빛으로 오른다)
  const impact = new THREE.PointLight('#ffb050', 0, 6, 2);
  scene.add(impact);
  // 결승 받침 빛
  const champLight = new THREE.PointLight('#ffc060', 0, 9, 2);
  champLight.position.set(layout.champion.x, 1.4, layout.champion.z);
  scene.add(champLight);
  // 끝 장면 앞 키(일어선 두 장을 정면에서)
  const front = new THREE.SpotLight('#fff3e0', 0, 0, 0.5, 0.6, 2);
  scene.add(front, front.target);

  // ── 금 대진선: 꺼진 금 상감(바닥) + 켜지는 빛 줄(자라며 켜짐) ──
  const baseLineMat = track(new THREE.MeshStandardMaterial({ color: '#8a6428', metalness: 0.7, roughness: 0.35 }));
  const unitGeo = track(new THREE.BoxGeometry(1, 1, 1));
  unitGeo.translate(0.5, 0, 0);
  const WIDTH = [0.06, 0.09, 0.12, 0.16, 0.2];
  const GLOW = [3.5, 5, 7, 9, 11];
  type Piece = { x: number; z: number; rot: number; len: number; w: number; round: number; start: number; dur: number; idx: number };
  const pieces: Piece[] = [];
  const landAt = (pairIndex: number) => D304.dropStart + dropOrder(pairIndex) * D304.dropEvery + D304.dropDur;
  // 떨어지는 순서: 왼쪽에서 오른쪽(두 줄이면 앞·뒤 번갈아)
  function dropOrder(pairIndex: number): number {
    if (sides === 1) return pairIndex;
    const perRow = 4;
    const row = Math.floor(pairIndex / perRow);
    return (pairIndex % perRow) * 2 + row;
  }
  const roundCount = new Array<number>(WIDTH.length).fill(0);
  const addPiece = (x1: number, z1: number, x2: number, z2: number, round: number, start: number, dur: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 1e-4) return;
    const r = Math.min(round, WIDTH.length - 1);
    pieces.push({ x: x1, z: z1, rot: Math.atan2(-(z2 - z1), x2 - x1), len, w: WIDTH[r], round: r, start, dur, idx: roundCount[r]++ });
  };
  for (const s of layout.segs) {
    const { start, dur } = segTiming(s, layout.rounds, landAt);
    const round = Math.min(s.round, layout.rounds);
    if (s.kind === 'join') {
      // 짝 잇기는 양 끝에서 가운데로 자란다
      const mx = (s.x1 + s.x2) / 2;
      const mz = (s.z1 + s.z2) / 2;
      addPiece(s.x1, s.z1, mx, mz, round, start, dur);
      addPiece(s.x2, s.z2, mx, mz, round, start, dur);
    } else {
      addPiece(s.x1, s.z1, s.x2, s.z2, round, start, dur);
    }
  }
  // 그리기 호출을 줄이려고 인스턴스로 묶는다(꺼진 상감 하나 + 라운드별 빛 줄)
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const baseIM = new THREE.InstancedMesh(unitGeo, baseLineMat, pieces.length);
  pieces.forEach((pc, i) => {
    tmpM.compose(tmpP.set(pc.x, BOARD_Y + 0.004, pc.z), tmpQ.setFromAxisAngle(UP, pc.rot), tmpS.set(pc.len, 0.012, Math.max(0.05, pc.w * 0.75)));
    baseIM.setMatrixAt(i, tmpM);
  });
  scene.add(baseIM);
  const litIMs = WIDTH.map((_, r) => {
    const m = new THREE.InstancedMesh(unitGeo, track(new THREE.MeshBasicMaterial({ color: GOLD.clone().multiplyScalar(GLOW[r]) })), Math.max(1, roundCount[r]));
    m.count = roundCount[r];
    m.frustumCulled = false;
    scene.add(m);
    return m;
  });
  const updateLits = (t: number) => {
    for (const pc of pieces) {
      const k = clamp01((t - pc.start) / pc.dur);
      tmpM.compose(tmpP.set(pc.x, BOARD_Y + 0.014, pc.z), tmpQ.setFromAxisAngle(UP, pc.rot), tmpS.set(Math.max(1e-4, pc.len * k), k > 0 ? 0.016 : 1e-4, pc.w));
      litIMs[pc.round].setMatrixAt(pc.idx, tmpM);
    }
    for (const m of litIMs) m.instanceMatrix.needsUpdate = true;
  };

  // ── 칸 자국: 카드가 박힐 자리(살짝 어두운 홈) ──
  const socketMat = track(new THREE.MeshStandardMaterial({ color: '#cbbda6', roughness: 0.6 }));
  const socketGeo = track(new THREE.PlaneGeometry(CARD_W + 0.08, CARD_H + 0.08));
  socketGeo.rotateX(-Math.PI / 2);
  const sockets = new THREE.InstancedMesh(socketGeo, socketMat, layout.cards.length);
  layout.cards.forEach((c, i) => {
    tmpM.makeTranslation(c.x, BOARD_Y + 0.002, c.flip ? c.z + CARD_H / 2 : c.z - CARD_H / 2);
    sockets.setMatrixAt(i, tmpM);
  });
  sockets.receiveShadow = true;
  scene.add(sockets);

  // ── 결승 받침 ──
  const pedMat = track(new THREE.MeshStandardMaterial({ color: '#d6a24a', metalness: 1, roughness: 0.22, emissive: '#ff9f30', emissiveIntensity: 0 }));
  const ped = new THREE.Mesh(track(new THREE.CylinderGeometry(0.55, 0.62, 0.32, 48)), pedMat);
  ped.position.set(layout.champion.x, BOARD_Y + 0.16, layout.champion.z);
  ped.castShadow = true;
  scene.add(ped);
  const pedTopMat = track(new THREE.MeshBasicMaterial({ color: GOLD.clone().multiplyScalar(0.2) }));
  const pedTop = new THREE.Mesh(track(new THREE.CircleGeometry(0.42, 48)), pedTopMat);
  pedTop.rotation.x = -Math.PI / 2;
  pedTop.position.set(layout.champion.x, BOARD_Y + 0.322, layout.champion.z);
  scene.add(pedTop);

  // ── 카드: 경첩(포스터 아래 변)에 원점이 있는 묶음. 두께 있는 판 + 위 면 포스터 ──
  const edgeMat = track(new THREE.MeshStandardMaterial({ color: '#2a2219', metalness: 0.6, roughness: 0.4 }));
  const cardGeo = track(new THREE.BoxGeometry(CARD_W, THICK, CARD_H));
  cardGeo.translate(0, 0, -CARD_H / 2);
  const faceGeo = track(new THREE.PlaneGeometry(CARD_W, CARD_H));
  faceGeo.rotateX(-Math.PI / 2);
  faceGeo.translate(0, THICK / 2 + 0.001, -CARD_H / 2);
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  type Card = { group: THREE.Group; slot: number; home: THREE.Vector3; flip: boolean; tilt: number; face: THREE.MeshStandardMaterial };
  const cards: Card[] = [];
  let ready = false;
  let runAt = -1;
  let pending = 0;

  const setRun = (slots: (BracketSlot | null)[]) => {
    runAt = performance.now();
    for (const c of layout.cards) {
      const s = slots[c.slot];
      if (s === null || s === undefined) continue;
      const face = track(new THREE.MeshStandardMaterial({ color: s.url === null ? '#e9dfcc' : '#111', roughness: 0.5 }));
      if (s.url !== null) {
        pending++;
        loader.load(
          s.url,
          (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = 8;
            const img = tex.image as { width: number; height: number };
            const crop = coverCrop(img.width, img.height, CARD_W / CARD_H);
            tex.repeat.set(crop.repeatX, crop.repeatY);
            tex.offset.set(crop.offsetX, crop.offsetY);
            track(tex);
            face.map = tex;
            face.color.set('#ffffff');
            face.needsUpdate = true;
            pending--;
          },
          undefined,
          () => {
            face.color.set('#e9dfcc');
            pending--;
          },
        );
      }
      const g = new THREE.Group();
      const body = new THREE.Mesh(cardGeo, edgeMat);
      body.castShadow = true;
      const top = new THREE.Mesh(faceGeo, face);
      top.receiveShadow = true;
      g.add(body, top);
      const home = new THREE.Vector3(c.x, BOARD_Y + THICK / 2, c.z);
      g.position.copy(home);
      g.position.y = 40; // 화면 밖에서 기다림
      if (c.flip) g.rotation.y = Math.PI;
      scene.add(g);
      cards.push({ group: g, slot: c.slot, home, flip: c.flip, tilt: (Math.random() - 0.5) * 0.5, face });
    }
  };

  // ── 카메라: 높은 3/4(고정) → 끝에 한 번 내려와 정면 ──
  const lookTop = new THREE.Vector3(0, 0, boardCz - (opts.compact ? 0 : 0.3));
  const topPos = new THREE.Vector3();
  const fitTop = () => {
    const aspect = window.innerWidth / window.innerHeight;
    const el = (opts.compact ? 64 : 50) * (Math.PI / 180);
    const t = Math.tan((fov * Math.PI) / 360);
    const halfW = boardW / 2 + 0.3;
    const dW = halfW / (t * aspect) + boardD * 0.5 * Math.cos(el);
    const dD = (boardD * Math.sin(el)) / (2 * t * 0.86);
    const d = Math.max(dW, dD);
    topPos.set(0, Math.sin(el) * d, boardCz + Math.cos(el) * d);
  };
  fitTop();
  camera.position.copy(topPos);
  camera.lookAt(lookTop);

  const fa = layout.cards.find((c) => c.slot === fp * 2)!;
  const fb = layout.cards.find((c) => c.slot === fp * 2 + 1)!;
  const finalPos = new THREE.Vector3();
  const finalLook = new THREE.Vector3();
  let finalTargets: { ax: number; bx: number; aw: number; bw: number; ah: number; bh: number } | null = null;
  const solveFinal = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const t = opts.getTargets();
    const centerX = (fa.x + fb.x) / 2;
    if (t === null) {
      // 대결 화면이 아직 없으면 두 장이 화면 폭 절반쯤 차게
      const d = (2 * CARD_W + GAP) / (0.5 * 2 * Math.tan((fov * Math.PI) / 360) * (vw / vh));
      finalPos.set(centerX, CARD_H / 2, fa.z + d);
      finalTargets = null;
    } else {
      const s = solveFinalCamera({ vw, vh, fovDeg: fov, a: t.a, b: t.b, cardW: CARD_W, cardH: CARD_H, centerX, floorY: BOARD_Y, plane: fa.z });
      finalPos.set(s.x, s.y, s.z);
      const k = s.pxPerUnit;
      const toX = (r: Rect) => s.x + (r.x + r.w / 2 - vw / 2) / k;
      finalTargets = { ax: toX(t.a), bx: toX(t.b), aw: t.a.w / k, bw: t.b.w / k, ah: t.a.h / k, bh: t.b.h / k };
    }
    finalLook.set(finalPos.x, finalPos.y, finalPos.z - 10);
    front.position.set(finalPos.x, finalPos.y + 2.5, finalPos.z + 1);
    front.target.position.set((fa.x + fb.x) / 2, CARD_H / 2, fa.z);
  };

  // ── 그리기 ──
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setSize(vw0, vh0);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(vw0, vh0), 0.5, 0.22, 1.6);
  if (!flags.includes('nobloom')) composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitTop();
    if (phase !== 'top') solveFinal();
    if (stopped) composer.render();
  };
  window.addEventListener('resize', onResize);

  let t0 = -1;
  let clock = 0;
  let last = -1;
  let phase: 'top' | 'down' | 'done' = 'top';
  let stopped = false;
  let handedAt = -1;
  let raf = 0;

  const step = (now: number) => {
    if (t0 < 0) t0 = now;
    perf.frames++;
    if (perf.first === 0) perf.first = now;
    perf.last = now;
    const dt = last < 0 ? 0 : Math.min(0.25, (now - last) / 1000);
    last = now;
    // 대진 응답·그림을 기다리는 자리(hold)에서 시계를 멈춘다
    ready = cards.length > 0 && (pending === 0 || performance.now() - runAt > 600);
    if (!(clock >= D304.hold && !ready)) clock += dt;
    const t = clock;

    // 라운드가 오를수록 위 조명이 세진다
    const lift = 1 + 0.12 * clamp01((t - D304.quarter) / 0.6) + 0.12 * clamp01((t - D304.semi) / 0.3) + 0.14 * clamp01((t - D304.final) / 0.4);
    key.intensity = KEY_BASE * lift * (phase === 'done' ? 1 : 1);
    for (const a of areas) a.intensity = 1.6 * lift;

    // 카드 낙하
    let impactI = 0;
    for (const c of cards) {
      const pair = Math.floor(c.slot / 2);
      const s = D304.dropStart + dropOrder(pair) * D304.dropEvery;
      const k = clamp01((t - s) / D304.dropDur);
      if (t < s) {
        c.group.position.y = 40;
        continue;
      }
      const y0 = 7.5;
      c.group.position.y = y0 + (c.home.y - y0) * easeIn(k);
      c.group.rotation.z = (1 - k) * c.tilt;
      c.group.rotation.x = (1 - k) * c.tilt * 0.6;
      if (k >= 1) {
        const since = t - (s + D304.dropDur);
        if (since < 0.5 && c.slot % 2 === 0) {
          impactI = Math.max(impactI, 5 * Math.exp(-since * 7));
          const other = cards.find((o) => o.slot === c.slot + 1);
          impact.position.set(other === undefined ? c.home.x : (c.home.x + other.home.x) / 2, 0.6, c.flip ? c.home.z + CARD_H : c.home.z - CARD_H);
        }
      }
    }
    impact.intensity = impactI;

    // 금 줄 점등
    updateLits(t);
    // 받침
    const ck = clamp01((t - D304.champion) / 0.45);
    pedMat.emissiveIntensity = 0.8 * ck;
    pedTopMat.color.copy(GOLD).multiplyScalar(0.2 + 6 * ck);
    champLight.intensity = 10 * ck;

    // 첫 판 두 장이 일어선다 + 카메라가 한 번 내려온다
    if (t >= D304.stand && phase === 'top') {
      phase = 'down';
      solveFinal();
    }
    if (phase !== 'top') {
      const sk = easeInOut(clamp01((t - D304.stand) / D304.standDur));
      const ck2 = easeInOut(clamp01((t - D304.stand) / D304.descendDur));
      for (const c of cards) {
        if (c.slot !== fp * 2 && c.slot !== fp * 2 + 1) continue;
        const isA = c.slot === fp * 2;
        c.group.rotation.x = (Math.PI / 2) * sk;
        if (finalTargets !== null) {
          const tx = isA ? finalTargets.ax : finalTargets.bx;
          const tw = isA ? finalTargets.aw : finalTargets.bw;
          const th = isA ? finalTargets.ah : finalTargets.bh;
          c.group.position.x = c.home.x + (tx - c.home.x) * sk;
          c.group.scale.set(1 + (tw / CARD_W - 1) * sk, 1, 1 + (th / CARD_H - 1) * sk);
        }
      }
      camera.position.lerpVectors(topPos, finalPos, ck2);
      const look = new THREE.Vector3().lerpVectors(lookTop, finalLook, ck2);
      camera.lookAt(look);
      front.intensity = 22 * clamp01((t - D304.stand - 0.4) / 1.0);
    }
    if (phase === 'down' && t >= D304.handoff) {
      phase = 'done';
      handedAt = t;
      opts.onHandoff();
    }
    if (phase === 'done') {
      // 대결 화면 뒤 배경으로 물러난다: 두 장은 DOM 카드가 덮은 뒤 감추고, 노출을 낮춘다
      const k = clamp01((t - handedAt) / 0.9);
      if (t - handedAt > 0.6) for (const c of cards) if (c.slot === fp * 2 || c.slot === fp * 2 + 1) c.group.visible = false;
      renderer.toneMappingExposure = 1 - 0.72 * k;
      bloom.strength = 0.5 * (1 - 0.5 * k);
      if (k >= 1) stopped = true;
    }
    composer.render();
    if (!stopped) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);

  return {
    setRun,
    firstPair: () => fp,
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
