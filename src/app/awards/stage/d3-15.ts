// 출발 3차 D3-15 "포스터 열차" 거친 시안. 입장 무대 앞 바닥(z 7.6)에 금 레일 두 줄을 깔고, 대진 16편을 실은 열차가 들어와 선다.
// 0~0.4 입장 조명을 낮춘다 → 0.4 컷: 레일 옆 낮은 자리, 레일이 가운데에서 좌우 끝까지 켜진다 →
// 0.6~ 오른쪽 어둠 끝에서 전조등(SpotLight)이 다가온다, 바닥이 떨린다 [1.4 대기: 대진·그림] →
// 1.4~4.1 화차 16량이 칸 등을 켠 채 지나며 감속 → 3.55~ 연결기가 앞에서부터 차례로 부딪혀 뒤 칸이 밀리며 흔들리다 선다 →
// 4.6~5.8 첫 판 두 화차 판에 스폿, 나머지 14량 등을 낮추고 카메라가 한 번 밀어 대결 카드 자리에 맞춘다 → 5.9 인계.
import * as THREE from 'three';
import { coverCrop } from '@/lib/awards/orbit';
import { TRAIN, trainCar } from '@/lib/awards/launch';

export const DUEL_CUT = 0.4;
export const DUEL_HOLD = 1.4;
export const DUEL_PUSH = 4.6;
export const DUEL_PUSH_END = 5.8;
export const DUEL_END = 5.9;

export interface DuelCast {
  pair: [string | null, string | null];
  crowd: string[];
}

/** 대결 화면 카드 자리(캔버스 px). 화면 크기에서 awards.module.css .match 식을 따라 계산한다(D3-10과 같은 식) */
export function cardRects(w: number, h: number) {
  if (w > 640) {
    const nav = 64;
    const ch = Math.min(440, Math.max(260, h - nav - 292));
    const cw = (ch * 3) / 4;
    const gap = 76;
    const block = 87 + 32 + ch + 90;
    const avail = h - nav - 16 - 64;
    const top = nav + 16 + Math.max(0, (avail - block) / 2) + 87 + 32;
    return { cw, ch, gap, cy: top + ch / 2 };
  }
  const nav = 56;
  const gap = 8;
  const cw = (w - 24 - gap) / 2;
  const ch = Math.min((cw * 5.6) / 3, h - 330);
  const top = nav + 20 + 64 + 22;
  return { cw, ch, gap, cy: top + ch / 2 };
}

const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);
const ease = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const ramp = (t: number, at: number, dur: number) => clamp01((t - at) / dur);

const CARS = 16;
/** 첫 판 두 화차(가운데) */
const PAIR = [7, 8] as const;
const PANEL_H = 2.8;
const BED_Y = 0.95;
const GAUGE = 1.44;
const RAIL_FROM = -46;
const RAIL_TO = 190;
const RAIL_SEG = 2;

