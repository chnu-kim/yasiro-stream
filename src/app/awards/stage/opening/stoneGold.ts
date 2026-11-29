// 오프닝 석상 재질: 어두운 돌(절차적 얼룩·거칠기·미세 균열·결 노멀) + 끝부분만 금.
// 참고: 포켓몬 WCS 2022 오프닝 석상(어두운 회색 돌, 매끈한 편, 가는 금 간 선, 가시·눈·볼 같은 끝만 금박).
// 금 자리는 정점 속성 'gold'(0~1)로 모델이 정한다(석상마다 손으로 정한 마스크). 셰이더가 0.5에서 날카롭게 자르고
// 경계에 얇은 홈(상감 이음매)을 판다. 텍스처 없이 물체 공간 3D 잡음이라 UV가 없는 SDF 메시에도 이음매가 없다.
import * as THREE from 'three';

export interface StoneGoldOptions {
  /** 돌 바탕색(sRGB hex). 기본 따뜻한 짙은 회색 */
  stone?: THREE.ColorRepresentation;
  /** 잡음 크기(물체 공간 1m당 주파수). 석상 크기가 달라도 결이 같게 */
  grain?: number;
  /** 복셀 면(kUv·kTone 속성)을 쓰는 석상(스티브): 칸 이음매 홈·모서리 깎음·칸 색조 */
  voxel?: boolean;
  /** 균열 양(0~1) */
  cracks?: number;
  /** 금 거칠기 */
  goldRoughness?: number;
  /** 금의 환경 반사 배율(기본 0.5) */
  goldEnv?: number;
  /** 금 망치 자국 세기(기본 0.35). r3 심사 2: 모든 금이 같은 보로노이 셀(악어가죽)이라 기본은 매끈하게, 일라오이 신상만 세게 */
  hammer?: number;
  /** 끌 자국 면 세기(기본 1). 복셀은 낮게 */
  chisel?: number;
  /** 곡률 풍화(모서리 밝음·오목 어둠) 세기(기본 1) */
  wear?: number;
  /** 정점 속성 ao(가림)를 읽는다 */
  ao?: boolean;
  /** 반사 환경(어두운 방 + 작은 창: 금에 반사 줄무늬). 없으면 scene.environment */
  envMap?: THREE.Texture | null;
  envMapIntensity?: number;
}

const NOISE = /* glsl */ `
float kHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float kNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(kHash(i), kHash(i + vec3(1,0,0)), f.x), mix(kHash(i + vec3(0,1,0)), kHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(kHash(i + vec3(0,0,1)), kHash(i + vec3(1,0,1)), f.x), mix(kHash(i + vec3(0,1,1)), kHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float kFbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * kNoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
// 균열: 3D 보로노이 F2-F1(세포 경계) → 가는 선. 잡음으로 비틀어 직선이 아니게
float kCrack(vec3 p) {
  p += (vec3(kNoise(p * 1.7), kNoise(p * 1.7 + 9.2), kNoise(p * 1.7 + 4.1)) - 0.5) * 0.9;
  vec3 i = floor(p); vec3 f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = vec3(kHash(i + g), kHash(i + g + 31.7), kHash(i + g + 57.3));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return d2 - d1;
}
// 끌 자국 면(O4-03 손질): 3D 보로노이 가장 가까운 칸마다 기울어진 평면 높이 -> 칸마다 일정한 기울기 = 깎은 면.
// 매끈한 점토가 아니라 끌로 쳐 낸 돌(비평 2). 칸 경계에는 얕은 골
vec2 kChisel(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p);
  float d1 = 8.0, d2 = 8.0; vec3 best = vec3(0.0); vec3 bo = vec3(0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = vec3(kHash(i + g + 3.1), kHash(i + g + 41.7), kHash(i + g + 77.3));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; best = i + g; bo = g + o; } else if (d < d2) { d2 = d; }
  }
  vec3 dir = vec3(kHash(best + 5.3), kHash(best + 13.9), kHash(best + 29.1)) - 0.5;
  return vec2(dot(dir, f - bo), d2 - d1);
}
vec3 kPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
  vec3 vSigmaX = normalize(dFdx(surf_pos)); vec3 vSigmaY = normalize(dFdy(surf_pos));
  vec3 vN = surf_norm; vec3 R1 = cross(vSigmaY, vN); vec3 R2 = cross(vN, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDir;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}
`;

