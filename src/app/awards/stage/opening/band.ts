// 오프닝 5차 컷1: 트로피 받침 둘레 '2026 · YASIRO GAME AWARDS' 부조 금 띠(근접 전용).
// 4차 키트 띠(createEngraving)는 매끈한 원통에 bumpMap으로 그린 납작한 글자였다(WCS 금 띠 대비 '싸 보임'의 첫 원인).
// 이 띠는
//  - 형상: 위아래 테가 실제로 튀어나온 Lathe 단면(테 8mm, 글자 면은 그 안쪽)
//  - 글자: 높이맵(R = Cinzel 글자 + 경사, G = 주조 알갱이)을 시차 차폐(POM)로 4mm 돋음. 노멀은 높이맵 텍셀 차분(화면 미분 bump가 아니다)
//  - 빛: 모든 직접광에 높이맵 자기 그림자(빛 쪽으로 걸어 가며 가림 검사). 스치는 빛이 글자 옆면을 세우고 그림자를 길게 떨어뜨린다
//  - 표면: 바탕은 거친 주조 알갱이(거칠기 0.5), 글자 윗면은 닦인 금(0.2), 아주 고운 망치 결(절차 잡음, 노멀만)
// 트로피 그룹 좌표(받침 돌: 반지름 1.17, 높이 0.31). 화면 효과·2D 합성 없음, 모두 3D 재질과 빛.
import * as THREE from 'three';

/** 글자 면(필드) 아래·위 y와 높이(트로피 그룹 좌표, m) */
const FIELD_Y0 = 0.064;
const FIELD_H = 0.172;
/** 글자 윗면 반지름(필드 기하 표면) */
const R_TOP = 1.199;
/** 글자 돋음·알갱이 높이(m) */
// Codex 진단 1(11-30): 4mm 돋음·굵은 알갱이는 띠에 붙인 별도 부품처럼 보였다 → 2.5mm, 알갱이 낮고 잘게
const AMP_LETTER = 0.0025;
const AMP_PEBBLE = 0.00055;

export interface ReliefBand {
  mesh: THREE.Mesh;
  /** 띠 위에서 문구가 시작하는 각(트로피 그룹 좌표, rad, atan2(x, z)) — 이 각에 '2026'의 첫 글자가 온다 */
  setPhraseStart(phi: number): void;
  /** 문구 한 벌이 차지하는 각(rad) */
  readonly tileAngle: number;
  /** 문구 안 글자 중심들의 각 오프셋(rad, 문구 시작 기준). 안무가 글자 순서로 빛을 보낼 때 쓴다 */
  readonly glyphAngles: number[];
  /** 글자마다 [왼쪽, 오른쪽] 끝 각(rad, 문구 시작 기준, 빈칸 제외). 구도 맞춤에 쓴다 */
  readonly glyphSpans: [number, number][];
  dispose(): void;
}

const TEXT = '2026 · YASIRO GAME AWARDS ·';

function latheProfile(): THREE.Vector2[] {
  // 아래 테 → 필드 → 위 테. 테는 둥근 단면(곡선 점 여럿)
  const pts: [number, number][] = [];
  const lip = (yc: number, dir: 1 | -1) => {
    // dir 1 = 아래 테(아래→위), -1 = 위 테(위→아래로 만든 뒤 뒤집음)
    const out: [number, number][] = [];
    const rIn = 1.168;
    const rOut = 1.2075;
    const half = 0.016;
    out.push([rIn, yc - dir * half * 1.05]);
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      // 반원에 가까운 둥근 테(위·아래 모서리 둥글게)
      const r = rOut - 0.0085 * (1 - Math.sin(a));
      const y = yc - dir * half * Math.cos(a);
      out.push([r, y]);
    }
    return out;
  };
  pts.push(...lip(0.04, 1));
  // 테 → 필드로 꺾이는 작은 턱
  pts.push([1.2005, 0.0585], [R_TOP, FIELD_Y0 - 0.002], [R_TOP, FIELD_Y0]);
  for (let i = 1; i <= 8; i++) pts.push([R_TOP, FIELD_Y0 + (FIELD_H * i) / 8]);
  pts.push([R_TOP, FIELD_Y0 + FIELD_H + 0.002], [1.2005, FIELD_Y0 + FIELD_H + 0.0055]);
  const top = lip(0.26, -1).reverse();
  pts.push(...top);
  return pts.map(([r, y]) => new THREE.Vector2(r, y));
}