export function buildDuel(
  scene: THREE.Scene,
  track: <T extends { dispose(): void }>(x: T) => T,
  mats: { marble: THREE.Material; goldEdge: THREE.Material; goldMatte: THREE.Material; stone: THREE.Material },
  loader: THREE.TextureLoader,
  renderer: THREE.WebGLRenderer,
) {
  const blank = track(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1));
  blank.needsUpdate = true;
  const root = new THREE.Group();
  // 늘 보이게 두고(처음 compileAsync에 들어가고 광원 수가 바뀌지 않게) 출발 전에는 화면 밖 아래로 내린다.
  // 1차 녹화: 컷에서 root를 처음 보이게 하자 광원 수가 바뀌어 무대 전체 셰이더를 다시 만드느라 1.6초 멈췄다
  root.position.set(0, -1000, 7.6);
  scene.add(root);

  // ── 레일(빛나는 금 막대 조각) + 침목 ──
  const railN = Math.ceil((RAIL_TO - RAIL_FROM) / RAIL_SEG);
  const railMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true, toneMapped: false }));
  const rails = new THREE.InstancedMesh(track(new THREE.BoxGeometry(RAIL_SEG * 1.002, 0.11, 0.09)), railMat, railN * 2);
  const m4 = new THREE.Matrix4();
  const railX: number[] = [];
  for (let s = 0; s < 2; s++)
    for (let i = 0; i < railN; i++) {
      const x = RAIL_FROM + (i + 0.5) * RAIL_SEG;
      m4.makeTranslation(x, 0.2, (s === 0 ? -1 : 1) * (GAUGE / 2));
      rails.setMatrixAt(s * railN + i, m4);
      rails.setColorAt(s * railN + i, new THREE.Color(0, 0, 0));
      railX.push(x);
    }
  root.add(rails);
  const railBedMat = track(new THREE.MeshStandardMaterial({ color: 0x3a2a17, roughness: 0.35, metalness: 0.9 }));
  for (const s of [-1, 1]) {
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(RAIL_TO - RAIL_FROM, 0.1, 0.16)), railBedMat);
    base.position.set((RAIL_FROM + RAIL_TO) / 2, 0.1, (s * GAUGE) / 2);
    root.add(base);
  }
  const sleeperN = Math.ceil((RAIL_TO - RAIL_FROM) / 0.9);
  const sleepers = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.26, 0.07, 2.3)),
    track(new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.75, metalness: 0.1 })),
    sleeperN,
  );
  for (let i = 0; i < sleeperN; i++) {
    m4.makeTranslation(RAIL_FROM + i * 0.9, 0.04, 0);
    sleepers.setMatrixAt(i, m4);
  }
  root.add(sleepers);

  // ── 기관차 ──
  const bodyMat = track(new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 0.32, metalness: 0.75 }));
  const wheelMat = track(new THREE.MeshStandardMaterial({ color: 0x0e0c0a, roughness: 0.4, metalness: 0.85 }));
  const wheelGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 20));
  const bigWheelGeo = track(new THREE.CylinderGeometry(0.5, 0.5, 0.14, 24));
  const loco = new THREE.Group();
  const LOCO_L = 5.2;
  {
    const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(LOCO_L, 0.34, 1.5)), bodyMat);
    chassis.position.y = 0.85;
    const boiler = new THREE.Mesh(track(new THREE.CylinderGeometry(0.78, 0.78, 3.4, 28)), bodyMat);
    boiler.rotation.z = Math.PI / 2;
    boiler.position.set(-0.75, 1.82, 0);
    const smoke = new THREE.Mesh(track(new THREE.CylinderGeometry(0.84, 0.84, 0.5, 28)), bodyMat);
    smoke.rotation.z = Math.PI / 2;
    smoke.position.set(-2.3, 1.82, 0);
    const cab = new THREE.Mesh(track(new THREE.BoxGeometry(1.6, 2.1, 1.7)), bodyMat);
    cab.position.set(1.75, 2.05, 0);
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 0.12, 1.9)), mats.goldEdge);
    roof.position.set(1.75, 3.16, 0);
    const chimney = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.17, 0.8, 16)), bodyMat);
    chimney.position.set(-1.8, 2.95, 0);
    const bands = [-1.6, -0.4, 0.6].map((x) => {
      const b = new THREE.Mesh(track(new THREE.TorusGeometry(0.8, 0.045, 8, 32)), mats.goldEdge);
      b.rotation.y = Math.PI / 2;
      b.position.set(x, 1.82, 0);
      return b;
    });
    const sideGold = new THREE.Mesh(track(new THREE.BoxGeometry(LOCO_L, 0.07, 1.54)), mats.goldEdge);
    sideGold.position.y = 1.03;
    loco.add(chassis, boiler, smoke, cab, roof, chimney, sideGold, ...bands);
    for (const x of [-1.5, 0, 1.5])
      for (const z of [-0.7, 0.7]) {
        const w = new THREE.Mesh(bigWheelGeo, wheelMat);
        w.rotation.x = Math.PI / 2;
        w.position.set(x, 0.52, z);
        loco.add(w);
      }
  }
  // 전조등: 하우징 + 빛나는 렌즈(안개를 받지 않아 멀리서도 점으로 보인다) + 실제 SpotLight
  const lensMat = track(new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, toneMapped: false }));
  const lensOn = new THREE.Color(1, 0.86, 0.6);
  {
    const housing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.36, 0.36, 0.34, 24)), mats.goldEdge);
    housing.rotation.z = Math.PI / 2;
    housing.position.set(-2.62, 2.0, 0);
    const lens = new THREE.Mesh(track(new THREE.CircleGeometry(0.3, 24)), lensMat);
    lens.rotation.y = -Math.PI / 2;
    lens.position.set(-2.8, 2.0, 0);
    loco.add(housing, lens);
  }
  const head = new THREE.SpotLight(0xffe2b0, 0, 70, 0.42, 0.45, 1.1);
  head.position.set(-2.85, 2.0, 0);
  head.target.position.set(-30, 0, 0);
  loco.add(head, head.target);
  root.add(loco);

  // ── 화차 16량: 바닥·바퀴·연결기·칸 등 + 대진 포스터 판(금 테) ──
  const panelMats: THREE.MeshBasicMaterial[] = [];
  const lampMats: THREE.MeshBasicMaterial[] = [];
  const lampOn = new THREE.Color(1, 0.6, 0.24);
  const cars: {
    g: THREE.Group;
    bed: THREE.Mesh;
    gold: THREE.Mesh;
    lamp: THREE.Mesh;
    wheels: THREE.Mesh[];
    couplers: THREE.Mesh[];
    panel: THREE.Group;
    face: THREE.Mesh;
    backing: THREE.Mesh;
    frame: THREE.Mesh[];
    posts: THREE.Mesh[];
    tex: THREE.Texture | null;
  }[] = [];
  const bedGeo = track(new THREE.BoxGeometry(1, 0.24, 1.6));
  const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
  const faceGeo = track(new THREE.PlaneGeometry(1, 1));
  for (let i = 0; i < CARS; i++) {
    const g = new THREE.Group();
    const bed = new THREE.Mesh(bedGeo, bodyMat);
    bed.position.y = BED_Y;
    const gold = new THREE.Mesh(unitBox, mats.goldEdge);
    const lampMat = track(new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false }));
    lampMats.push(lampMat);
    const lamp = new THREE.Mesh(unitBox, lampMat);
    const wheels = [0, 1, 2, 3].map(() => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      return w;
    });
    const couplers = [0, 1].map(() => new THREE.Mesh(unitBox, bodyMat));
    const panel = new THREE.Group();
    const faceMat = track(new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false, map: blank }));
    panelMats.push(faceMat);
    const face = new THREE.Mesh(faceGeo, faceMat);
    const backing = new THREE.Mesh(unitBox, mats.stone);
    const frame = [0, 1, 2, 3].map(() => new THREE.Mesh(unitBox, mats.goldEdge));
    const posts = [0, 1].map(() => new THREE.Mesh(unitBox, mats.goldMatte));
    panel.add(face, backing, ...frame, ...posts);
    g.add(bed, gold, lamp, ...wheels, ...couplers, panel);
    root.add(g);
    cars.push({ g, bed, gold, lamp, wheels, couplers, panel, face, backing, frame, posts, tex: null });
  }

  // 첫 판 두 판 위 스폿
  const spots = [0, 1].map(() => {
    const s = new THREE.SpotLight(0xfff0d6, 0, 30, 0.28, 0.5, 1.1);
    root.add(s, s.target);
    return s;
  });
  // 열차 위 따뜻한 넓은 조명(도착하면 승강장이 드러난다)
  const wash = new THREE.SpotLight(0xffd29a, 0, 60, 0.9, 0.8, 1.0);
  wash.position.set(0, 14, 9);
  wash.target.position.set(0, 0, 0);
  root.add(wash, wash.target);

  // ── 배치(캔버스 크기마다) ──
  let pitch = 2.6;
  let pw = 2.1;
  let panelY = 2.6;
  const fitTex = (tex: THREE.Texture, aspect: number) => {
    const img = tex.image as { width?: number; height?: number };
    const c = coverCrop(img.width ?? 0, img.height ?? 0, aspect);
    tex.repeat.set(c.repeatX, c.repeatY);
    tex.offset.set(c.offsetX, c.offsetY);
  };
  const cam = { fov: 34, start: new THREE.Vector3(), startLook: new THREE.Vector3(), end: new THREE.Vector3(), endLook: new THREE.Vector3() };
  const place = (w: number, h: number, fovDeg: number) => {
    const r = cardRects(w, h);
    const k = PANEL_H / r.ch;
    pw = r.cw * k;
    const ft = Math.min(0.12, r.gap * k * 0.3);
    pitch = (r.cw + r.gap) * k;
    const L = pitch - 0.1;
    const bedTop = BED_Y + 0.12;
    panelY = bedTop + 0.18 + ft + PANEL_H / 2;
    for (const c of cars) {
      c.bed.scale.set(L, 1, 1);
      c.gold.scale.set(L, 0.06, 0.02);
      c.gold.position.set(0, BED_Y + 0.02, 0.81);
      c.lamp.scale.set(L * 0.86, 0.08, 0.03);
      c.lamp.position.set(0, BED_Y - 0.1, 0.815);
      c.wheels.forEach((wh, j) => wh.position.set((j < 2 ? -1 : 1) * L * 0.3, 0.32, (j % 2 === 0 ? -1 : 1) * 0.7));
      c.couplers.forEach((cp, j) => {
        cp.scale.set(0.1, 0.12, 0.14);
        cp.position.set((j === 0 ? -1 : 1) * (L / 2 + 0.03), 0.78, 0);
      });
      c.panel.position.set(0, panelY, 0);
      c.face.scale.set(pw, PANEL_H, 1);
      c.backing.scale.set(pw + ft * 2, PANEL_H + ft * 2, 0.1);
      c.backing.position.z = -0.06;
      const [t, b, lf, rt] = c.frame;
      t.scale.set(pw + ft * 2, ft, ft);
      t.position.set(0, PANEL_H / 2 + ft / 2, -0.01);
      b.scale.set(pw + ft * 2, ft, ft);
      b.position.set(0, -PANEL_H / 2 - ft / 2, -0.01);
      lf.scale.set(ft, PANEL_H, ft);
      lf.position.set(-pw / 2 - ft / 2, 0, -0.01);
      rt.scale.set(ft, PANEL_H, ft);
      rt.position.set(pw / 2 + ft / 2, 0, -0.01);
      c.posts.forEach((p, j) => {
        p.scale.set(0.09, 0.2, 0.09);
        p.position.set((j === 0 ? -1 : 1) * pw * 0.3, -PANEL_H / 2 - ft - 0.1, -0.06);
      });
      if (c.tex) fitTex(c.tex, pw / PANEL_H);
    }
    // 끝 자세: 두 판이 대결 카드 자리
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
    const dist = (PANEL_H * h) / (2 * r.ch * tanHalf);
    const ndcY = 1 - (2 * r.cy) / h;
    const camY = panelY - ndcY * dist * tanHalf;
    cam.fov = fovDeg;
    cam.end.set(0, camY, dist);
    cam.endLook.set(0, camY, 0);
    // 시작 자세: 레일 옆 낮은 자리. 레일이 사라지는 오른쪽 끝(+x)이 화면 오른쪽 안쪽, 첫 판 자리(원점)가 왼쪽 안쪽
    const hHalf = Math.atan(tanHalf * (w / h));
    const s = hHalf * 1.2;
    const a = hHalf * 0.72; // 1차 녹화: 0.5에서는 첫 판 두 화차가 왼쪽 끝에 잘려 섰다
    const R = w > 640 ? 10 : 14;
    cam.start.set(-R * Math.cos(s), 1.5, R * Math.sin(s));
    cam.startLook.set(cam.start.x + Math.cos(a) * 10, 2.1, cam.start.z - Math.sin(a) * 10);
    // 두 판 위 스폿
    spots.forEach((sp, i) => {
      const x = (i === 0 ? -1 : 1) * (pitch / 2);
      sp.position.set(x * 0.7, panelY + 6, 3.2);
      sp.target.position.set(x, panelY, 0);
    });
  };

  // ── 출연진 ──
  let pending = 0;
  let castSet = false;
  let castAt = 0;
  const setTex = (i: number, tex: THREE.Texture) => {
    const c = cars[i];
    c.tex = tex;
    fitTex(tex, pw / PANEL_H);
    tex.needsUpdate = true;
    renderer.initTexture(tex);
    panelMats[i].map = tex;
  };
  const setCast = (cast: DuelCast, fallback: (THREE.Texture | null)[]) => {
    castSet = true;
    castAt = performance.now();
    const pool = fallback.filter((t): t is THREE.Texture => t !== null);
    const crowd = cast.crowd.slice(0, CARS - 2);
    const order: (string | null)[] = [];
    let ci = 0;
    for (let i = 0; i < CARS; i++) {
      if (i === PAIR[0]) order.push(cast.pair[0]);
      else if (i === PAIR[1]) order.push(cast.pair[1]);
      else order.push(crowd[ci++] ?? null);
    }
    order.forEach((url, i) => {
      const isPair = i === PAIR[0] || i === PAIR[1];
      const fallbackTex = () => {
        if (!isPair && pool.length) {
          const t2 = pool[i % pool.length].clone();
          t2.colorSpace = THREE.SRGBColorSpace;
          track(t2);
          setTex(i, t2);
        }
      };
      if (url === null) {
        fallbackTex();
        return;
      }
      if (isPair) pending++;
      loader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 8;
          track(tex);
          setTex(i, tex);
          if (isPair) pending--;
        },
        undefined,
        () => {
          fallbackTex();
          if (isPair) pending--;
        },
      );
    });
  };
  const ready = () => castSet && (pending === 0 || performance.now() - castAt > 600);

  const tmpLook = new THREE.Vector3();
  const update = (lt: number, camera: THREE.PerspectiveCamera, env: { hemi: THREE.HemisphereLight; scene: THREE.Scene }, nowSec = 0) => {
    const on = lt >= DUEL_CUT;
    root.position.y = on ? 0 : -1000;
    if (!on) return null;

    // 레일 점등: 가운데에서 좌우 끝까지(오른쪽 끝은 열차가 올 어둠)
    const c = new THREE.Color();
    for (let s = 0; s < 2; s++)
      for (let i = 0; i < railN; i++) {
        const x = railX[i];
        const k = ramp(lt, DUEL_CUT + 0.02 + Math.abs(x) / 260, 0.1);
        rails.setColorAt(s * railN + i, c.setRGB(1, 0.7, 0.32).multiplyScalar(0.05 + 1.25 * k));
      }
    if (rails.instanceColor) rails.instanceColor.needsUpdate = true;

    // 열차 자리
    const locoFinal = (-(CARS - 1) / 2) * pitch - pitch / 2 - LOCO_L / 2 - 0.1;
    const lc = trainCar(lt, -1);
    loco.position.set(locoFinal + lc.dx, 0, 0);
    const travel = lc.dx;
    for (let i = 0; i < CARS; i++) {
      const tc = trainCar(lt, i);
      const x = (i - (CARS - 1) / 2) * pitch + tc.dx;
      cars[i].g.position.set(x, 0, 0);
      cars[i].g.rotation.z = tc.tilt;
      for (const wh of cars[i].wheels) wh.rotation.y = -x / 0.32;
    }

    // 전조등: 0.6부터 켜져 다가온다
    const headK = ramp(lt, TRAIN.start - 0.05, 0.25);
    lensMat.color.copy(lensOn).multiplyScalar(9 * headK);
    head.intensity = 520 * headK;

    // 판·칸 등: 달리는 동안 밝게, 4.6부터 첫 판 두 판만 남긴다
    const focus = ease((lt - DUEL_PUSH) / 0.8);
    for (let i = 0; i < CARS; i++) {
      const isPair = i === PAIR[0] || i === PAIR[1];
      const hasTex = cars[i].tex !== null;
      const base = hasTex ? 0.92 : 0.04;
      const v = isPair ? (hasTex ? 0.92 + 0.08 * focus : 0.04) : base * (1 - 0.68 * focus);
      panelMats[i].color.setScalar(v);
      lampMats[i].color.copy(lampOn).multiplyScalar(isPair ? 3.2 : 3.2 * (1 - 0.8 * focus));
    }
    spots.forEach((s) => (s.intensity = 60 * focus));
    wash.intensity = 120 * ramp(lt, 2.2, 1.6) * (1 - 0.45 * focus);
    env.hemi.intensity = 0.06 + 0.12 * ramp(lt, 2.2, 1.6);
    env.scene.environmentIntensity = 0.5 + 0.5 * ramp(lt, 2.2, 1.6);

    // 카메라: 고정 → 4.6부터 한 번 밀어 카드 자리로. 열차가 가까울수록, 연결기가 부딪힐 때 바닥이 떨린다
    const push = ease((lt - DUEL_PUSH) / (DUEL_PUSH_END - DUEL_PUSH));
    camera.position.lerpVectors(cam.start, cam.end, push);
    tmpLook.lerpVectors(cam.startLook, cam.endLook, push);
    const near = clamp01(1 - travel / 90) * (lt < TRAIN.stop ? 1 : 0);
    const jolt = lt > TRAIN.waveAt ? Math.exp(-(lt - TRAIN.waveAt) * 3.5) : 0;
    const amp = (0.012 * near + 0.05 * jolt) * (1 - push);
    camera.position.y += amp * Math.sin(nowSec * 71) + amp * 0.6 * Math.sin(nowSec * 113);
    camera.position.x += amp * 0.5 * Math.sin(nowSec * 89);
    camera.position.add(root.position);
    camera.lookAt(tmpLook.add(root.position));
    if (Math.abs(camera.fov - cam.fov) > 0.01) {
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
    }
    return 0.82 + (1.05 - 0.82) * focus;
  };

  return { root, place, setCast, ready, update };
}
