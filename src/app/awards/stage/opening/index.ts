// 오프닝 공용 키트: 입장 무대(createStage) 위에 얹는 92편 포스터 판·받침 각인 띠·하늘 안개·매크로 반사·카메라 경로·피사계 심도.
// 쓰는 법:
//   createStage(canvas, { ..., extend: (ctx) => { const kit = createOpeningKit(ctx, { posters }); kit.choreograph = (t, k) => {...}; return kit; } })
//   kit.start(stageT) 뒤로 kit.time = 오프닝 시계(초). choreograph(t)가 매 프레임 포스터 자리·조명·카메라 경로를 정한다.
//   카메라는 kit.camera.path(CameraPath)가 있으면 그 값을, 없으면 무대 카메라를 그대로 둔다.
// 원칙(4차 심사 r1): 빛은 절제한다. 빛줄기·위 조명은 끄고, 금은 어두운 방의 작은 창이 비친 줄무늬로 읽힌다.
// 4차의 석상·떠 있는 파편은 11-30 사용자 결정으로 뺐다(태그 awards-before-opening5-cleanup에 남아 있다).
import * as THREE from 'three';
import type { StageContext, StageExtension } from '../createStage';
import { CameraPath, createDof, type CamSample } from './camera';
import { createPosterField, layoutCylinder, type PosterField, type PosterItem } from './posters';

export { layoutCylinder, type PosterItem, type Slot } from './posters';

export interface OpeningKitOptions {
  /** 올해 작품 전부(포스터 판) */
  posters: readonly PosterItem[];
}

export interface OpeningKit extends StageExtension {
  ready: Promise<void>;
  /** ready 뒤에 생긴다 */
  posters: PosterField | null;
  /** 역광 한 방(WCS 드래펄트 역광): 대상 뒤에 두고 세기를 올린다 */
  burst: THREE.SpotLight;
  /** 트로피 매크로용 좁은 키(옆 뒤 위). macro가 세기를 정한다 */
  macroKey: THREE.SpotLight;
  /** 매크로 정도(0~1): 금 거칠기를 낮추고 어두운 방 + 작은 창 반사로 바꾸고 옆 뒤 키를 켠다. 무대 조명은 choreograph가 gains.lights로 낮춘다 */
  macro: number;
  /** 어두운 반사 환경(작은 창 넷) */
  env: THREE.Texture;
  /** 매크로용 반사 환경(긴 라이트 카드 띠). 비틀린 기둥·각인 띠에 긴 반사띠가 흐른다(r2 심사 6: 점 반사가 하얗게 날아감) */
  macroEnv: THREE.Texture;
  /** 받침 둘레 '2026 · YASIRO GAME AWARDS' 돋을새김 금 띠(트로피 그룹 안). 매크로 1의 디테일 부위. visible로 켜고 끈다 */
  engraving: THREE.Mesh | null;
  /** 뒤 하늘 안개(큰 구 안쪽, 위아래 그라데이션 + 옅은 색 구름). level 0~1(기본 0), 색 두 개 */
  backdrop: { mesh: THREE.Mesh; level: number; low: THREE.Color; high: THREE.Color; seam: number; seamY: number };
  /** 바닥 반사 정도(0 = 거의 검은 막, 1 = 무대 그대로). 오프닝 기본 0.35(와이드에서 바닥 빛줄기가 시선을 뺏었다) */
  floorReflect: number;
  /** 단 계단 금선 밝기 배율(0~1, 기본 1). 매크로에서는 0 */
  stairEdge: number;
  /** 단 대리석 환경 반사 배율(0~1, 기본 1). 매크로 반사 환경(라이트 카드)이 단 윗면에 흰 빛 막대로 비쳤다 */
  daisEnv: number;
  /** 매크로 키 세기 배율(기본 1) */
  macroKeyLevel: number;
  /** 매크로 반사 환경 세기 배율(기본 1) */
  macroEnvLevel: number;
  /** 반사 환경 밝기 배율(기본 1). 어둠에서 떠오를 때 반사도 같이 오르게 */
  envLevel: number;
  /** 매크로 금 표면 주조 결 세기 배율(기본 1, 실험·조정용) */
  castLevel: number;
  /** 지금 화면이 세로(가로/세로 < 1.1)인가 */
  readonly portrait: boolean;
  camera: {
    path: CameraPath | null;
    /** 세로 화면에서 화각 배율 */
    portraitFov: number;
    last: CamSample | null;
  };
  dof: ReturnType<typeof createDof>;
  /** 오프닝 시계(초). start() 뒤 자동, manual이면 직접 넣는다 */
  time: number;
  manual: boolean;
  start(stageT: number): void;
  /** 매 프레임(오프닝 시계 t). 포스터·조명·카메라 경로를 여기서 정한다 */
  choreograph: ((t: number, kit: OpeningKit, dt: number) => void) | null;
  /** 모바일 품질에서도 심도를 켠다(기본 끔. 카메라 비교 클립 B용) */
  dofOnCompact?: boolean;
  /** 노출 배율(1 = 입장 값) */
  exposure: number;
  /** bloom 임계값(데스크톱). 오프닝 동안 올려 금 하이라이트만 번지게(기본 0.94). null이면 무대 값 */
  bloomThreshold: number | null;
  ctx: StageContext;
  /** 준비 시간(ms): 포스터 아틀라스 */
  timings: Record<string, number>;
}

