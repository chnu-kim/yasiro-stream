// 오프닝 공용 키트(4차): 지금 입장 무대(createStage) 위에 얹는 석상 6개·92편 포스터 판·떠 있는 파편·카메라 경로·피사계 심도.
// 쓰는 법:
//   createStage(canvas, { ..., extend: (ctx) => { const kit = createOpeningKit(ctx, { posters }); kit.choreograph = (t, k) => {...}; return kit; } })
//   kit.start(stageT) 뒤로 kit.time = 오프닝 시계(초). choreograph(t)가 매 프레임 석상 림·포스터 자리·카메라 경로를 정한다.
//   카메라는 kit.camera.path(CameraPath)가 있으면 그 값을, 없으면 무대 카메라를 그대로 둔다.
// 근거: work/research_notes/…/launch/research4/worlds22/notes.md(포켓몬 WCS 2022 석상 구간), retro-launch.md 회고 4, cand4/kit/r1-judge.md.
// r2 원칙(심사 r1): 빛은 절제한다. 림은 등 뒤 좁은 원뿔로 윤곽만, 빛줄기·위 조명은 끄고, 금은 어두운 방의 작은 창이 비친 줄무늬로 읽힌다.
import * as THREE from 'three';
import type { StageContext, StageExtension } from '../createStage';
import { CameraPath, createDof, type CamSample } from './camera';
import { createDebris, type Debris } from './debris';
import { pedestal, rockBase } from './geom';
import {
  createPosterField,
  layoutAmphitheater,
  layoutArcWall,
  layoutCylinder,
  layoutFloating,
  layoutHelix,
  layoutRing,
  type PosterField,
  type PosterItem,
  type Slot,
} from './posters';
import { disposeStatueWorkers, STATUE_ORDER, STATUES, type StatueDef, type StatueId } from './statues';
import { stoneGoldMaterial } from './stoneGold';

export { CameraPath, EASE, dolly, macroOrbit, type CamKey } from './camera';
export { layoutAmphitheater, layoutArcWall, layoutCylinder, layoutFloating, layoutHelix, layoutRing, posterWave, type PosterItem, type Slot } from './posters';
export { STATUES, STATUE_ORDER, type StatueId } from './statues';

type V = [number, number, number];

export interface StatuePlacement {
  pos: V;
  /** 바라볼 점(기본: 객석 쪽 (0, 0, 14)) */
  face?: V;
  /** 받침 높이(m) */
  plinth?: number;
  scale?: number;
  /** 'rock' = 떠 있는 바위(기본), 'pedestal' = 금 띠 북 받침, 'none' */
  base?: 'rock' | 'pedestal' | 'none';
  /** 좌우 거울(든 손을 바꾼다. O4-14: 일라오이 신상을 트로피 쪽 손에) */
  mirror?: boolean;
}

/** 기본 배치(r2): 높이·깊이를 엇갈린 두 겹. 앞 둘(일라오이·해병)은 크고 가깝게, 뒤 넷은 서로 다른 높이의 바위 위에 떠 있다.
 *  같은 받침 일렬(r1 STATUE_ARC)은 '박물관 진열'로 읽혔다(r1 심사 5) */
export const STATUE_STAGGER: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-9.6, -0.6, 3.6], scale: 1.75, plinth: 2.0 },
  marine: { pos: [10.2, -0.4, 3.0], scale: 1.75, plinth: 2.2 },
  steve: { pos: [-16.5, 3.4, -7.5], scale: 1.6, plinth: 2.4 },
  magnus: { pos: [-8.2, 6.4, -17.5], scale: 1.75, plinth: 2.6 },
  eve: { pos: [7.4, 7.6, -18.5], scale: 1.8, plinth: 2.4 },
  spelunky: { pos: [16.8, 2.4, -8.5], scale: 1.75, plinth: 2.2 },
};

/** 기본 배치(r3): 트로피를 둘러싼 반원. 왼쪽 앞 일라오이를 크게(전경, 화면 가장자리), 뒤로 갈수록 높이 떠서
 *  와이드 한 화면에 여섯이 겹쳐 깊이를 만든다. r2 STATUE_STAGGER는 흩어져 어둠에 묻혔다(r2 심사 8) */
export const STATUE_RING: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-8.6, -0.4, 6.6], scale: 2.0, plinth: 1.6 },
  marine: { pos: [9.6, 0.4, 4.4], scale: 1.95, plinth: 1.9 },
  steve: { pos: [-12.6, 1.4, -2.6], scale: 1.75, plinth: 2.3 },
  spelunky: { pos: [12.9, 2.0, -3.8], scale: 1.85, plinth: 2.2 },
  magnus: { pos: [-7.4, 4.2, -10.2], scale: 1.9, plinth: 2.4 },
  eve: { pos: [6.9, 5.0, -10.8], scale: 2.05, plinth: 2.4 },
};

/** 세로 화면 기본 배치(r3): 좁은 기둥처럼 위로 쌓는다. 앞 둘은 화면 아래 양옆(전경), 뒤로 갈수록 높이 떠서
 *  세로 화면 한 장에 여섯이 다 든다. r2는 가로 배치를 그대로 써서 세로 와이드에서 석상이 잘려 나갔다(r2 심사 10) */
