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
  float kFine = kFbm(kp * 3.1);
  float kCr = kCrack(kp * 0.95);
  // 균열 굵기·깊이가 자리마다 다르다(일정 굵기 선은 그래픽처럼 보였다, r1 심사 8)
  float kCrVar = kFbm(kp * 0.45 + 5.0);
  float kCrW = 0.004 + 0.05 * kCrVar * kCrVar + fwidth(kCr) * 0.8;
  float kCrLine = (1.0 - smoothstep(0.0, kCrW, kCr)) * smoothstep(0.38, 0.6, kFbm(kp * 0.6 + 3.0)) * uCracks;
  float kCrDeep = kCrLine * (0.4 + 1.2 * kCrVar);
  // 금 망치 자국(작은 오목 접시): 금이 노란 비누처럼 매끈했다(r1 심사 3)
  float kHam = kCrack(vKitPos * 11.0);
  // 풍화 얼룩: 큰 잡음으로 밝은 돌·어두운 돌 띠
  float kWear = smoothstep(0.35, 0.75, kFbm(kp * 0.18 + 11.0));
  // 상감 금: 0.5에서 자르고 경계에 얇은 홈
  float kGw = fwidth(vGold) * 1.2 + 1e-4;
  float kG = smoothstep(0.5 - kGw, 0.5 + kGw, vGold);
  float kSeam = 1.0 - 0.75 * (1.0 - smoothstep(0.0, kGw * 2.2, abs(vGold - 0.5))) * step(0.02, vGold) * step(vGold, 0.98);
  // 복셀: 칸 가장자리 깎음(높이 경사) + 이음매 홈 + 칸 색조
  float kVox = 1.0;
  float kBevel = 0.0;
  float kCellTone = 0.0;
#ifdef KIT_VOXEL
  float kEdge = min(min(vKUv.x, 1.0 - vKUv.x), min(vKUv.y, 1.0 - vKUv.y));
  kBevel = smoothstep(0.0, 0.05, kEdge) * 0.3;
  kVox = mix(0.7, 1.0, smoothstep(0.0, 0.04, kEdge));
  kCellTone = vKTone * 0.42;
#endif
  vec3 kStoneCol = uStone * (0.66 + 0.5 * kBig + 0.34 * (kFine - 0.5) + 0.22 * kWear + kCellTone);
  // 풍화: 얼룩진 곳은 조금 차갑고 어둡게(돌 덩어리감)
  kStoneCol *= mix(vec3(0.86, 0.88, 0.92), vec3(1.0), smoothstep(0.25, 0.7, kWear + 0.3 * kBig));
  kStoneCol = mix(kStoneCol, kStoneCol * 0.3, min(1.0, kCrDeep));
  vec3 kGoldCol = uGold * (0.86 + 0.22 * kFine) * (1.0 - 0.6 * kCrLine);
  diffuseColor.rgb = mix(kStoneCol, kGoldCol, kG) * kVox * kSeam;
#ifdef KIT_AO
  diffuseColor.rgb *= mix(vAo, 1.0, 0.25);
#endif
`;

const ROUGH = /* glsl */ `
  // 돌 거칠기 0.55~0.92(잡음), 금 0.18~0.38
  float roughnessFactor = mix(clamp(0.5 + 0.32 * kFine + 0.2 * (kBig - 0.4) + 0.15 * kWear + 0.15 * kCrLine, 0.55, 0.92), clamp(uGoldRough + 0.1 * (kFine - 0.5) + 0.06 * smoothstep(0.0, 0.3, kHam), 0.18, 0.38), kG);
`;

const NORMAL = /* glsl */ `
#include <normal_fragment_maps>
  {
    // 결 노멀: 고운 잡음 + 균열 홈 + 복셀 모서리. 금은 매끈하게(망치 자국 정도만)
    float kH = (kFine * 0.6 + kBig * 0.4) * (1.0 - kG) - kCrDeep * 0.9 + kBevel * 0.5 + (1.0 - kSeam) * -0.6
      + kG * 0.35 * smoothstep(0.0, 0.32, kHam);
    float kNear = 1.0 - smoothstep(18.0, 45.0, length(vViewPosition));
    vec2 kd = vec2(dFdx(kH), dFdy(kH)) * mix(0.6, 1.5, kNear);
    normal = kPerturb(-vViewPosition, normal, kd, faceDirection);
  }
`;

/** 돌+금 재질. 정점 속성 gold(없으면 0 = 전부 돌)를 읽는다 */
export function stoneGoldMaterial(opts: StoneGoldOptions = {}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 });
  if (opts.envMap) mat.envMap = opts.envMap;
  mat.envMapIntensity = opts.envMapIntensity ?? 1;
  // 따뜻한 회갈색(sRGB 약 0.37·0.33·0.29). 0x48433d는 화면에서 검은 고무로 읽혔다(r1 심사 1)
  const stone = new THREE.Color(opts.stone ?? 0x564c43);
  const uniforms = {
    uStone: { value: new THREE.Vector3(stone.r, stone.g, stone.b) },
    uGold: { value: new THREE.Vector3(1.0, 0.71, 0.31) },
    uGrain: { value: opts.grain ?? 1.6 },
    uCracks: { value: opts.cracks ?? 1 },
    uGoldRough: { value: opts.goldRoughness ?? 0.26 },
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
        .replace('#include <normal_fragment_maps>', NORMAL);
  };
  mat.customProgramCacheKey = () => `kit-stone-gold-${opts.voxel ? 'v' : ''}${opts.ao ? 'a' : ''}`;
  return mat;
}