const VERT_HEAD = `attribute float gold;
varying float vGold;
varying vec3 vKitPos;
#ifdef KIT_AO
attribute float ao;
varying float vAo;
#endif
#ifdef KIT_VOXEL
attribute vec2 kUv;
attribute float kTone;
varying vec2 vKUv;
varying float vKTone;
#endif
`;
const VERT_BODY = `#include <begin_vertex>
  vGold = gold;
  vKitPos = position;
#ifdef KIT_AO
  vAo = ao;
#endif
#ifdef KIT_VOXEL
  vKUv = kUv;
  vKTone = kTone;
#endif
`;
const FRAG_HEAD = `uniform vec3 uStone;
uniform vec3 uGold;
uniform float uGrain;
uniform float uCracks;
uniform float uGoldRough;
uniform float uGoldEnv;
uniform float uHam;
uniform float uChisel;
uniform float uWear;
uniform float uCurvScale;
varying float vGold;
varying vec3 vKitPos;
#ifdef KIT_AO
varying float vAo;
#endif
#ifdef KIT_VOXEL
varying vec2 vKUv;
varying float vKTone;
#endif
`;

const MAP = /* glsl */ `
  vec3 kp = vKitPos * uGrain;
  float kBig = kFbm(kp * 0.35);
  float kMid = kFbm(kp * 1.25 + 7.0);
  float kFine = kFbm(kp * 3.1);
  // 돌 알갱이(화강암 반점): 먼 곳은 평균으로(계단 현상 방지)
  vec3 kSpP = vKitPos * 70.0;
  float kSpW = clamp(1.4 - length(fwidth(kSpP)) * 1.2, 0.0, 1.0);
  float kSpeck = mix(0.5, kNoise(kSpP), kSpW);
  float kCr = kCrack(kp * 0.95);
  // 끌 자국(칸 크기 약 0.14m, 물체 공간) + 고운 결(4~8배): 먼 곳은 계단이 지지 않게 약하게
  float kChW = clamp(1.5 - length(fwidth(vKitPos * 7.0)) * 1.4, 0.0, 1.0);
  // 멀거나(칸이 화소보다 작음) 끌 면을 안 쓰면 보로노이 27칸 검색을 건너뛴다(조각 셰이더 비용)
  vec2 kCh = (kChW * uChisel > 0.01 && vGold < 0.98) ? kChisel(vKitPos * 7.0) : vec2(0.0, 1.0);
  float kChH = (kCh.x * 0.9 - (1.0 - smoothstep(0.0, 0.09, kCh.y)) * 0.12) * kChW * uChisel;
  float kGrainHi = kFbm(kp * 6.5 + 23.0);
  // 균열: 머리카락 굵기(r2의 굵은 검은 선은 모형 키트 이음선으로 읽혔다, r2 심사 1). 굵기·깊이는 자리마다 다르고
  // 금 경계 가까운 돌에 더 많다(금을 박을 때 돌이 갈라진 자국)
  float kCrVar = kFbm(kp * 0.45 + 5.0);
  float kCrW = 0.0015 + 0.01 * kCrVar * kCrVar + fwidth(kCr) * 0.35;
  float kNearGold = smoothstep(0.08, 0.42, vGold) * (1.0 - smoothstep(0.42, 0.5, vGold));
  // 덮는 범위를 줄였다(r3b: 세포 경계가 지도 선처럼 그려졌다). 짧은 조각만 남게 두 잡음의 곱
  float kCrMask = max(smoothstep(0.5, 0.7, kFbm(kp * 0.6 + 3.0)) * smoothstep(0.45, 0.65, kFbm(kp * 2.3 + 9.0)), kNearGold);
  float kCrLine = (1.0 - smoothstep(0.0, kCrW, kCr)) * kCrMask * uCracks;
  float kCrDeep = kCrLine * (0.4 + 1.0 * kCrVar);
  // 금 망치 자국(작은 오목 접시): 금이 노란 비누처럼 매끈했다(r1 심사 3)
  float kHam = (uHam > 0.0 && vGold > 0.02) ? kCrack(vKitPos * 11.0) : 1.0;
  // 풍화 얼룩: 큰 잡음으로 밝은 돌·어두운 돌 띠
  float kWear = smoothstep(0.35, 0.75, kFbm(kp * 0.18 + 11.0));
  // 상감 금: 0.5에서 자르고 경계에 얇은 홈
  float kGw = fwidth(vGold) * 1.2 + 1e-4;
  float kG = smoothstep(0.5 - kGw, 0.5 + kGw, vGold);
  float kSeam = 1.0 - 0.38 * (1.0 - smoothstep(0.0, kGw * 1.3, abs(vGold - 0.5))) * step(0.02, vGold) * step(vGold, 0.98);
  // 복셀: 칸 가장자리 깎음(높이 경사) + 이음매 홈 + 칸 색조
  float kVox = 1.0;
  float kBevel = 0.0;
  float kCellTone = 0.0;
#ifdef KIT_VOXEL
  float kEdge = min(min(vKUv.x, 1.0 - vKUv.x), min(vKUv.y, 1.0 - vKUv.y));
  kBevel = smoothstep(0.0, 0.07, kEdge) * 0.3;
  kVox = mix(0.62, 1.0, smoothstep(0.0, 0.06, kEdge));
  kCellTone = vKTone * 0.34;
#endif
  // 명도 흔들기 ±15~20%(큰 얼룩 + 중간 결 + 알갱이). 한 색 점토가 아니라 돌(r2 심사 1)
  float kTone = 1.0 + 0.36 * (kBig - 0.5) + 0.26 * (kMid - 0.5) + 0.14 * (kFine - 0.5) + 0.16 * (kSpeck - 0.5) + 0.12 * kWear + kCellTone;
  vec3 kStoneCol = uStone * max(kTone, 0.4);
  // 풍화 얼룩은 조금 차갑게, 큰 얼룩 가운데는 따뜻하게
  kStoneCol *= mix(vec3(0.9, 0.92, 0.97), vec3(1.04, 1.0, 0.95), smoothstep(0.25, 0.75, kWear * 0.6 + kMid * 0.6));
  kStoneCol = mix(kStoneCol, kStoneCol * 0.62, min(1.0, kCrDeep));
  vec3 kGoldCol = uGold * (0.82 + 0.26 * kFine + 0.1 * (kMid - 0.5)) * (1.0 - 0.5 * kCrLine);
  diffuseColor.rgb = mix(kStoneCol, kGoldCol, kG) * kVox * kSeam;
  float kAo = 1.0;
#ifdef KIT_AO
  // 오목부 가림: 확산·환경 반사 모두에(LIGHTS_END)
  kAo = pow(clamp(vAo, 0.0, 1.0), 1.5);
  diffuseColor.rgb *= mix(kAo, 1.0, 0.15);
#endif
`;