export const STATUE_TOWER: Record<StatueId, StatuePlacement> = {
  illaoi: { pos: [-3.9, -0.6, 8.6], scale: 1.55, plinth: 1.4 },
  marine: { pos: [4.1, 0.2, 6.8], scale: 1.5, plinth: 1.6 },
  steve: { pos: [-4.4, 5.6, -3.6], scale: 1.4, plinth: 2.0 },
  spelunky: { pos: [4.6, 6.4, -4.6], scale: 1.45, plinth: 2.0 },
  magnus: { pos: [-3.4, 11.8, -9.8], scale: 1.45, plinth: 2.2 },
  eve: { pos: [3.6, 12.8, -10.6], scale: 1.6, plinth: 2.2 },
};

/** r1 배치(같은 받침 위 호). 후보가 원하면 placement로 넘긴다 */
export const STATUE_ARC: Record<StatueId, StatuePlacement> = {
  steve: { pos: [-13.6, 0, 0.2], base: 'pedestal', plinth: 1.25, scale: 1.9 },
  magnus: { pos: [-11.4, 0, -8.6], base: 'pedestal', plinth: 1.25, scale: 1.9 },
  illaoi: { pos: [-6.4, 0, -13.2], base: 'pedestal', plinth: 1.25, scale: 1.9 },
  eve: { pos: [6.4, 0, -13.2], base: 'pedestal', plinth: 1.25, scale: 1.9 },
  marine: { pos: [11.4, 0, -8.6], base: 'pedestal', plinth: 1.25, scale: 1.9 },
  spelunky: { pos: [13.6, 0, 0.2], base: 'pedestal', plinth: 1.25, scale: 1.9 },
};

const PEDESTAL_R: Record<StatueId, number> = { illaoi: 1.25, spelunky: 1.1, magnus: 2.15, steve: 1.05, eve: 0.95, marine: 1.35 };
/** 받침 위 석상 방향 보정(rad): 매그너스는 오토바이 옆모습이 3/4로 보이게 */
const YAW: Partial<Record<StatueId, number>> = { magnus: 0.55, eve: -0.35, illaoi: 0.15, marine: -0.2 };

export interface StatueInstance {
  def: StatueDef;
  /** 받침 + 석상(배치·회전은 이 그룹에) */
  group: THREE.Group;
  /** 석상 메시(받침 위). 교체 뒤에도 이 자리에 */
  mesh: THREE.Mesh | null;
  /** 석상마다 다른 색 림 라이트(실제 광원, 등 뒤 좁은 원뿔. 윤곽만 색이 묻는다) */
  rim: THREE.SpotLight;
  /** 둘째 림(반대쪽 뒤 아래, def.rim2 색). rimLevel을 같이 따른다 */
  rim2: THREE.SpotLight;
  /** 림 기본 세기(rimLevel 1일 때) */
  rimBase: number;
  /** 0~1(이상 가능) 림 세기 배율 */
  rimLevel: number;
  /** 석상 정면 중성 키(좁은 원뿔, 옆 위에서). 돌 색을 읽히게 한다. keyLevel로 세기 */
  key: THREE.SpotLight;
  keyLevel: number;
  plinthTop: number;
  /** 석상 뒤 색 안개(림 색, 잡음 섞인 낮은 밀도). glowLevel로 세기 */
  glow: THREE.Mesh;
  glowLevel: number;
  /** 근접 구도(월드): 'part'(부분) / 'face'(얼굴·정체) */
  shot(kind: 'part' | 'face'): { pos: THREE.Vector3; look: THREE.Vector3 };
  /** 석상 로컬 초점 → 월드 */
  focus(name: keyof StatueDef['focus'] | V, out?: THREE.Vector3): THREE.Vector3;
}

export interface OpeningKitOptions {
  /** 올해 작품 전부(포스터 판) */
  posters: readonly PosterItem[];
  statues?: readonly StatueId[];
  placement?: Partial<Record<StatueId, StatuePlacement>>;
  /** 떠 있는 파편 수(모바일은 절반 이하로) */
  debris?: number;
}

