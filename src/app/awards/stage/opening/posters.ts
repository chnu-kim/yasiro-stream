// 올해 작품 전부(92편)를 한 번에 보이는 포스터 판. 그림은 아틀라스 한 장(그림 없는 게임은 이름 칸)으로 모아
// 판 = 인스턴스 2개(그림 면 + 돌 판(옆면 금 테))라 그리기 호출 2번이다. 자리는 배치 함수(layouts)가 정하고 update가 섞는다.
import * as THREE from 'three';
import { stoneGoldMaterial } from './stoneGold';

export interface PosterItem {
  id: string;
  name: string;
  /** 탐험 번호 등 작은 글자(그림 없는 칸) */
  no?: string;
  /** 텍스처 주소(stageTextureUrl을 거친 값). 없으면 이름 칸 */
  url?: string | null;
}

export interface Slot {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  /** 판 폭(m). 높이는 4/3배 */
  s: number;
}

export const POSTER_ASPECT = 3 / 4;

/** 대결 카드 명판(awards.module.css .match .artTitle, .art[data-kind='none'])의 카드 폭·글자 크기·줄 폭(px).
 *  카드 폭: 데스크톱 46vh × 3/4, 모바일 (100vw − 48 − 사이)/2(사이 480px 이하 16, 그 위 140). 글자 30px·좌우 20px(모바일 20px·14px) */
export function plateText(vw: number, vh: number): { cardW: number; font: number; width: number } {
  const narrow = vw <= 640;
  const cardW = Math.max(1, narrow ? (vw - 48 - (vw <= 480 ? 16 : 140)) / 2 : vh * 0.46 * 0.75);
  const font = narrow ? 20 : 30;
  const pad = narrow ? 14 : 20;
  return { cardW, font, width: Math.max(10, cardW - 2 * pad) };
}