/** 어두운 방 + 작은 창 넷(위 가로·옆 세로 둘·아래 가는 띠). 금이 '노란 비누'가 아니라 반사 줄무늬로 읽히게(r1 심사 3) */
function darkWindowsEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 14, 20), new THREE.MeshBasicMaterial({ color: 0x020202, side: THREE.BackSide }));
  env.add(room);
  const panel = (w: number, h: number, x: number, y: number, z: number, level: number, color = 0xfff0dc) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(level), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(5, 0.5, 1.5, 6.5, -2, 9); // 위 뒤 가로 띠
  panel(0.45, 6, -9, 1.5, -3, 7); // 왼쪽 뒤 세로 띠
  panel(0.3, 4.5, 9, 0.5, 4, 4, 0xffd9a8); // 오른쪽 앞 세로 띠(따뜻하게)
  panel(2.2, 0.25, -3, -2.5, 9, 1.5); // 아래 앞 가는 띠
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.02).texture;
  env.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    (m.material as THREE.Material | undefined)?.dispose();
  });
  pmrem.dispose();
  return tex;
}

/** 매크로용 환경: 검은 방 + 긴 라이트 카드(가로 셋·세로 둘). 제품 사진처럼 기둥·띠에 긴 반사띠가 흐르게. 세기는 낮게(하얗게 날지 않게) */
function lightCardEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(24, 16, 24), new THREE.MeshBasicMaterial({ color: 0x010101, side: THREE.BackSide })));
  const card = (w: number, h: number, x: number, y: number, z: number, level: number, color = 0xfff1dc) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(level), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  card(22, 0.32, 0, 4.2, -10, 3.2); // 뒤 위 긴 가로
  card(22, 0.16, 0, -1.2, -10, 1.2); // 뒤 아래 가는 가로
  card(22, 0.22, 0, 2.4, 10, 1.6, 0xffd6a0); // 앞 따뜻한 가로
  card(0.4, 13, -10, 1, -2, 2.6); // 왼쪽 세로
  card(0.22, 13, 10, 1, 3, 1.3, 0xffd6a0); // 오른쪽 세로(따뜻하게)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.015).texture;
  env.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    (m.material as THREE.Material | undefined)?.dispose();
  });
  pmrem.dispose();
  return tex;
}