const ROUGH = /* glsl */ `
  // 돌 거칠기 0.42~0.9(잡음): 림 빛이 결 따라 은은하게 미끄러지는 '공단 돌'(r2: 균일 0.75 근처는 점토). 금 0.2~0.42
  float roughnessFactor = mix(clamp(0.74 + 0.3 * (kMid - 0.5) + 0.2 * (kFine - 0.5) + 0.12 * (kSpeck - 0.5) + 0.1 * kWear + 0.18 * kChH + 0.25 * kCrLine, 0.58, 0.95), clamp(uGoldRough + 0.12 * (kFine - 0.5) + 0.08 * uHam * smoothstep(0.0, 0.3, kHam) + 0.06 * (kMid - 0.5), 0.2, 0.62), kG);
`;

const NORMAL = /* glsl */ `
#include <normal_fragment_maps>
  {
    // 결 노멀: 중간 결 + 고운 잡음 + 알갱이(가까울 때만) + 균열 홈 + 복셀 모서리. 금은 망치 자국 정도만
    float kNear = 1.0 - smoothstep(18.0, 45.0, length(vViewPosition));
    float kH = (kFine * 0.5 + kMid * 0.35 + kBig * 0.25 + kSpeck * 0.18 * kNear + kGrainHi * 0.22 * kNear) * (1.0 - kG) - kCrDeep * 0.3 + kBevel * 0.5 + (1.0 - kSeam) * -0.4
      + kG * 0.35 * uHam * smoothstep(0.0, 0.32, kHam);
    vec2 kd = vec2(dFdx(kH), dFdy(kH)) * mix(0.6, 1.6, kNear);
    // 끌 면: 높이 기울기를 직접 더한다(칸마다 일정 = 평평한 깎은 면)
    kd += vec2(dFdx(kChH), dFdy(kChH)) * (1.0 - kG) * 1.4;
    // 곡률(뷰 공간): 볼록 = 모서리 풍화(밝고 조금 매끈), 오목 = 때·가림(어둡게). 노멀 미분 / 위치 미분
    vec3 kNv = normalize(vNormal);
    vec3 kPx = dFdx(vViewPosition), kPy = dFdy(vViewPosition);
    float kCurv = (dot(dFdx(kNv), -kPx) / max(dot(kPx, kPx), 1e-8) + dot(dFdy(kNv), -kPy) / max(dot(kPy, kPy), 1e-8)) * 0.5;
    float kCv = clamp(kCurv * uCurvScale, -1.0, 1.0);
    float kEdgeW = smoothstep(0.15, 0.75, kCv) * (0.55 + 0.45 * kFine) * uWear;
    float kCav = smoothstep(0.1, 0.8, -kCv) * uWear;
    diffuseColor.rgb *= mix(1.0, 1.0 + 0.55 * kEdgeW - 0.4 * kCav, 1.0 - kG);
    roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor - 0.12 * kEdgeW + 0.06 * kCav, 0.3, 0.97), 1.0 - kG);
    normal = kPerturb(-vViewPosition, normal, kd, faceDirection);
  }
`;