/** R = 글자 높이(경사 포함), G = 주조 알갱이. 가로 = 문구 한 벌(필드 높이 비율에 맞춘 px), 세로 = 필드 높이 */
function heightCanvas(compact: boolean, tileMeters: number): { canvas: HTMLCanvasElement; glyphs: number[]; spans: [number, number][] } {
  const H = compact ? 384 : 768;
  const W = Math.round((H * tileMeters) / FIELD_H / 2) * 2; // 텍셀이 정사각에 가깝게
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  // 글자(R): 흐린 넓은 경사 → 좁은 경사 → 윗면. 글자 높이 = 필드의 62%
  const cap = H * 0.62;
  const font = (px: number) => `700 ${px}px Cinzel, "Nanum Myeongjo", serif`;
  // Cinzel 대문자 높이 ≈ 0.7em
  const em = cap / 0.7;
  g.font = font(em);
  g.textBaseline = 'alphabetic';
  const base = H / 2 + cap / 2;
  // 문구 폭을 타일 폭에 맞춘다(자간으로)
  const chars = [...TEXT];
  const widths = chars.map((ch) => g.measureText(ch).width);
  const natural = widths.reduce((a, b) => a + b, 0);
  const gap = (W - natural) / chars.length;
  const xs: number[] = [];
  let x = gap / 2;
  for (const w of widths) {
    xs.push(x);
    x += w + gap;
  }
  const glyphs: number[] = [];
  const spans: [number, number][] = [];
  chars.forEach((ch, i) => {
    if (ch.trim()) {
      glyphs.push((xs[i] + widths[i] / 2) / W);
      spans.push([xs[i] / W, (xs[i] + widths[i]) / W]);
    }
  });
  const draw = (blur: number, v: number) => {
    g.filter = blur > 0 ? `blur(${blur}px)` : 'none';
    g.fillStyle = `rgb(${v},0,0)`;
    // 이음매 너머로 한 벌 더(경사 흐림이 타일 경계에서 끊기지 않게)
    for (const off of [-W, 0, W]) chars.forEach((ch, i) => g.fillText(ch, xs[i] + off, base));
  };
  const k = H / 768;
  draw(10 * k, 110);
  draw(4 * k, 190);
  draw(1.5 * k, 235);
  draw(0.5 * k, 255);
  g.filter = 'none';
  // 주조 알갱이(G): 작은 둥근 돔을 겹치지 않게 흩뿌린다(더하기 합성이라 R은 그대로)
  const sprites = [4.5, 6, 7.5].map((r) => {
    const s = document.createElement('canvas');
    const R = Math.ceil(r * k) + 1;
    s.width = s.height = R * 2;
    const sg = s.getContext('2d')!;
    const grad = sg.createRadialGradient(R, R, 0, R, R, R - 1);
    grad.addColorStop(0, 'rgb(0,150,0)');
    grad.addColorStop(0.55, 'rgb(0,110,0)');
    grad.addColorStop(1, 'rgb(0,0,0)');
    sg.fillStyle = grad;
    sg.fillRect(0, 0, R * 2, R * 2);
    return s;
  });
  g.globalCompositeOperation = 'lighter';
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const n = Math.round((W * H) / (62 * k * k));
  for (let i = 0; i < n; i++) {
    const s = sprites[Math.floor(rnd() * sprites.length)];
    const px = rnd() * W;
    const py = rnd() * H;
    g.globalAlpha = 0.45 + 0.55 * rnd();
    g.drawImage(s, px - s.width / 2, py - s.height / 2);
    // 가로 이음매
    if (px < s.width) g.drawImage(s, px + W - s.width / 2, py - s.height / 2);
    else if (px > W - s.width) g.drawImage(s, px - W - s.width / 2, py - s.height / 2);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  return { canvas: c, glyphs, spans };
}

const VERT_HEAD = /* glsl */ `
varying vec3 vBandObj;
varying vec3 vBandT;
varying vec3 vBandB;
`;
const VERT_BODY = /* glsl */ `
vBandObj = position;
vec3 bandTo = normalize(vec3(position.z, 0.0, -position.x) + vec3(1e-6, 0.0, 0.0));
vBandT = normalize((modelViewMatrix * vec4(bandTo, 0.0)).xyz);
vBandB = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
`;

const FRAG_HEAD = /* glsl */ `
uniform sampler2D uBandH;
uniform vec4 uBandMap;   // 문구 반복 수, 필드 y0, 필드 높이, u 오프셋
uniform vec4 uBandAmp;   // 글자 돋음(m), 알갱이(m), 고운 결(m), 반지름(m)
uniform vec2 uBandSize;  // 높이맵 px
uniform float uBandField; // 필드 노멀 세기(0이면 매끈)
varying vec3 vBandObj;
varying vec3 vBandT;
varying vec3 vBandB;
float bandLod = 0.0;
float bandIn = 0.0;      // 1 = 필드(글자 면)
vec2 bandUv = vec2(0.0);
float bandHeight = 0.0;  // 시차 뒤 이 점의 높이(m, 0 = 바탕, AMP = 글자 윗면)
float bandLetter = 0.0;
vec3 bandTv = vec3(1.0, 0.0, 0.0);
vec3 bandBv = vec3(0.0, 1.0, 0.0);
vec3 bandNv = vec3(0.0, 0.0, 1.0);
const float BAND_TAU = 6.28318530718;
float bandHMax() { return uBandAmp.x; }
float bandH(vec2 uv) {
  vec4 s = textureLod(uBandH, vec2(uv.x, clamp(uv.y, 0.002, 0.998)), bandLod);
  float L = s.r;
  float peb = s.g * uBandAmp.y * (1.0 - smoothstep(0.04, 0.35, L));
  return min(L * uBandAmp.x + peb, uBandAmp.x);
}
// 1m당 uv
vec2 bandPerM() { return vec2(uBandMap.x / (BAND_TAU * uBandAmp.w), 1.0 / uBandMap.z); }
float bandHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bandNoise(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bandHash(i), bandHash(i + vec3(1,0,0)), f.x), mix(bandHash(i + vec3(0,1,0)), bandHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bandHash(i + vec3(0,0,1)), bandHash(i + vec3(1,0,1)), f.x), mix(bandHash(i + vec3(0,1,1)), bandHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
// 높이맵 자기 그림자: 빛 쪽으로 걸어 가며 높이가 광선 위로 솟으면 가린다(부드럽게)
float bandShadow(vec3 L) {
  if (bandIn < 0.5) return 1.0;
  vec3 lt = vec3(dot(L, bandTv), dot(L, bandBv), dot(L, bandNv));
  float horizon = smoothstep(-0.02, 0.08, lt.z);
  if (lt.z <= 0.0) return horizon;
  float lat = max(length(lt.xy), 1e-4);
  float rise = lt.z / lat; // 옆으로 1m 갈 때 오르는 높이
  float reach = min((bandHMax() - bandHeight) / max(rise, 1e-3), 0.025);
  if (reach < 1e-5) return horizon;
  vec2 dir = (lt.xy / lat) * bandPerM();
  float occ = 0.0;
  for (int i = 1; i <= BAND_SHADOW_STEPS; i++) {
    float s = reach * float(i) / float(BAND_SHADOW_STEPS);
    float h = bandH(bandUv + dir * s);
    occ = max(occ, (h - (bandHeight + rise * s)) / (0.0006 + 0.05 * s));
  }
  return horizon * (1.0 - smoothstep(0.0, 1.0, occ));
}
`;

// 시차(POM): color_fragment 앞. 필드에서만
const FRAG_POM = /* glsl */ `
{
  bandNv = normalize(vNormal);
  bandTv = normalize(vBandT - bandNv * dot(vBandT, bandNv));
  bandBv = normalize(cross(bandNv, bandTv));
  if (dot(bandBv, vBandB) < 0.0) bandBv = -bandBv;
  float phi = atan(vBandObj.x, vBandObj.z);
  vec2 uv0 = vec2(phi / BAND_TAU * uBandMap.x + uBandMap.w, (vBandObj.y - uBandMap.y) / uBandMap.z);
  bandIn = step(0.0, uv0.y) * step(uv0.y, 1.0) * step(${R_TOP.toFixed(4)} - 0.0006, length(vBandObj.xz));
  vec2 gx = dFdx(uv0 * uBandSize);
  vec2 gy = dFdy(uv0 * uBandSize);
  // 이음매(φ = ±π, 뒤쪽)에서 미분이 튀는 것을 막는다
  if (abs(gx.x) > uBandSize.x * 0.25) gx.x = 0.0;
  if (abs(gy.x) > uBandSize.x * 0.25) gy.x = 0.0;
  bandLod = max(0.0, 0.5 * log2(max(dot(gx, gx), dot(gy, gy))) - 0.5);
  bandUv = uv0;
  if (bandIn > 0.5) {
    vec3 V = normalize(vViewPosition);
    vec3 vt = vec3(dot(V, bandTv), dot(V, bandBv), max(dot(V, bandNv), 0.12));
    vec2 pm = bandPerM();
    // 깊이 1m 들어갈 때 uv 이동
    vec2 dUv = -(vt.xy / vt.z) * pm;
    float hmax = bandHMax();
    float layer = hmax / float(BAND_POM_STEPS);
    float d = 0.0;
    vec2 uv = uv0;
    float depth = hmax - bandH(uv);
    float prevDepth = depth;
    float prevD = 0.0;
    for (int i = 0; i < BAND_POM_STEPS; i++) {
      if (d >= depth) break;
      prevD = d;
      prevDepth = depth;
      d += layer;
      uv = uv0 + dUv * d;
      depth = hmax - bandH(uv);
    }
    // 앞 층과 선형 보간
    float a = depth - d;
    float b = prevDepth - prevD;
    float w = clamp(a / min(a - b, -1e-6), 0.0, 1.0);
    float dh = mix(d, prevD, w);
    bandUv = uv0 + dUv * dh;
    bandHeight = bandH(bandUv);
    bandLetter = smoothstep(0.55, 0.95, bandHeight / hmax);
  }
}
`;

// 오목한 바탕에 때·어둠(주조 금 바닥), 글자 윗면은 밝게
const FRAG_COLOR = /* glsl */ `
if (bandIn > 0.5) {
  float cav = bandHeight / bandHMax();
  diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 0.75, cav));
}
`;

const FRAG_ROUGH = /* glsl */ `
{
  float fine = bandNoise(vBandObj * 900.0);
  if (bandIn > 0.5) roughnessFactor = mix(0.45 + 0.08 * fine, 0.3 + 0.05 * fine, bandLetter);
  else roughnessFactor = 0.4 + 0.05 * fine;
}
`;

// 노멀: 높이맵 텍셀 차분(+ 고운 망치 결). normal_fragment_maps 뒤
const FRAG_NORMAL = /* glsl */ `
{
  vec2 pm = bandPerM();
  vec3 N = bandNv;
  float gxm = 0.0;
  float gym = 0.0;
  if (bandIn > 0.5) {
    vec2 e = vec2(1.0) / uBandSize * max(1.0, exp2(bandLod));
    float hx1 = bandH(bandUv + vec2(e.x, 0.0));
    float hx0 = bandH(bandUv - vec2(e.x, 0.0));
    float hy1 = bandH(bandUv + vec2(0.0, e.y));
    float hy0 = bandH(bandUv - vec2(0.0, e.y));
    gxm = (hx1 - hx0) / (2.0 * e.x) * pm.x;
    gym = (hy1 - hy0) / (2.0 * e.y) * pm.y;
    gxm *= uBandField;
    gym *= uBandField;
  }
  // 고운 결(망치·주조): 물체 공간 잡음 기울기(약하게). 노멀만
  vec3 q = vBandObj * 420.0;
  float n0 = bandNoise(q);
  float nx = bandNoise(q + vec3(0.35, 0.0, 0.0));
  float ny = bandNoise(q + vec3(0.0, 0.35, 0.0));
  float fineAmp = mix(0.06, 0.03, bandLetter);
  gxm += (nx - n0) * fineAmp * 2.2;
  gym += (ny - n0) * fineAmp * 2.2;
  normal = normalize(N - bandTv * gxm - bandBv * gym);
}
`;

function patchLights(src: string): string {
  return src
    .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight ); directLight.color *= bandShadow( directLight.direction );')
    .replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight ); directLight.color *= bandShadow( directLight.direction );')
    .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= bandShadow( directLight.direction );');
}

