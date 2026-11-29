// 출발 3차 D3-10 "팔각 단 위 대치" 거친 시안. 입장 무대에서 멀리 떨어진 자리(x 120)에 대결 단을 따로 세운다.
// 0.6초 컷: 어두운 팔각 단 옆 낮은 고정 숏, 금 액자·받침을 단 첫 판 두 판이 비스듬히 마주 서 있다(위 스폿).
// 0.6~2.6 두 액자 테에 림라이트가 차례로 오름 → 2.6 조명 격자 한 번에 점등(노출 0.82→1.1, 단·관중 14판) →
// 3.4~5.0 두 판이 돌아서 카메라를 보고 카메라가 한 번 물러나 대결 화면 카드 자리에 맞춘다 → 5.1 인계.
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { coverCrop } from '@/lib/awards/orbit';

export const DUEL_CUT = 0.6;
export const DUEL_LIGHTS = 2.6;
export const DUEL_TURN = 3.4;
export const DUEL_TURN_END = 5.0;
export const DUEL_END = 5.1;

export interface DuelCast {
  pair: [string | null, string | null];
  crowd: string[];
}

/** 대결 화면 카드 자리(캔버스 px). 화면 크기에서 awards.module.css .match 식을 따라 계산한다 */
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

export function buildDuel(
  scene: THREE.Scene,
  track: <T extends { dispose(): void }>(x: T) => T,
  mats: { marble: THREE.Material; goldEdge: THREE.Material; goldMatte: THREE.Material; stone: THREE.Material },
  loader: THREE.TextureLoader,
  renderer: THREE.WebGLRenderer,
) {
  RectAreaLightUniformsLib.init();
  // 그림 자리표(1×1 흰색): 처음부터 map이 있어야 그림이 와도 셰이더를 다시 만들지 않는다
  const blank = track(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1));
  blank.needsUpdate = true;
  const root = new THREE.Group();
  root.position.set(120, 0, 0);
  scene.add(root);

  // ── 바닥·팔각 단 ──
  const floor = new THREE.Mesh(
    track(new THREE.PlaneGeometry(90, 90)),
    track(new THREE.MeshPhysicalMaterial({ color: 0x0a0806, roughness: 0.32, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.2 })),
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);
  const DAIS_TOP = 0.62;
  const band = new THREE.Mesh(track(new THREE.CylinderGeometry(6.25, 6.4, 0.5, 8)), mats.goldEdge);
  band.position.y = 0.25;
  band.rotation.y = Math.PI / 8;
  const top = new THREE.Mesh(track(new THREE.CylinderGeometry(6.05, 6.05, 0.12, 8)), mats.marble);
  top.position.y = DAIS_TOP - 0.06;
  top.rotation.y = Math.PI / 8;
  root.add(band, top);
  // 단 위 금 이음매 팔각 선(두 판 사이 대결 축)
  const inlay = new THREE.Mesh(track(new THREE.TorusGeometry(3.2, 0.025, 6, 8)), mats.goldEdge);
  inlay.rotation.x = Math.PI / 2;
  inlay.rotation.z = Math.PI / 8;
  inlay.position.y = DAIS_TOP + 0.005;
  root.add(inlay);

  // ── 객석 계단: 단 둘레 8면 × 3단(뒤쪽 5면만 높게) ──
  const tierMat = track(new THREE.MeshStandardMaterial({ color: 0x17120d, roughness: 0.55, metalness: 0.15 }));
  const tierEdge = track(new THREE.MeshBasicMaterial({ color: 0x000000 }));
  const tierEdgeOn = new THREE.Color(0xc9a24e);
  const TIER_R = [9.2, 11.4, 13.6];
  const TIER_H = [0.7, 1.5, 2.3];
  for (let face = 0; face < 8; face++) {
    const a = (face / 8) * Math.PI * 2 + Math.PI / 2; // face 0 = 카메라 쪽(+z)
    if (Math.abs(Math.sin(a)) > 0.9 && Math.sin(a) > 0) continue; // 카메라 앞면은 비운다
    for (let i = 0; i < 3; i++) {
      const r = TIER_R[i];
      const len = 2 * r * Math.tan(Math.PI / 8) + 0.02;
      const b = new THREE.Mesh(track(new THREE.BoxGeometry(len, TIER_H[i], 2.2)), tierMat);
      b.position.set(Math.cos(a) * (r + 1.1), TIER_H[i] / 2, Math.sin(a) * (r + 1.1));
      b.rotation.y = -a + Math.PI / 2;
      root.add(b);
      const e = new THREE.Mesh(track(new THREE.BoxGeometry(len, 0.03, 0.03)), tierEdge);
      e.position.set(Math.cos(a) * r, TIER_H[i], Math.sin(a) * r);
      e.rotation.y = -a + Math.PI / 2;
      root.add(e);
    }
  }

  // ── 관중 14판: 뒤쪽 계단 2·3단에 7판씩, 단 가운데를 본다 ──
  const crowdGeo = track(new THREE.PlaneGeometry(1.5, 2.0));
  const crowdBack = track(new THREE.BoxGeometry(1.62, 2.12, 0.08));
  const crowd: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }[] = [];
  for (let i = 0; i < 14; i++) {
    const tier = i < 7 ? 1 : 2;
    const k = (i % 7) / 6;
    const a = Math.PI + 0.32 + k * (Math.PI - 0.64) + (tier === 2 ? 0.07 : 0); // 뒤쪽 반원
    const r = TIER_R[tier] + 1.0;
    const mat = track(new THREE.MeshStandardMaterial({ color: 0x9a9088, roughness: 0.62, metalness: 0, map: blank }));
    const g = new THREE.Group();
    const m = new THREE.Mesh(crowdGeo, mat);
    m.position.z = 0.045;
    const bk = new THREE.Mesh(crowdBack, mats.goldMatte);
    g.add(bk, m);
    g.position.set(Math.cos(a) * r, TIER_H[tier] + 1.06, Math.sin(a) * r);
    g.lookAt(0, TIER_H[tier] + 1.06, 0);
    root.add(g);
    crowd.push({ mesh: m, mat });
  }

  // ── 두 판: 포스터 + 두께 있는 금 액자 + 검정 뒤판 + 받침 ──
  const PANEL_H = 2.8;
  const STAND_H = 0.9;
  const panels = [0, 1].map(() => {
    const g = new THREE.Group();
    const face = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), track(new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false, map: blank })));
    const backing = new THREE.Mesh(track(new THREE.BoxGeometry(1, 1, 0.12)), mats.stone);
    backing.position.z = -0.07;
    const frame = [0, 1, 2, 3].map(() => new THREE.Mesh(track(new THREE.BoxGeometry(1, 1, 1)), mats.goldEdge));
    const stand = new THREE.Group();
    const col = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 1, 0.5)), mats.stone);
    const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(1, 0.14, 0.9)), mats.goldMatte);
    stand.add(col, plinth);
    g.add(face, backing, ...frame, stand);
    root.add(g);
    return { g, face, faceMat: face.material as THREE.MeshBasicMaterial, backing, frame, col, plinth, tex: null as THREE.Texture | null, w: 2.1 };
  });
  const layoutPanel = (p: (typeof panels)[number], w: number, ft: number) => {
    p.w = w;
    const h = PANEL_H;
    p.face.scale.set(w, h, 1);
    p.backing.scale.set(w + ft * 2, h + ft * 2, 1);
    const [t, b, l, r] = p.frame;
    t.scale.set(w + ft * 2, ft, ft);
    t.position.set(0, h / 2 + ft / 2, -0.02);
    b.scale.set(w + ft * 2, ft, ft);
    b.position.set(0, -h / 2 - ft / 2, -0.02);
    l.scale.set(ft, h, ft);
    l.position.set(-w / 2 - ft / 2, 0, -0.02);
    r.scale.set(ft, h, ft);
    r.position.set(w / 2 + ft / 2, 0, -0.02);
    // 받침: 판 아래 기둥 + 단 위 금 판
    p.col.scale.set(Math.min(0.5, w * 0.3), STAND_H, 1);
    p.col.position.set(0, -h / 2 - ft - STAND_H / 2, -0.07);
    p.plinth.scale.set(Math.max(0.8, w * 0.6), 1, 1);
    p.plinth.position.set(0, -h / 2 - ft - STAND_H + 0.07, -0.07);
    if (p.tex) fitTex(p.tex, w / h);
  };
  const fitTex = (tex: THREE.Texture, aspect: number) => {
    const img = tex.image as { width?: number; height?: number };
    const c = coverCrop(img.width ?? 0, img.height ?? 0, aspect);
    tex.repeat.set(c.repeatX, c.repeatY);
    tex.offset.set(c.offsetX, c.offsetY);
  };

  // ── 조명: 판마다 위 스폿 + 뒤 림, 머리 위 조명 격자(빛나는 박스 40 + 면광 4) ──
  const spots = [0, 1].map(() => {
    const s = new THREE.SpotLight(0xfff0d6, 0, 30, 0.3, 0.55, 1.2);
    root.add(s, s.target);
    return s;
  });
  const rims = [0, 1].map(() => {
    const s = new THREE.SpotLight(0xffd79a, 0, 30, 0.32, 0.5, 1.2);
    root.add(s, s.target);
    return s;
  });
  const GRID_Y = 7.6;
  const fixtureMat = track(new THREE.MeshBasicMaterial({ color: 0x000000 }));
  const fixtureOn = new THREE.Color(0xfff1d8);
  const trussMat = track(new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 0.4, metalness: 0.8 }));
  const fixtureGeo = track(new THREE.BoxGeometry(1.1, 0.16, 0.55));
  for (let row = 0; row < 5; row++) {
    const z = -8 + row * 3.4;
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(22, 0.22, 0.22)), trussMat);
    bar.position.set(0, GRID_Y + 0.2, z);
    root.add(bar);
    for (let col = 0; col < 8; col++) {
      const f = new THREE.Mesh(fixtureGeo, fixtureMat);
      f.position.set(-9.45 + col * 2.7, GRID_Y, z);
      root.add(f);
    }
  }
  for (let col = 0; col < 3; col++) {
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.22, 15)), trussMat);
    bar.position.set(-8 + col * 8, GRID_Y + 0.2, -1.2);
    root.add(bar);
  }
  const areas = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) => {
      const a = new THREE.RectAreaLight(0xfff1d8, 0, 9, 4);
      a.position.set(sx * 5, GRID_Y - 0.1, sz * 3.5 - 1.5);
      a.lookAt(sx * 5, 0, sz * 3.5 - 1.5);
      root.add(a);
      return a;
    }),
  );

  // ── 배치(캔버스 크기마다) ──
  const cam = { fov: 34, start: new THREE.Vector3(), startLook: new THREE.Vector3(), end: new THREE.Vector3(), endLook: new THREE.Vector3() };
  let sepHalf = 1.4;
  let panelY = 2.9;
  const place = (w: number, h: number, fovDeg: number) => {
    const r = cardRects(w, h);
    const k = PANEL_H / r.ch; // px → 월드
    const pw = r.cw * k;
    const ft = Math.min(0.2, r.gap * k * 0.32);
    sepHalf = ((r.cw + r.gap) / 2) * k;
    for (const p of panels) layoutPanel(p, pw, ft);
    panelY = DAIS_TOP + STAND_H + ft + PANEL_H / 2;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
    const dist = (PANEL_H * h) / (2 * r.ch * tanHalf);
    const ndcY = 1 - (2 * r.cy) / h;
    const camY = panelY - ndcY * dist * tanHalf;
    cam.fov = fovDeg;
    cam.end.set(0, camY, dist);
    cam.endLook.set(0, camY, 0);
    // 옆 낮은 숏: 더 가깝고 낮게, 위로 올려다본다(격자가 화면 위에 들어오게)
    // 1차 녹화(11-29): 0.72배 거리에서는 두 판이 화면을 넘쳐 '마주 선 두 판'이 읽히지 않았다. 둘이 통째로 들어오게 물리고 옆으로 비킨다
    cam.start.set(1.3, DAIS_TOP + 0.6, dist * 0.8);
    cam.startLook.set(0, panelY + 0.5, -1.0);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      spots[i].position.set(side * sepHalf * 0.8, GRID_Y - 0.3, 1.2);
      spots[i].target.position.set(side * sepHalf, panelY, 0);
      rims[i].position.set(side * (sepHalf + 2.6), panelY + 3.5, -3.2);
      rims[i].target.position.set(side * sepHalf, panelY + 0.3, 0);
    }
  };

  // ── 출연진 ──
  let pending = 0;
  let castSet = false;
  let castAt = 0;
  const setCast = (cast: DuelCast, fallback: (THREE.Texture | null)[]) => {
    castSet = true;
    castAt = performance.now();
    cast.pair.forEach((url, i) => {
      if (url === null) return;
      pending++;
      const done = () => {
        pending--;
      };
      loader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 8;
          panels[i].tex = tex;
          fitTex(tex, panels[i].w / PANEL_H);
          renderer.initTexture(tex);
          panels[i].faceMat.map = tex;
          track(tex);
          done();
        },
        undefined,
        done,
      );
    });
    // 관중: 대진 나머지(최대 14). 모자라면 벽 포스터로 채운다
    const urls = cast.crowd.slice(0, 14);
    const pool = fallback.filter((t): t is THREE.Texture => t !== null);
    crowd.forEach((c, i) => {
      const url = urls[i];
      const apply = (tex: THREE.Texture) => {
        const t2 = tex.clone();
        t2.colorSpace = THREE.SRGBColorSpace;
        fitTex(t2, 1.5 / 2.0);
        t2.needsUpdate = true;
        c.mat.map = t2;
        c.mat.color.set(0xffffff);
        track(t2);
      };
      if (url !== undefined) loader.load(url, apply, undefined, () => pool.length && apply(pool[i % pool.length]));
      else if (pool.length) apply(pool[i % pool.length]);
    });
  };
  /** 0.6초 컷에서 멈춰 기다릴지: 대진이 안 왔거나 두 판 그림을 읽는 중 */
  const ready = () => castSet && (pending === 0 || performance.now() - castAt > 600);

  /** lt: 출발 시계(초). 카메라·조명·판 자세를 정하고 노출을 돌려준다 */
  const update = (lt: number, camera: THREE.PerspectiveCamera, env: { hemi: THREE.HemisphereLight; scene: THREE.Scene }) => {
    const on = lt >= DUEL_CUT;
    root.visible = on;
    if (!on) return null;
    const lightK = ramp(lt, DUEL_LIGHTS, 0.15);
    const lightSettle = ramp(lt, DUEL_LIGHTS, 0.8);
    const turn = ease((lt - DUEL_TURN) / (DUEL_TURN_END - DUEL_TURN));
    // 카메라: 고정 → 3.4부터 한 번 물러남
    camera.position.lerpVectors(cam.start, cam.end, turn).add(root.position);
    const look = new THREE.Vector3().lerpVectors(cam.startLook, cam.endLook, turn);
    camera.lookAt(look.add(root.position));
    if (Math.abs(camera.fov - cam.fov) > 0.01) {
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
    }
    // 판: 비스듬히 마주 섬(±60°, 조금 더 벌어져) → 돌아서 정면, 카드 자리로
    panels.forEach((p, i) => {
      const side = i === 0 ? -1 : 1;
      const x = side * (sepHalf + 0.55 * (1 - turn));
      p.g.position.set(x, panelY, -0.3 * (1 - turn));
      p.g.rotation.y = -side * THREE.MathUtils.degToRad(60) * (1 - turn);
      // 포스터: 어둠 속 스폿 아래 반쯤 → 점등 뒤 원래 밝기(인계 때 DOM 카드와 같게)
      p.faceMat.color.setScalar(p.tex ? 0.42 + 0.58 * lightSettle : 0.012);
    });
    // 위 스폿: 컷과 함께 켜져 있다. 림: 왼쪽 0.6~1.6, 오른쪽 1.6~2.6
    spots.forEach((s) => (s.intensity = 38 * (1 - 0.4 * lightK)));
    rims[0].intensity = 90 * ease((lt - DUEL_CUT) / 1.0);
    rims[1].intensity = 90 * ease((lt - DUEL_CUT - 1.0) / 1.0);
    // 격자 점등(0.15초, 한 번에)
    fixtureMat.color.copy(fixtureOn).multiplyScalar(0.01 + 3.2 * lightK);
    for (const a of areas) a.intensity = 7 * lightK;
    tierEdge.color.copy(tierEdgeOn).multiplyScalar(0.35 * lightK);
    env.hemi.intensity = 0.04 + 0.45 * lightK;
    env.scene.environmentIntensity = 0.25 + 0.75 * lightK;
    return 0.82 + (1.1 - 0.82) * lightSettle;
  };

  return { root, place, setCast, ready, update };
}