/** 받침 둘레 돋을새김 띠 텍스처: R = 높이(글자 돋음, 가장자리 경사), G = 거칠기(글자 매끈·바탕 오돌토돌) */
function engravingTexture(): THREE.CanvasTexture {
  const W = 4096, H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  // 바탕: 낮은 높이 + 오돌토돌(주조 질감 점)
  g.fillStyle = '#303030';
  g.fillRect(0, 0, W, H);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26000; i++) {
    const v = 30 + Math.floor(rnd() * 46);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 3, 2 + rnd() * 3);
  }
  // 위아래 테(높게)
  g.fillStyle = '#e6e6e6';
  g.fillRect(0, 0, W, 22);
  g.fillRect(0, H - 22, W, 22);
  g.fillStyle = '#9a9a9a';
  g.fillRect(0, 22, W, 6);
  g.fillRect(0, H - 28, W, 6);
  // 글자(두 번 돌림). 경사: 흐린 글자 위에 선명한 글자
  const text = '2026  ·  YASIRO GAME AWARDS  ·  ';
  g.textBaseline = 'middle';
  g.font = '700 150px Fredoka, "Noto Sans KR", sans-serif';
  const tw = g.measureText(text).width;
  const reps = Math.max(1, Math.round(W / tw));
  g.save();
  g.scale(W / (tw * reps), 1);
  for (const [blur, col] of [[10, '#8a8a8a'], [3, '#d0d0d0'], [0, '#f4f4f4']] as const) {
    g.filter = blur ? `blur(${blur}px)` : 'none';
    g.fillStyle = col;
    for (let r = 0; r < reps; r++) g.fillText(text, r * tw, H / 2 + 6);
  }
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** 받침(검정 돌 socle, 반지름 1.17·높이 0.31) 둘레 금 띠. 트로피 그룹 좌표 */
function createEngraving(): THREE.Mesh {
  const tex = engravingTexture();
  const geo = new THREE.CylinderGeometry(1.19, 1.19, 0.25, 256, 1, true);
  geo.translate(0, 0.155, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(1, 0.71, 0.31, THREE.LinearSRGBColorSpace),
    metalness: 1,
    roughness: 1,
    roughnessMap: tex,
    bumpMap: tex,
    bumpScale: 2.2,
  });
  // 높이 = 거칠기 반대(돋은 글자·테는 매끈, 바탕은 거칠게), 바탕은 조금 어둡게(오목한 곳에 때)
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
  vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
  roughnessFactor = mix(0.6, 0.3, smoothstep(0.25, 0.85, texelRoughness.r));`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.2, 0.7, texture2D( roughnessMap, vRoughnessMapUv ).r));`);
  };
  mat.customProgramCacheKey = () => 'kit-engraving';
  const m = new THREE.Mesh(geo, mat);
  m.name = 'kit-engraving';
  m.userData.tex = tex;
  return m;
}

const BACKDROP_FRAG = /* glsl */ `
uniform vec3 low;
uniform vec3 high;
uniform float level;
uniform float seam;
uniform float seamY;
uniform vec3 fogC;
varying vec3 vDir;
float h(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  vec3 d = normalize(vDir);
  // 수평선 근처가 가장 짙고 위로 갈수록 검다. 뒤(-z) 쪽이 앞보다 밝다
  float hz = exp(-abs(d.y - 0.12) * 4.0) * (0.55 + 0.45 * smoothstep(0.4, -0.8, d.z));
  float cl = 0.5 * n(d * 3.0) + 0.3 * n(d * 6.3 + 2.0) + 0.2 * n(d * 13.0 + 5.0);
  float cloud = smoothstep(0.35, 0.8, cl);
  vec3 col = mix(low, high, smoothstep(-0.1, 0.5, d.y + 0.2 * (cl - 0.5)));
  float a = hz * (0.35 + 0.65 * cloud);
  // 짙은 띠가 계단처럼 보이지 않게 아주 약한 디더
  a += (h(gl_FragCoord.xyy) - 0.5) / 255.0;
  vec3 outc = col * a * level;
  // 바닥 끝 이음(seam 0~1): 바닥이 끝나는 높이(seamY) 가까이에서는 하늘을 바닥 먼 곳 색(안개)으로 잇는다.
  // 꿀붕이 근접에서 밝은 하늘 띠가 어두운 바닥 끝과 맞닿아 가로 선이 생겼다(모바일 20px에 밝기 16 → 8)
  if (seam > 0.0) outc = mix(outc, fogC, seam * (1.0 - smoothstep(seamY, seamY + 0.16, d.y)));
  gl_FragColor = vec4(outc, 1.0);
}`;