/** 카드 명판과 같은 줄 바꿈(text-wrap: balance, keep-all)을 브라우저에 맡겨 줄을 얻는다. 실패하면 null */
function cardLines(text: string, font: number, width: number, cardW: number): string[] | null {
  // 카드와 같은 구조: 가운데 정렬 flex 상자(좌우 여백) 안의 글줄(.match .artTitle은 계산값 display: flow-root, lang ko, balance)
  const box = document.createElement('div');
  box.style.cssText = `position:absolute;left:-9999px;top:0;width:${cardW}px;padding:0 ${(cardW - width) / 2}px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;visibility:hidden`;
  const p = document.createElement('p');
  p.style.cssText = `margin:0;font:400 ${font}px "Nanum Myeongjo",serif;line-height:1.32;letter-spacing:-0.01em;text-align:center;word-break:keep-all;overflow-wrap:break-word;text-wrap:balance;display:flow-root;overflow:hidden`;
  p.lang = 'ko';
  p.textContent = text;
  box.appendChild(p);
  document.body.appendChild(box);
  try {
    const node = p.firstChild;
    if (!node) return null;
    const lines: string[] = [];
    let cur = '';
    let top: number | null = null;
    const r = document.createRange();
    for (let i = 0; i < text.length; i++) {
      r.setStart(node, i);
      r.setEnd(node, i + 1);
      const rc = r.getClientRects()[0];
      if (rc && rc.width > 0) {
        if (top !== null && rc.top > top + font * 0.5) {
          lines.push(cur);
          cur = '';
        }
        if (top === null || rc.top > top + font * 0.5) top = rc.top;
      }
      cur += text[i];
    }
    lines.push(cur);
    const out = lines.map((l) => l.trim()).filter(Boolean);
    return out.length ? out : null;
  } finally {
    box.remove();
  }
}
/** 아틀라스: 데스크톱 4096²(칸 340×453), 모바일 2048² */
async function buildAtlas(items: readonly PosterItem[], load: (url: string) => Promise<THREE.Texture | null>, compact: boolean) {
  const size = compact ? 2048 : 4096;
  const cols = 12;
  const rows = Math.max(1, Math.ceil(items.length / cols));
  const cw = Math.floor(size / cols);
  const ch = Math.min(Math.floor(cw / POSTER_ASPECT), Math.floor(size / rows));
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0b0a09';
  g.fillRect(0, 0, size, size);
  const texes = await Promise.all(items.map((it) => (it.url ? load(it.url) : Promise.resolve(null))));
  // 이름 칸은 대결 카드의 그림 없는 면(awards.module.css art[data-kind='none'])과 같게 그린다.
  // 판이 카드 자리로 내려와 DOM 카드로 바뀔 때 금 테·번호가 사라지며 바뀌는 게 보였다(12-02 15차 A8-m 14.7초)
  const fit = plateText(window.innerWidth, window.innerHeight);
  const k = cw / fit.cardW;
  try {
    // 웹 글꼴은 글자 묶음(unicode-range)마다 따로 온다 → 이름 칸에 쓸 글자를 모두 불러와야 측정·그리기가 대체 글꼴로 새지 않는다
    // (그림을 못 불러온 게임도 이름 칸이 되므로 모든 이름)
    const names = [...new Set(items.map((it) => it.name).join(''))].join('');
    await document.fonts.load(`400 ${fit.font}px "Nanum Myeongjo"`, names || '가나다');
  } catch {
    // 글꼴을 못 읽으면 serif로
  }
  /** 칸에 그린 원본 그림의 가로/세로(그림 없으면 0) */
  const aspects = new Float32Array(items.length);
  items.forEach((it, i) => {
    const x = (i % cols) * cw;
    const y = Math.floor(i / cols) * ch;
    const img = texes[i]?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
    if (img && img.width > 0) {
      const a = img.width / img.height;
      const t = cw / ch;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (a > t) {
        sw = img.height * t;
        sx = (img.width - sw) / 2;
      } else {
        sh = img.width / t;
        sy = (img.height - sh) / 2;
      }
      try {
        g.drawImage(img, sx, sy, sw, sh, x, y, cw, ch);
        aspects[i] = a;
        return;
      } catch {
        // 그리기 실패는 이름 칸으로
      }
    }
    // 이름 칸: 어두운 면 + 나눔명조 이름
    const pg = g.createLinearGradient(x, y, x, y + ch);
    pg.addColorStop(0, '#16130f');
    pg.addColorStop(1, '#0a0908');
    g.fillStyle = pg;
    g.fillRect(x, y, cw, ch);
    g.fillStyle = 'rgba(240,233,218,0.86)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // 판은 대결 카드 상자에 그대로 내려앉아(3:4) 카드로 바뀐다 → 카드 명판과 같은 크기·줄 바꿈을 칸 폭 비율(k)로 옮긴다
    const pf = fit.font * k;
    g.font = `400 ${pf}px "Nanum Myeongjo", serif`;
    g.letterSpacing = `${-0.01 * pf}px`;
    const lines = cardLines(it.name, fit.font, fit.width, fit.cardW);
    if (lines) lines.slice(0, 4).forEach((l, j, a) => g.fillText(l, x + cw / 2, y + ch / 2 + (j - (a.length - 1) / 2) * pf * 1.32));
    else wrap(g, it.name, x + cw / 2, y + ch / 2, fit.width * k, pf * 1.32);
    g.letterSpacing = '0px';
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, cols, rows, cellU: cw / size, cellV: ch / size, size, aspects, cellAspect: cw / ch };
}

function wrap(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, lh: number) {
  const words = text.split(/(\s+)/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line + w;
    if (g.measureText(next).width > maxW && line.trim()) {
      lines.push(line.trim());
      line = w.trimStart();
    } else line = next;
  }
  if (line.trim()) lines.push(line.trim());
  // 한 단어가 너무 길면 글자 단위로
  const out: string[] = [];
  for (const l of lines) {
    if (g.measureText(l).width <= maxW) {
      out.push(l);
      continue;
    }
    let cur = '';
    for (const ch of l) {
      if (g.measureText(cur + ch).width > maxW) {
        out.push(cur);
        cur = ch;
      } else cur += ch;
    }
    if (cur) out.push(cur);
  }
  const shown = out.slice(0, 4);
  shown.forEach((l, i) => g.fillText(l, cx, cy + (i - (shown.length - 1) / 2) * lh));
}

export interface PosterField {
  group: THREE.Group;
  count: number;
  /** 지금 자리(update가 섞어 놓는다) */
  slots: Slot[];
  /** 판마다 밝기(0 = 꺼짐 ~ 1). 켜지는 순서 연출용 */
  lit: Float32Array;
  /** 판마다 점광 무시(0~1). 1이면 keyMix와 상관없이 고르게 비춘다(카메라 앞으로 날아온 판: 첫 판 카드 이음) */
  flat: Float32Array;
  /** 판마다 채도 더하기(0~1). 1이면 uSat과 상관없이 원색 */
  pop: Float32Array;
  /** 판마다 대결 카드 그레이드(0~1). 1이면 DOM 대결 카드(.match .art)와 같은 명암: 아래 45% 검정 0.75, 위 6% 밝음,
   *  채도 0.85·대비 1.06. 내려오는 판이 처음부터 카드 명암을 지녀 이음에서 명암이 툭 생기지 않게(33). 쓰는 쪽이 매 프레임 채운다 */
  grade: Float32Array;
  /** 판마다 그림 면 [가로, 세로] 배율(기본 1). 카드 상자 비율에 맞출 때(판 자체도 같이 줄고 늘어난다) */
  shape: Float32Array;
  /** 판마다 칸 안에서 보일 [가로, 세로] 비율(기본 1, 가운데 기준). 카드의 cover 잘림에 맞출 때 */
  crop: Float32Array;
  /** 돌 판(옆면 금 틀) 전체 밝기(기본 1). 그림 면 lit만 끄면 빈 금 틀 격자가 남아(녹화 base-d 11.5~11.8초) 판과 함께 끈다. 쓰는 쪽이 매 프레임 채운다 */
  slabLevel: number;
  /** 판마다 원본 그림 가로/세로(그림 없으면 0) */
  aspects: Float32Array;
  /** 아틀라스 칸 가로/세로(약 3/4) */
  cellAspect: number;
  /** 전체 밝기·채도(0 흑백 ~ 1 원색) */
  /** keyPos·keyMix·keyRange: 점광 한 개(예: 트로피 앞)로 판을 비춘다. keyMix 0 = 고르게(r2), 1 = 빛 쪽만 밝고 멀수록 어둡게 */
  uniforms: {
    level: { value: number };
    sat: { value: number };
    keyPos: { value: THREE.Vector3 };
    keyMix: { value: number };
    keyRange: { value: number };
    exposure: { value: number };
  };
  /** from → to 자리를 t(0~1)로 섞는다. stagger: 판마다 늦춤(0~1, 순서 = 배열 순) */
  blend(from: readonly Slot[], to: readonly Slot[], t: number, stagger?: number, ease?: (x: number) => number): void;
  /** slots·lit을 GPU로 */
  commit(): void;
  dispose(): void;
}

const SLAB_DEPTH = 0.06;
/** 그림 면이 판 중심보다 카메라 쪽으로 나온 거리(판 폭 s 배수). cardSlot이 이만큼 판을 물려 그림 면을 카드 평면에 맞춘다 */
export const FACE_LIFT = SLAB_DEPTH / 2 + 0.004;

export async function createPosterField(
  items: readonly PosterItem[],
  load: (url: string) => Promise<THREE.Texture | null>,
  compact: boolean,
): Promise<PosterField> {
  const atlas = await buildAtlas(items, load, compact);
  const n = items.length;
  const group = new THREE.Group();
  // 그림 면
  const face = new THREE.PlaneGeometry(1, 1 / POSTER_ASPECT);
  const cell = new Float32Array(n * 2);
  const lit = new Float32Array(n).fill(1);
  const flat = new Float32Array(n);
  const pop = new Float32Array(n);
  items.forEach((_, i) => {
    const c = i % atlas.cols;
    const r = Math.floor(i / atlas.cols);
    cell[i * 2] = c * atlas.cellU;
    cell[i * 2 + 1] = 1 - (r + 1) * atlas.cellV;
  });
  face.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
  const litAttr = new THREE.InstancedBufferAttribute(lit, 1);
  litAttr.setUsage(THREE.DynamicDrawUsage);
  face.setAttribute('aLit', litAttr);
  const flatAttr = new THREE.InstancedBufferAttribute(flat, 1);
  flatAttr.setUsage(THREE.DynamicDrawUsage);
  face.setAttribute('aFlat', flatAttr);
  const popAttr = new THREE.InstancedBufferAttribute(pop, 1);
  popAttr.setUsage(THREE.DynamicDrawUsage);
  face.setAttribute('aPop', popAttr);
  const grade = new Float32Array(n);
  const gradeAttr = new THREE.InstancedBufferAttribute(grade, 1);
  gradeAttr.setUsage(THREE.DynamicDrawUsage);
  face.setAttribute('aGrade', gradeAttr);
  const shape = new Float32Array(n * 2).fill(1);
  const crop = new Float32Array(n * 2).fill(1);
  const cropAttr = new THREE.InstancedBufferAttribute(crop, 2);
  cropAttr.setUsage(THREE.DynamicDrawUsage);
  face.setAttribute('aCrop', cropAttr);
  const uniforms = {
    level: { value: 1 },
    sat: { value: 1 },
    cellSize: { value: new THREE.Vector2(atlas.cellU, atlas.cellV) },
    keyPos: { value: new THREE.Vector3(0, 6, 2) },
    keyMix: { value: 0 },
    keyRange: { value: 12 },
    /** 렌더러 톤매핑 노출(매 프레임 index.ts가 맞춘다). 대결 카드 그레이드 판이 ACES를 거꾸로 풀어 DOM 카드와 같은 색이 되게 */
    exposure: { value: 1 },
  };
  const faceMat = new THREE.MeshBasicMaterial({ map: atlas.tex, color: 0xffffff });
  faceMat.onBeforeCompile = (sh) => {
    sh.uniforms.uLevel = uniforms.level;
    sh.uniforms.uSat = uniforms.sat;
    sh.uniforms.uCellSize = uniforms.cellSize;
    sh.uniforms.uKeyPos = uniforms.keyPos;
    sh.uniforms.uKeyMix = uniforms.keyMix;
    sh.uniforms.uKeyRange = uniforms.keyRange;
    sh.uniforms.uExposure = uniforms.exposure;
    sh.vertexShader =
      'attribute vec2 aCell;\nattribute vec2 aCrop;\nattribute float aLit;\nattribute float aFlat;\nattribute float aPop;\nattribute float aGrade;\nuniform vec2 uCellSize;\nvarying float vLit;\nvarying float vFlat;\nvarying float vPop;\nvarying float vGrade;\nvarying vec2 vFaceUv;\nvarying vec3 vPW;\nvarying vec3 vPN;\n' +
      sh.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
  vMapUv = (0.5 + (uv - 0.5) * aCrop) * uCellSize + aCell;
  vLit = aLit;
  vFlat = aFlat;
  vPop = aPop;
  vGrade = aGrade;
  vFaceUv = uv;
  vPW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
  vPN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));`,
      );
    sh.fragmentShader =
      'uniform float uLevel;\nuniform float uExposure;\nuniform float uSat;\nuniform vec3 uKeyPos;\nuniform float uKeyMix;\nuniform float uKeyRange;\nvarying float vLit;\nvarying float vFlat;\nvarying float vPop;\nvarying float vGrade;\nvarying vec2 vFaceUv;\nvarying vec3 vPW;\nvarying vec3 vPN;\n' +
      sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  vec3 texLin = diffuseColor.rgb;
  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(vec3(lum) * vec3(1.0, 0.94, 0.84), diffuseColor.rgb, mix(uSat, 1.0, vPop));
  // 가장자리 살짝 그늘(판에 끼운 그림처럼)
  vec2 e = min(vFaceUv, 1.0 - vFaceUv);
  float vig = smoothstep(0.0, 0.06, min(e.x, e.y * 0.75));
  // 트로피 쪽 점광(keyMix): 판이 빛을 향한 정도 × 거리 감쇠. 평평한 정면 조명 카탈로그로 보였다(r2 심사 9)
  vec3 kl = uKeyPos - vPW;
  float kd = length(kl);
  float kLam = max(dot(vPN, kl / kd), 0.0);
  float kFall = 1.0 / (1.0 + pow(kd / uKeyRange, 2.0) * 2.0);
  float kLight = mix(1.0, (0.12 + 1.35 * kLam * kFall) * (0.85 + 0.15 * vFaceUv.y), uKeyMix * (1.0 - vFlat));
  diffuseColor.rgb *= uLevel * vLit * kLight * mix(0.78 + 0.22 * vig, 1.0, vFlat);
  // 대결 카드 그레이드: DOM .match .artImg filter(saturate .85 · contrast 1.06) + .art::after 그라데이션을 sRGB에서 그대로 계산해
  // 화면에 보일 색(t)을 만들고, 톤매핑(ACES Filmic, three.js Hill 근사)과 노출을 거꾸로 풀어 넣는다. 그냥 곱하면 ACES가 어두운 곳을
  // 누르고 밝은 곳을 올려 내려오던 판과 대결 카드의 명암이 달랐다(2026-12-14 사용자 지적, 중간값 7 vs 19)
  if (vGrade > 0.0) {
    // brightness(--lift) → saturate → contrast 순서(CSS filter). vLit = --lift(O5app)
    vec3 s = pow(max(texLin, vec3(0.0)), vec3(1.0 / 2.2)) * vLit;
    float sl = dot(s, vec3(0.2126, 0.7152, 0.0722));
    s = mix(vec3(sl), s, 0.85);
    s = clamp((s - 0.5) * 1.06 + 0.5, 0.0, 1.0);
    s = mix(s, vec3(1.0, 0.957, 0.878), 0.08 * clamp(1.0 - (1.0 - vFaceUv.y) / 0.06, 0.0, 1.0));
    s *= 1.0 - 0.75 * clamp(1.0 - vFaceUv.y / 0.45, 0.0, 1.0);
    // 아주 밝은 곳은 ACES 역이 값을 크게 키워 bloom이 번진다(커피 토크 네온) → 상한을 둔다
    vec3 t = clamp(pow(s, vec3(2.2)), 0.0, 0.85);
    // ACESOutputMat의 역 → 채널별 RRTAndODTFit 역(2차식) → ACESInputMat의 역 → 노출(three: color *= exposure / 0.6)
    const mat3 OUT_INV = mat3(0.643038, 0.059269, 0.005962, 0.311187, 0.931436, 0.063929, 0.045775, 0.009295, 0.930118);
    const mat3 IN_INV = mat3(1.764741, -0.147028, -0.036337, -0.675778, 1.160252, -0.162436, -0.088963, -0.013224, 1.198773);
    vec3 y = OUT_INV * t;
    vec3 qa = 1.0 - 0.983729 * y;
    vec3 qb = 0.0245786 - 0.4329510 * y;
    vec3 qc = -0.000090537 - 0.238081 * y;
    vec3 v = (-qb + sqrt(max(qb * qb - 4.0 * qa * qc, 0.0))) / (2.0 * qa);
    vec3 x = max(IN_INV * v, 0.0) * 0.6 / max(uExposure, 1e-4);
    diffuseColor.rgb = mix(diffuseColor.rgb, x, vGrade);
  }`,
      );
  };
  faceMat.customProgramCacheKey = () => 'kit-poster-face';
  const faces = new THREE.InstancedMesh(face, faceMat, n);
  faces.frustumCulled = false;
  // 돌 판(옆면 금)
  const slabGeo = new THREE.BoxGeometry(1.06, 1.06 / POSTER_ASPECT, SLAB_DEPTH);
  slabGeo.deleteAttribute('uv');
  const sg = new Float32Array(slabGeo.attributes.position.count);
  const nor = slabGeo.attributes.normal;
  for (let i = 0; i < sg.length; i++) sg[i] = Math.abs(nor.getZ(i)) < 0.5 ? 1 : 0;
  slabGeo.setAttribute('gold', new THREE.BufferAttribute(sg, 1));
  const slabMat = stoneGoldMaterial({ grain: 3, cracks: 0.5 });
  const slabU = slabMat.userData.uniforms as { uGold: { value: THREE.Vector3 }; uStone: { value: THREE.Vector3 } };
  const gold0 = slabU.uGold.value.clone();
  const stone0 = slabU.uStone.value.clone();
  const slabs = new THREE.InstancedMesh(slabGeo, slabMat, n);
  slabs.frustumCulled = false;
  group.add(slabs, faces);
  const slots: Slot[] = items.map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 }));
  const m = new THREE.Matrix4();
  const sc = new THREE.Vector3();
  const off = new THREE.Vector3();
  const field: PosterField = {
    group,
    count: n,
    slots,
    lit,
    flat,
    pop,
    grade,
    shape,
    crop,
    slabLevel: 1,
    aspects: atlas.aspects,
    cellAspect: atlas.cellAspect,
    uniforms,
    blend(from, to, t, stagger = 0, ease = (x) => x * x * (3 - 2 * x)) {
      for (let i = 0; i < n; i++) {
        const d = stagger * (n > 1 ? i / (n - 1) : 0);
        const k = ease(Math.min(Math.max((t - d) / Math.max(1 - stagger, 1e-3), 0), 1));
        const a = from[i] ?? to[i];
        const b = to[i] ?? from[i];
        slots[i].p.lerpVectors(a.p, b.p, k);
        slots[i].q.slerpQuaternions(a.q, b.q, k);
        slots[i].s = a.s + (b.s - a.s) * k;
      }
    },
    commit() {
      slabU.uGold.value.copy(gold0).multiplyScalar(field.slabLevel);
      slabU.uStone.value.copy(stone0).multiplyScalar(field.slabLevel);
      // 색을 0으로 내려도 직접 정반사(금속도 0의 흰 반사)는 남아 판 윤곽이 희미하게 보였다(녹화 it3b-d 11.70초, 바탕 + 1.6). 다 끄면 숨긴다
      slabs.visible = field.slabLevel > 0.001;
      for (let i = 0; i < n; i++) {
        const s = slots[i];
        const fx = shape[i * 2];
        const fy = shape[i * 2 + 1];
        // 카메라 앞으로 날아온 판(flat)은 돌 판을 그림 면 크기로 줄인다(카드 둘레에 금 테가 남지 않게)
        const shrink = 1 + (0.94 / 1.06 - 1) * flat[i];
        sc.set(s.s * fx * shrink, s.s * fy * shrink, s.s);
        m.compose(s.p, s.q, sc);
        slabs.setMatrixAt(i, m);
        // 그림 면은 판 앞면보다 조금 앞
        off.set(0, 0, FACE_LIFT).applyQuaternion(s.q).multiplyScalar(s.s);
        sc.set(s.s * 0.94 * fx, s.s * 0.94 * fy, s.s);
        m.compose(off.add(s.p), s.q, sc);
        faces.setMatrixAt(i, m);
      }
      slabs.instanceMatrix.needsUpdate = true;
      faces.instanceMatrix.needsUpdate = true;
      litAttr.needsUpdate = true;
      flatAttr.needsUpdate = true;
      popAttr.needsUpdate = true;
      gradeAttr.needsUpdate = true;
      cropAttr.needsUpdate = true;
    },
    dispose() {
      // InstancedMesh.dispose()가 있어야 렌더러가 instanceMatrix 버퍼를 지운다(three WebGLObjects onInstancedMeshDispose)
      faces.dispose();
      slabs.dispose();
      face.dispose();
      faceMat.dispose();
      slabGeo.dispose();
      slabMat.dispose();
      atlas.tex.dispose();
    },
  };
  return field;
}