const LIGHTS_END = /* glsl */ `
#include <aomap_fragment>
  // 오목부 AO, 금의 환경 반사 세기(금 면이 카메라를 보면 반사가 흰 빛 막대로 날아갔다, r2 심사 5)
  reflectedLight.indirectDiffuse *= kAo;
  reflectedLight.indirectSpecular *= kAo * mix(1.0, uGoldEnv, kG);
  // 균열 홈은 빛을 받지 않는다(r3a: 림을 받은 균열이 빛나는 선 = '네온 균열'로 읽혔다)
  reflectedLight.directSpecular *= 1.0 - 0.8 * min(1.0, kCrLine * 1.5);
  reflectedLight.directDiffuse *= 1.0 - 0.25 * min(1.0, kCrLine * 1.5);
`;

/** 곡률 배율(모든 돌 공용, 실험용으로 바꿀 수 있다). 1/m 곡률에 곱한다 */
export const curvScale = { value: 0.08 };

/** 돌+금 재질. 정점 속성 gold(없으면 0 = 전부 돌)를 읽는다 */
export function stoneGoldMaterial(opts: StoneGoldOptions = {}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 });
  if (opts.envMap) mat.envMap = opts.envMap;
  mat.envMapIntensity = opts.envMapIntensity ?? 1;
  // 따뜻한 회갈색(sRGB 약 0.37·0.33·0.29). 0x48433d는 화면에서 검은 고무로 읽혔다(r1 심사 1)
  // r3: 조금 차가운 중성 회색(WCS 석상 돌). 명도 흔들기가 ±20%라 바탕은 r2보다 한 단 어둡게
  const stone = new THREE.Color(opts.stone ?? 0x4d4945);
  const uniforms = {
    uStone: { value: new THREE.Vector3(stone.r, stone.g, stone.b) },
    uGold: { value: new THREE.Vector3(1.0, 0.71, 0.31) },
    uGrain: { value: opts.grain ?? 1.6 },
    uCracks: { value: opts.cracks ?? 1 },
    uGoldRough: { value: opts.goldRoughness ?? 0.3 },
    uGoldEnv: { value: opts.goldEnv ?? 0.5 },
    uHam: { value: opts.hammer ?? 0.35 },
    uChisel: { value: opts.chisel ?? (opts.voxel ? 0.25 : 1) },
    uWear: { value: opts.wear ?? 1 },
    uCurvScale: curvScale,
  };
  mat.userData.uniforms = uniforms;
  mat.defines = {};
  if (opts.voxel) mat.defines.KIT_VOXEL = '';
  if (opts.ao) mat.defines.KIT_AO = '';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <begin_vertex>', VERT_BODY);
    sh.fragmentShader =
      FRAG_HEAD +
      NOISE +
      sh.fragmentShader
        .replace('#include <map_fragment>', MAP)
        .replace('#include <roughnessmap_fragment>', ROUGH)
        .replace('#include <metalnessmap_fragment>', '  float metalnessFactor = kG;\n')
        .replace('#include <normal_fragment_maps>', NORMAL)
        .replace('#include <aomap_fragment>', LIGHTS_END);
  };
  mat.customProgramCacheKey = () => `kit-stone-gold2-${opts.voxel ? 'v' : ''}${opts.ao ? 'a' : ''}`;
  return mat;
}