export function createOpeningKit(ctx: StageContext, opts: OpeningKitOptions): OpeningKit {
  const { scene, compact } = ctx;
  const root = new THREE.Group();
  root.name = 'opening-kit';
  scene.add(root);
  const disposables: { dispose(): void }[] = [];
  const env = darkWindowsEnv(ctx.renderer);
  const macroEnv = lightCardEnv(ctx.renderer);
  disposables.push(env, macroEnv);

  // 뒤 하늘 안개(큰 구 안쪽). WCS 석상 뒤 보라·초록 성운 대신 아주 옅은 색 그라데이션(level 0이면 숨김)
  const backdropMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      low: { value: new THREE.Color(0x2a1d3d) },
      high: { value: new THREE.Color(0x0d1a24) },
      level: { value: 0 },
      seam: { value: 0 },
      seamY: { value: -0.09 },
      fogC: { value: new THREE.Color(0, 0, 0) },
    },
    vertexShader: 'varying vec3 vDir;\nvoid main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: BACKDROP_FRAG,
  });
  const backdropMesh = new THREE.Mesh(new THREE.SphereGeometry(90, 48, 24), backdropMat);
  backdropMesh.renderOrder = -10;
  backdropMesh.frustumCulled = false;
  backdropMesh.visible = false;
  root.add(backdropMesh);
  disposables.push(backdropMesh.geometry, backdropMat);

  // 받침 둘레 돋을새김 금 띠(트로피 그룹 안)
  let engraving: THREE.Mesh | null = null;
  if (typeof document !== 'undefined') {
    engraving = createEngraving();
    ctx.trophy.add(engraving);
    const eg = engraving;
    disposables.push(eg.geometry, eg.material as THREE.Material, eg.userData.tex as THREE.Texture, { dispose: () => ctx.trophy.remove(eg) });
    // 글꼴이 늦게 오면 한 번 더 그린다
    void document.fonts?.load('700 150px Fredoka').then(() => {
      const t = eg.userData.tex as THREE.CanvasTexture;
      const fresh = engravingTexture();
      (t.image as HTMLCanvasElement).getContext('2d')!.drawImage(fresh.image as HTMLCanvasElement, 0, 0);
      fresh.dispose();
      t.needsUpdate = true;
    }, () => undefined);
  }

  // 바닥: 반사판(Reflector)과 그 위 검은 막. floorReflect로 반사를 줄인다(막을 더 불투명하게)
  let floorMirror: THREE.Object3D | null = null;
  let floorTint: THREE.Mesh | null = null;
  for (const o of scene.children) {
    if ((o as unknown as { isReflector?: boolean }).isReflector) floorMirror = o;
  }
  for (const o of scene.children) {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry?.type === 'CircleGeometry' && !(o as unknown as { isReflector?: boolean }).isReflector) floorTint = m;
  }
  // 단 계단 앞 모서리 금선(무대 glow 재질). 매크로에서 초점 밖 흰 빛 막대가 됐다(r3a) → stairEdge로 낮춘다
  let stairEdgeMat: THREE.MeshBasicMaterial | null = null;
  for (const o of scene.children) {
    const m = o as THREE.Mesh;
    const p = (m.geometry as THREE.BoxGeometry | undefined)?.parameters as { height?: number; depth?: number } | undefined;
    if (m.isMesh && m.geometry?.type === 'BoxGeometry' && p?.height === 0.02 && p?.depth === 0.02) stairEdgeMat = m.material as THREE.MeshBasicMaterial;
  }
  // 단 대리석(계단 상자, 높이 0.2): 매크로 때 환경 반사를 낮춘다
  const marbles = new Map<THREE.MeshStandardMaterial, number>();
  const marbleCoat = new Map<THREE.MeshPhysicalMaterial, number>();
  for (const o of scene.children) {
    const m = o as THREE.Mesh;
    const p = (m.geometry as THREE.BoxGeometry | undefined)?.parameters as { height?: number } | undefined;
    const mat = m.material as THREE.MeshStandardMaterial | undefined;
    if (m.isMesh && m.geometry?.type === 'BoxGeometry' && p?.height !== undefined && Math.abs(p.height - ctx.stageTop / 8) < 1e-3 && mat?.isMeshStandardMaterial)
    {
      marbles.set(mat, mat.envMapIntensity);
      const ph = mat as THREE.MeshPhysicalMaterial;
      if (ph.isMeshPhysicalMaterial) marbleCoat.set(ph, ph.clearcoat);
    }
  }
  // 트로피 밖 클리어코트 재질 전부(단 대리석 외에도 띠 아래 흰 빛 막대를 만든 면이 있었다)
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
    if (!(o as THREE.Mesh).isMesh || !m?.isMeshPhysicalMaterial || m.clearcoat <= 0 || marbleCoat.has(m)) return;
    let inTrophy = false;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === ctx.trophy) inTrophy = true;
    if (!inTrophy) {
      marbleCoat.set(m, m.clearcoat);
      marbles.set(m, m.envMapIntensity);
    }
  });
  const tintMat = floorTint?.material as THREE.MeshStandardMaterial | undefined;
  const tint0 = tintMat ? { opacity: tintMat.opacity, transparent: tintMat.transparent } : null;

  const burst = new THREE.SpotLight(0xffd9a8, 0, 40, 0.5, 0.8, 1.4);
  burst.position.set(0, 9, -12);
  root.add(burst, burst.target);
  // 매크로 키: 트로피 옆 뒤 위에서 좁게(정면 위 pool spot이 기둥을 하얗게 날렸다, r1 심사 3)
  const macroKey = new THREE.SpotLight(0xfff2dc, 0, 30, 0.2, 0.85, 1.4);
  macroKey.position.set(-6.5, 12.5, -5.5);
  macroKey.target.position.set(0, 6.8, 0);
  root.add(macroKey, macroKey.target);

  // 트로피 금: 매크로 때 거칠기·반사를 바꾸려고 원래 값을 적어 둔다(트로피는 무대가 늦게 읽으므로 처음 쓸 때 찾는다)
  type GoldRec = { m: THREE.MeshStandardMaterial; rough: number; envI: number; obc: THREE.Material['onBeforeCompile']; key: THREE.Material['customProgramCacheKey'] };
  let trophyGold: GoldRec[] | null = null;
  // 매크로 때 트로피 금 표면에 주조 결(거칠기 잡음 + 아주 약한 노멀): 매끈한 노란 플라스틱으로 보였다(r2 심사 6)
  const castGrain = { value: 0 };
  // 결 좌표는 트로피 공간(월드 → 트로피 역행렬). 메시 position은 meshopt 양자화로 메시마다 [-1, 1]이라
  // 같은 배율이 꿀붕이 몸통에서는 굵은 얼룩, 볼·부리에서는 6–10배 고운 결이 됐다(12-14 근접 컷)
  const castInv = { value: new THREE.Matrix4() };
  const findTrophyGold = (): GoldRec[] | null => {
    const out: GoldRec[] = [];
    const seen = new Set<THREE.Material>();
    ctx.trophy.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh === engraving) return;
      for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
        const s = m as THREE.MeshStandardMaterial;
        if (seen.has(m) || !s.isMeshStandardMaterial || s.metalness < 0.9) continue;
        seen.add(m);
        out.push({ m: s, rough: s.roughness, envI: s.envMapIntensity, obc: s.onBeforeCompile, key: s.customProgramCacheKey });
        const prev = s.onBeforeCompile;
        s.onBeforeCompile = (sh, r) => {
          prev.call(s, sh, r);
          sh.uniforms.uCast = castGrain;
          sh.uniforms.uCastInv = castInv;
          sh.vertexShader =
            'uniform mat4 uCastInv;\nvarying vec3 vCastPos;\n' +
            sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCastPos = (uCastInv * modelMatrix * vec4(transformed, 1.0)).xyz;');
          sh.fragmentShader =
            /* glsl */ `uniform float uCast;
varying vec3 vCastPos;
// 그레이디언트 잡음(5차 보간). 예전 값 잡음(칸마다 값 하나 + 3차 보간)은 칸 경계가 반사에서 네모 모자이크로 보였다(근접 꿀붕이·기둥, 12-01 A/B)
vec3 cG(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return -1.0 + 2.0 * fract((p.xxy + p.yxx) * p.zyx); }
float cD(vec3 i, vec3 f, vec3 o) { return dot(cG(i + o), f - o); }
float cN(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n = mix(mix(mix(cD(i, f, vec3(0,0,0)), cD(i, f, vec3(1,0,0)), u.x), mix(cD(i, f, vec3(0,1,0)), cD(i, f, vec3(1,1,0)), u.x), u.y),
                mix(mix(cD(i, f, vec3(0,0,1)), cD(i, f, vec3(1,0,1)), u.x), mix(cD(i, f, vec3(0,1,1)), cD(i, f, vec3(1,1,1)), u.x), u.y), u.z);
  return n * 0.5 + 0.5; }
` +
            sh.fragmentShader
              .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
  // 주조 결: 고운 잡음 두 겹(트로피 공간 칸 약 0.017, 근접 꿀붕이에서 화면 약 5px), 진폭 약하게.
  // 예전 값(배율 22·진폭 0.16 + 굵은 겹 0.12)은 거칠기 0.24 위에서 반사 크기·세기가 칸마다 달라져 얼룩으로 보였다(12-14)
  vec3 cp = vCastPos * 60.0;
  float cw = clamp(1.5 - length(fwidth(cp)) * 1.2, 0.0, 1.0);
  float cn = 0.6 * cN(cp) + 0.4 * cN(cp * 2.3 + 3.1);
  roughnessFactor = clamp(roughnessFactor + uCast * cw * (cn - 0.5) * 0.06, 0.08, 1.0);`,
              );
        };
        s.customProgramCacheKey = () => `kit-cast-${s.name}`;
        s.needsUpdate = true;
      }
    });
    return out.length ? out : null;
  };
  const stageEnv = scene.environment;
  const stageExposure = ctx.renderer.toneMappingExposure;
  const bloom = ctx.bloom;
  const bloom0 = bloom ? { threshold: bloom.threshold, strength: bloom.strength } : null;

  const kit: OpeningKit = {
    ready: Promise.resolve(),
    posters: null,
    burst,
    macroKey,
    macro: 0,
    env,
    macroEnv,
    engraving,
    backdrop: { mesh: backdropMesh, level: 0, low: new THREE.Color(0x2a1d3d), high: new THREE.Color(0x0d1a24), seam: 0, seamY: -0.09 },
    floorReflect: 0.35,
    stairEdge: 1,
    daisEnv: 1,
    macroKeyLevel: 1,
    macroEnvLevel: 1,
    envLevel: 1,
    castLevel: 1,
    get portrait() {
      return ctx.camera.aspect < 1.1;
    },
    camera: { path: null, portraitFov: 1.6, last: null },
    dof: createDof(scene, ctx.camera),
    time: 0,
    manual: false,
    choreograph: null,
    bloomThreshold: 0.94,
    exposure: 1,
    ctx,
    timings: {},
    start(stageT) {
      startAt = stageT;
    },
    update(t, dt) {
      if (!kit.manual) kit.time = startAt < 0 ? 0 : t - startAt;
      const ot = kit.time;
      kit.choreograph?.(ot, kit, dt);
      // 매크로: 트로피 금을 어두운 방 반사로, 노출은 하이라이트 기준(조금 낮게)
      const mk = Math.min(Math.max(kit.macro, 0), 1);
      if (mk > 0 && !trophyGold) trophyGold = findTrophyGold();
      if (trophyGold)
        for (const g of trophyGold) {
          g.m.roughness = g.rough + (0.24 - g.rough) * mk;
          g.m.envMapIntensity = g.envI * (1 + 0.4 * mk);
        }
      castGrain.value = mk * kit.castLevel;
      if (castGrain.value > 0) {
        // 이번 프레임 회전(choreograph)을 반영한 역행렬(늦으면 결이 표면 위를 미끄러진다)
        ctx.trophy.updateWorldMatrix(true, false);
        castInv.value.copy(ctx.trophy.matrixWorld).invert();
      }
      // 매크로는 긴 라이트 카드 반사(점 반사가 하얗게 날아갔다), 노출 −30%
      scene.environment = mk > 0.01 ? macroEnv : stageEnv;
      if (mk > 0.01) scene.environmentIntensity = (0.7 + 0.5 * mk) * kit.macroEnvLevel;
      // 무대(createStage applyLights)가 매 프레임 값을 다시 정하므로 곱해도 쌓이지 않는다
      scene.environmentIntensity *= Math.max(0, kit.envLevel);
      macroKey.intensity = 150 * mk * kit.macroKeyLevel;
      for (const [m, base] of marbles) m.envMapIntensity = base * Math.max(0, kit.daisEnv);
      // 클리어코트 반사는 envMapIntensity로 충분히 줄지 않았다(띠 아래 흰 빛 막대가 남음)
      for (const [m, base] of marbleCoat) m.clearcoat = base * Math.max(0, kit.daisEnv);
      ctx.renderer.toneMappingExposure = stageExposure * (1 - 0.3 * mk) * kit.exposure;
      if (kit.posters) kit.posters.uniforms.exposure.value = ctx.renderer.toneMappingExposure;
      // 하늘 안개·바닥 반사
      const bd = Math.max(0, kit.backdrop.level);
      backdropMat.uniforms.level.value = bd;
      backdropMat.uniforms.low.value.copy(kit.backdrop.low);
      backdropMat.uniforms.high.value.copy(kit.backdrop.high);
      backdropMat.uniforms.seam.value = kit.backdrop.seam;
      backdropMat.uniforms.seamY.value = kit.backdrop.seamY;
      const sceneFog = ctx.scene.fog as THREE.FogExp2 | null;
      if (sceneFog) backdropMat.uniforms.fogC.value.copy(sceneFog.color);
      backdropMesh.visible = bd > 0.001;
      backdropMesh.position.copy(ctx.camera.position);
      if (stairEdgeMat) stairEdgeMat.color.multiplyScalar(Math.max(0, kit.stairEdge));
      const fr = Math.min(Math.max(kit.floorReflect, 0), 1);
      if (floorMirror) floorMirror.visible = fr > 0.02;
      if (tintMat && tint0) {
        tintMat.transparent = fr > 0.02 ? true : tint0.transparent;
        tintMat.opacity = fr >= 1 ? tint0.opacity : 1 - (1 - tint0.opacity) * fr;
      }
      if (bloom && bloom0) {
        bloom.threshold = kit.bloomThreshold ?? bloom0.threshold;
        bloom.strength = bloom0.strength;
      }
      kit.posters?.commit();
      const path = kit.camera.path;
      if (path) {
        const cam = ctx.camera;
        const smp = path.sample(ot, kit.camera.last ?? undefined);
        kit.camera.last = smp;
        cam.position.copy(smp.pos);
        cam.lookAt(smp.look);
        const fov = smp.fov * (cam.aspect < 1.1 ? kit.camera.portraitFov : 1);
        if (Math.abs(cam.fov - fov) > 1e-3) {
          cam.fov = fov;
          cam.updateProjectionMatrix();
        }
        kit.dof.set(smp.focus, compact && !kit.dofOnCompact ? 0 : smp.aperture);
      } else kit.dof.set(10, 0);
    },
    dispose() {
      scene.remove(root);
      scene.environment = stageEnv;
      ctx.renderer.toneMappingExposure = stageExposure;
      if (bloom && bloom0) Object.assign(bloom, bloom0);
      if (trophyGold)
        for (const g of trophyGold) {
          g.m.roughness = g.rough;
          g.m.envMapIntensity = g.envI;
          g.m.onBeforeCompile = g.obc;
          g.m.customProgramCacheKey = g.key;
          g.m.needsUpdate = true;
        }
      if (floorMirror) floorMirror.visible = true;
      for (const [m, base] of marbles) m.envMapIntensity = base;
      for (const [m, base] of marbleCoat) m.clearcoat = base;
      if (tintMat && tint0) Object.assign(tintMat, tint0);
      kit.posters?.dispose();
      kit.dof.pass.dispose();
      for (const d of disposables) d.dispose();
    },
  };
  let startAt = -1;
  ctx.insertPass(kit.dof.pass);

  const tp = performance.now();
  const posterReady = createPosterField(opts.posters, ctx.loadTexture, compact).then((field) => {
    kit.timings.posters = Math.round(performance.now() - tp);
    kit.posters = field;
    root.add(field.group);
    // 처음 자리(안무가 setup에서 제 자리로 옮긴다)
    const reveal = layoutCylinder(field.count, { depth: 0.45, tilt: 0.05 });
    field.blend(reveal, reveal, 1);
    field.commit();
  });

  // 먼저 만든 셰이더 예열이 포스터 전에 끝났을 수 있어 준비가 끝나면 한 번 더(첫 등장 끊김 방지)
  kit.ready = posterReady
    .then(() => {
      // 트로피 금 주조 결 셰이더를 미리 끼워 예열에 넣는다(매크로 첫 프레임 끊김 방지)
      if (!trophyGold) trophyGold = findTrophyGold();
      return ctx.renderer.compileAsync(scene, ctx.camera);
    })
    .then(() => undefined, () => undefined);
  return kit;
}