// ── 배치 함수: 모두 결정적. 판 앞면(+z)이 look 쪽을 본다 ──

const UP = new THREE.Vector3(0, 1, 0);
const lookQ = (from: THREE.Vector3, to: THREE.Vector3) => {
  const m = new THREE.Matrix4().lookAt(to, from, UP); // 판 +z가 to를 향하게
  return new THREE.Quaternion().setFromRotationMatrix(m);
};
const hash = (i: number, s: number) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** 오목 원통(92편 공개, r2): 트로피 뒤를 감싸는 원통 안쪽 면에 rows줄. 모든 판이 원통 축(트로피)을 본다.
 *  트로피 앞 가운데에서 보면 92편이 한 화면에 다 들어오고, 카메라가 원통 안에서 돌아도 판이 정면을 잃지 않는다.
 *  arc를 주지 않으면 판 크기·간격으로 정한다(4줄 × 23 = 약 200°). 세로 화면은 rows를 늘려 높은 띠로 */
export function layoutCylinder(
  n: number,
  o: {
    center?: THREE.Vector3;
    radius?: number;
    rows?: number;
    arc?: number;
    y0?: number;
    size?: number;
    gap?: number;
    eye?: number;
    lean?: number;
    /** 판마다 깊이 흔들기(m, ±). 평평한 격자 카탈로그가 아니라 층이 진 벽으로(r2 심사 9) */
    depth?: number;
    /** 판마다 기울기 흔들기(rad, ±) */
    tilt?: number;
  } = {},
): Slot[] {
  const center = o.center ?? new THREE.Vector3(0, 0, -1);
  const depth = o.depth ?? 0;
  const tilt = o.tilt ?? 0;
  const R = o.radius ?? 10;
  const rows = o.rows ?? 4;
  const cols = Math.ceil(n / rows);
  const gap = o.gap ?? 0.16;
  let size = o.size ?? 1.35;
  let arc = o.arc ?? ((size + gap) * cols) / R;
  if (o.arc !== undefined) size = Math.min(size, (arc * R) / cols - gap);
  else arc = ((size + gap) * cols) / R;
  const h = size / POSTER_ASPECT;
  const y0 = o.y0 ?? 1.2;
  const eye = o.eye ?? 5;
  const lean = o.lean ?? 0.3;
  const out: Slot[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const inRow = Math.min(cols, n - r * cols);
    const a = -arc / 2 + (arc * (c + 0.5 + (cols - inRow) / 2)) / cols;
    const rr = R + (hash(i, 3) - 0.5) * 2 * depth;
    const p = new THREE.Vector3(center.x + Math.sin(a) * rr, y0 + h / 2 + r * (h + gap), center.z - Math.cos(a) * rr);
    const q = lookQ(p, new THREE.Vector3(center.x, p.y + (eye - p.y) * lean, center.z));
    if (tilt > 0) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((hash(i, 5) - 0.5) * 2 * tilt, (hash(i, 7) - 0.5) * 2 * tilt, (hash(i, 9) - 0.5) * tilt)));
    out.push({ p, q, s: size });
  }
  return out;
}