export interface OpeningKit extends StageExtension {
  ready: Promise<void>;
  statues: Partial<Record<StatueId, StatueInstance>>;
  /** ready 뒤에 생긴다 */
  posters: PosterField | null;
  /** 이 포스터 수에 맞춘 배치들(ready 뒤). reveal = 92편 공개용 오목 원통(가로 화면), revealTall = 세로 화면용 높은 띠 */
  layouts: { amphitheater: Slot[]; arcWall: Slot[]; floating: Slot[]; ring: Slot[]; helix: Slot[]; reveal: Slot[]; revealTall: Slot[] };
  debris: Debris | null;
  /** 화면 앞 큰 파편(초점 밖으로 흐려지는 전경, 와이드용). mesh.visible로 켜고 끈다 */
  debrisNear: Debris | null;
  /** 석상 공용 보조광(위 왼쪽에서 아주 약하게) */
  fill: THREE.DirectionalLight;
  /** 역광 한 방(WCS 드래펄트 역광): 대상 뒤에 두고 세기를 올린다 */
  burst: THREE.SpotLight;
  /** 트로피 매크로용 좁은 키(옆 뒤 위). macro가 세기를 정한다 */
  macroKey: THREE.SpotLight;
  /** 매크로 정도(0~1): 금 거칠기를 낮추고 어두운 방 + 작은 창 반사로 바꾸고 옆 뒤 키를 켠다. 무대 조명은 choreograph가 gains.lights로 낮춘다 */
  macro: number;
  /** 어두운 반사 환경(작은 창 넷). 석상 재질이 쓴다 */
  env: THREE.Texture;
  /** 매크로용 반사 환경(긴 라이트 카드 띠). 비틀린 기둥·각인 띠에 긴 반사띠가 흐른다(r2 심사 6: 점 반사가 하얗게 날아감) */
  macroEnv: THREE.Texture;
  /** 받침 둘레 '2026 · YASIRO GAME AWARDS' 돋을새김 금 띠(트로피 그룹 안). 매크로 1의 디테일 부위. visible로 켜고 끈다 */
  engraving: THREE.Mesh | null;
  /** 뒤 하늘 안개(큰 구 안쪽, 위아래 그라데이션 + 옅은 색 구름). level 0~1(기본 0), 색 두 개 */
  /** sharp = 수평선 띠 좁기(기본 4, 클수록 좁다. O4-04: 화면 위 절반이 평평한 보라로 덮였다) */
  backdrop: { mesh: THREE.Mesh; level: number; low: THREE.Color; high: THREE.Color; sharp: number };
  /** 바닥 반사 정도(0 = 거의 검은 막, 1 = 무대 그대로). 오프닝 기본 0.35(와이드에서 바닥 빛줄기가 시선을 뺏었다) */
  floorReflect: number;
  /** 단 계단 금선 밝기 배율(0~1, 기본 1). 매크로에서는 0 */
  stairEdge: number;
  /** 지금 화면이 세로(가로/세로 < 1.1)인가 */
  readonly portrait: boolean;
  camera: {
    path: CameraPath | null;
    /** 세로 화면에서 화각 배율 */
    portraitFov: number;
    last: CamSample | null;
  };
  dof: ReturnType<typeof createDof>;
  /** 심도 최대 흐림(BokehPass maxblur, 기본 0.012). 매크로 뒤 배경을 더 흐리게 */
  maxBlur: number;
  /** 오프닝 시계(초). start() 뒤 자동, manual이면 직접 넣는다 */
  time: number;
  manual: boolean;
  start(stageT: number): void;
  /** 다음 프레임에 오프닝 시계를 0에서 출발시킨다(무대 시각을 몰라도 된다). 이 방식은 시계를 dt × rate(t)로 쌓는다 */
  begin(): void;
  /** begin()으로 출발한 시계의 빠르기(기본 1). 대진 응답을 기다리며 느리게 흐를 때 쓴다 */
  rate: ((t: number) => number) | null;
  /** 오프닝을 멈추고 무대(환경·노출·bloom·바닥·트로피 금·gains)를 입장 상태로 되돌린다. 키트 화면 요소는 숨긴다 */
  stop(): void;
  /** 오프닝이 돌고 있는가(start·begin 뒤, stop 전) */
  readonly running: boolean;
  /** 노출 배율(1 = 무대 값). 석상 비트는 0.72(−0.5EV) 권장. 매크로 −30%와 곱해진다 */
  exposure: number;
  /** 무대 반사 환경 세기 배율(1 = 무대 값). 실루엣 비트에서 트로피 기둥이 환경을 비춰 하얀 줄이 됐다 */
  envLevel: number;
  /** 단상 검은 대리석(클리어코트)의 반사 배율. 매크로에서 띠 아래 대리석이 라이트 카드를 비춰 초점 밖 흰 덩어리가 됐다 */
  marbleEnv: number;
  /** 매크로 키 세기 배율(기본 1) */
  macroKeyGain: number;
  /** 매크로 때 트로피 금 주조 결 세기 배율(기본 1). 아주 가까운 컷에서는 얼룩으로 보여 낮춘다 */
  castLevel: number;
  /** 석상 보이기(받침·메시·색 안개). 림·키 광원은 장면에 남겨 광원 수가 바뀌지 않게 한다(바뀌면 모든 재질이 다시 컴파일돼 끊긴다) */
  showStatue(id: StatueId, on: boolean): void;
  /** 매 프레임(오프닝 시계 t). 석상 림·포스터·카메라 경로를 여기서 정한다 */
  choreograph: ((t: number, kit: OpeningKit, dt: number) => void) | null;
  /** bloom 임계값(데스크톱). 오프닝 동안 올려 금 하이라이트만 번지게(기본 0.94). null이면 무대 값 */
  bloomThreshold: number | null;
  ctx: StageContext;
  /** 준비 시간(ms): 석상별 생성, 포스터 아틀라스 */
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
  // 둥근 주조 알갱이(네모 점은 매크로에서 픽셀 모자이크로 보였다, O4-04 1차 손질) + 살짝 흐려 경사를 만든다
  for (let i = 0; i < 30000; i++) {
    const v = 30 + Math.floor(rnd() * 46);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath();
    g.arc(rnd() * W, rnd() * H, 0.9 + rnd() * 1.8, 0, Math.PI * 2);
    g.fill();
  }
  {
    const tmp = document.createElement('canvas');
    tmp.width = W;
    tmp.height = H;
    const tg = tmp.getContext('2d')!;
    tg.filter = 'blur(1.4px)';
    tg.drawImage(c, 0, 0);
    g.drawImage(tmp, 0, 0);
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
uniform float sharp;
varying vec3 vDir;
float h(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  vec3 d = normalize(vDir);
  // 수평선 근처가 가장 짙고 위로 갈수록 검다. 뒤(-z) 쪽이 앞보다 밝다
  float hz = exp(-abs(d.y - 0.12) * sharp) * (0.55 + 0.45 * smoothstep(0.4, -0.8, d.z));
  float cl = 0.5 * n(d * 3.0) + 0.3 * n(d * 6.3 + 2.0) + 0.2 * n(d * 13.0 + 5.0);
  float cloud = smoothstep(0.35, 0.8, cl);
  vec3 col = mix(low, high, smoothstep(-0.1, 0.5, d.y + 0.2 * (cl - 0.5)));
  float a = hz * (0.35 + 0.65 * cloud);
  // 짙은 띠가 계단처럼 보이지 않게 아주 약한 디더
  a += (h(gl_FragCoord.xyy) - 0.5) / 255.0;
  gl_FragColor = vec4(col * a * level, 1.0);
}`;

const GLOW_FRAG = /* glsl */ `
uniform vec3 color;
uniform float level;
uniform float seed;
varying vec2 vUv;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
void main() {
  vec2 p = (vUv - vec2(0.5, 0.45)) * vec2(1.0, 1.25);
  float r = length(p) * 2.0;
  // 둥근 원판이 아니라 흐르는 안개(잡음으로 밀도가 끊긴다)
  vec2 q = vUv * 3.0 + seed;
  float f = 0.55 * n(q) + 0.3 * n(q * 2.1 + 3.7) + 0.15 * n(q * 4.3 + 1.3);
  float a = pow(max(0.0, 1.0 - r), 1.6) * smoothstep(0.25, 0.85, f);
  gl_FragColor = vec4(color * a * level, 1.0);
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
    uniforms: { low: { value: new THREE.Color(0x2a1d3d) }, high: { value: new THREE.Color(0x0d1a24) }, level: { value: 0 }, sharp: { value: 4 } },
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
  const tintMat = floorTint?.material as THREE.MeshStandardMaterial | undefined;
  const tint0 = tintMat ? { opacity: tintMat.opacity, transparent: tintMat.transparent } : null;

  // 석상 공용 보조광: 위 왼쪽에서 약하게(형태만). 정면 돌 색은 석상마다 좁은 키가 맡는다
  const fill = new THREE.DirectionalLight(0xe6e8f2, 1.4);
  fill.position.set(-5, 24, 10);
  fill.target.position.set(0, 2, -6);
  root.add(fill, fill.target);
  const burst = new THREE.SpotLight(0xffd9a8, 0, 40, 0.5, 0.8, 1.4);
  burst.position.set(0, 9, -12);
  root.add(burst, burst.target);
  // 매크로 키: 트로피 옆 뒤 위에서 좁게(정면 위 pool spot이 기둥을 하얗게 날렸다, r1 심사 3)
  const macroKey = new THREE.SpotLight(0xfff2dc, 0, 30, 0.2, 0.85, 1.4);
  macroKey.position.set(-6.5, 12.5, -5.5);
  macroKey.target.position.set(0, 6.8, 0);
  root.add(macroKey, macroKey.target);

  const statueIds = opts.statues ?? STATUE_ORDER;
  const statues: Partial<Record<StatueId, StatueInstance>> = {};
  const loads: Promise<unknown>[] = [];
  // 만드는 시점의 화면비(무대는 확장을 만든 뒤에 resize하므로 camera.aspect가 아직 1일 수 있다 → 캔버스 크기로)
  const el = ctx.renderer.domElement;
  const portraitAtCreate = (el.clientWidth || innerWidth) / (el.clientHeight || innerHeight) < 1.1;
  statueIds.forEach((id, si) => {
    const def = STATUES[id];
    const place: StatuePlacement = { ...(portraitAtCreate ? STATUE_TOWER : STATUE_RING)[id], ...opts.placement?.[id] };
    const group = new THREE.Group();
    group.name = `statue-${id}`;
    group.position.set(...place.pos);
    const face = place.face ?? [0, 0, 14];
    group.rotation.y = Math.atan2(face[0] - place.pos[0], face[2] - place.pos[2]) + (YAW[id] ?? 0);
    if (place.mirror) group.scale.x = -1;
    const scale = place.scale ?? 1.8;
    const baseKind = place.base ?? 'rock';
    const plinthH = baseKind === 'none' ? 0 : (place.plinth ?? 2.2);
    if (baseKind !== 'none') {
      const geo = baseKind === 'rock' ? rockBase(PEDESTAL_R[id] * scale * 1.05, plinthH, si + 3) : pedestal(PEDESTAL_R[id] * scale * 0.9, plinthH);
      const mat = stoneGoldMaterial({ grain: 1.1, cracks: 0.8, stone: 0x4e463e, envMap: env, envMapIntensity: 0.8 });
      const ped = new THREE.Mesh(geo, mat);
      disposables.push(geo, mat);
      group.add(ped);
    }
    // 림: 등 뒤 위에서 좁은 원뿔. 앞을 향한 면은 비추지 않고 윤곽만(r1: 넓은 림이 돌 색을 덮어 네온판이 됐다)
    const rim = new THREE.SpotLight(new THREE.Color(def.rim).lerp(new THREE.Color(0xffffff), 0.18), 0, 22, 0.3, 0.95, 1.3);
    rim.position.set(def.rimSide * 2.6 * scale, plinthH + def.height * 0.95 * scale, -4.2 * scale);
    rim.target.position.set(-def.rimSide * 0.4 * scale, plinthH + def.height * 0.55 * scale, 0.4 * scale);
    group.add(rim, rim.target);
    // 둘째 림: 반대쪽 뒤 조금 낮게, 색을 비튼다(r2: 림이 한 색·한쪽이라 조명이 균일해 보였다, 심사 7)
    const rim2 = new THREE.SpotLight(new THREE.Color(def.rim2).lerp(new THREE.Color(0xffffff), 0.25), 0, 22, 0.32, 0.95, 1.3);
    rim2.position.set(-def.rimSide * 3.0 * scale, plinthH + def.height * 0.55 * scale, -3.8 * scale);
    rim2.target.position.set(def.rimSide * 0.3 * scale, plinthH + def.height * 0.5 * scale, 0.3 * scale);
    group.add(rim2, rim2.target);
    // 정면 키: 반대쪽 앞 위에서 중성 흰빛, 좁고 옆으로 비껴(돌 결이 그레이징으로 서게)
    const key = new THREE.SpotLight(0xfff4e6, 0, 30, 0.34, 0.9, 1.3);
    const kp = def.keyAt ?? [-def.rimSide * 4.4, def.height * 1.15, 3.2];
    key.position.set(kp[0] * scale, plinthH + kp[1] * scale, kp[2] * scale);
    key.target.position.set(0, plinthH + def.height * 0.6 * scale, 0);
    group.add(key, key.target);
    // 뒤 색 안개: 림 색, 잡음 섞인 낮은 밀도(r1의 둥근 빛 판은 빛 원반으로 읽혔다)
    const glowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(def.rim) }, level: { value: 0 }, seed: { value: si * 3.7 } },
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: GLOW_FRAG,
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
    glow.scale.set(def.height * scale * 3.2, def.height * scale * 2.6, 1);
    glow.position.set(0, plinthH + def.height * scale * 0.5, -3.5 * scale);
    glow.renderOrder = -1;
    group.add(glow);
    disposables.push(glow.geometry, glowMat);
    const inst: StatueInstance = {
      def,
      group,
      mesh: null,
      rim,
      rim2,
      rimBase: 230 * (def.rimGain ?? 1),
      rimLevel: 1,
      key,
      keyLevel: 1,
      glow,
      glowLevel: 0.07 * (def.glowGain ?? 1),
      plinthTop: plinthH,
      shot(kind) {
        const sh = def.shots[kind];
        group.updateMatrixWorld();
        const toWorld = (v: V) => new THREE.Vector3(v[0] * scale, v[1] * scale + plinthH, v[2] * scale).applyMatrix4(group.matrixWorld);
        return { pos: toWorld(sh.cam), look: toWorld(sh.look) };
      },
      focus(name, out = new THREE.Vector3()) {
        const v = Array.isArray(name) ? name : def.focus[name as keyof StatueDef['focus']];
        out.set(v[0] * scale, v[1] * scale + plinthH, v[2] * scale);
        group.updateMatrixWorld();
        return out.applyMatrix4(group.matrixWorld);
      },
    };
    statues[id] = inst;
    root.add(group);
    const tl = performance.now();
    loads.push(
      def.load(compact).then((geo) => {
        kit.timings[id] = Math.round(performance.now() - tl);
        geo.computeBoundingSphere();
        const mat = stoneGoldMaterial({ ...def.material, ao: geo.attributes.ao !== undefined, envMap: env, envMapIntensity: 0.9 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = plinthH;
        mesh.scale.setScalar(scale);
        mesh.name = `statue-mesh-${id}`;
        group.add(mesh);
        inst.mesh = mesh;
        disposables.push(geo, mat);
      }),
    );
  });

  // 트로피 금: 매크로 때 거칠기·반사를 바꾸려고 원래 값을 적어 둔다(트로피는 무대가 늦게 읽으므로 처음 쓸 때 찾는다)
  type GoldRec = { m: THREE.MeshStandardMaterial; rough: number; envI: number; obc: THREE.Material['onBeforeCompile']; key: THREE.Material['customProgramCacheKey'] };
  let trophyGold: GoldRec[] | null = null;
  // 매크로 때 트로피 금 표면에 주조 결(거칠기 잡음 + 아주 약한 노멀): 매끈한 노란 플라스틱으로 보였다(r2 심사 6)
  const castGrain = { value: 0 };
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
          sh.vertexShader = 'varying vec3 vCastPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCastPos = position;');
          sh.fragmentShader =
            /* glsl */ `uniform float uCast;
varying vec3 vCastPos;
float cH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cN(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cH(i), cH(i + vec3(1,0,0)), f.x), mix(cH(i + vec3(0,1,0)), cH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(cH(i + vec3(0,0,1)), cH(i + vec3(1,0,1)), f.x), mix(cH(i + vec3(0,1,1)), cH(i + vec3(1,1,1)), f.x), f.y), f.z); }
` +
            sh.fragmentShader
              .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
  // 주조 결: 부드러운 잡음 두 겹(먼 곳은 평균)
  vec3 cp = vCastPos * 22.0;
  float cw = clamp(1.6 - length(fwidth(cp)) * 0.9, 0.0, 1.0);
  float cn = 0.6 * cN(cp) + 0.4 * cN(cp * 2.7 + 3.1);
  float cBig = cN(vCastPos * 3.0 + 7.0);
  roughnessFactor = clamp(roughnessFactor + uCast * (cw * (cn - 0.5) * 0.16 + (cBig - 0.5) * 0.12), 0.08, 1.0);`,
              );
        };
        s.customProgramCacheKey = () => `kit-cast-${s.name}`;
        s.needsUpdate = true;
      }
    });
    return out.length ? out : null;
  };
  const stageEnv = scene.environment;
  // 단상 대리석(클리어코트 물리 재질)
  const marbles: { mat: THREE.MeshPhysicalMaterial; env: number; cc: number; rough: number; ccr: number; metal: number }[] = [];
  {
    const seen = new Set<THREE.Material>();
    for (const o of scene.children) {
      const mm = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
      if (mm && !seen.has(mm) && mm.isMeshPhysicalMaterial && mm.clearcoat >= 1) {
        seen.add(mm);
        marbles.push({ mat: mm, env: mm.envMapIntensity, cc: mm.clearcoat, rough: mm.roughness, ccr: mm.clearcoatRoughness, metal: mm.metalness });
      }
    }
  }
  const stageExposure = ctx.renderer.toneMappingExposure;
  const bloom = ctx.bloom;
  const bloom0 = bloom ? { threshold: bloom.threshold, strength: bloom.strength } : null;

  const kit: OpeningKit = {
    ready: Promise.resolve(),
    statues,
    posters: null,
    layouts: { amphitheater: [], arcWall: [], floating: [], ring: [], helix: [], reveal: [], revealTall: [] },
    debris: null,
    debrisNear: null,
    fill,
    burst,
    macroKey,
    macro: 0,
    env,
    macroEnv,
    engraving,
    backdrop: { mesh: backdropMesh, level: 0, low: new THREE.Color(0x2a1d3d), high: new THREE.Color(0x0d1a24), sharp: 4 },
    floorReflect: 0.35,
    stairEdge: 1,
    get portrait() {
      return ctx.camera.aspect < 1.1;
    },
    camera: { path: null, portraitFov: 1.6, last: null },
    dof: createDof(scene, ctx.camera),
    maxBlur: 0.012,
    time: 0,
    manual: false,
    choreograph: null,
    bloomThreshold: 0.94,
    ctx,
    timings: {},
    start(stageT) {
      startAt = stageT;
      mode = 'abs';
    },
    begin() {
      mode = 'acc';
      pendingBegin = true;
    },
    rate: null,
    get running() {
      return mode !== 'off' || kit.manual;
    },
    stop() {
      mode = 'off';
      pendingBegin = false;
      restoreStage();
      hideKit();
    },
    exposure: 1,
    envLevel: 1,
    marbleEnv: 1,
    macroKeyGain: 1,
    castLevel: 1,
    showStatue(id, on) {
      const s = statues[id];
      if (!s) return;
      for (const c of s.group.children) if (!(c as THREE.Light).isLight && c !== s.rim.target && c !== s.rim2.target && c !== s.key.target) c.visible = on;
    },
    update(t, dt) {
      // 입장 연출 동안(출발 전)은 무대를 건드리지 않는다: 키트 요소만 숨기고 광원은 0(광원 수는 그대로)
      if (mode === 'off' && !kit.manual) {
        hideKit();
        return;
      }
      if (mode === 'acc' && !kit.manual) {
        // 벽시계로 쌓는다(무대 dt는 0.05초에서 잘려 프레임이 느린 기기에서 오프닝이 몇 배로 늘어졌다). 탭 복귀 등 긴 공백은 0.2초까지만
        const now = performance.now();
        if (pendingBegin) {
          pendingBegin = false;
          kit.time = 0;
        } else kit.time += Math.min(Math.max((now - wallAt) / 1000, 0), 0.2) * (kit.rate?.(kit.time) ?? 1);
        wallAt = now;
        void dt;
      } else if (!kit.manual) kit.time = startAt < 0 ? 0 : t - startAt;
      const ot = kit.time;
      kit.debris?.update(ot);
      kit.debrisNear?.update(ot);
      kit.choreograph?.(ot, kit, dt);
      for (const s of Object.values(statues)) {
        if (!s) continue;
        s.rim.intensity = s.rimBase * s.rimLevel;
        s.rim2.intensity = s.rimBase * 0.5 * (s.def.rim2Gain ?? 1) * s.rimLevel;
        s.key.intensity = 55 * s.keyLevel * (s.def.keyGain ?? 1);
        (s.glow.material as THREE.ShaderMaterial).uniforms.level.value = s.glowLevel * s.rimLevel;
        s.glow.visible = s.glowLevel * s.rimLevel > 0.001;
        s.glow.quaternion.copy(s.group.quaternion).invert().multiply(ctx.camera.quaternion);
      }
      // 매크로: 트로피 금을 어두운 방 반사로, 노출은 하이라이트 기준(조금 낮게)
      const mk = Math.min(Math.max(kit.macro, 0), 1);
      if (mk > 0 && !trophyGold) trophyGold = findTrophyGold();
      if (trophyGold)
        for (const g of trophyGold) {
          g.m.roughness = g.rough + (0.24 - g.rough) * mk;
          g.m.envMapIntensity = g.envI * (1 + 0.4 * mk);
        }
      castGrain.value = mk * kit.castLevel;
      // 매크로는 긴 라이트 카드 반사(점 반사가 하얗게 날아갔다), 노출 −30%
      scene.environment = mk > 0.01 ? macroEnv : stageEnv;
      if (mk > 0.01) scene.environmentIntensity = 0.7 + 0.5 * mk;
      scene.environmentIntensity *= Math.max(0, kit.envLevel);
      for (const m of marbles) {
        m.mat.envMapIntensity = m.env * Math.max(0, kit.marbleEnv);
        // 반사를 줄일 때는 거친 무광으로(넓은 반사 얼룩이 초점 밖 흰 덩어리로 보였다)
        const mo = 1 - Math.min(1, Math.max(0, kit.marbleEnv));
        m.mat.roughness = m.rough + (1 - m.rough) * mo;
        m.mat.clearcoatRoughness = m.ccr + (1 - m.ccr) * mo;
        m.mat.metalness = m.metal * (1 - mo);
        m.mat.clearcoat = m.cc * Math.min(1, Math.max(0.02, kit.marbleEnv)); // 0이면 셰이더가 바뀐다(다시 컴파일)
      }
      macroKey.intensity = 150 * mk * kit.macroKeyGain;
      ctx.renderer.toneMappingExposure = stageExposure * kit.exposure * (1 - 0.3 * mk);
      // 하늘 안개·바닥 반사
      const bd = Math.max(0, kit.backdrop.level);
      backdropMat.uniforms.level.value = bd;
      backdropMat.uniforms.low.value.copy(kit.backdrop.low);
      backdropMat.uniforms.high.value.copy(kit.backdrop.high);
      backdropMat.uniforms.sharp.value = kit.backdrop.sharp;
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
        kit.dof.set(smp.focus, compact ? 0 : smp.aperture, kit.maxBlur);
      } else kit.dof.set(10, 0);
    },
    dispose() {
      scene.remove(root);
      restoreStage();
      if (trophyGold)
        for (const g of trophyGold) {
          g.m.onBeforeCompile = g.obc;
          g.m.customProgramCacheKey = g.key;
          g.m.needsUpdate = true;
        }
      kit.posters?.dispose();
      kit.debris?.dispose();
      kit.debrisNear?.dispose();
      kit.dof.pass.dispose();
      disposeStatueWorkers();
      for (const d of disposables) d.dispose();
    },
  };
  let startAt = -1;
  let mode: 'off' | 'abs' | 'acc' = 'off';
  let pendingBegin = false;
  let wallAt = 0;
  /** 키트가 바꾼 무대 값을 입장 상태로(오프닝 전·stop·dispose) */
  function restoreStage() {
    scene.environment = stageEnv;
    ctx.renderer.toneMappingExposure = stageExposure;
    if (bloom && bloom0) Object.assign(bloom, bloom0);
    if (trophyGold)
      for (const g of trophyGold) {
        g.m.roughness = g.rough;
        g.m.envMapIntensity = g.envI;
      }
    castGrain.value = 0;
    for (const m of marbles) {
      m.mat.envMapIntensity = m.env;
      m.mat.clearcoat = m.cc;
      m.mat.roughness = m.rough;
      m.mat.clearcoatRoughness = m.ccr;
      m.mat.metalness = m.metal;
    }
    if (floorMirror) floorMirror.visible = true;
    if (tintMat && tint0) Object.assign(tintMat, tint0);
    const g = ctx.gains;
    g.wall = g.beams = g.halo = g.dust = g.haze = g.lights = 1;
    kit.camera.path = null;
    kit.camera.last = null;
    ctx.halo.visible = true;
  }
  /** 키트 화면 요소 숨김(광원은 장면에 두고 세기 0) */
  function hideKit() {
    for (const id of statueIds) {
      const s = statues[id];
      if (!s) continue;
      kit.showStatue(id, false);
      s.rim.intensity = s.rim2.intensity = s.key.intensity = 0;
    }
    burst.intensity = 0;
    macroKey.intensity = 0;
    fill.intensity = 0;
    backdropMesh.visible = false;
    if (kit.posters) kit.posters.group.visible = false;
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    if (engraving) engraving.visible = false;
    kit.dof.set(10, 0);
  }
  ctx.insertPass(kit.dof.pass);

  const tp = performance.now();
  const posterReady = createPosterField(opts.posters, ctx.loadTexture, compact).then((field) => {
    kit.timings.posters = Math.round(performance.now() - tp);
    kit.posters = field;
    root.add(field.group);
    const n = field.count;
    kit.layouts = {
      amphitheater: layoutAmphitheater(n),
      arcWall: layoutArcWall(n),
      floating: layoutFloating(n),
      ring: layoutRing(n),
      helix: layoutHelix(n),
      reveal: layoutCylinder(n, { depth: 0.45, tilt: 0.05 }),
      revealTall: layoutCylinder(n, { rows: 12, radius: 6.2, size: 0.92, y0: 0.5, eye: 8, depth: 0.35, tilt: 0.05 }),
    };
    field.blend(kit.layouts.reveal, kit.layouts.reveal, 1);
    field.commit();
  });

  const nDebris = opts.debris ?? (compact ? 24 : 60);
  if (nDebris > 0) {
    const d = createDebris(nDebris, { min: new THREE.Vector3(-20, 1.0, -20), max: new THREE.Vector3(20, 15, 4) }, { envMap: env });
    kit.debris = d;
    root.add(d.mesh);
    // 전경 큰 파편: 카메라 가까이(와이드 객석 쪽), 초점 밖으로 흐려진다
    const near = createDebris(compact ? 3 : 5, { min: new THREE.Vector3(-8, 2.5, 9), max: new THREE.Vector3(8, 9, 14) }, { size: 0.75, seed: 21, envMap: env, sizeSpread: 0.6 });
    kit.debrisNear = near;
    root.add(near.mesh);
  }

  /** 예열: 숨겨 둔 요소까지 모두 보이게 한 채 컴파일(compile은 보이는 것만 돈다), 매크로 반사 환경으로 한 번 더,
   *  심도 패스는 화면 밖 버퍼에 한 번 그려 재질을 만든다. 끝나면 출발 전 상태로 되돌린다(시작하기 뒤 첫 프레임 끊김·검은 지연 방지) */
  async function warmUp() {
    const r = ctx.renderer;
    /** 숨겨 둔 키트 요소를 잠시 모두 보이게 하고 fn을 동기로 돌린 뒤 되돌린다(compile·render는 보이는 것만 돈다).
     *  await 사이에는 무대 루프가 입장 장면을 그리므로 보이게 한 상태를 넘기지 않는다 */
    const withAllShown = <T,>(fn: () => T): T => {
      const shown: THREE.Object3D[] = [];
      root.traverse((o) => {
        if (!o.visible) {
          o.visible = true;
          shown.push(o);
        }
      });
      const eg = engraving;
      const egWas = eg?.visible ?? false;
      if (eg) eg.visible = true;
      try {
        return fn();
      } finally {
        for (const o of shown) o.visible = false;
        if (eg) eg.visible = egWas;
        scene.environment = stageEnv;
      }
    };
    // 무대는 장면을 후처리용 버퍼(HalfFloat, 톤매핑 없음)에 그리므로 그 변형으로 컴파일한다(compile은 지금 렌더 타깃 기준).
    // 비동기 컴파일이라 입장 대기 장면이 멈추지 않는다. 렌더 타깃은 동기 부분 직후 되돌린다
    const compileFor = (env: THREE.Texture | null, toTarget: boolean) =>
      withAllShown(() => {
        const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
        const before = r.getRenderTarget();
        scene.environment = env;
        if (toTarget) r.setRenderTarget(rt);
        const p = r.compileAsync(scene, ctx.camera);
        r.setRenderTarget(before);
        return p.finally(() => rt.dispose());
      });
    await compileFor(stageEnv, true);
    await compileFor(macroEnv, true);
    await compileFor(stageEnv, false);
    // 텍스처(92편 아틀라스)·형상 올리기와 남은 변형: 시야 밖도 그리게 잘라내기를 잠시 끄고 작은 버퍼에 한 번씩 그린다.
    // 이게 없으면 시작하기 뒤 첫 프레임에 수 초 멈췄다(녹화 d1: 약 5초)
    withAllShown(() => {
      const warm = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType });
      const culled: THREE.Object3D[] = [];
      scene.traverse((o) => {
        if (o.frustumCulled) {
          o.frustumCulled = false;
          culled.push(o);
        }
      });
      const prev = r.getRenderTarget();
      try {
        r.setRenderTarget(warm);
        r.render(scene, ctx.camera);
        scene.environment = macroEnv;
        r.render(scene, ctx.camera);
        // 심도 패스 재질
        const rt2 = warm.clone();
        kit.dof.set(5, 0.001);
        kit.dof.pass.render(r, rt2, warm, 0, false);
        rt2.dispose();
      } finally {
        r.setRenderTarget(prev);
        for (const o of culled) o.frustumCulled = true;
        warm.dispose();
        kit.dof.set(10, 0);
      }
    });
    if (mode === 'off' && !kit.manual) hideKit();
  }

  // 먼저 만든 셰이더 예열이 석상·포스터 전에 끝났을 수 있어 준비가 끝나면 한 번 더(첫 등장 끊김 방지)
  kit.ready = Promise.all([...loads, posterReady])
    .then(() => {
      // 트로피 금 주조 결 셰이더를 미리 끼워 예열에 넣는다(매크로 첫 프레임 끊김 방지)
      if (!trophyGold) trophyGold = findTrophyGold();
      return warmUp();
    })
    .then(() => undefined, () => undefined);
  return kit;
}