export async function createReliefBand(compact: boolean): Promise<ReliefBand> {
  try {
    await document.fonts?.load('700 100px Cinzel');
  } catch {
    // 글꼴이 없으면 대체 세리프로
  }
  const circ = 2 * Math.PI * R_TOP;
  // 문구 한 벌 길이 ≈ 2.4m(글자 높이 0.107m) → 반복 수는 정수로
  const reps = Math.max(2, Math.round(circ / 2.4));
  const tileM = circ / reps;
  const { canvas, glyphs, spans } = heightCanvas(compact, tileM);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 1;

  const geo = new THREE.LatheGeometry(latheProfile(), compact ? 384 : 768);
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(1, 0.71, 0.31, THREE.LinearSRGBColorSpace),
    metalness: 1,
    roughness: 0.3,
  });
  const uniforms = {
    uBandH: { value: tex },
    uBandMap: { value: new THREE.Vector4(reps, FIELD_Y0, FIELD_H, 0) },
    uBandAmp: { value: new THREE.Vector4(AMP_LETTER, AMP_PEBBLE, 0, R_TOP) },
    uBandSize: { value: new THREE.Vector2(canvas.width, canvas.height) },
    uBandField: { value: 1 },
  };
  const pomSteps = compact ? 10 : 28;
  const shadowSteps = compact ? 0 : 10;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    const lights = patchLights(THREE.ShaderChunk.lights_fragment_begin);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n#define BAND_POM_STEPS ${pomSteps}\n#define BAND_SHADOW_STEPS ${Math.max(shadowSteps, 1)}\n${FRAG_HEAD}`)
      .replace('#include <color_fragment>', `${FRAG_POM}\n#include <color_fragment>\n${FRAG_COLOR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${FRAG_ROUGH}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`)
      .replace('#include <lights_fragment_begin>', shadowSteps > 0 ? lights : THREE.ShaderChunk.lights_fragment_begin);
  };
  mat.customProgramCacheKey = () => `o5-relief-band-${compact ? 'm' : 'd'}`;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'o5-relief-band';
  const tileAngle = (2 * Math.PI) / reps;
  return {
    mesh,
    tileAngle,
    glyphAngles: glyphs.map((u) => u * tileAngle),
    glyphSpans: spans.map(([a, b]) => [a * tileAngle, b * tileAngle] as [number, number]),
    setPhraseStart(phi) {
      // u = φ/2π·reps + off, 문구 시작(u 정수)이 φ에 오게
      const off = -(phi / (2 * Math.PI)) * reps;
      uniforms.uBandMap.value.w = off - Math.floor(off);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}
