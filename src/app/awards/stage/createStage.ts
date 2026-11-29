// /awards 시상식장(Three.js). React와 떨어진 명령형 모듈이라 AwardsStage가 동적 import로만 불러온다(다른 페이지 번들에 안 들어간다).
// 연출 근거는 work/research/awards-grandeur-report.md(2026-11-26 조사), 오프닝 설계는 work/trophy/lang/opening-decisions.json(11-27).
//
// 장면: 계단식 검은 대리석 단상(단마다 금선) 위 트로피(trophy.glb: 비틀린 육각 기둥 위 꿀붕이, 검정 받침),
// 트로피 뒤 붓끝 아치(헤일로), 뒤쪽 후보 포스터 스크린 벽(낮은 밝기로 숨 쉼),
// 천장 서치라이트(가는 빔 · 넓은 빛 2 · 역광 2 · 위 빔 1), 트로피 앞뒤 안개 막, 금가루, 금 꽃가루.
//
// 큐(full, 약 8초. 오프닝 '링이 무대를 연다', 11-27 결정): 어둠 → 붓끝 아치가 왼쪽부터 그려지며 붓끝 빛이 지나가는 쪽부터 트로피를 비춤
// (왼쪽 림 → 꼭대기 역광·핀 → 오른쪽 림, 0.9~3.5) → 위 조명·키·보조·단 금선 → 빔(4.6, 가운데부터) → 벽(5.0) → 꽃가루·제목(6.2) → 버튼(8.2) → 대기.
// 카메라는 아치가 그려지는 동안 정면에서 한 번 짧게 다가가 3.9초에 멈추고 글자는 그 뒤. 포스터 올리기(호버)는 버튼이 나온 뒤에만.
// 'short'는 재방문용 약 3초, 'none'은 완성 장면(동작 줄이기). skipIntro()는 완성 장면으로, setPaused()는 대기 움직임을 멈춘다.
// 시계는 포스터·트로피를 다 읽고(실패 포함, 최대 PRELOAD_MAX_MS) 셰이더를 미리 컴파일·예열한 뒤 출발한다(첫 프레임 끊김 방지).
// 밝기는 BRIGHTNESS 한곳에서 정한다(사용자가 눈부심을 지적했다). 섬광은 피한다(점화 후 유지, 왕복 없음).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  avoidItems,
  cardPlacement,
  knotProgress,
  LAUNCH_TIMELINES,
  launchClock,
  CAGE,
  cageSpinTime,
  cageTumble,
  launchPhase,
  macroLevels,
  MACRO_LIGHT,
  pairColumn,
  pairLayout,
  poolFalloff,
  smootherstep as smoother,
  travelKnots,
  span,
  type LaunchKind,
  type LaunchPhase,
  type LaunchTimeline,
  type Rect,
} from '@/lib/awards/launch';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { coverCrop, PHOTO_ASPECT, photoWindow } from '@/lib/awards/orbit';
import { artBrightness, CARD_TARGETS, COMPACT_HERO_TARGETS, lumaStats, type BrightnessTargets } from '@/lib/awards/brightness';
import { RESULT_ARC_SPAN, resultFrame, TROPHY_SINK, type ResultFrame } from '@/lib/awards/result';

export interface StageItem {
  id: string;
  /** 텍스처 주소(stageTextureUrl을 거친 값) */
  url: string;
  /** 현장 사진(유튜브 썸네일). 결과 장면은 3:4 칸을 채우지 않고 가운데 16:9 액자로 둔다(대결 카드와 같은 규칙) */
  photo?: boolean;
}

export type StageIntro = 'full' | 'short' | 'none';

export interface StageOptions {
  items: readonly StageItem[];
  reducedMotion: boolean;
  intro: StageIntro;
  /** 폭 640px 이하: 개수·해상도·반사·bloom·AA를 줄인다 */
  compact: boolean;
  /** 연출 시계가 출발했을 때(그림을 다 읽고 셰이더 예열까지 끝남). 자막 타이밍의 기준 */
  onReady?: () => void;
  /** 결과 화면: 내가 고른 우승작. 주면(null이어도) 결과 장면이 된다(3차 시안, 2차 리포트 3-3 C의 c안):
   *  단 가운데 포스터가 주인공, 링이 포스터 위를 감싸 허리에서 끝나고, 링 꼭대기에 작은 트로피가 앉는다.
   *  흑백 ×0.55에서 0.9초에 색·적응형 밝기로 돌아온다. null = 그림 없는 게임(포스터 없이 같은 자리에 빛만, 카메라는 그대로) */
  hero?: StageItem | null;
  /** 결과 화면 배치(ResultScreen이 글자 높이를 재서 정한다). 없으면 기본 글자 높이로 계산 */
  heroFrame?: ResultFrame | null;
  /** 우승작 그림: 못 읽으면 (false), 읽으면 (true, 나타나기 시작한 무대 시각(초). 0 이하 = 연출 시작 전) */
  onHeroImage?: (ok: boolean, at?: number) => void;
}

export interface LaunchHooks {
  /** 대결 화면 두 카드 그림 자리(캔버스 기준 px). 대결 화면이 아직 없으면 null */
  cards: () => { a: Rect; b: Rect } | null;
  onPhase: (phase: LaunchPhase) => void;
}

export interface Stage {
  /** 심사 시작(출발 연출 C안, lib/awards/launch). 대진은 setLaunchPair로 나중에 */
  startLaunch(kind: LaunchKind, hooks: LaunchHooks): void;
  /** 대진 응답의 첫 판 두 게임 */
  setLaunchPair(a: StageItem | null, b: StageItem | null, field?: readonly StageItem[]): void;
  /** 위촉장을 열 때: 출발에만 쓰는 후처리(피사계 심도)를 한 번 그려 셰이더를 미리 굽는다(클릭 뒤 첫 프레임 멈칫 방지) */
  prewarmLaunch(): void;
  /** 실패: 제자리로 */
  stopLaunch(): void;
  skipIntro(): void;
  /** 대기 움직임 멈춤(WCAG 2.2.2). 멈추면 지금 장면 한 장만 남는다 */
  setPaused(on: boolean): void;
  /** 진행 중에 동작 줄이기가 켜지면 완성 장면으로 멈춘다 */
  setReducedMotion(on: boolean): void;
  /** 결과 화면 배치가 바뀌면(창 크기·글자 높이) 카메라·링·트로피를 다시 맞춘다 */
  setHeroFrame(frame: ResultFrame): void;
  dispose(): void;
}

/** 연출 시간표(초, 시계 출발 기준). SetupScreen CUES(제목·자막·버튼)와 맞물린다 */
export interface StageTimeline {
  /** 위 조명·키·역광·림이 켜지기 시작(링이 다 그어질 즈음. 핀이 꺼지기 전에 겹친다) */
  lights: number;
  /** 보조·단 금선·환경 반사 */
  fill: number;
  /** 꿀붕이 핀이 물러나기 시작 */
  pinOff: number;
  /** 좁은 빔이 가운데부터 켜지기 시작 */
  beams: number;
  /** 금가루·안개가 차오르기 시작 */
  open: number;
  /** 금가루가 멈추는 정적(hold ~ impact) */
  hold: number;
  /** 링이 그어지기 시작 */
  impact: number;
  wall: number;
  title: number;
  call: number;
}

/** 링이 왼쪽 끝에서 위를 지나 오른쪽으로 그려지는 시간(초). 첫 방문은 붓이 지나가며 빛을 떨어뜨리므로 천천히(오프닝 '링이 무대를 연다', 11-27 결정),
 *  재방문 짧은 연출은 같은 문법을 줄여서 */
const RING_DRAW = { full: 2.6, short: 1.0, none: 1.0 } as const;
/** 벽 칸 하나가 켜지는 시간(초) */
const WALL_RAMP = { full: 1.4, short: 0.5, none: 0.5 } as const;
/** 조명이 켜지는 데 걸리는 시간(초) */
const LIGHT_RAMP = { full: 1.2, short: 0.5, none: 0.5 } as const;
/** 아치가 남기는 각도(위 가운데 기준 전체). 끝은 붓끝처럼 가늘어진다(11-27 결정) */
const ARC_SPAN = Math.PI * 1.28;

export const STAGE_TIMELINES: Record<StageIntro, StageTimeline> = {
  // 오프닝 '링이 무대를 연다'(11-27 결정): 어둠(0~0.6) → 붓끝 아치가 왼쪽부터(0.6~3.2, 끝은 가늘고 어두워 1.2초쯤 보이기 시작, 붓끝 빛이 지나가는 쪽부터 트로피를 비춤: applySpotCues)
  // → 위 조명·키(2.7, 링이 끝나기 직전부터 이어서) → 빔(4.4) → 벽(4.6, 천천히) → 제목·꽃가루(6.2) → 자막(7.2) → 버튼(8.2). SetupScreen CUES도 같이
  full: { lights: 2.7, fill: 3.2, pinOff: 3.8, beams: 4.4, open: 3.6, hold: 3.6, impact: 0.3, wall: 4.6, title: 6.2, call: 8.2 },
  // 짧은 연출(재방문 2.2초): 같은 문법을 줄인 것. 카메라는 최종 자리 고정. 겹치지 않게: 링(0~1.0)·조명(0.5) → 빔·벽(0.7) → 제목(1.3) → 자막(1.8) → 버튼(2.2). 꽃가루 없음
  short: { lights: 0.5, fill: 0.8, pinOff: 1.0, beams: 0.7, open: 0.7, hold: -99, impact: 0, wall: 0.7, title: 1.3, call: 2.2 },
  none: { lights: -99, fill: -99, pinOff: -99, beams: -99, open: -99, hold: -99, impact: -99, wall: -99, title: -99, call: -99 },
};

/** 밝기 예산. 노출·bloom 상한은 올리지 않는다(사용자 눈부심 지적). 효과를 더할 때는 여기 값을 먼저 정한다 */
const BRIGHTNESS = {
  exposure: 0.82,
  bloomStrength: 0.13, // 11-27 리뷰: 정수리·받침 테두리가 하얗게 번졌다
  key: 95, // 11-27: 140이면 최종 화면에서 트로피가 납작한 노란 덩어리로 보였다. 옆·뒤 빛이 형태를 맡는다
  rimSide: 100,
  back: 170,
  fill: 26,
  beamAlpha: 0.2,
  washAlpha: 0.045, // 11-27 리뷰: 양옆 넓은 빛이 회색 안개 기둥처럼 탁했다
  backBeamAlpha: 0.12,
  hazeAlpha: 0.045,
  /** 스크린 벽 최대 밝기(색 배율). 트로피보다 확실히 낮게 */
  wallMax: 0.026, // 11-27 리뷰: 제목 전에 벽이 가장 밝아 주인공이 됐다. 눌러 낮추던 값(최종)을 처음부터 쓴다
  /** 포스터 채도(0 흑백 ~ 1 원색). 원색 일러스트가 트로피와 싸워 무늬처럼 물러나게(11-27) */
  wallSat: 0.12,
  /** 반사 환경 세기(어둠 속 처음 / 빛이 번진 뒤 더하는 값) */
  envBase: 0.35,
  envImpact: 0.4,
  /** 위에서 트로피로 떨어지는 스포트라이트·핀(실제 광원) */
  poolSpot: 55, // 11-27: 180이면 머리 꼭대기가 날아갔고, 78에서도 눈·입보다 이마 얼룩이 먼저 읽혀(리뷰) 55로
  halo: 0.72,
  edge: 0.28, // 단 몸체는 어둠에 묻혀 금선만 떠 보였다(11-27). 받침 아래 가로줄이 남아 더 낮춤
  /** 은은한 실내광(반구광, 처음부터 고정) */
  ambient: 0.3,
};

const PRELOAD_MAX_MS = 2500;
/** 결과 장면: 우승작 그림은 주인공이라 벽보다 오래(이 시간까지) 기다린 뒤 연출을 시작한다 */
const HERO_WAIT_MS = 4500;
/** 우승작 그림이 연출 뒤에 도착하면 이 시간(초)에 걸쳐 나타난다 */
const HERO_LATE_FADE = 0.6;
const STEPS = 8;
const STAGE_TOP = 1.6;
/** 트로피(glb, 높이 3.19m)를 무대 크기(약 6.6)에 맞추는 배율 */
const TROPHY_GLB_SCALE = 1.93; // 11-27 리뷰: 7% 줄여 받침과 아래 자막 사이를 띄운다(시선을 낮춰 머리 자리는 거의 그대로)
/** 헤일로·역광·빔이 겨누는 높이(예전 임시 트로피의 지구본 높이 2.5 × 배율 1.55) */
const GLOBE_Y = STAGE_TOP + 2.5 * 1.55;
const TILE_W = 2.1;
const TILE_H = 2.8;

// 3D 모델(gltf-transform으로 압축, 출처는 work/assets). 모델을 고치면 v2 폴더로 올린다(public/_headers 1년 캐시)
const STAGE_ASSETS = '/stage/v2'; // 11-27: 기둥 모서리를 둥글린 트로피(캐시 때문에 v2로)

/** 심사위원석(카메라가 머무는 자리, 사용자 승인 구도) */
const CAM_JUDGE = new THREE.Vector3(0, 5.0, 19.8); // 11-26: 21.5에서 당김
const LOOK_JUDGE = new THREE.Vector3(0, 4.85, 0);
/** 세로 시야(다가가며 줌까지 겹치면 확대가 두 번으로 느껴져 바꾸지 않는다) */
const FOV_WIDE = 34;

/** 결과 장면(3차): 우승작 포스터가 단 가운데 주인공. 카메라는 그림 유무와 상관없이 같은 자리(포스터를 ResultFrame 자리에 맞춘다) */
const HERO_SCALE = 1.45;
/** 포스터 면의 z(트로피 자리보다 조금 앞). 빛줄기는 그 뒤로 지나가 포스터가 가린다(그림 위에 빛이 더해지지 않게) */
const HERO_Z = 0.4;
// 1.4: 빔 원뿔은 아래로 갈수록 넓어져(바닥에서 반지름 약 0.9) 0.7 뒤에 두면 앞면이 포스터 앞으로 나와 그림 위에 세모로 비쳤다(결과 3차 심사 1의 1)
const HERO_BEAM_Z = HERO_Z - 1.4;
/** 결과 링이 남기는 각도: 위 반원 남짓. 끝(붓끝)이 포스터 허리에서 사라진다(배치 lib/awards/result가 같은 값으로 링 끝 높이를 잰다) */
const HERO_ARC_SPAN = RESULT_ARC_SPAN;
/** 포스터 공개(흑백 ×0.55 → 색·적응형 밝기)가 시작하는 시각과 길이. 이름(HTML)은 1.1초(ResultScreen CUES) */
const HERO_AT = 0.2;
const HERO_REVEAL = 0.9;
/** 공개 전 밝기 배율(리포트 3-3) */
const HERO_PRE = 0.55;
/** 그림 밝기를 못 쟀을 때(리포트 P1-1) */
const HERO_LIFT_FALLBACK = 0.85;
/** 결과 장면의 빛줄기 배율. 모바일은 더 낮춘다(작은 화면에서 빔이 화면을 덮었다) */
const HERO_BEAMS = { narrow: 0.3, wash: 0.4, back: 0.5, compact: 0.55 };
/** 공개 뒤 벽 흐름 배율(거의 멈춤) */
const HERO_WALL_DRIFT = 0.06;
/** 공개 뒤 벽 밝기 배율 */
const HERO_WALL_DIM = 0.5;
/** 공개 뒤 벽 칸을 이만큼 키워 칸 사이 틈을 메운다(칸 간격 가로 약 2.17 / 칸 폭 2.1, 줄 간격 3.05 / 칸 높이 2.8) */
const HERO_WALL_CLOSE = { x: 0.06, y: 0.12 };
/** 공개 뒤 벽 흐림(밉맵 LOD 치우침, 1 = 반 해상도) */
const HERO_WALL_BLUR = 2.5;
/** 결과 장면 빛줄기 위끝: 트로피 꼭대기 위 이 px에서 끊긴다(빔이 nav까지 올라가 nav가 무대 일부로 보였다). 그 아래 FADE px에 걸쳐 차오른다 */
const HERO_BEAM_TOP_PX = 40;
const HERO_BEAM_FADE_PX = 90;

const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** 양 끝에서 속도·가속도가 모두 0인 5차 곡선 */
const smootherstep = (x: number) => {
  const k = clamp01(x);
  return k * k * k * (k * (k * 6 - 15) + 10);
};
const easeInOutCubic = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
/** 지각 밝기 p(0~1)를 세기로: 어둠에서 차오를 때 p²로 넣는다(디밍 곡선) */
const ramp = (t: number, at: number, dur: number) => {
  const p = clamp01((t - at) / dur);
  return p * p;
};

export function createStage(canvas: HTMLCanvasElement, opts: StageOptions): Stage {
  const compact = opts.compact;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  // 데스크톱은 배율 1 화면에서도 1.5배로 그려 줄인다(슈퍼샘플링): MSAA는 윤곽만 다듬고 무광 금 위의 가는 하이라이트
  // (기둥 나선·깃 구슬) 반짝임은 못 다듬었다(11-27 "안티앨리어싱이 없는 것 같다"). 정지 장면 위주라 비용(픽셀 약 2.25배)을 감당한다
  const dpr = window.devicePixelRatio || 1;
  // 결과 장면은 2배: 링 꼭대기의 작은 트로피(72~84px) 윤곽이 계단으로 보였다(결과 3차 심사 1의 5·9). 트로피만 따로 그리는 대신
  // 거의 멈춘 장면이라 화면 전체를 2배로 그린다
  renderer.setPixelRatio(opts.hero !== undefined ? 2 : compact ? Math.min(dpr, 1.5) : Math.min(Math.max(dpr, 1.5), 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = BRIGHTNESS.exposure;
  // 불투명 검정: 페이지 배경의 CSS 조명이 비치지 않게. --gala-bg(#0F0C09)를 넣으면 후처리(OutputPass)를 거치며 갈색으로 떠서 검정을 쓴다
  renderer.setClearColor(0x000000, 1);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  // 반사 환경: 검은 방 + 길쭉한 조명판(금속감은 밝기가 아니라 어두운 바탕과 좁은 하이라이트의 대비에서 나온다, 조사 P10).
  // 바탕이 검어서 세기를 올려도 화면 전체는 밝아지지 않고 금에만 줄무늬 반사가 생긴다. 세기는 applySpotCues가 정한다
  const envSource = studioEnvironment();
  const envTex = pmrem.fromScene(envSource, 0.02).texture;
  envSource.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  scene.environment = envTex;
  scene.fog = new THREE.FogExp2(0x050403, 0.012);

  const camera = new THREE.PerspectiveCamera(FOV_WIDE, 1, 0.1, 160);
  let reduced = opts.reducedMotion;
  let timeline = STAGE_TIMELINES[reduced ? 'none' : opts.intro];
  const intro: StageIntro = reduced ? 'none' : opts.intro;
  const ringDraw = RING_DRAW[intro];
  const heroMode = opts.hero !== undefined;
  const arcSpan = heroMode ? HERO_ARC_SPAN : ARC_SPAN;
  /** 링 중심·반지름(월드). 입장은 트로피 뒤 고정, 결과는 포스터 가운데(applyHeroFrame이 정한다) */
  const ringCenter = new THREE.Vector3(0, GLOBE_Y, -2.4);
  let ringRadius = 4.5;

  const disposables: { dispose(): void }[] = [envTex, pmrem];
  const track = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  // ── 재질 ──
  const marble = track(new THREE.MeshPhysicalMaterial({ color: 0x0b0907, metalness: 0.2, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.1 }));
  // 결과 장면: 단 계단 모서리마다 조명판이 비쳐 글자 아래에 가로 줄무늬가 생겼다(결과 3차 심사 1의 3, 모바일 '밴딩'). 반사를 줄인다
  if (opts.hero !== undefined) marble.envMapIntensity = 0.25;
  /** 빛을 내는 선(단상 금선·빛기둥·헤일로). 색 배율로 켜고 끈다 */
  const glow = () => track(new THREE.MeshBasicMaterial({ color: 0x000000, fog: true }));

  // ── 바닥: 반사판 + 반투명 검은 막 ──
  const floorGeo = track(new THREE.CircleGeometry(70, 96));
  if (!compact) {
    const mirror = new Reflector(floorGeo, { textureWidth: 1024, textureHeight: 1024, color: 0x6a6052, clipBias: 0.003 });
    mirror.rotation.x = -Math.PI / 2;
    scene.add(mirror);
    disposables.push({ dispose: () => mirror.dispose() });
  }
  // 결과 장면은 바닥이 빛을 받지 않는 거의 검은 막(위 조명이 단 앞 바닥을 밝혀 글자 아래에 수평 경계가 생겼다, 결과 3차 심사 1의 2·3)
  const floorTint = new THREE.Mesh(
    floorGeo,
    track(
      opts.hero !== undefined
        ? new THREE.MeshBasicMaterial({ color: 0x050403, transparent: !compact, opacity: compact ? 1 : 0.9 })
        : new THREE.MeshStandardMaterial({ color: 0x0a0807, roughness: 0.5, metalness: 0.2, transparent: true, opacity: compact ? 1 : 0.82 }),
    ),
  );
  floorTint.rotation.x = -Math.PI / 2;
  floorTint.position.y = 0.002;
  scene.add(floorTint);

  // ── 단상: 검은 대리석 계단(단마다 앞 모서리 금선) ──
  const edgeMat = glow();
  const edgeOn = new THREE.Color(0xc9a24e);
  const stepH = STAGE_TOP / STEPS;
  for (let i = 0; i < STEPS; i++) {
    const w = 18 - i * 1.35;
    const d = 11 - i * 0.95;
    const step = new THREE.Mesh(track(new THREE.BoxGeometry(w, stepH, d)), marble);
    step.position.set(0, stepH * (i + 0.5), -0.4 + i * 0.05);
    scene.add(step);
    const front = step.position.z + d / 2;
    const edge = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.02, 0.02)), edgeMat);
    edge.position.set(0, stepH * (i + 1) - 0.01, front);
    scene.add(edge);
  }
  // 트로피(glb)의 재질: 무광 금(금 F0 선형 1, 0.71, 0.31), 가장자리만 조금 매끈한 금, 검정 돌(사용자 결정 11-27)
  // 받침 돌은 거칠게: 0.4이면 위 조명을 받아 테두리가 하얗게 떴다(11-27 리뷰)
  const stoneBlack = track(new THREE.MeshStandardMaterial({ color: 0x121216, roughness: 0.72, metalness: 0 }));
  const goldMatte = track(new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(1, 0.71, 0.31, THREE.LinearSRGBColorSpace), metalness: 1, roughness: 0.5 }));
  // 꿀붕이 머리: 몸통과 같은 금. 출발 매크로에서만 헤어라인 결(uGrain, 월드 좌표 잡음으로 법선을 흔든다)과 투명 코트를 올린다.
  // 투명 코트는 처음부터 아주 작게 켜 둔다(0 → 양수로 바뀌면 셰이더를 다시 컴파일해 멈칫한다)
  const grain = { value: 0 };
  const goldKkul = track(new THREE.MeshPhysicalMaterial({ color: goldMatte.color.clone(), metalness: 1, roughness: 0.5, clearcoat: 0.0001, clearcoatRoughness: 0.06 }));
  goldKkul.onBeforeCompile = (sh) => {
    sh.uniforms.uGrain = grain;
    sh.vertexShader = 'varying vec3 vGrainW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGrainW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader =
      'uniform float uGrain;\nvarying vec3 vGrainW;\n' +
      'float gHash(float x) { return fract(sin(x * 12.9898) * 43758.5453); }\n' +
      'float gSlope(float x) { float i = floor(x); float f = fract(x); return (gHash(i + 1.0) - gHash(i)) * 6.0 * f * (1.0 - f); }\n' +
      sh.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n  if (uGrain > 0.0) {\n    vec3 gUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);\n    vec3 gAx = normalize(gUp - normal * dot(gUp, normal) + 1e-5);\n    float gy = vGrainW.y + 0.13 * vGrainW.x - 0.07 * vGrainW.z;\n    float g = gSlope(gy * 700.0) * 0.6 + gSlope(gy * 2300.0 + 17.0) * 0.4;\n    normal = normalize(normal - gAx * g * uGrain);\n  }',
      );
  };
  goldKkul.customProgramCacheKey = () => 'gold-kkul';
  const goldEdge = track(new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(1, 0.71, 0.31, THREE.LinearSRGBColorSpace), metalness: 1, roughness: 0.25 }));

  // ── 트로피: 단상 위 그룹(대기 흔들림). 모델은 읽은 뒤 단다 ──
  const trophy = new THREE.Group();
  trophy.position.y = STAGE_TOP;
  scene.add(trophy);
  // 받침 아래 접촉 그림자: 위 조명만으로는 받침이 단에서 떠 보였다(11-27 리뷰)
  const contactShadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.4, 3.4)),
    track(new THREE.MeshBasicMaterial({ map: track(dotTexture()), color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false })),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, STAGE_TOP + 0.004, 0);
  scene.add(contactShadow);

  // 위에서 트로피로 떨어지는 스포트라이트(빛이 번질 때 켜진다)
  const poolSpot = new THREE.SpotLight(0xfff0cf, 0, 34, 0.16, 0.55, 1.4);
  poolSpot.position.set(0, 21, 1.0);
  poolSpot.target.position.set(0, STAGE_TOP, 0);
  scene.add(poolSpot, poolSpot.target);
  // 오프닝 "한 점": 꿀붕이만 겨누는 좁은 핀(각 0.05). 처음부터 장면에 둔다(광원 수가 바뀌면 셰이더를 다시 컴파일한다)
  const pinSpot = new THREE.SpotLight(0xfff0cf, 0, 34, 0.05, 0.6, 1.4);
  pinSpot.position.set(0, 21, 1);
  pinSpot.target.position.set(0, 7.6, 0);
  scene.add(pinSpot, pinSpot.target);

  // ── 헤일로: 트로피 뒤 붓끝 아치. 위쪽 약 230°만 남기고 양 끝으로 갈수록 가늘고 어두워진다(정점 색) ──
  const haloMat = glow();
  const haloOn = new THREE.Color(0xb8913f);
  const halo = new THREE.Group();
  halo.position.copy(ringCenter);
  // 결과 링은 포스터 둘레로 줄어드는 만큼 관을 가늘게(배율 약 0.6에서 화면 2px 안팎)
  const arcGeo = track(new THREE.TorusGeometry(4.5, heroMode ? 0.022 : 0.03, 12, 320, arcSpan));
  arcGeo.rotateZ(Math.PI / 2 - arcSpan / 2);
  {
    // 끝 처리: 위 가운데에서 잰 각(fromTop)으로 끝까지 남은 각(toEnd)을 구해 굵기·밝기를 정한다
    const pos = arcGeo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const ang = Math.atan2(v.y, v.x);
      const fromTop = Math.abs(((ang - Math.PI / 2 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const toEnd = Math.max(0, arcSpan / 2 - fromTop);
      // 붓끝: 끝 0.9rad에서 굵기가 점으로, 밝기는 끝 0.5rad에서 0으로
      const thick = 0.08 + 0.92 * smooth(0, 0.9, toEnd);
      const bright = smooth(0, 0.5, toEnd);
      // 관 단면 중심(큰 원 위의 점)에서 정점까지의 거리를 thick배로
      const cx = Math.cos(ang) * 4.5;
      const cy = Math.sin(ang) * 4.5;
      pos.setXYZ(i, cx + (v.x - cx) * thick, cy + (v.y - cy) * thick, v.z * thick);
      cols.set([bright, bright, bright], i * 3);
    }
    pos.needsUpdate = true;
    arcGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    haloMat.vertexColors = true;
    // 링이 그려지는 진행: 정점마다 0(왼쪽 끝) → 1(오른쪽 끝) 값을 두고 셰이더가 진행보다 앞선 부분을 버린다
    const left = Math.PI / 2 + arcSpan / 2;
    const rv = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const theta = Math.atan2(pos.getY(i), pos.getX(i));
      rv[i] = clamp01((left - (theta < -Math.PI / 2 ? theta + Math.PI * 2 : theta)) / arcSpan);
    }
    arcGeo.setAttribute('aReveal', new THREE.BufferAttribute(rv, 1));
    const top = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const ang = Math.atan2(pos.getY(i), pos.getX(i));
      top[i] = Math.abs(((ang - Math.PI / 2 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    }
    arcGeo.setAttribute('aTop', new THREE.BufferAttribute(top, 1));
  }
  halo.add(new THREE.Mesh(arcGeo, haloMat));
  scene.add(halo);
  // 맨 앞은 조금 더 밝게
  const ringReveal = { value: 1 };
  /** 0~1: 제목이 뜨면 아치 꼭대기(제목 뒤를 지나는 구간)를 흐린다 */
  const ringTitle = { value: 0 };
  /** 결과 장면: 링 꼭대기에서 트로피 받침 자리만큼 끊는 반각(rad). 0이면 끊지 않는다(입장) */
  const ringGap = { value: 0 };
  haloMat.onBeforeCompile = (sh) => {
    sh.uniforms.uReveal = ringReveal;
    sh.uniforms.uTitle = ringTitle;
    sh.uniforms.uGap = ringGap;
    sh.vertexShader = 'attribute float aReveal;\nattribute float aTop;\nvarying float vReveal;\nvarying float vTop;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vReveal = aReveal;\n  vTop = aTop;');
    sh.fragmentShader =
      'uniform float uReveal;\nuniform float uTitle;\nuniform float uGap;\nvarying float vReveal;\nvarying float vTop;\n' +
      sh.fragmentShader.replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n  if (vReveal > uReveal) discard;\n  if (uGap > 0.0) { if (vTop < uGap) discard; gl_FragColor.rgb *= smoothstep(uGap, uGap + 0.08, vTop); }\n  gl_FragColor.rgb *= 1.0 + 1.6 * smoothstep(uReveal - 0.07, uReveal, vReveal) * step(uReveal, 0.999);\n  gl_FragColor.rgb *= 1.0 - 0.9 * uTitle * (1.0 - smoothstep(0.42, 0.78, vTop));',
      );
  };
  haloMat.customProgramCacheKey = () => 'halo-reveal';

  // ── 스크린 벽: 무대 뒤 곡면에 후보 포스터(낮은 밝기, 흑백). 줄마다 번갈아 반대로 아주 천천히 흐르며(띠) 올해 한 게임이 끊김 없이 차례로 지나간다 ──
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const items = compact ? opts.items.slice(0, 24) : opts.items;
  const wallCols = compact ? 9 : 15;
  const wallRows = 4;
  const wallR = 26;
  const wallGeo = track(new THREE.PlaneGeometry(TILE_W, TILE_H));
  /** 줄마다 보이는 칸(wallCols)보다 둘 많은 칸을 띠로 돌린다(양 끝 어둠 속에서 반대편으로 넘어가며 다음 게임으로 바뀐다) */
  const ROW_TILES = wallCols + 2;
  /** 흐르는 속도(칸/초). 6초에 한 칸: 배경은 아주 멀리 물러나 숨 쉬듯(조사 P2·P6) */
  const DRIFT_SPEED = 1 / 6;
  const wallTiles: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    item: number;
    col: number;
    row: number;
    home: THREE.Vector3;
    pop: number;
    x: number;
    sat?: { value: number };
  }[] = [];
  /** 줄별 흐름: 누적 칸 수와 속도 배율(마우스를 올린 줄은 천천히 멈춘다) */
  const rowDrift = Array.from({ length: wallRows }, () => ({ offset: 0, speed: 1 }));
  /** 게임별 포스터 텍스처(읽히는 대로 채운다) */
  const itemTex: (THREE.Texture | null)[] = items.map(() => null);
  const wall = new THREE.Group();
  wall.position.set(0, 0, 14);
  for (let row = 0; row < wallRows; row++) {
    for (let col = 0; col < ROW_TILES; col++) {
      const mat = track(new THREE.MeshBasicMaterial({ color: 0x000000, fog: true }));
      const tile = new THREE.Mesh(wallGeo, mat);
      tile.userData.tileIndex = wallTiles.length;
      wall.add(tile);
      // 자리·게임은 layoutWall이 흐름에 맞춰 정한다
      wallTiles.push({ mesh: tile, mat, item: -2, col, row, home: new THREE.Vector3(), pop: 0, x: col - 1 });
    }
  }
  scene.add(wall);
  // 포스터는 거의 흑백(따뜻한 회색)으로 물러나 있다가, 올리면(호버) 원래 색으로 돌아온다
  /** 벽 포스터 흐림(밉맵 LOD 치우침). 결과 장면은 공개 뒤 올려 벽 포스터 제목 글자가 읽히지 않게 한다(결과 3차 심사 1의 6) */
  const wallBlur = { value: 0 };
  for (const w of wallTiles) {
    const sat = { value: BRIGHTNESS.wallSat };
    w.sat = sat;
    w.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSat = sat;
      sh.uniforms.uBlur = wallBlur;
      sh.fragmentShader = 'uniform float uSat;\nuniform float uBlur;\n' + sh.fragmentShader.replace(
        '#include <map_fragment>',
        '#ifdef USE_MAP\n  diffuseColor *= texture2D(map, vMapUv, uBlur);\n#endif\n  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\n  diffuseColor.rgb = mix(vec3(lum) * vec3(1.0, 0.94, 0.84), diffuseColor.rgb, uSat);',
      );
    };
    w.mat.customProgramCacheKey = () => 'wall-sat';
  }
  const tileMeshes = wallTiles.map((w) => w.mesh);

  // ── 결과 장면: 우승작 포스터(단 가운데, 테두리 없이). 공개 전 흑백 ×0.55 → 색·적응형 밝기.
  //    아래 25% 구간은 최대 30% 그늘, 위 가운데는 10% 밝힘(위에서 오는 같은 빛). 금 테두리 상자는 쓰지 않는다(원칙 2) ──
  const heroSat = { value: BRIGHTNESS.wallSat };
  const heroMat = track(new THREE.MeshBasicMaterial({ color: 0x000000 }));
  heroMat.onBeforeCompile = (sh) => {
    sh.uniforms.uSat = heroSat;
    sh.vertexShader = 'varying vec2 vHeroUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHeroUv = uv;');
    sh.fragmentShader = 'uniform float uSat;\nvarying vec2 vHeroUv;\n' + sh.fragmentShader.replace(
      '#include <map_fragment>',
      '#include <map_fragment>\n  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\n  diffuseColor.rgb = mix(vec3(lum) * vec3(1.0, 0.94, 0.84), diffuseColor.rgb, uSat);\n' +
        '  diffuseColor.rgb *= (1.0 - 0.3 * smoothstep(0.25, 0.0, vHeroUv.y)) * (1.0 + 0.1 * (1.0 - smoothstep(0.0, 0.55, distance(vHeroUv, vec2(0.5, 1.05)))));',
    );
  };
  heroMat.customProgramCacheKey = () => 'hero-sat';
  const hero = new THREE.Group();
  const heroW = TILE_W * HERO_SCALE;
  const heroH = TILE_H * HERO_SCALE;
  const heroY = STAGE_TOP + heroH / 2 + 0.06;
  /** 적응형 밝기(lib/awards/brightness). 그림을 읽으면 잰다 */
  let heroLift = HERO_LIFT_FALLBACK;
  let heroShadow: THREE.Mesh | null = null;
  /** 'wide' 사진 칸이면 applyHeroFrame이 칸·그림 크기를 frame에 맞춰 늘린다 */
  let heroFace: THREE.Mesh | null = null;
  let heroBacking: THREE.Mesh | null = null;
  /** 우승작 칸 가운데 높이(월드). 3:4 포스터는 heroY, 'wide' 사진 칸은 단 위에 낮게 선다 */
  let heroCY = heroY;
  const heroPhoto = opts.hero?.photo === true;
  if (heroMode) {
    // 현장 사진은 3:4 칸 가운데 16:9 액자(대결 카드와 같은 규칙). 칸은 거의 검은 면(빛을 받지 않는 재질: 위 조명이 칸을 회색으로 띄우지 않게)
    const face = new THREE.Mesh(track(new THREE.PlaneGeometry(heroW, heroPhoto ? heroW / PHOTO_ASPECT : heroH)), heroMat);
    heroFace = face;
    face.position.z = 0.03;
    // 뒤판: 검은 돌(빛줄기·벽이 그림 가장자리로 비치지 않게). 사진 칸은 #0b0a0e 면(대결 카드 사진 칸과 같은 색)
    const backing = new THREE.Mesh(
      track(new THREE.BoxGeometry(heroW, heroH, 0.05)),
      heroPhoto ? track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x0b0a0e) })) : stoneBlack,
    );
    hero.add(backing, face);
    heroBacking = backing;
    hero.position.set(0, heroY, HERO_Z);
    hero.visible = opts.hero !== null;
    scene.add(hero);
    heroShadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(heroW * 1.3, 1.6)),
      track(new THREE.MeshBasicMaterial({ map: track(dotTexture()), color: 0x000000, transparent: true, opacity: 0.7, depthWrite: false })),
    );
    heroShadow.rotation.x = -Math.PI / 2;
    heroShadow.position.set(0, STAGE_TOP + 0.005, HERO_Z);
    heroShadow.visible = hero.visible;
    scene.add(heroShadow);
    // 결과 장면의 트로피는 링 꼭대기에 떠 있으므로 단 위 접촉 그림자는 쓰지 않는다
    contactShadow.visible = false;
  }

  // ── 조명(실제 광원): 트로피 역광 + 정면 키 + 양옆 림 + 정면 보조 + 은은한 실내광 ──
  const back = new THREE.SpotLight(0xffe6b8, 0, 40, 0.42, 0.7, 1.4);
  back.position.set(0, 11, -8);
  back.target.position.set(0, GLOBE_Y, 0);
  const key = new THREE.SpotLight(0xfff0cf, 0, 40, 0.26, 0.6, 1.4);
  key.position.set(0, 18, 7);
  key.target.position.set(0, STAGE_TOP + 3, 0);
  const rims = [-1, 1].map((side) => {
    const rim = new THREE.SpotLight(0xffe2a8, 0, 40, 0.35, 0.8, 1.4);
    rim.position.set(side * 10, 14, -5);
    rim.target.position.set(0, STAGE_TOP + 3.5, 0);
    scene.add(rim, rim.target);
    return rim;
  });
  scene.add(new THREE.HemisphereLight(0xffd9a6, 0x120c08, BRIGHTNESS.ambient));
  const fill = new THREE.PointLight(0xffd9a0, 0, 30, 2);
  fill.position.set(0, 5, 13);
  scene.add(back, back.target, key, key.target, fill);
  // 붓끝을 따라가는 작은 따뜻한 빛. 처음부터 0으로 넣어 둔다(광원 수가 바뀌면 재질을 다시 컴파일해 멈칫한다)
  const tipLight = new THREE.PointLight(0xffd29a, 0, 9, 2);
  scene.add(tipLight);

  // ── 서치라이트(시각용 빛줄기): 가는 빔 6(호박) · 넓은 빛 2(차가운 백색) · 역광 2(무대 뒤에서 가장자리를 스침) · 위 빔 1 ──
  const beamGeo = track(new THREE.ConeGeometry(0.42, 1, 40, 1, true));
  beamGeo.translate(0, -0.5, 0); // 꼭짓점을 원점(광원)에
  type Beam = { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; origin: THREE.Vector3; seed: number; kind: 'narrow' | 'wash' | 'back' | 'pool'; aim: THREE.Vector3; widen: number };
  const beams: Beam[] = [];
  const addBeam = (kind: Beam['kind'], origin: THREE.Vector3, seed: number, color: number, alpha: number, widen: number) => {
    const mat = track(beamMaterial(color, alpha));
    const mesh = new THREE.Mesh(beamGeo, mat);
    mesh.position.copy(origin);
    scene.add(mesh);
    beams.push({ mesh, mat, origin, seed, kind, aim: new THREE.Vector3(), widen });
  };
  const narrowCount = compact ? 4 : 6;
  for (let i = 0; i < narrowCount; i++) {
    addBeam('narrow', new THREE.Vector3((i / (narrowCount - 1) - 0.5) * 26, 21, -3 + (i % 2) * 5), i * 1.7 + 0.3, 0xf3cf86, BRIGHTNESS.beamAlpha, 0.035);
  }
  for (const side of [-1, 1]) addBeam('wash', new THREE.Vector3(side * 6, 22, 10), side * 2.1, 0xdfe6f0, BRIGHTNESS.washAlpha, 0.11);
  if (!compact) for (const side of [-1, 1]) addBeam('back', new THREE.Vector3(side * 5, 12, -12), side * 3.3, 0xf3d58e, BRIGHTNESS.backBeamAlpha, 0.05);
  /** 가는 빔의 점등 순서: 가운데(원점 x가 작은 것)부터 */
  const narrowRank = new Map(
    beams
      .filter((b) => b.kind === 'narrow')
      .sort((a, b) => Math.abs(a.origin.x) - Math.abs(b.origin.x))
      .map((b, i) => [b, i] as const),
  );
  // 위 빔: 입장은 트로피로, 결과는 포스터 바로 뒤로 수직(트로피와 포스터가 같은 위쪽 빛 아래. 포스터가 아래쪽 빛을 가린다)
  addBeam('pool', heroMode ? new THREE.Vector3(0, 21, HERO_BEAM_Z) : new THREE.Vector3(0, 21, 1.0), 0, 0xf3cf86, BRIGHTNESS.beamAlpha, heroMode ? 0.06 : 0.075);
  /** 결과 장면에서 빛줄기 종류별 배율 */
  const beamScale = (kind: Beam['kind']) =>
    !heroMode || kind === 'pool' ? 1 : (kind === 'narrow' ? HERO_BEAMS.narrow : kind === 'wash' ? HERO_BEAMS.wash : HERO_BEAMS.back) * (compact ? HERO_BEAMS.compact : 1);

  // ── 안개 막: 트로피 앞뒤 반투명 판(느리게 흐르는 잡음). 빛줄기가 겹을 통과하는 깊이 ──
  const hazeMats = [-2.5, 7].map((z) => {
    const mat = track(hazeMaterial());
    const plane = new THREE.Mesh(track(new THREE.PlaneGeometry(46, 22)), mat);
    plane.position.set(0, 9, z);
    scene.add(plane);
    return mat;
  });

  // ── 금가루 ──
  const DUST = compact ? 260 : 650;
  const dustPos = new Float32Array(DUST * 3);
  const dustSpeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 40;
    dustPos[i * 3 + 1] = Math.random() * 18;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    dustSpeed[i] = 0.08 + Math.random() * 0.22;
  }
  const dustGeo = track(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = track(
    new THREE.PointsMaterial({ color: 0xf0d48a, size: 0.07, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: track(dotTexture()) }),
  );
  scene.add(new THREE.Points(dustGeo, dustMat));

  // ── 금 꽃가루: 제목과 함께 한 번, 짧게(약 2.5초 안에 다 내려온다. 자막과 겹치지 않게) ──
  const CONFETTI = compact ? 50 : 90;
  const confettiMat = track(new THREE.MeshStandardMaterial({ color: 0xb8954a, metalness: 0.75, roughness: 0.55, side: THREE.DoubleSide }) /* 거칠게: 매끈하면 반사가 bloom을 넘어 흐린 빛 방울로 번졌다(11-27) */);
  const confetti = new THREE.InstancedMesh(track(new THREE.PlaneGeometry(0.09, 0.16)), confettiMat, CONFETTI);
  const bits = Array.from({ length: CONFETTI }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), alive: false }));
  confetti.count = 0;
  confetti.frustumCulled = false; // 조각이 장면 곳곳을 날아다녀 경계 구로 판정할 수 없다
  scene.add(confetti);
  let confettiBurst = false;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3(1, 1, 1);

  // ── 후처리: MSAA(얇은 금선 계단 방지, 데스크톱 8·모바일 4) + 데스크톱 1.5배 이상 해상도, 약한 bloom ──
  // MSAA: 데스크톱 8(지원하는 만큼), 모바일 4(타일 GPU라 비용이 작다)
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: Math.min(compact ? 4 : 8, renderer.capabilities.maxSamples) });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // 출발 매크로의 피사계 심도(실제 렌즈처럼 초점 면만 또렷하게). 출발 중에만 켠다
  const bokeh = new BokehPass(scene, camera, { focus: 1, aperture: 0, maxblur: 0.01 });
  bokeh.enabled = false;
  composer.addPass(bokeh);
  disposables.push(bokeh);
  const bloom = compact ? null : new UnrealBloomPass(new THREE.Vector2(1, 1), BRIGHTNESS.bloomStrength, 0.18, 0.88);
  if (bloom) composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // 톤매핑 뒤 화면 공간 계단 완화: MSAA는 톤매핑 전(HDR)에 섞어서, 아주 밝은 금속 테두리는 배경과 섞여도 압축 뒤 거의 최대 밝기라
  // 윤곽이 계단으로 남았다(11-27, 기둥 가장자리 픽셀이 배경 33 → 130~169로 중간값 없이 뜀)
  composer.addPass(new SMAAPass());
  disposables.push(composer, target);

  // ── 크기 ──
  let fovScale = 1;
  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    // 세로 화면은 시야를 넓혀 트로피와 고리가 들어오게
    fovScale = w / h < 1.1 ? 1.75 : 1;
    camera.updateProjectionMatrix();
    if (started && (reduced || paused)) renderStill();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  // ── 입력: 시점 따라오기 + 벽 포스터 올리기 ──
  const pointer = new THREE.Vector2(0, 0);
  const ndc = new THREE.Vector2(9, 9);
  const raycaster = new THREE.Raycaster();
  const onMove = (e: PointerEvent) => {
    // 터치는 올리기·시차를 쓰지 않는다(탭으로 건너뛸 때 그 자리 포스터가 커지지 않게)
    if (e.pointerType !== 'mouse') return;
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    ndc.copy(pointer);
  };
  const onLeave = () => {
    pointer.set(0, 0);
    ndc.set(9, 9);
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);

  // ── 상태 ──
  let paused = false;
  let frame = 0;
  let visible = true;
  let started = false;
  let disposed = false;
  const clock = new THREE.Clock();
  let start = performance.now();
  let lastT = 0;
  const camPos = new THREE.Vector3();
  const lookPos = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const aimTmp = new THREE.Vector3();
  const trophyAim = new THREE.Vector3(0, GLOBE_Y + 0.6, 0);
  const smoothPos = new THREE.Vector3();
  const smoothLook = new THREE.Vector3();
  let smoothReady = false;
  const audienceAim = new THREE.Vector3(0, 0.3, 26);

  // ── 출발 연출 C안 v2(카메라 여행, lib/awards/launch): 매크로 → 물러나며 옆으로 흘러 벽 → 두 칸 → 대결 화면 ──
  //    2D 덧칠 없이 무대 안의 카메라·조명·재질만 움직인다(사용자 결정 11-29: "그래픽 효과보다 진짜 무대 속 카메라").
  //    v2(비평 v1): 매크로는 어둠에서 실제 띠 조명(RectAreaLight)이 하나씩 켜져 금속 결 위에 가는 반사선을 세우고,
  //    두 칸은 벽 안에 처음부터 카드 간격으로 서 있어 카메라가 그 앞에 멈춘다(물체를 끌어내지 않는다). 두 칸 빛은 실제 스포트라이트
  const headMeshes: THREE.Mesh[] = [];
  /** 머리(꿀붕이) 재질과 원래 거칠기. 매크로 동안만 매끈하게(반사선이 서게) */
  let headMat: { mat: THREE.MeshStandardMaterial; rough: number } | null = null;
  const UP = new THREE.Vector3(0, 1, 0);
  /** 벽 전체 각(layoutWall과 같은 값) */
  const WALL_SPAN = 1.25;
  /** 첫 판 자리: 벽 가운데에서 오른쪽으로(rad). 도착 화면 오른쪽에 세트 끝이 걸리지 않고, 가는 길이 링 바깥으로 지난다 */
  const PAIR_ANGLE = 0.36;
  const ROW1_Y = 2.2 + 3.05;
  // 매크로 띠 조명 3줄(실제 광원. 금속에 가는 반사선, 길게 놓아 끝이 화면에 안 보이게) + 넓고 어두운 조명판 1(곡면 전체의 낮은 결).
  // 처음부터 0으로 넣어 둔다(광원 수가 바뀌면 재질을 다시 컴파일한다)
  RectAreaLightUniformsLib.init();
  const strips = [0, 1, 2, 3].map(() => {
    const r = new THREE.RectAreaLight(0xfff1dc, 0, 0.05, 1.4);
    r.position.set(0, -60, 0);
    scene.add(r);
    return r;
  });
  // 두 칸을 비추는 좁은 스포트라이트 둘. 칸 둘레 틈·금 테·뒤판에 빛 웅덩이가 번진다
  const pairSpots = [0, 1].map(() => {
    const s = new THREE.SpotLight(0xfff0cf, 0, 30, 0.2, 0.85, 1.2);
    scene.add(s, s.target);
    return s;
  });
  // 두 칸 뒤판: 벽 칸 뒤 어두운 천. 실내광은 받지 않고(irradiance 0) 스포트라이트만 받아 웅덩이만 보인다. 출발 밖에서는 검정
  const backingMat = track(new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.92, metalness: 0, envMapIntensity: 0, side: THREE.BackSide }));
  backingMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', 'irradiance = vec3(0.0);\n#include <lights_fragment_end>');
  };
  backingMat.customProgramCacheKey = () => 'launch-backing';
  const backingOn = new THREE.Color(0x3a3128);
  {
    const geo = track(new THREE.CylinderGeometry(wallR + 0.08, wallR + 0.08, 9, 48, 1, true, Math.PI - PAIR_ANGLE - 0.32, 0.64));
    const backing = new THREE.Mesh(geo, backingMat);
    backing.position.set(0, ROW1_Y, 0);
    wall.add(backing);
  }
  // 첫 판 두 칸: 포스터(그림 칸 모양 그대로, 둥근 모서리) + 뒤 얇은 금 상자(옆면 테). 포스터는 거의 매끈한 유전체라 다가갈 때 반사가 흐르고,
  // 도착 즈음 반사를 끄고 톤매핑 역변환(uExact)으로 대결 카드(DOM)와 같은 색이 된다(후처리 OutputPass의 ACES를 되돌림)
  const pairGeo = track(new THREE.PlaneGeometry(1, 1));
  const boxGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const pairSlots = [0, 1].map(() => {
    const u = {
      uPoster: { value: null as THREE.Texture | null },
      uHas: { value: 0 },
      uXf: { value: new THREE.Vector4(1, 1, 0, 0) },
      uSat: { value: BRIGHTNESS.wallSat },
      uLevel: { value: 0 },
      uLift: { value: 1 },
      uExact: { value: 0 },
      uExposure: { value: BRIGHTNESS.exposure },
      uRound: { value: new THREE.Vector2(0.015, 0.011) },
      uBand: { value: new THREE.Vector2(0, 1) },
      uPlate: { value: new THREE.Color(0x0b0a0e) },
      uSpec: { value: 1 },
    };
    const mat = track(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, roughness: 0.14, metalness: 0, fog: false }));
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'varying vec2 vPairUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPairUv = uv;');
      sh.fragmentShader =
        [
          'uniform sampler2D uPoster;',
          'uniform float uHas;',
          'uniform vec4 uXf;',
          'uniform float uSat;',
          'uniform float uLevel;',
          'uniform float uLift;',
          'uniform float uExact;',
          'uniform float uExposure;',
          'uniform vec2 uRound;',
          'uniform vec2 uBand;',
          'uniform vec3 uPlate;',
          'uniform float uSpec;',
          'varying vec2 vPairUv;',
          // three ACESFilmicToneMapping(노출 포함)의 역함수: 화면에 y(선형 sRGB)가 나오게 하는 입력
          'vec3 launchInvAces(vec3 y) {',
          '  const mat3 IM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));',
          '  const mat3 OM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));',
          '  vec3 v = clamp(inverse(OM) * clamp(y, 0.0, 1.0), 0.0, 0.985);',
          '  vec3 A = 1.0 - 0.983729 * v;',
          '  vec3 B = 0.0245786 - 0.4329510 * v;',
          '  vec3 C = -(0.000090537 + 0.238081 * v);',
          '  vec3 x = (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);',
          '  return max(inverse(IM) * x, 0.0) * 0.6 / uExposure;',
          '}',
        ].join('\n') +
        '\n' +
        sh.fragmentShader
          .replace(
            '#include <emissivemap_fragment>',
            [
              'vec2 pq = abs(vPairUv - 0.5) - (0.5 - uRound);',
              'vec2 pr = max(pq, 0.0) / uRound;',
              'if (dot(pr, pr) > 1.0) discard;',
              'vec3 pc = uPlate;',
              'float plift = 1.0;',
              'if (uHas > 0.5 && vPairUv.y >= uBand.x && vPairUv.y <= uBand.y) {',
              '  vec2 bu = vec2(vPairUv.x, (vPairUv.y - uBand.x) / max(uBand.y - uBand.x, 1e-4));',
              '  pc = texture2D(uPoster, bu * uXf.xy + uXf.zw).rgb;',
              '  plift = uLift;',
              '}',
              'float pl = dot(pc, vec3(0.299, 0.587, 0.114));',
              'pc = mix(vec3(pl) * vec3(1.0, 0.94, 0.84), pc, uSat);',
              // 대결 카드 .art::after(위 옅은 빛, 아래 어둠)를 같은 값으로(sRGB에서 섞는다). 도착 때만(uExact)
              'vec3 ps = pow(max(pc * mix(1.0, plift, uExact), 0.0), vec3(1.0 / 2.2));',
              'float pyy = 1.0 - vPairUv.y;',
              'float pa1 = 0.04 * (1.0 - smoothstep(0.0, 0.32, pyy));',
              'float pa2 = 0.28 * smoothstep(0.62, 1.0, pyy);',
              'ps = mix(ps, vec3(1.0, 0.933, 0.804), pa1);',
              'ps = mix(ps, vec3(0.027, 0.027, 0.039), pa2);',
              'pc = mix(pc, pow(ps, vec3(2.2)) / max(mix(1.0, plift, uExact), 1e-3), uExact);',
              'pc *= uLevel * mix(1.0, plift, uExact);',
              'pc = mix(pc, launchInvAces(pc), uExact);',
              'totalEmissiveRadiance = pc;',
            ].join('\n'),
          )
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n  reflectedLight.directSpecular *= uSpec;\n  reflectedLight.indirectSpecular *= uSpec;');
    };
    mat.customProgramCacheKey = () => 'launch-pair';
    const mesh = new THREE.Mesh(pairGeo, mat);
    const box = new THREE.Mesh(boxGeo, goldEdge);
    // 처음부터 장면에 둔다(예열 compileAsync가 셰이더를 미리 만든다). 출발 전에는 바닥 아래
    mesh.position.set(0, -30, 0);
    box.position.set(0, -30, 0);
    wall.add(mesh, box);
    return { mesh, box, u, photo: false, lift: HERO_LIFT_FALLBACK, img: null as { width?: number; height?: number } | null, ar: 0 };
  });
  // ── 출발 3차 D3-03: 추첨 케이지. 트로피가 가라앉은 자리에 금 와이어 케이지가 올라와 돌고, 대진 16장만 색이 켜진 뒤
  //    멈춰 배출 문으로 두 장을 내보낸다. 두 장은 앞쪽 금 레일을 미끄러져 받침에 부딪혀 서고, 그 자리가 곧 대결 카드 자리다 ──
  const CAGE_R = 3;
  const CAGE_Y = 6.9;
  const CAGE_SINK = -13;
  const CAGE_N = compact ? 20 : 40;
  /** 케이지 안 카드 크기 배율(받침에 선 카드 대비) */
  const CAGE_CARD = 0.5;
  /** 고정 카메라(도착 자세). 수평으로 정면 */
  const CAGE_CAM = new THREE.Vector3(0, 5.0, 19.8);
  const cageRig = new THREE.Group();
  cageRig.position.y = CAGE_SINK;
  scene.add(cageRig);
  const drum = new THREE.Group();
  drum.position.set(0, CAGE_Y, 0);
  cageRig.add(drum);
  const wireGeo = track(new THREE.TorusGeometry(CAGE_R, 0.035, 8, 160));
  for (let k = 0; k < 8; k++) {
    const m = new THREE.Mesh(wireGeo, goldEdge);
    m.rotation.x = (k * Math.PI) / 8;
    drum.add(m);
  }
  for (const lat of [-0.75, 0, 0.75]) {
    const rr = CAGE_R * Math.cos(lat);
    const g = track(new THREE.TorusGeometry(rr, lat === 0 ? 0.07 : 0.055, 10, 160));
    const m = new THREE.Mesh(g, goldEdge);
    m.rotation.y = Math.PI / 2;
    m.position.x = CAGE_R * Math.sin(lat);
    drum.add(m);
  }
  {
    // 축·허브·기둥(고정)
    const axle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.13, 0.13, CAGE_R * 2 + 1.8, 20)), goldEdge);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, CAGE_Y, 0);
    cageRig.add(axle);
    const postGeo = track(new THREE.CylinderGeometry(0.16, 0.22, CAGE_Y - STAGE_TOP, 20));
    const hubGeo = track(new THREE.SphereGeometry(0.32, 24, 16));
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, goldEdge);
      post.position.set(sx * (CAGE_R + 0.9), (CAGE_Y + STAGE_TOP) / 2, 0);
      const hub = new THREE.Mesh(hubGeo, goldEdge);
      hub.position.set(sx * (CAGE_R + 0.9), CAGE_Y, 0);
      cageRig.add(post, hub);
    }
  }
  // 배출구: 케이지 앞 아래로 비스듬히 튀어나온 금 통 + 위에 경첩이 달린 문
  const chuteDir = new THREE.Vector3(0, -0.5, 0.866);
  const chuteUp = new THREE.Vector3(0, 0.866, 0.5);
  const goldInside = track(goldMatte.clone());
  goldInside.side = THREE.DoubleSide;
  const chuteC = new THREE.Vector3(0, CAGE_Y, 0).addScaledVector(chuteDir, CAGE_R + 0.45);
  const chuteMouth = new THREE.Vector3(0, CAGE_Y, 0).addScaledVector(chuteDir, CAGE_R + 1.15);
  {
    const chute = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 0.95, 1.4, 40, 1, true)), goldInside);
    chute.position.copy(chuteC);
    chute.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), chuteDir);
    const lip = new THREE.Mesh(track(new THREE.TorusGeometry(0.97, 0.07, 10, 48)), goldEdge);
    lip.position.copy(chuteMouth);
    lip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), chuteDir);
    cageRig.add(chute, lip);
  }
  const doorPivot = new THREE.Group();
  doorPivot.position.copy(chuteMouth).addScaledVector(chuteUp, 0.97);
  const doorBaseQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), chuteUp, chuteDir));
  doorPivot.quaternion.copy(doorBaseQ);
  {
    const door = new THREE.Mesh(track(new THREE.CylinderGeometry(0.97, 0.97, 0.08, 40)), goldMatte);
    door.rotation.x = Math.PI / 2;
    door.position.set(0, -0.97, 0);
    doorPivot.add(door);
  }
  cageRig.add(doorPivot);
  const doorQ = new THREE.Quaternion();
  const xAxis = new THREE.Vector3(1, 0, 0);
  // 케이지 안 카드: 포스터는 발광(빛만 낮추고 색은 uCardSat로 빼서 회색)
  const blankTex = track(new THREE.DataTexture(new Uint8Array([40, 36, 32, 255]), 1, 1));
  blankTex.needsUpdate = true;
  const cardGeo = track(new THREE.PlaneGeometry(TILE_W * CAGE_CARD, TILE_H * CAGE_CARD));
  const cageCards = Array.from({ length: CAGE_N }, (_, i) => {
    const sat = { value: 0.5 };
    const mat = track(
      new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveIntensity: 0.6, emissiveMap: blankTex, roughness: 0.32, metalness: 0, side: THREE.DoubleSide }),
    );
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uCardSat = sat;
      sh.fragmentShader =
        'uniform float uCardSat;\n' +
        sh.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          [
            '#ifdef USE_EMISSIVEMAP',
            '  vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );',
            '  float cl = dot(emissiveColor.rgb, vec3(0.299, 0.587, 0.114));',
            '  emissiveColor.rgb = mix(vec3(cl) * vec3(1.0, 0.95, 0.88), emissiveColor.rgb, uCardSat);',
            '  totalEmissiveRadiance *= emissiveColor.rgb;',
            '#endif',
          ].join('\n'),
        );
    };
    mat.customProgramCacheKey = () => 'cage-card';
    const mesh = new THREE.Mesh(cardGeo, mat);
    cageRig.add(mesh);
    return { mesh, mat, sat, entrant: false, i };
  });
  // 레일(두 장마다 금 막대 두 줄)과 받침. 레일 모양은 카드 자리를 잰 뒤에 만든다
  const railMeshes: THREE.Mesh[] = [];
  const pedestals = [0, 1].map(() => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(boxGeo, stoneBlack);
    const top = new THREE.Mesh(boxGeo, goldEdge);
    const stop = new THREE.Mesh(boxGeo, goldEdge);
    g.add(body, top, stop);
    cageRig.add(g);
    return { g, body, top, stop };
  });
  let railKey = '';
  const railPaths: THREE.CatmullRomCurve3[] = [];
  // 케이지 빛: 위 앞에서 내리꽂는 강한 키 + 케이지 속 따뜻한 점광(카드와 살 안쪽을 밝힌다) + 뒤 역광
  const cageKey = new THREE.SpotLight(0xffe4b8, 0, 60, 0.42, 0.45, 1.2);
  cageKey.position.set(0, 22, 13);
  cageKey.target.position.set(0, CAGE_Y, 0);
  scene.add(cageKey, cageKey.target);
  const cageCore = new THREE.PointLight(0xffc27a, 0, 10, 2);
  cageCore.position.set(0, CAGE_Y, 0);
  scene.add(cageCore);
  const cageRim = new THREE.SpotLight(0xffd59a, 0, 50, 0.5, 0.6, 1.2);
  cageRim.position.set(0, 14, -14);
  cageRim.target.position.set(0, CAGE_Y, 0);
  scene.add(cageRim, cageRim.target);

  // 벽 피사계 심도: 빛줄기·안개·금가루처럼 깊이를 쓰지 않는 반투명 물체는 깊이 그림에서 뺀다(안개 막의 깊이가 링·벽 초점을 흐트렸다)
  let noDepth: THREE.Object3D[] | null = null;
  {
    const render = bokeh.render.bind(bokeh);
    bokeh.render = (...args: Parameters<typeof bokeh.render>) => {
      if (noDepth === null) {
        const list: THREE.Object3D[] = [];
        scene.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.Material | undefined;
          if (m && !Array.isArray(m) && m.depthWrite === false) list.push(o);
        });
        noDepth = list;
      }
      const was = noDepth.map((o) => o.visible);
      for (const o of noDepth) o.visible = false;
      render(...args);
      noDepth.forEach((o, i) => (o.visible = was[i]));
    };
  }

  interface Arrive {
    pos: THREE.Vector3;
    look: THREE.Vector3;
    n: THREE.Vector3;
    right: THREE.Vector3;
    slot: THREE.Vector3;
    quat: THREE.Quaternion;
  }
  interface Launch {
    kind: LaunchKind;
    tl: LaunchTimeline;
    hooks: LaunchHooks;
    at: number;
    raw: number;
    lt: number;
    pairAt: number | null;
    from: { pos: THREE.Vector3; look: THREE.Vector3 };
    macro: Macro | null;
    macroEnd: { pos: THREE.Vector3; look: THREE.Vector3 } | null;
    /** 두 칸 자리가 정해졌다(카드 rect를 읽은 뒤) */
    slot: THREE.Vector3 | null;
    /** 두 칸 가운데 벽 칸 위치(소수 칸)와 비울 반폭(칸) */
    col: number;
    hideCols: number;
    arrive: Arrive | null;
    phase: LaunchPhase | null;
    rotY: number;
    /** 첫 판 두 게임의 벽 번호(벽의 다른 자리에 또 나오지 않게) */
    banned: number[];
  }
  interface Macro {
    /** 표면 점·바깥 방향·수평 접선, 머리 가운데와 그 점까지 반지름 */
    p: THREE.Vector3;
    n: THREE.Vector3;
    t: THREE.Vector3;
    head: THREE.Vector3;
    r: number;
    /** 카메라 굴림(rad). 세로 화면은 곡면 경계가 대각선으로 지나가게 크게 */
    roll: number;
  }
  let L: Launch | null = null;
  const lPos = new THREE.Vector3();
  const lLook = new THREE.Vector3();
  const afRay = new THREE.Raycaster();
  const afCenter = new THREE.Vector2(0, 0);
  /** 매크로 심도(BokehPass aperture). 물러남이 이 값에서 이어 받는다 */
  const MACRO_APERTURE = 0.006;
  /** 매크로 동안 머리 거칠기(매끈하게: 반사선이 가늘게 선다). 0.2로 거칠게 하면 반사가 뿌연 얼룩이 됐다(v4 시험) */
  const MACRO_ROUGH = 0.09;
  const mTmp = new THREE.Matrix4();
  const v2Tmp = new THREE.Vector2();

  /** 벽이 밝아지는 배율: 트로피가 화면을 떠나기 전에 먼저 올린다(초점 밝기가 떨어지지 않게) */
  function launchWallGain(l: Launch): number {
    if (CAGE_MODE) return 1;
    const k = l.kind === 'full' ? smoother(span(l.lt, l.tl.pullAt + 1.4, l.tl.gatherAt + 0.6)) : smoother(span(l.lt, 0, 0.6));
    return 1 + 2.4 * k;
  }
  /** 벽 포스터가 색을 되찾는 진행(0~1). 회색 필터가 아니라 어두운 방: 색은 그대로 두고 빛만 낮다 */
  function launchColor(l: Launch): number {
    if (CAGE_MODE) return 0;
    return l.kind === 'full' ? smoother(span(l.lt, l.tl.pullAt + 1.4, l.tl.gatherAt + 1.2)) : smoother(span(l.lt, 0, 0.6));
  }
  /** 두 칸에 빛이 모이는 진행(0~1). 정지 때 다 모인다 */
  function launchGather(l: Launch): number {
    if (CAGE_MODE) return smoother(span(l.lt, l.tl.arriveAt - 0.6, l.tl.arriveAt));
    return smoother(span(l.lt, l.tl.gatherAt, l.tl.poolAt + 0.3));
  }

  /** 트로피 머리(꿀붕이) 표면의 한 점·바깥 방향·수평 접선. 볼 정면이 아니라 스카프 쪽 굴곡(오목한 어둠과 밝은 테가 함께 보이게) */
  function computeMacro(): Macro {
    const box = new THREE.Box3();
    for (const m of headMeshes) box.expandByObject(m);
    const c = box.isEmpty() ? new THREE.Vector3(0, STAGE_TOP + trophySize.h * 0.88, 0) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? 1.6 : box.getSize(new THREE.Vector3()).length();
    const portrait = fovScale > 1;
    // 정수리 앞 오른쪽의 매끈한 둥근 면(스카프 홈은 화면 대부분이 그늘이었다)
    const dir = (portrait ? new THREE.Vector3(0.45, 0.5, 0.74) : new THREE.Vector3(0.5, 0.42, 0.76)).normalize();
    const rc = new THREE.Raycaster(c.clone().addScaledVector(dir, size * 2), dir.clone().negate());
    const hit = headMeshes.length > 0 ? rc.intersectObjects(headMeshes, false)[0] : undefined;
    const p = hit ? hit.point.clone() : c.clone().addScaledVector(dir, size * 0.3);
    const n = p.clone().sub(c).normalize();
    const t = new THREE.Vector3().crossVectors(UP, n).normalize();
    return { p, n, t, head: c, r: Math.max(0.2, p.distanceTo(c)), roll: portrait ? 0.62 : 0.14 };
  }

  /** 매크로 카메라 높이(머리 반지름 배)와 경계 아래로 내려다보는 각. v3(0.16·7°)는 데스크톱에서 곡면이 화면 55%였다 */
  const MACRO_HEIGHT = 0.13;
  const MACRO_DIP_DEG = { wide: 20, portrait: 10 };
  const mAxis = new THREE.Vector3();
  const mV = new THREE.Vector3();
  const mT = new THREE.Vector3();
  const mN = new THREE.Vector3();
  const mHit = new THREE.Vector3();
  const mRay = new THREE.Raycaster();
  /** 매크로 카메라(u: 매크로 시작 뒤 초). 표면에서 반지름의 0.16배 떠서, 곡면 경계가 화면 위 15%쯤에 걸리게 내려다본다
   *  (화면 가운데 시선이 표면과 약 20°로 만난다). 머리 둘레를 아주 느리게 돌아 반사선이 화면을 1초에 1/4폭쯤 흐른다 */
  function macroPoseAt(m: Macro, u0: number, out: THREE.Vector3, look: THREE.Vector3) {
    const u = Math.min(Math.max(u0, 0), 9);
    const h = m.r * MACRO_HEIGHT;
    // 머리 둘레 회전축: 표면 점에서 위쪽(법선에 수직인 성분)
    mAxis.copy(UP).addScaledVector(m.n, -m.n.dot(UP)).normalize();
    const phi = -0.16 + u * 0.085;
    mV.copy(m.p).sub(m.head).applyAxisAngle(mAxis, phi).normalize();
    // 머리는 공이 아니라서 그 방향의 실제 표면을 쏴서 찾는다(반지름으로 놓으면 카메라가 머리 속에 들어가 검은 화면이 됐다)
    mRay.set(mHit.copy(m.head).addScaledVector(mV, m.r * 3), mV.clone().negate());
    const hit = headMeshes.length > 0 ? mRay.intersectObjects(headMeshes, false)[0] : undefined;
    if (hit && hit.face) {
      mHit.copy(hit.point);
      mN.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
      if (mN.dot(mV) < 0.2) mN.copy(mV);
    } else {
      mHit.copy(m.head).addScaledVector(mV, m.r);
      mN.copy(mV);
    }
    mT.crossVectors(UP, mN).normalize();
    out.copy(mHit).addScaledVector(mN, h).addScaledVector(mAxis, -u * m.r * 0.012);
    const dip = Math.acos(m.r / (m.r + h));
    const beta = dip + THREE.MathUtils.degToRad(fovScale > 1 ? MACRO_DIP_DEG.portrait : MACRO_DIP_DEG.wide);
    look.copy(out).addScaledVector(mT, Math.cos(beta)).addScaledVector(mN, -Math.sin(beta));
  }
  /** 매크로 카메라 자세(굴림 포함)를 카메라에 바로 놓는다 */
  function setMacroCamera(m: Macro, u: number) {
    macroPoseAt(m, u, lPos, lLook);
    camera.position.copy(lPos);
    camera.lookAt(lLook);
    camera.rotateZ(m.roll);
    camera.updateMatrixWorld();
  }

  /** 띠 조명 하나를 그 시각 카메라에서 화면 한 점(ndc)에 반사선이 서도록 놓는다(표면 법선으로 시선을 반사한 쪽).
   *  ndc[1] > 1이면 x = ndc[0] 세로줄을 위에서 내려오며 처음 닿는 곳(곡면 경계, 테) */
  function placeStrip(l: Launch, k: number, u: number, ndc: [number, number], dist: number, size: [number, number] = [0.03, 24]) {
    const m = l.macro!;
    setMacroCamera(m, u);
    const s = strips[k];
    let hit: THREE.Intersection | undefined;
    if (ndc[1] > 1) {
      for (let y = 0.98; y > -0.95 && !hit; y -= 0.02) {
        afRay.setFromCamera(v2Tmp.set(ndc[0], y), camera);
        hit = afRay.intersectObjects(headMeshes, false)[0];
      }
    } else {
      afRay.setFromCamera(v2Tmp.set(ndc[0], ndc[1]), camera);
      hit = afRay.intersectObjects(headMeshes, false)[0];
    }
    if (!hit || !hit.face) {
      s.position.set(0, -60, 0);
      return;
    }
    const nrm = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const r = afRay.ray.direction.clone().reflect(nrm);
    s.position.copy(hit.point).addScaledVector(r, dist * m.r);
    // 긴 변은 화면 세로(카메라 위 방향)에 맞춘다: 반사선이 옆으로 흐르며 세로줄로 선다
    s.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    s.lookAt(hit.point);
    s.width = size[0] * m.r;
    s.height = size[1] * m.r;
  }

  /** 두 칸 자리·도착 자리: 대결 카드 rect(px)에서 벽 안 두 칸 배치와 카메라 자세를 푼다(lib/awards/launch pairLayout·cardPlacement) */
  function computeArrive(l: Launch) {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const got = l.hooks.cards();
    const rectH = Math.min(h * 0.53, 440);
    const rectW = rectH * 0.75;
    const rects = got ?? {
      a: { left: w / 2 - 38 - rectW, top: h * 0.56 - rectH / 2, width: rectW, height: rectH },
      b: { left: w / 2 + 38, top: h * 0.56 - rectH / 2, width: rectW, height: rectH },
    };
    const tiles = pairLayout(rects.a, rects.b, TILE_H);
    const a = PAIR_ANGLE;
    const slot = new THREE.Vector3(Math.sin(a) * wallR, ROW1_Y, -Math.cos(a) * wallR);
    const n = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const right = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const colW = (wallR * WALL_SPAN) / wallCols;
    l.col = pairColumn(wallCols, WALL_SPAN, a);
    l.hideCols = Math.max(...tiles.map((t) => Math.abs(t.dx) + t.w / 2)) / colW + 0.5;
    tiles.forEach((t, k) => {
      const s = pairSlots[k];
      const r = k === 0 ? rects.a : rects.b;
      s.mesh.position.copy(slot).addScaledVector(right, t.dx).addScaledVector(UP, t.dy).addScaledVector(n, 0.03);
      s.mesh.rotation.set(0, -a, 0);
      s.mesh.scale.set(t.w, t.h, 1);
      s.box.position.copy(slot).addScaledVector(right, t.dx).addScaledVector(UP, t.dy).addScaledVector(n, -0.01);
      s.box.rotation.set(0, -a, 0);
      s.box.scale.set(t.w - 0.04, t.h - 0.04, 0.07);
      s.u.uRound.value.set(4 / r.width, 4 / r.height);
      // 카드 모양에 맞춰 그림 자르기(object-fit: cover와 같게). 현장 사진은 3:4 칸 가운데 16:9 띠(바탕판은 카드와 같은 색)
      const ar = r.width / r.height;
      if (s.img !== null && Math.abs(ar - s.ar) > 0.002) {
        s.ar = ar;
        // 현장 사진은 대결 카드(AwardArt .artShot)와 같은 자르기: 16:9 틀에 cover(위아래 검은 띠만 잘린다)
        const c = coverCrop(s.img.width ?? 0, s.img.height ?? 0, s.photo ? PHOTO_ASPECT : ar);
        s.u.uXf.value.set(c.repeatX, c.repeatY, c.offsetX, c.offsetY);
        const band = s.photo ? Math.min(1, ar / PHOTO_ASPECT) : 1;
        s.u.uBand.value.set(0.5 - band / 2, 0.5 + band / 2);
      }
      // 스포트라이트: 칸 위 높고 깊은 자리에서 내려 비춘다(정면 가까이 두면 매끈한 포스터 위쪽에 하얀 정반사 띠가 섰다, v2 모바일)
      const target = slot.clone().addScaledVector(right, t.dx).addScaledVector(UP, t.dy).add(wall.position);
      pairSpots[k].position.copy(target).addScaledVector(n, 5.5).addScaledVector(UP, 7.5).addScaledVector(right, t.dx * 0.4);
      pairSpots[k].target.position.copy(target).addScaledVector(UP, -0.25);
      pairSpots[k].angle = Math.atan((Math.max(t.w, t.h) * 0.72) / 9.3);
    });
    // 카메라: 카드 a가 그 자리(px)에 꼭 맞는 거리·비킴(정면, 수평)
    const fov = FOV_WIDE * fovScale;
    const pa = cardPlacement(rects.a, { width: w, height: h }, fov, TILE_H);
    const ta = slot.clone().addScaledVector(right, tiles[0].dx).addScaledVector(UP, tiles[0].dy).add(wall.position).addScaledVector(n, 0.03);
    const pos = ta.addScaledVector(n, pa.distance).addScaledVector(right, -pa.right).addScaledVector(UP, -pa.up);
    const fwd = n.clone().negate();
    mTmp.lookAt(pos, pos.clone().add(fwd), UP);
    const quat = new THREE.Quaternion().setFromRotationMatrix(mTmp);
    l.slot = slot.clone().add(wall.position);
    l.arrive = { pos, look: pos.clone().addScaledVector(fwd, 10), n, right, slot: l.slot, quat };
  }

  const six = () => [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3());
  const posCurve = new THREE.CatmullRomCurve3(six(), false, 'centripetal');
  const lookCurve = new THREE.CatmullRomCurve3(six(), false, 'centripetal');

  /** 이동 경로 6점(lib/awards/launch travelKnots가 각 점에 닿는 시각을 정한다).
   *  첫 방문: 매크로 끝 → 물러남 → 트로피 전체(넓은 화면, 트로피·링 오른쪽 바깥) → 거의 제자리에서 고개를 벽으로(트로피·링이 함께 화면 왼쪽 밖으로)
   *  → 벽 앞 → 두 칸. 고개를 돌리는 동안 카메라가 거의 서 있어 가까운 트로피가 휙 쓸리지 않는다(v2 7.3~7.6초) */
  function travelCurves(l: Launch, A: Arrive) {
    const portrait = fovScale > 1;
    const P = posCurve.points;
    const K = lookCurve.points;
    const trophyMid = new THREE.Vector3(0, STAGE_TOP + trophySize.h * 0.55, 0);
    const approach = A.pos.clone().addScaledVector(A.n, 4.5).addScaledVector(A.right, 1.6).addScaledVector(UP, 0.4);
    const nearSlot = A.slot.clone().addScaledVector(A.right, -1.2);
    if (l.kind === 'full' && l.macro !== null && l.macroEnd !== null) {
      const m = l.macro;
      const wide = portrait ? new THREE.Vector3(8.4, 7.0, 15.5) : new THREE.Vector3(10, 6.8, 12);
      P[0].copy(l.macroEnd.pos);
      P[1].copy(l.macroEnd.pos).addScaledVector(m.n, 1.7).addScaledVector(UP, 0.15).add(new THREE.Vector3(1.4, 0, 0.6));
      P[2].copy(wide);
      // 고개를 돌리는 동안: 앞으로 조금, 벽 쪽(오른쪽)으로 조금만
      P[3].copy(wide).add(new THREE.Vector3(1.2, -0.3, -1.4));
      P[4].copy(approach);
      P[5].copy(A.pos);
      K[0].copy(l.macroEnd.look);
      K[1].copy(m.p);
      K[2].copy(trophyMid).lerp(nearSlot, 0.15);
      K[3].copy(nearSlot).addScaledVector(A.right, 1.2);
      K[4].copy(nearSlot).lerp(A.look, 0.5);
      K[5].copy(A.look);
    } else {
      // 재방문: 지금 자리에서 오른쪽으로 비스듬히 물러나며 벽 쪽으로 고개를 고르게 돌린다
      const f = l.from;
      P[0].copy(f.pos);
      P[1].copy(f.pos).lerp(new THREE.Vector3(6.5, 6.0, 15), 0.5);
      P[2].copy(new THREE.Vector3(8.5, 6.2, 11));
      P[3].copy(new THREE.Vector3(9.4, 6.0, 6));
      P[4].copy(approach);
      P[5].copy(A.pos);
      K[0].copy(f.look);
      K[1].copy(f.look).lerp(nearSlot, 0.3);
      K[2].copy(f.look).lerp(nearSlot, 0.62);
      K[3].copy(nearSlot);
      K[4].copy(nearSlot).lerp(A.look, 0.5);
      K[5].copy(A.look);
    }
  }

  /** 출발 카메라·조명. 카메라를 잡았으면 true(평소 placeCamera를 건너뛴다) */
  function applyLaunch(t: number): boolean {
    const l = L;
    if (l === null) return false;
    const tl = l.tl;
    l.raw = t - l.at;
    l.lt = launchClock(l.raw, l.pairAt, tl);
    const lt = l.lt;
    const phase = launchPhase(lt, tl);
    if (phase !== l.phase) {
      l.phase = phase;
      l.hooks.onPhase(phase);
    }
    trophy.rotation.y = l.rotY;
    if (CAGE_MODE) return applyCage(l, lt);
    if (lt < tl.arriveAt || l.arrive === null) computeArrive(l);
    const portrait = fovScale > 1;
    const full = l.kind === 'full';

    // 빛줄기·안개·금가루는 객석 조명과 함께 내려간다(빛은 금속 표면의 반사와 실제 조명이 맡는다)
    // 매크로 컷 전에 다 꺼진다(v3는 컷 직후에도 빛줄기 잔상이 남아 보였다)
    const away = phase === 'cover' ? 1 - smoother(span(lt, 0, tl.macroAt * 0.7)) : 0;
    for (const b of beams) (b.mat.uniforms.strength as { value: number }).value *= away;
    dustMat.opacity *= away;
    for (const m of hazeMats) (m.uniforms.level as { value: number }).value *= away;
    const g = launchGather(l);
    if (bloom) bloom.strength = BRIGHTNESS.bloomStrength * (1 - g);

    // 두 칸: 벽 밝기 → 색·카드 밝기, 스포트라이트·뒤판 웅덩이. 정지 1.8~1.0초 전에 반사를 끈다(DOM 카드와 같은 면, 위쪽 정반사 띠 없음)
    const wallLevel = BRIGHTNESS.wallMax * 0.7 * launchWallGain(l);
    pairSlots.forEach((s, k) => {
      s.u.uLevel.value = wallLevel * (1 - g) + g;
      s.u.uSat.value = BRIGHTNESS.wallSat + (1 - BRIGHTNESS.wallSat) * Math.max(g, launchColor(l));
      s.u.uExact.value = g;
      s.u.uLift.value = Math.pow(s.lift, 2.2);
      s.u.uSpec.value = 1 - smoother(span(lt, tl.arriveAt - 1.8, tl.arriveAt - 1.0));
      pairSpots[k].intensity = 70 * g;
    });
    backingMat.color.copy(backingOn).multiplyScalar(g);

    if (phase === 'cover') {
      bokeh.enabled = false;
      // 객석 조명이 내려간다(공연 시작 전 암전). 장면은 그대로
      const k = 1 - 0.85 * span(lt, 0, tl.macroAt);
      for (const s of [key, poolSpot, pinSpot, back, fill, ...rims]) s.intensity *= k;
      edgeMat.color.multiplyScalar(k);
      haloMat.color.multiplyScalar(k);
      scene.environmentIntensity *= k;
      return false;
    }
    let aperture = 0;
    let focus = 10;
    let maxblur = 0.008;
    /** 직접 조명·환경 반사·링 배율 */
    let lightK = 1;
    let envK = 1;
    let ringK = 1;
    let roll = 0;
    let near = 0.1;
    for (const s of strips) s.intensity = 0;
    if (phase === 'macro' || (full && l.macro !== null && lt < tl.pullAt + 2.2)) {
      if (l.macro === null) {
        l.macro = computeMacro();
        // 비트별 반사선 자리(그 비트 시각의 카메라에서 본 화면 위치): 테(곡면 경계) → 반사선 1 → 반사선 2
        const lift = portrait ? 0.15 : 0;
        placeStrip(l, 2, tl.beats[0] - tl.macroAt + 0.3, [0.1 + lift, 2], 2.2);
        placeStrip(l, 0, tl.beats[1] - tl.macroAt + 0.3, [0.05, 0.25 + lift], 2.0);
        placeStrip(l, 1, tl.beats[2] - tl.macroAt + 0.3, [-0.12, -0.35 + lift], 2.0);
        // 넓고 어두운 조명판 하나: 곡면 전체에 낮은 금빛 결(형태가 읽히게). 반사선보다 훨씬 약하다
        placeStrip(l, 3, tl.beats[0] - tl.macroAt, [-0.45, -0.1 + lift], 5, [4, 10]);
      }
      const m = l.macro;
      // 빛 예산은 lib/awards/launch macroLevels(어두운 광택 금: 깊은 그늘 + 가는 반사선, 오르기만)
      const mk = macroLevels(l.raw, tl);
      const out = phase === 'macro' ? 0 : smoother(span(lt, tl.pullAt, tl.pullAt + 1.4));
      const SL = MACRO_LIGHT.strip;
      // 반사선은 위 조명이 다 오를 때까지 천천히 물러난다(물러나는 첫 순간 화면이 한 번 꺼졌다 켜지지 않게)
      const keep = 1 - smoother(span(lt, tl.pullAt, tl.pullAt + 2.0));
      strips[2].intensity = SL * mk.rim * keep;
      strips[0].intensity = SL * mk.line1 * keep;
      strips[1].intensity = SL * mk.line2 * keep;
      strips[3].intensity = SL * mk.sheen * keep;
      goldKkul.roughness = 0.08 + 0.42 * out;
      if (headMat) headMat.mat.roughness = MACRO_ROUGH + (headMat.rough - MACRO_ROUGH) * out;
      goldKkul.clearcoat = 0.0001 + 0.6 * (1 - out);
      grain.value = 0.035 * (1 - out);
      tipLight.intensity = 0;
      roll = m.roll * (1 - smoother(span(lt, tl.pullAt, tl.pullAt + 1.6)));
      near = 0.01 + 0.09 * smoother(span(lt, tl.pullAt, tl.pullAt + 1.2));
      if (phase === 'macro') {
        // 초점: 화면 가운데에 걸린 표면 띠만 또렷하게(실제 매크로 렌즈의 얕은 심도), 앞(아래)·뒤(경계)는 흐리게
        setMacroCamera(m, l.raw - tl.macroAt);
        afRay.setFromCamera(afCenter, camera);
        const hit = afRay.intersectObjects(headMeshes, false)[0];
        focus = hit ? hit.distance : lPos.distanceTo(m.p);
        // 심도는 얕게만: 흐림이 가는 반사선을 넓은 빛 얼룩으로 번지게 했다(v3 2.5~5초 왼쪽 절반이 하얗게)
        aperture = MACRO_APERTURE;
        maxblur = 0.004;
        // 어둠에서 윤곽 먼저: 위 조명은 끄고, 넷째 비트에 머리 뒤 역광만
        lightK = 0;
        // 환경 반사(어두운 방 + 길쭉한 조명판)가 비트마다 한 단씩: 곡면 전체에 금빛 결이 차오른다(내려가지 않는다)
        envK = mk.env;
        ringK = 0.04;
      }
      if (l.macroEnd === null && phase !== 'macro') l.macroEnd = { pos: lPos.clone(), look: lLook.clone() };
    }
    if (phase === 'macro') {
      for (const s of [key, poolSpot, pinSpot, fill, ...rims]) s.intensity = 0;
      back.intensity = 0;
      tipLight.position.copy(l.macro!.head).addScaledVector(l.macro!.n, -1.6).addScaledVector(UP, 0.9);
      tipLight.intensity = macroLevels(l.raw, tl).back;
      edgeMat.color.multiplyScalar(0);
    } else {
      const A = l.arrive!;
      if (full && l.macroEnd === null) l.macroEnd = { pos: camera.position.clone(), look: lLook.clone() };
      travelCurves(l, A);
      const e = knotProgress(lt, travelKnots(tl, l.kind));
      posCurve.getPoint(e, lPos);
      lookCurve.getPoint(e, lLook);
      // 무대 조명은 트로피 전체가 화면에 들어온 뒤(lightsAt)에 천천히 오른다(머리가 화면을 채운 채 밝아지지 않게)
      const up = full ? smoother(span(lt, tl.lightsAt, tl.lightsAt + 2.2)) : 1;
      if (full) {
        // 매크로(위 조명 0)에서 이어 받는다: 물러나는 첫 순간 위 조명 반사가 한꺼번에 켜져 번쩍였다(v3 5.0초)
        lightK = 0.03 * smoother(span(lt, tl.pullAt, tl.pullAt + 1.4)) + 0.22 * up;
        envK = 0.08 + 0.3 * up;
        tipLight.intensity = MACRO_LIGHT.back * (1 - smoother(span(lt, tl.pullAt, tl.lightsAt + 1)));
        // 초점: 트로피를 따라가다가 고개를 벽으로 돌리며 포스터로(가까운 트로피·링은 흐린 전경이 된다). 도착 때 심도 0
        const head = l.macro?.head ?? trophyFocus;
        const dHead = lPos.distanceTo(head);
        const dSlot = lPos.distanceTo(A.slot);
        const f = smoother(span(lt, tl.focusAt, tl.focusEnd));
        focus = dHead * (1 - f) + dSlot * f;
        aperture = MACRO_APERTURE * (1 - smoother(span(lt, tl.pullAt, tl.pullAt + 1.6))) + 0.004 * (1 - smoother(span(lt, tl.focusEnd + 0.8, tl.poolAt)));
        maxblur = 0.006 + 0.004 * smoother(span(lt, tl.pullAt, tl.pullAt + 1.6));
      } else {
        lightK = 0.5;
        tipLight.intensity = 0;
        grain.value = 0;
      }
      // 링: 트로피와 함께 화면을 나가는 동안 무대 조명과 함께 물러난다(혼자 남아 선으로 읽히지 않게)
      ringK = full ? (0.04 + 0.56 * up) * (1 - 0.7 * smoother(span(lt, tl.lightsAt + 0.6, tl.focusEnd))) : 1 - 0.7 * smoother(span(lt, 0, 1.0));
      // 모바일: 무대 앞 바닥에 둥근 빛 웅덩이가 화면 아래를 크게 차지했다 → 위 조명을 낮춘다
      if (portrait) poolSpot.intensity *= 0.3;
      // 두 칸에 조명이 모이면 트로피 쪽 조명은 물러난다(화면 밖)
      if (g > 0) for (const s of [key, poolSpot, pinSpot, back, ...rims]) s.intensity *= 1 - 0.7 * g;
    }
    if (lightK < 1) {
      for (const s of [key, poolSpot, pinSpot, back, fill, ...rims]) s.intensity *= lightK;
      edgeMat.color.multiplyScalar(lightK);
    }
    haloMat.color.multiplyScalar(ringK);
    scene.environmentIntensity *= envK;
    bokeh.enabled = aperture > 0.0002;
    const u = bokeh.uniforms as Record<string, { value: number }>;
    u.focus.value = focus;
    u.aperture.value = aperture;
    u.maxblur.value = maxblur;
    if (Math.abs(camera.near - near) > 1e-4) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(lPos);
    if (lt >= tl.arriveAt) {
      camera.position.copy(l.arrive!.pos);
      camera.quaternion.copy(l.arrive!.quat);
    } else {
      camera.lookAt(lLook);
      if (roll !== 0) camera.rotateZ(roll);
    }
    smoothPos.copy(camera.position);
    smoothLook.copy(lLook);
    const fov = FOV_WIDE * fovScale;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    return true;
  }
  const trophyFocus = new THREE.Vector3(0, STAGE_TOP + 3.2, 0);

  function newLaunch(kind: LaunchKind, hooks: LaunchHooks): Launch {
    return {
      kind,
      tl: LAUNCH_TIMELINES[kind],
      hooks,
      at: lastT,
      raw: 0,
      lt: 0,
      pairAt: null,
      from: { pos: camera.position.clone(), look: smoothLook.clone() },
      macro: null,
      macroEnd: null,
      slot: null,
      col: 0,
      hideCols: 0,
      arrive: null,
      phase: null,
      rotY: trophy.rotation.y,
      banned: [],
    };
  }
  /** 출발 상태를 걷고 평소 무대로 */
  function resetLaunch() {
    camera.near = 0.1;
    camera.updateProjectionMatrix();
    for (const w of wallTiles) w.item = -2;
    L = null;
    bokeh.enabled = false;
    goldKkul.roughness = 0.5;
    goldKkul.clearcoat = 0.0001;
    if (headMat) headMat.mat.roughness = headMat.rough;
    grain.value = 0;
    tipLight.intensity = 0;
    for (const s of strips) s.intensity = 0;
    for (const s of pairSpots) s.intensity = 0;
    backingMat.color.setScalar(0);
    for (const s of pairSlots) {
      s.mesh.position.set(0, -30, 0);
      s.box.position.set(0, -30, 0);
    }
    if (bloom) bloom.strength = BRIGHTNESS.bloomStrength;
    resetCage();
  }

  // ── D3-03 추첨 케이지 동작(시각은 lib/awards/launch CAGE) ──
  const CAGE_MODE = true as boolean;
  const cageCenter = new THREE.Vector3(0, CAGE_Y, 0);
  const cTmp = new THREE.Vector3();
  const cTmp2 = new THREE.Vector3();
  const cQ = new THREE.Quaternion();
  const cQ2 = new THREE.Quaternion();
  const camIdentity = new THREE.Quaternion();
  interface CageTarget {
    center: THREE.Vector3;
    bottom: THREE.Vector3;
    w: number;
    h: number;
  }
  /** 대결 카드 rect(px) → 고정 카메라 앞 두 카드 자리(월드) */
  function computeCageTargets(l: Launch): CageTarget[] {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const got = l.hooks.cards();
    const rectH = Math.min(h * 0.53, 440);
    const rectW = rectH * 0.75;
    const rects = got ?? {
      a: { left: w / 2 - 38 - rectW, top: h * 0.56 - rectH / 2, width: rectW, height: rectH },
      b: { left: w / 2 + 38, top: h * 0.56 - rectH / 2, width: rectW, height: rectH },
    };
    const tiles = pairLayout(rects.a, rects.b, TILE_H);
    const pa = cardPlacement(rects.a, { width: w, height: h }, FOV_WIDE * fovScale, TILE_H);
    const ca = CAGE_CAM.clone().add(new THREE.Vector3(pa.right, pa.up, -pa.distance));
    return tiles.map((t, k) => {
      const s = pairSlots[k];
      const r = k === 0 ? rects.a : rects.b;
      s.u.uRound.value.set(4 / r.width, 4 / r.height);
      const ar = r.width / r.height;
      if (s.img !== null && Math.abs(ar - s.ar) > 0.002) {
        s.ar = ar;
        const c = coverCrop(s.img.width ?? 0, s.img.height ?? 0, s.photo ? PHOTO_ASPECT : ar);
        s.u.uXf.value.set(c.repeatX, c.repeatY, c.offsetX, c.offsetY);
        const band = s.photo ? Math.min(1, ar / PHOTO_ASPECT) : 1;
        s.u.uBand.value.set(0.5 - band / 2, 0.5 + band / 2);
      }
      const center = ca.clone().add(new THREE.Vector3(t.dx - tiles[0].dx, t.dy - tiles[0].dy, 0));
      return { center, bottom: center.clone().add(new THREE.Vector3(0, -t.h / 2, 0)), w: t.w, h: t.h };
    });
  }
  /** 레일 곡선(카드 앞 모서리가 지나는 길)과 레일 막대·받침을 카드 자리에 맞춰 만든다 */
  function buildRails(targets: CageTarget[]) {
    const key = targets.map((t) => `${t.bottom.x.toFixed(1)},${t.bottom.y.toFixed(1)},${t.bottom.z.toFixed(1)},${t.w.toFixed(1)}`).join('|');
    if (key === railKey) return;
    railKey = key;
    for (const m of railMeshes) {
      m.geometry.dispose();
      cageRig.remove(m);
    }
    railMeshes.length = 0;
    railPaths.length = 0;
    const start = chuteMouth.clone().add(new THREE.Vector3(0, -0.55, 0.35));
    targets.forEach((t, k) => {
      const B = t.bottom;
      const path = new THREE.CatmullRomCurve3(
        [
          start.clone().add(new THREE.Vector3(B.x * 0.08, 0, 0)),
          new THREE.Vector3(B.x * 0.55, start.y * 0.45 + B.y * 0.55 + 0.1, start.z * 0.4 + (B.z - 2.4) * 0.6),
          B.clone().add(new THREE.Vector3(0, 0.02, -2.4)),
          B.clone(),
        ],
        false,
        'centripetal',
      );
      railPaths[k] = path;
      for (const side of [-1, 1]) {
        const pts: THREE.Vector3[] = [];
        for (let j = 0; j <= 40; j++) {
          const u = j / 40;
          const E = path.getPoint(u);
          const T = path.getTangent(u);
          const right = new THREE.Vector3().crossVectors(UP, T).normalize();
          const N = new THREE.Vector3().crossVectors(T, right);
          const sc = railScale(u);
          pts.push(E.addScaledVector(right, side * t.w * 0.5 * sc * 0.82).addScaledVector(N, -0.06).addScaledVector(T, -t.h * sc * 0.5 * (j === 0 ? 0 : 0)));
        }
        const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.05, 8, false);
        const m = new THREE.Mesh(g, goldEdge);
        cageRig.add(m);
        railMeshes.push(m);
      }
      const p = pedestals[k];
      p.g.position.copy(B);
      p.body.scale.set(t.w + 0.3, 0.32, 0.7);
      p.body.position.set(0, -0.2, 0.15);
      p.top.scale.set(t.w + 0.36, 0.05, 0.76);
      p.top.position.set(0, -0.025, 0.15);
      p.stop.scale.set(t.w + 0.3, 0.22, 0.09);
      p.stop.position.set(0, 0.09, 0.45);
    });
  }
  /** 레일 위 카드 배율: 배출구에서 케이지 카드 크기, 받침에 닿기 전에 제 크기 */
  function railScale(u: number): number {
    return CAGE_CARD + (1 - CAGE_CARD) * smootherstepK(Math.min(1, u / 0.75));
  }
  function smootherstepK(x: number): number {
    const k = Math.min(1, Math.max(0, x));
    return k * k * k * (k * (k * 6 - 15) + 10);
  }
  /** 레일 위 누운 카드 자세: 그림 아래 모서리가 앞(카메라 쪽), 그림 면이 위 */
  function lyingQuat(path: THREE.CatmullRomCurve3, u: number, out: THREE.Quaternion) {
    const T = path.getTangent(Math.min(1, Math.max(0, u)));
    const right = cTmp.crossVectors(UP, T).normalize();
    const N = cTmp2.crossVectors(T, right);
    const m = mTmp.makeBasis(right, T.clone().negate(), N);
    return out.setFromRotationMatrix(m);
  }
  function setPair(k: number, center: THREE.Vector3, q: THREE.Quaternion, w: number, h: number) {
    const s = pairSlots[k];
    s.mesh.position.copy(center).sub(wall.position);
    s.mesh.quaternion.copy(q);
    s.mesh.scale.set(w, h, 1);
    const n = cTmp.set(0, 0, 1).applyQuaternion(q);
    s.box.position.copy(center).sub(wall.position).addScaledVector(n, -0.045);
    s.box.quaternion.copy(q);
    s.box.scale.set(Math.max(0.01, w - 0.04), Math.max(0.01, h - 0.04), 0.07);
  }

  function applyCage(l: Launch, lt: number): boolean {
    const C = CAGE;
    const raw = l.raw;
    const portrait = fovScale > 1;
    bokeh.enabled = false;
    const targets = computeCageTargets(l);
    if (lt < C.dropAt) buildRails(targets);

    // 0~1.0: 트로피가 가라앉고 케이지(배출구·레일·받침 포함)가 올라온다
    const sinkT = smoother(span(lt, 0, 0.85));
    trophy.position.y = STAGE_TOP - 9.5 * sinkT * sinkT;
    contactShadow.visible = sinkT < 0.3;
    const rise = smoother(span(lt, 0.1, 1.0));
    cageRig.position.y = CAGE_SINK * (1 - rise);
    haloMat.color.multiplyScalar(1 - sinkT);

    // 회전(가속 → [대기 중에도 계속] → 감속 정지)
    const ang = C.speed * cageSpinTime(lt, raw);
    drum.rotation.x = ang;
    const pick = l.pairAt === null ? 0 : smoother(span(lt, C.pickFrom, C.pickTo));
    const toChute = smoother(span(lt, C.decelFrom + 0.2, C.dropAt));
    const inner = cTmp2.copy(cageCenter).addScaledVector(chuteDir, CAGE_R - 1.0);
    for (const c of cageCards) {
      const p = cageTumble(c.i, ang, c.entrant ? 0 : pick, c.entrant ? pick : 0, CAGE_R);
      c.mesh.position.set(p.x, p.y + CAGE_Y, p.z);
      c.mesh.rotation.set(p.rx, p.ry, p.rz);
      if (c.i < 2 && c.entrant) {
        // 멈출 즈음 두 장이 배출구 안쪽으로 모인다
        c.mesh.position.lerp(cTmp.copy(inner).add(new THREE.Vector3(c.i === 0 ? -0.3 : 0.3, c.i * 0.15, 0)), toChute);
        lyingQuat(railPaths[c.i] ?? new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]), 0, cQ);
        cQ2.setFromEuler(c.mesh.rotation);
        c.mesh.quaternion.copy(cQ2.slerp(cQ, toChute));
        c.mesh.visible = lt < C.dropAt + c.i * C.dropGap;
      } else c.mesh.visible = true;
      const on = c.entrant ? pick : 0;
      const off = c.entrant ? 0 : pick;
      c.sat.value = 0.45 + 0.55 * on - 0.45 * off;
      c.mat.emissiveIntensity = 1.1 + 1.6 * on - 0.9 * off;
    }
    // 배출 문
    const door = smoother(span(lt, C.doorFrom, C.doorTo));
    doorPivot.quaternion.copy(doorBaseQ).multiply(doorQ.setFromAxisAngle(xAxis, -1.9 * door));

    // 두 장: 배출구에서 떨어져 레일을 미끄러지고, 받침 턱에 부딪혀 일어선다
    const g = smoother(span(lt, C.arriveAt - 0.6, C.arriveAt));
    targets.forEach((t, k) => {
      const s = pairSlots[k];
      const path = railPaths[k];
      const t0 = C.dropAt + k * C.dropGap;
      const t1 = t0 + C.fall;
      const t2 = t1 + C.slide;
      const t3 = t2 + C.flip;
      const t4 = t3 + C.settle;
      s.u.uSat.value = 1;
      s.u.uLevel.value = 0.95 * (1 - g) + g;
      s.u.uExact.value = g;
      s.u.uLift.value = Math.pow(s.lift, 2.2);
      s.u.uSpec.value = 1 - smoother(span(lt, C.arriveAt - 0.8, C.arriveAt - 0.2));
      const stood = smoother(span(lt, t2, t3 + 0.2));
      pairSpots[k].position.copy(t.center).add(new THREE.Vector3(t.center.x * 0.3, 7.5, 5.5));
      pairSpots[k].target.position.copy(t.center).add(new THREE.Vector3(0, -0.25, 0));
      pairSpots[k].angle = Math.atan((Math.max(t.w, t.h) * 0.72) / 9.3);
      pairSpots[k].intensity = 110 * stood;
      if (path === undefined || lt < t0 || s.u.uHas.value < 0.5) {
        s.mesh.position.set(0, -30, 0);
        s.box.position.set(0, -30, 0);
        return;
      }
      if (lt < t1) {
        const x = span(lt, t0, t1);
        const from = cTmp2.copy(inner).add(new THREE.Vector3(k === 0 ? -0.3 : 0.3, k * 0.15, 0));
        const E = path.getPoint(0);
        lyingQuat(path, 0, cQ);
        const top = new THREE.Vector3(0, 1, 0).applyQuaternion(cQ);
        const to = E.addScaledVector(top, (t.h * CAGE_CARD) / 2);
        setPair(k, from.lerp(to, x * x), cQ, t.w * CAGE_CARD, t.h * CAGE_CARD);
        return;
      }
      if (lt < t2) {
        const x = span(lt, t1, t2);
        const u = x * x * (2 - x);
        const sc = railScale(u);
        lyingQuat(path, u, cQ);
        const top = new THREE.Vector3(0, 1, 0).applyQuaternion(cQ);
        setPair(k, path.getPoint(u).addScaledVector(top, (t.h * sc) / 2), cQ, t.w * sc, t.h * sc);
        return;
      }
      // 일어서기: 앞 모서리(받침 턱)를 축으로 누운 자세 → 선 자세, 지나쳤다가 돌아온다
      const f = Math.pow(span(lt, t2, t3), 1.4);
      lyingQuat(path, 1, cQ);
      cQ.slerp(camIdentity, f);
      const over = lt < t3 ? 0 : 0.13 * Math.sin(span(lt, t3, t4) * Math.PI) * (1 - 0.3 * span(lt, t3, t4));
      cQ.multiply(cQ2.setFromAxisAngle(xAxis, over));
      const top = new THREE.Vector3(0, 1, 0).applyQuaternion(cQ);
      setPair(k, t.bottom.clone().addScaledVector(top, t.h / 2), cQ, t.w, t.h);
    });
    backingMat.color.setScalar(0);

    // 빛: 트로피 쪽 빛은 물러나고, 케이지에 강한 위 키·속 점광·뒤 역광. 레일이 앞에서 금으로 빛나게 환경 반사를 올린다
    const lightUp = smoother(span(lt, 0.15, 1.0));
    for (const s of [key, poolSpot, pinSpot, back, ...rims]) s.intensity *= 1 - 0.85 * sinkT;
    tipLight.intensity = 0;
    const slideDim = smoother(span(lt, C.dropAt, C.arriveAt));
    cageKey.intensity = 70 * lightUp * (1 - 0.5 * slideDim);
    cageCore.intensity = (2.5 + 4 * pick) * lightUp * (1 - 0.6 * slideDim);
    cageRim.intensity = 90 * lightUp * (1 - 0.5 * slideDim);
    scene.environmentIntensity = 0.3 + 0.2 * lightUp;
    if (portrait) poolSpot.intensity *= 0.3;
    for (const b of beams) (b.mat.uniforms.strength as { value: number }).value *= 1 - 0.6 * lightUp;
    dustMat.opacity *= 1 - 0.5 * lightUp;
    if (bloom) bloom.strength = (BRIGHTNESS.bloomStrength + 0.05 * lightUp) * (1 - g);

    // 카메라: 지금 자리에서 0.9초에 고정 자세로(수평 정면), 그 뒤 움직이지 않는다
    const kc = smoother(span(lt, 0, 0.9));
    if (Math.abs(camera.near - 0.1) > 1e-4) {
      camera.near = 0.1;
      camera.updateProjectionMatrix();
    }
    if (kc < 1) {
      lPos.lerpVectors(l.from.pos, CAGE_CAM, kc);
      lLook.lerpVectors(l.from.look, cTmp.copy(CAGE_CAM).add(new THREE.Vector3(0, 0, -10)), kc);
      camera.position.copy(lPos);
      camera.lookAt(lLook);
    } else {
      lPos.copy(CAGE_CAM);
      lLook.copy(CAGE_CAM).add(new THREE.Vector3(0, 0, -10));
      camera.position.copy(CAGE_CAM);
      camera.quaternion.copy(camIdentity);
    }
    smoothPos.copy(camera.position);
    smoothLook.copy(lLook);
    const fov = FOV_WIDE * fovScale;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    return true;
  }
  /** 케이지 카드 그림: 대진이 오기 전에는 벽 포스터에서 아무거나, 오면 0·1번 = 첫 판 두 장, 나머지 대진 */
  function setCageCardTex(c: (typeof cageCards)[number], tex: THREE.Texture | null) {
    c.mat.emissiveMap = tex ?? blankTex;
  }
  function resetCage() {
    cageRig.position.y = CAGE_SINK;
    trophy.position.y = STAGE_TOP;
    contactShadow.visible = true;
    drum.rotation.x = 0;
    doorPivot.quaternion.copy(doorBaseQ);
    cageKey.intensity = 0;
    cageCore.intensity = 0;
    cageRim.intensity = 0;
    for (const c of cageCards) {
      c.entrant = false;
      c.mesh.visible = true;
    }
  }

  // ── 결과 장면 배치: ResultFrame(px) → 월드. 카메라는 수평으로 포스터를 정면에서 보고, 포스터가 frame 자리(높이·세로 위치)에
  //    오도록 거리·높이를 정한다. 링(중심 = 포스터 가운데)·트로피(링 꼭대기)·조명 과녁도 같은 값에서 나온다 ──
  let heroFrame: ResultFrame | null = opts.heroFrame ?? null;
  /** 트로피 모델 크기(그룹 배율 1): 높이·반폭. 모델을 읽으면 잰 값으로 바꾼다 */
  const trophySize = { h: 3.19 * TROPHY_GLB_SCALE, halfW: 0.9 };
  const heroCam = { y: heroY, z: HERO_Z + 18 };
  function applyHeroFrame() {
    if (!heroMode) return;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const f = heroFrame ?? resultFrame({ width: w, height: h, navH: w <= 640 ? 56 : 64, bodyH: w <= 640 ? 300 : 220, kickerW: 190 });
    const tanHalf = Math.tan(THREE.MathUtils.degToRad((FOV_WIDE * fovScale) / 2));
    // 카메라 거리는 무대 크기 기준(stageH: 3:4 포스터가 화면에서 차지할 높이). 'wide' 사진 칸도 벽·단은 같은 크기로 보인다
    const dist = (heroH * h) / (2 * f.stageH * tanHalf);
    const k = heroH / f.stageH; // 포스터 면에서 화면 1px의 월드 길이
    // 칸 크기: 3:4 포스터는 그대로, 'wide' 사진 칸은 frame 크기로(칸 = 그림)
    const cellW = f.posterW * k;
    const cellH = f.posterH * k;
    const wideCell = heroPhoto && f.posterH !== f.stageH;
    heroCY = wideCell ? STAGE_TOP + cellH / 2 + 0.06 : heroY;
    hero.position.y = heroCY;
    heroBacking?.scale.set(wideCell ? cellW / heroW : 1, wideCell ? cellH / heroH : 1, 1);
    heroFace?.scale.setScalar(wideCell ? cellW / heroW : 1);
    heroShadow?.scale.set(wideCell ? cellW / heroW : 1, 1, 1);
    const ndcY = 1 - (2 * (f.posterTop + f.posterH / 2)) / h;
    heroCam.y = heroCY - ndcY * dist * tanHalf;
    heroCam.z = HERO_Z + dist;
    ringRadius = f.ringR * k;
    ringCenter.set(0, heroCY, HERO_Z - 0.06);
    halo.position.copy(ringCenter);
    halo.scale.setScalar(ringRadius / 4.5);
    const s = (f.trophyH * k) / trophySize.h;
    trophy.scale.setScalar(s);
    trophy.position.set(0, heroCY + ringRadius - f.trophyH * k * TROPHY_SINK, HERO_Z - 0.06);
    ringGap.value = Math.asin(Math.min(1, (trophySize.halfW * s * 1.25) / ringRadius));
    trophyAim.set(0, trophy.position.y + f.trophyH * k * 0.55, trophy.position.z);
    key.target.position.copy(trophyAim);
    back.target.position.copy(trophyAim);
    for (const r of rims) r.target.position.copy(trophyAim);
    poolSpot.position.set(0, 21, HERO_Z + 1.2);
    poolSpot.target.position.set(0, STAGE_TOP, HERO_Z + 0.9);
    const beamTop = trophy.position.y + f.trophyH * k + HERO_BEAM_TOP_PX * k;
    for (const b of beams) {
      (b.mat.uniforms.topCut as { value: number }).value = beamTop;
      (b.mat.uniforms.topFade as { value: number }).value = HERO_BEAM_FADE_PX * k;
    }
  }

  /** 시각 t의 카메라 자리. 정면에서 한 번 짧게 다가가 4.4초에 멈춘다(글자는 그 뒤). 짧은 연출·완성 장면은 처음부터 최종 자리 */
  function cameraAt(t: number, out: THREE.Vector3, look: THREE.Vector3): number {
    const k = intro === 'full' ? smootherstep((t - 0.3) / 3.6) : 1; // 링이 그려지는 동안 다가가 3.9초에 멈춘다
    out.set(0, 4.95, 21.2).lerp(CAM_JUDGE, k);
    look.copy(LOOK_JUDGE);
    if (heroMode) {
      // 결과: 그림이 없어도 같은 자리(그 자리에 빛만 남는다)
      out.set(0, heroCam.y, heroCam.z);
      look.set(0, heroCam.y, HERO_Z);
    }
    return FOV_WIDE * fovScale;
  }

  /** driftDt: 띠가 흐를 시간(초). 멈춘 장면·예열에서는 0 */
  function layoutWall(dt: number, hovered: number, t: number, driftDt = dt) {
    const tl = timeline;
    const hoveredRow = hovered >= 0 ? wallTiles[hovered].row : -1;
    // 결과 장면: 포스터가 공개되면 벽은 거의 멈춘다(흐름·숨 쉬기 모두)
    const still = heroMode ? smooth(HERO_AT, HERO_AT + 1.5, t) : 0;
    wallBlur.value = HERO_WALL_BLUR * still;
    const flow = 1 - (1 - HERO_WALL_DRIFT) * still;
    for (let r = 0; r < wallRows; r++) {
      const d = rowDrift[r];
      // 출발 중에는 띠가 멈춘다(첫 판 두 칸을 벽에 고정)
      d.speed += ((r === hoveredRow || L !== null ? 0 : flow) - d.speed) * Math.min(1, driftDt * 2.5);
      d.offset += (r % 2 === 0 ? 1 : -1) * DRIFT_SPEED * d.speed * driftDt;
    }
    const n = items.length;
    const rowBase = Math.ceil(n / wallRows);
    for (let i = 0; i < wallTiles.length; i++) {
      const w = wallTiles[i];
      // 띠 위 자리: 0~ROW_TILES를 돌고, 한 바퀴 넘을 때마다(wrap) 그 칸은 띠의 다음 게임이 된다
      const p = w.col + rowDrift[w.row].offset;
      const wrap = Math.floor(p / ROW_TILES);
      w.x = p - wrap * ROW_TILES - 1;
      const raw = n === 0 ? -1 : (((w.row * rowBase + w.col - wrap * ROW_TILES) % n) + n) % n;
      // 출발: 첫 판 두 게임은 벽의 다른 자리에 또 나오지 않게
      const item = L !== null && L.banned.length > 0 ? avoidItems(raw, L.banned, n) : raw;
      if (item !== w.item) {
        w.item = item;
        const next = item >= 0 ? itemTex[item] : null;
        if ((next === null) !== (w.mat.map === null)) w.mat.needsUpdate = true;
        w.mat.map = next;
      }
      const a = ((w.x - (wallCols - 1) / 2) / wallCols) * 1.25;
      w.home.set(Math.sin(a) * wallR, 2.2 + w.row * 3.05, -Math.cos(a) * wallR);
      w.mesh.rotation.set(0, -a, 0); // 벽 중심(0, y, 0)을 바라본다
      // 양 끝 어둠 속에서 넘어간다
      const edge = smooth(-1, 0.4, w.x) * smooth(wallCols, wallCols - 1.4, w.x);
      const centerDist = Math.abs(w.x - (wallCols - 1) / 2);
      const on = ramp(t, tl.wall + centerDist * 0.06 + w.row * 0.04, WALL_RAMP[intro]); // 제목·꽃가루와 한꺼번에 터지지 않게 천천히
      // 트로피 뒤 가운데(화면 폭 약 35%)는 비워 실루엣이 포스터 격자에 잘리지 않게
      // (결과 장면은 포스터 뒤를 더 비운다)
      const center = (heroMode ? 0.45 : 0.62) + (heroMode ? 0.55 : 0.38) * smooth(1.5, 3.2, centerDist);
      const breath = 0.5 + 0.5 * Math.sin(t * 0.8 - w.x * 0.42 + w.row * 0.3);
      // 결과 장면은 공개 뒤 벽을 HERO_WALL_DIM배로(벽 포스터 제목이 읽혀 오래 보면 피곤했다, 결과 3차 심사 1의 6)
      const dim = 1 - (1 - HERO_WALL_DIM) * still;
      let level = on * edge * BRIGHTNESS.wallMax * center * dim * (0.55 + 0.45 * (1 - 0.9 * still) * breath);
      // 출발: 첫 판 두 칸 자리(벽 안에 처음부터 카드 간격으로 선 두 칸) 뒤의 벽 칸은 비운다
      const hide = L !== null && L.slot !== null && w.row === 1 && Math.abs(w.x - L.col) < L.hideCols;
      if (L !== null) {
        // 출발: 트로피가 화면을 떠나기 전에 벽이 먼저 밝아지고(후보 92편), 두 칸에 조명이 모이면 스포트라이트 바깥 빛이
        // 이웃 칸에 번져 거리에 따라 어두워진다(어두운 방: 색은 둔 채 빛만). 정지 0.6초 전부터 나머지 벽은 어둠으로 물러난다
        const gk = launchGather(L);
        const fall = poolFalloff(w.x - L.col, (w.row - 1) * 1.4, 2.2, 0.18);
        const poolK = smoother(span(L.lt, L.tl.poolAt, L.tl.arriveAt));
        level *= launchWallGain(L) * (1 - gk + gk * fall) * (1 - poolK);
      }
      // 켜지기 전 칸은 그리지 않는다(검은 칸이 안개에 물들어 회색 네모로 비쳤다)
      w.mesh.visible = ((on > 0.002 && edge > 0.002) || w.pop > 0.002) && !hide;
      w.pop += ((i === hovered ? 1 : 0) - w.pop) * Math.min(1, dt * 10);
      if (w.sat) w.sat.value = BRIGHTNESS.wallSat + (1 - BRIGHTNESS.wallSat) * Math.max(w.pop, L !== null ? launchColor(L) : 0);
      const lit = level + (1 - level) * w.pop;
      // 약한 탈채도 느낌: 따뜻한 회색 쪽으로 살짝 기운 배율
      const warm = L !== null ? 1 - launchColor(L) : 1;
      w.mat.color.setRGB(lit, lit * (1 - 0.04 * warm), lit * (1 - 0.1 * warm));
      if (!w.mat.map) w.mat.color.multiplyScalar(0.15);
      // 결과 장면: 공개 뒤 칸 사이 틈을 메운다. 아래 줄 칸 사이 틈(검은 세로선)과 줄 아랫변이 흐린 벽 위에서
      // 난간 기둥·난간선처럼 화면 끝까지 이어졌다(결과 3차 심사 2의 3). 흐린 벽이라 칸이 맞붙어도 경계가 보이지 않는다
      const pop = 1 + w.pop * 0.45;
      w.mesh.scale.set(pop * (1 + HERO_WALL_CLOSE.x * still), pop * (1 + HERO_WALL_CLOSE.y * still), 1);
      w.mesh.position.copy(w.home).multiplyScalar(1 - w.pop * 0.06);
    }
  }

  /** 오프닝 조명 큐('링이 무대를 연다'). 붓끝을 따라 림·역광·핀 → 위 조명·키 → 보조·단 금선·환경 반사.
   *  ramp는 p²라 어둠에서 툭 켜지지 않는다. 짧은 연출도 같은 순서를 시간만 줄여 쓴다 */
  function applySpotCues(t: number) {
    const tl = timeline;
    const B = BRIGHTNESS;
    const poolDecay = 1 - 0.45 * ramp(t, tl.impact + 0.8, 1.5);
    // 붓끝이 지나가는 자리: 왼쪽 림(진행 0~0.3) → 꼭대기에서 역광·핀(0.4~0.6) → 오른쪽 림(0.7~0.95). 다 그을 즈음 위 조명·키.
    // 위 조명은 핀·붓끝 빛이 물러나기 전에 겹쳐 켠다(사이가 비면 트로피가 잠깐 갈색으로 탁해졌다, 11-27). 짧은 연출도 같은 문법
    const r = easeInOutCubic((t - tl.impact) / ringDraw);
    const d = LIGHT_RAMP[intro];
    const back2 = 0.4 * smooth(0.35, 0.6, r) + 0.6 * ramp(t, tl.lights - 0.1, d);
    const rim = 0.4 * smooth(0.05, 0.3, r) + 0.6 * ramp(t, tl.lights - 0.1, d);
    const rimR = 0.4 * smooth(0.7, 0.95, r) + 0.6 * ramp(t, tl.lights - 0.1, d);
    const pin = smooth(0.4, 0.6, r) * (1 - ramp(t, tl.pinOff, d));
    const pool = ramp(t, tl.lights, d) * poolDecay;
    const keyK = ramp(t, tl.lights, d);
    const fillK = ramp(t, tl.fill, d);
    const edgeK = fillK;
    const envI = fillK;
    const envB = smooth(0, 0.5, r);
    pinSpot.intensity = B.poolSpot * pin;
    poolSpot.intensity = B.poolSpot * pool;
    back.intensity = B.back * back2;
    rims[0].intensity = B.rimSide * rim;
    rims[1].intensity = B.rimSide * rimR;
    if (intro !== 'none') {
      const a = Math.PI / 2 + arcSpan / 2 - r * arcSpan;
      // 링과 같은 면(트로피 뒤)에 두고, 링 끝이 가늘고 어두운 구간에서는 빛도 같이 약하게(빛이 링보다 먼저 오거나 기둥에 얼룩이 지던 문제, 11-27)
      tipLight.position.set(ringCenter.x + Math.cos(a) * ringRadius, ringCenter.y + Math.sin(a) * ringRadius, ringCenter.z);
      const visible = smooth(0, 0.5, Math.min(r, 1 - r) * arcSpan);
      tipLight.intensity = 20 * visible * ramp(t, tl.impact, 0.2);
    } else tipLight.intensity = 0;
    key.intensity = B.key * keyK;
    fill.intensity = B.fill * fillK;
    // 결과 장면: 단 금선을 끈다(이름·목록 뒤를 가로지르는 가로선이 됐다. 금은 링·트로피만)
    edgeMat.color.copy(edgeOn).multiplyScalar(heroMode ? 0 : B.edge * edgeK);
    scene.environmentIntensity = B.envBase * envB + B.envImpact * envI;
  }

  /** 결과 장면 포스터: 처음 0.3초에 흑백 ×0.55로 떠오르고, HERO_AT부터 0.9초에 색·적응형 밝기로 공개된다(재질 색 곱).
   *  완성 장면(t 큼)은 다 켜진 상태 */
  function applyHero(t: number) {
    if (!heroMode) return;
    const at = intro === 'none' ? -99 : HERO_AT;
    const reveal = smooth(at, at + HERO_REVEAL, t);
    heroSat.value = BRIGHTNESS.wallSat + (1 - BRIGHTNESS.wallSat) * reveal;
    // 그림이 늦게 오면(연출 시계가 이미 출발) 그때부터 HERO_LATE_FADE초에 걸쳐 나타난다. 오기 전에는 그리지 않는다(검은 뒤판만):
    // 지도 없는 재질 색이 회색 판으로 보였다(v2 캡처, dev 중계가 느릴 때)
    const late = heroArrivedAt === null ? 0 : heroArrivedAt <= 0 ? 1 : smooth(heroArrivedAt, heroArrivedAt + HERO_LATE_FADE, t);
    // heroLift는 감마 휘도(0~255)로 정한 배율이라 선형 재질 색에는 2.2제곱으로 곱한다(그대로 곱하면 0.5가 화면에서 약 0.73로 약했다)
    heroMat.color.setScalar(Math.pow(heroLift, 2.2) * (HERO_PRE * smooth(-0.05, 0.3, t) + (1 - HERO_PRE) * reveal) * late);
  }

  function applyLights(t: number) {
    const tl = timeline;
    applySpotCues(t);
    applyHero(t);

    // 링(결정 3): 왼쪽 끝부터 RING_DRAW초에 걸쳐 그어진다
    haloMat.color.copy(haloOn).multiplyScalar(BRIGHTNESS.halo * 0.85 * ramp(t, tl.impact, 0.12));
    ringReveal.value = easeInOutCubic((t - tl.impact) / ringDraw);
    // 결과 장면은 이름이 링 밖(포스터 아래)이라 꼭대기를 흐리지 않는다
    ringTitle.value = heroMode ? 0 : easeInOutCubic((t - tl.title + 0.3) / 0.8);
    const titleDuck = 1 - 0.4 * easeInOutCubic((t - tl.title) / 0.8);
    dustMat.opacity = 0.55 * ramp(t, tl.open, 1.5) * titleDuck * (heroMode ? 0.5 : 1);
    for (const m of hazeMats) {
      (m.uniforms.time as { value: number }).value = t;
      (m.uniforms.level as { value: number }).value = BRIGHTNESS.hazeAlpha * ramp(t, tl.open, 1.5);
    }

    // 서치라이트: 처음부터 트로피로 모인 채 가운데부터 0.12초 간격, 워시·역광 빔은 0.4초 뒤, 위 빔은 위 조명을 따른다.
    // 호명에서 넓은 빛이 객석(관객) 쪽으로
    // 결과 장면은 호명(넓은 빛이 객석으로)이 없다
    const callK = heroMode ? 0 : easeInOutCubic((t - tl.call) / 1.5);
    const titleBeam = 1 - 0.4 * easeInOutCubic((t - tl.title) / 0.8);
    for (const b of beams) {
      let on = 0;
      if (b.kind === 'narrow') {
        on = ramp(t, tl.beams + (narrowRank.get(b) ?? 0) * 0.12, 0.3) * titleBeam;
        aimTmp.set(Math.sin(t * 0.45 + b.seed) * 13, 1 + Math.abs(Math.sin(t * 0.3 + b.seed * 2)) * 4, Math.cos(t * 0.38 + b.seed) * 9 + 6);
        b.aim.lerpVectors(aimTmp, trophyAim, 0.85);
      } else if (b.kind === 'wash') {
        on = ramp(t, tl.beams + 0.4, 0.8);
        aimTmp.set(b.seed * 2.5 + Math.sin(t * 0.2 + b.seed) * 2, STAGE_TOP, 2 + Math.cos(t * 0.17) * 2);
        b.aim.lerpVectors(aimTmp, audienceAim, callK);
      } else if (b.kind === 'pool') {
        on = poolSpot.intensity / BRIGHTNESS.poolSpot;
        if (heroMode) b.aim.set(0, STAGE_TOP, HERO_BEAM_Z);
        else b.aim.set(0, STAGE_TOP, 0);
      } else {
        on = ramp(t, tl.beams + 0.4, 0.6);
        b.aim.set(Math.sign(b.seed) * (10 + Math.sin(t * 0.25) * 1.5), 7, 22);
      }
      aimBeam(b.mesh, b.origin, b.aim, tmp, b.widen);
      (b.mat.uniforms.strength as { value: number }).value = on * beamScale(b.kind);
      (b.mat.uniforms.time as { value: number }).value = t;
    }
  }

  function updateConfetti(dt: number, t: number) {
    // 제목과 함께 터진다(위에서 화면에 들어오는 데 걸리는 만큼 0.3초 먼저)
    if (intro !== 'full') return; // 재방문은 꽃가루 없이(리뷰: 벽보다 먼저 터져 순서가 뒤집혔다)
    if (!confettiBurst && t >= timeline.title - 0.3) {
      confettiBurst = true;
      for (const b of bits) {
        // 트로피와 제목을 덮지 않게 양옆(|x| 3.6~9)으로만, 깊이 폭을 좁혀 조각 크기가 고르게
        b.p.set((Math.random() < 0.5 ? -1 : 1) * (3.6 + Math.random() * 5.4), 9 + Math.random() * 5, (Math.random() - 0.5) * 6);
        b.v.set((Math.random() - 0.5) * 1.2, -(3.4 + Math.random() * 2), (Math.random() - 0.5) * 1.2);
        b.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        b.spin.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
        b.alive = true;
      }
    }
    if (!confettiBurst) return;
    let n = 0;
    for (const b of bits) {
      if (!b.alive) continue;
      b.v.y += dt * 0.6; // 공기 저항으로 조금씩 느려짐
      b.p.addScaledVector(b.v, dt);
      b.rot.x += b.spin.x * dt;
      b.rot.y += b.spin.y * dt;
      b.rot.z += b.spin.z * dt;
      if (b.p.y < 0) {
        b.alive = false;
        continue;
      }
      m4.compose(b.p, q.setFromEuler(b.rot), sc);
      confetti.setMatrixAt(n++, m4);
    }
    confetti.count = n;
    confetti.instanceMatrix.needsUpdate = true;
  }

  function placeCamera(t: number, dt: number) {
    const fov = cameraAt(t, camPos, lookPos);
    const settled = t > timeline.call + 2.0;
    // 대기: 트로피 둘레 느린 호(±3°, 40초) + 마우스 시차
    // 결과 장면은 카메라가 서 있다(이름·목록이 포스터에 붙어 있어 무대만 움직이면 어긋난다)
    const idle = heroMode ? 0 : smooth(timeline.call + 1.5, timeline.call + 4.5, t); // 정지 뒤 대기 호는 속도 0에서 천천히 붙는다
    const yaw = Math.sin((t * Math.PI * 2) / 40) * THREE.MathUtils.degToRad(3) * idle;
    const bx = camPos.x;
    const bz = camPos.z;
    // 연출 중에는 마우스 시차를 끄고, 버튼이 나온 뒤 1초에 걸쳐 켠다
    const parallax = heroMode ? 0 : smooth(timeline.call, timeline.call + 1, t);
    camPos.x = bx * Math.cos(yaw) + bz * Math.sin(yaw) + pointer.x * (0.25 + 0.45 * idle) * parallax;
    camPos.z = -bx * Math.sin(yaw) + bz * Math.cos(yaw);
    camPos.y += pointer.y * 0.25 * (settled ? 1 : 0.4) * parallax;
    // 감쇠: 연출 중에는 짧은 시간 상수(0.18초)로, 대기 중에는 느리게 따라간다. 첫 프레임·정지 화면(dt 1)은 바로 자리 잡는다
    const tau = t < timeline.call + 2.2 ? 0.18 : 0.4;
    const follow = heroMode || !smoothReady || dt >= 1 ? 1 : 1 - Math.exp(-dt / tau);
    smoothReady = true;
    smoothPos.lerp(camPos, follow);
    smoothLook.lerp(lookPos, follow);
    camera.position.copy(smoothPos);
    camera.lookAt(smoothLook);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  function step(now: number) {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = (now - start) / 1000;
    lastT = t;

    raycaster.setFromCamera(ndc, camera);
    // 포스터 올리기는 연출이 끝나고 버튼이 나온 뒤에만(연출 중 포스터가 튀어나오면 주인공이 흐트러진다)
    // 결과 장면은 벽 포스터를 올리지 않는다(주인공 뒤에서 포스터가 튀어나온다)
    const hit = heroMode || ndc.x > 2 || L !== null || t < timeline.call ? null : raycaster.intersectObjects(tileMeshes, false)[0];
    const hovered = hit ? (hit.object.userData.tileIndex as number) : -1;

    applyHeroFrame();
    applyLights(t);
    const held = applyLaunch(t);
    layoutWall(dt, hovered, t);
    updateConfetti(dt, t);
    if (!held) placeCamera(t, dt);

    // 연출 중에는 돌지 않고(빛이 움직인다) 버튼 뒤 0에서 천천히 붙는다
    // 좌우 약 ±20°(11-27: ±10°에서 늘림. 무광 금 위로 하이라이트가 흐르고 비틀린 기둥 옆면이 보인다)
    if (L === null) trophy.rotation.y = Math.sin((t - timeline.call) * 0.22) * 0.35 * smooth(timeline.call, timeline.call + 2, t);

    // 금가루: 정지 구간에는 멈춘다
    const holdStill = t > timeline.hold && t < timeline.impact ? 0.05 : 1;
    const dpos = dustGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < DUST; i++) {
      let y = dpos.getY(i) + dustSpeed[i] * dt * 0.35 * holdStill;
      if (y > 18) y = 0;
      dpos.setY(i, y);
      dpos.setX(i, dpos.getX(i) + Math.sin(t * 0.5 + i) * dt * 0.03 * holdStill);
    }
    dpos.needsUpdate = true;

    composer.render(dt);
  }

  function loop(now: number) {
    frame = 0;
    if (!visible || document.hidden || paused || reduced) return;
    step(now);
    frame = requestAnimationFrame(loop);
  }

  /** 멈춤·동작 줄이기: 지금(또는 완성) 장면 한 장 */
  function renderStill() {
    const t = reduced ? 99 : lastT;
    applyHeroFrame();
    applyLights(t);
    layoutWall(1, -1, t, 0);
    placeCamera(t, 1);
    composer.render();
  }

  /** 그림을 다 읽었거나 기다림이 끝나면: 셰이더 컴파일 → 예열(보이지 않게 한 번 그림) → 시계 출발(한 번만) */
  let beginning = false;
  async function begin() {
    if (started || beginning || disposed) return;
    beginning = true;
    canvas.style.visibility = 'hidden';
    try {
      applyHeroFrame();
      applyLights(99); // 모든 효과가 켜진 상태로 컴파일·예열해 프로그램을 빠짐없이 만든다
      layoutWall(1, -1, 99, 0);
      await renderer.compileAsync(scene, camera);
      if (disposed) return;
      composer.render();
    } catch {
      // 예열 실패는 무시하고 그대로 진행(첫 프레임이 조금 늦을 뿐)
    }
    canvas.style.visibility = '';
    started = true;
    start = performance.now();
    lastT = 0;
    opts.onReady?.();
    if (reduced) renderStill();
    else resume();
  }

  // ── 포스터·트로피 읽기(다 읽거나 실패하면 연출 시계 출발) ──
  let pending = items.length + 1 + (opts.hero ? 1 : 0);
  const settled = () => {
    pending -= 1;
    if (pending === 0) void begin();
  };
  /** 우승작 그림이 도착한 무대 시각(초). null = 아직, 0 이하 = 연출 시계 출발 전에 도착 */
  let heroArrivedAt: number | null = null;
  /** 결과 장면에서 우승작 그림을 기다리는 중(벽 기다림 PRELOAD_MAX_MS가 지나도 연출을 미룬다) */
  let heroWaiting = opts.hero ? true : false;
  const heroSettled = () => {
    heroWaiting = false;
    settled();
    if (wantBegin) void begin();
  };
  let wantBegin = false;
  const beginAfterPreload = () => {
    if (heroWaiting) wantBegin = true;
    else void begin();
  };
  items.forEach((item, i) => {
    loader.load(
      item.url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const img = tex.image as { width?: number; height?: number };
        const c = coverCrop(img.width ?? 0, img.height ?? 0, TILE_W / TILE_H);
        tex.repeat.set(c.repeatX, c.repeatY);
        tex.offset.set(c.offsetX, c.offsetY);
        tex.anisotropy = 4;
        renderer.initTexture(tex); // GPU에 미리 올려 첫 표시 때 끊기지 않게
        itemTex[i] = tex;
        for (const w of wallTiles) {
          if (w.item === i) {
            w.mat.map = tex;
            w.mat.needsUpdate = true;
          }
        }
        disposables.push(tex);
        if (started && (reduced || paused)) renderStill();
        settled();
      },
      undefined,
      settled, // 못 읽은 그림은 빈 칸으로 남긴다
    );
  });

  if (opts.hero) {
    loader.load(
      opts.hero.url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const img = tex.image as { width?: number; height?: number };
        // 포스터는 3:4 칸을 채우고(cover), 현장 사진은 가운데 16:9 창(hqdefault 위아래 검은 띠와 둘레 테두리 줄을 뺀다)을 16:9 액자에
        const c = heroPhoto ? photoWindow(img.width ?? 0, img.height ?? 0) : coverCrop(img.width ?? 0, img.height ?? 0, TILE_W / TILE_H);
        tex.repeat.set(c.repeatX, c.repeatY);
        tex.offset.set(c.offsetX, c.offsetY);
        tex.anisotropy = 8;
        renderer.initTexture(tex);
        heroMat.map = tex;
        heroMat.needsUpdate = true;
        // 모바일은 그림이 화면의 큰 몫이라 목표를 낮춘다(결과 3차 심사 1의 8). 화면에 보이는 부분(창)만 잰다
        heroLift = measureLift(tex.image as CanvasImageSource, compact ? COMPACT_HERO_TARGETS : CARD_TARGETS, c);
        disposables.push(tex);
        // 멈춤·동작 줄이기 중이면 바로(서서히 나타날 프레임이 없다)
        heroArrivedAt = started && !reduced && !paused ? lastT : 0;
        opts.onHeroImage?.(true, heroArrivedAt);
        if (started && (reduced || paused)) renderStill();
        heroSettled();
      },
      undefined,
      () => {
        // 못 읽으면 그림 없는 우승작과 같다: 포스터 자리에 빛만, 글자는 ResultScreen이 그 빛 자리로
        hero.visible = false;
        if (heroShadow) heroShadow.visible = false;
        opts.onHeroImage?.(false);
        heroSettled();
      },
    );
  }

  const gltfLoader = new GLTFLoader();
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  /** 읽은 모델의 GPU 자원을 dispose 목록에 올린다 */
  const trackModel = (root: THREE.Object3D) =>
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      disposables.push(mesh.geometry);
      for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
        disposables.push(m);
        const std = m as THREE.MeshStandardMaterial;
        for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap]) if (tex) disposables.push(tex);
      }
    });
  // 트로피(공통 언어 11-27, work/blender/build_lang.py 'fi' + CENTER_BODY): 3:1 비틀린 육각 기둥 위 꿀붕이, 아래 검정 받침.
  // 원점 = 받침 바닥 가운데, 높이 약 3.19m. 재질은 이름으로 끼운다
  gltfLoader.load(
    `${STAGE_ASSETS}/trophy.glb`,
    (g) => {
      trackModel(g.scene);
      const byName: Record<string, THREE.Material> = { gold: goldMatte, kkul: goldKkul, edge: goldEdge, black: stoneBlack };
      g.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const name = (mesh.material as THREE.Material).name;
        // glb 재질 이름은 'kkul.001'처럼 번호가 붙는다(재질 교체는 입장 장면을 지키려고 그대로 두고, 머리만 찾는다)
        if (name.replace(/\.\d+$/, '') === 'kkul') {
          headMeshes.push(mesh);
          const hm = mesh.material as THREE.MeshStandardMaterial;
          if (hm.isMeshStandardMaterial) headMat = { mat: hm, rough: hm.roughness };
        }
        if (byName[name]) mesh.material = byName[name];
      });
      g.scene.scale.setScalar(TROPHY_GLB_SCALE);
      // 결과 장면은 이 크기로 링 꼭대기 자리·링 끊김 폭을 정한다(applyHeroFrame)
      g.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g.scene);
      if (!box.isEmpty()) {
        trophySize.h = box.max.y - box.min.y;
        trophySize.halfW = (box.max.x - box.min.x) / 2;
      }
      trophy.add(g.scene);
      settled();
    },
    undefined,
    settled,
  );

  const resume = () => {
    if (started && !reduced && !paused && frame === 0 && visible && !document.hidden) {
      clock.getDelta();
      frame = requestAnimationFrame(loop);
    }
  };
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    resume();
  });
  io.observe(canvas);
  document.addEventListener('visibilitychange', resume);

  resize();
  const preloadTimer = window.setTimeout(beginAfterPreload, PRELOAD_MAX_MS);
  const heroTimer = window.setTimeout(() => {
    heroWaiting = false;
    if (wantBegin) void begin();
  }, HERO_WAIT_MS);
  if (pending === 0) void begin();

  return {
    startLaunch(kind, hooks) {
      if (paused) {
        paused = false;
        start = performance.now() - lastT * 1000;
        resume();
      }
      L = newLaunch(kind, hooks);
      resetCage();
      {
        const loaded = itemTex.filter((x): x is THREE.Texture => x !== null);
        cageCards.forEach((c, i) => setCageCardTex(c, loaded.length > 0 ? loaded[(i * 7 + 3) % loaded.length] : null));
      }
      for (const s of pairSlots) {
        s.u.uHas.value = 0;
        s.img = null;
        s.ar = 0;
      }
      // 무대가 아직 출발 전이거나 멈춤·동작 줄이기면 연출 없이 바로 넘긴다
      if (!started || reduced) hooks.onPhase('done');
    },
    setLaunchPair(a, b, field = []) {
      const l = L;
      if (l === null || l.pairAt !== null) return;
      l.pairAt = l.raw;
      {
        // 케이지: 0·1번 카드 = 첫 판 두 장, 그다음 대진 나머지(모바일은 절반까지)
        const list = [a, b, ...field.filter((f) => f.id !== a?.id && f.id !== b?.id)].filter((x): x is StageItem => x !== null);
        const cap = Math.min(16, compact ? CAGE_N / 2 : CAGE_N);
        list.slice(0, cap).forEach((it, k) => {
          const c = cageCards[k];
          c.entrant = true;
          const idx = items.findIndex((x) => x.id === it.id);
          const got = idx >= 0 ? itemTex[idx] : null;
          if (got) setCageCardTex(c, got);
          else
            loader.load(it.url, (tex) => {
              if (L !== l) return;
              tex.colorSpace = THREE.SRGBColorSpace;
              const im = tex.image as { width?: number; height?: number };
              const cc = coverCrop(im.width ?? 0, im.height ?? 0, TILE_W / TILE_H);
              tex.repeat.set(cc.repeatX, cc.repeatY);
              tex.offset.set(cc.offsetX, cc.offsetY);
              disposables.push(tex);
              setCageCardTex(c, tex);
            });
        });
      }
      l.banned = [a, b].map((it) => (it === null ? -1 : items.findIndex((x) => x.id === it.id))).filter((i) => i >= 0);
      [a, b].forEach((it, k) => {
        if (it === null) return;
        const idx = items.findIndex((x) => x.id === it.id);
        const got = idx >= 0 ? itemTex[idx] : null;
        const use = (src: THREE.Texture) => {
          if (L !== l) return;
          const s = pairSlots[k];
          const im = src.image as { width?: number; height?: number };
          s.photo = it.photo === true;
          s.img = im;
          s.ar = 0;
          s.u.uPoster.value = src;
          s.u.uHas.value = 1;
          const c = coverCrop(im.width ?? 0, im.height ?? 0, s.photo ? PHOTO_ASPECT : TILE_W / TILE_H);
          s.lift = measureLift(src.image as CanvasImageSource, CARD_TARGETS, c);
        };
        if (got) use(got);
        else
          loader.load(it.url, (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = 8;
            renderer.initTexture(tex);
            disposables.push(tex);
            use(tex);
          });
      });
    },
    prewarmLaunch() {
      if (!started || disposed || L !== null) return;
      // 같은 장면을 심도 0으로 한 번(보이는 차이 없음): BokehPass 깊이·흐림 셰이더를 지금 만든다
      const u = bokeh.uniforms as Record<string, { value: number }>;
      u.aperture.value = 0;
      bokeh.enabled = true;
      try {
        composer.render();
      } finally {
        bokeh.enabled = false;
      }
      // 출발 장면을 몇 시각 화면 밖(작은 렌더 타깃)에 그려 본다: 클릭 직후 셰이더 두 개를 새로 만드느라 1초 넘게 멈췄다(v3 측정)
      const saved = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, sp: smoothPos.clone(), sl: smoothLook.clone() };
      const rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType });
      const prevTarget = renderer.getRenderTarget();
      try {
        L = newLaunch('full', { cards: () => null, onPhase: () => {} });
        L.pairAt = 0;
        renderer.setRenderTarget(rt);
        for (const at of [0.3, 2.5, 5.5, 9.5, 11.8]) {
          applyLights(lastT);
          applyLaunch(L.at + at);
          renderer.render(scene, camera);
        }
      } catch {
        // 예열 실패는 무시(첫 프레임이 조금 늦을 뿐)
      } finally {
        renderer.setRenderTarget(prevTarget);
        rt.dispose();
        resetLaunch();
        camera.position.copy(saved.pos);
        camera.quaternion.copy(saved.quat);
        camera.fov = saved.fov;
        camera.updateProjectionMatrix();
        smoothPos.copy(saved.sp);
        smoothLook.copy(saved.sl);
        applyLights(lastT);
      }
    },
    stopLaunch() {
      if (L === null) return;
      resetLaunch();
    },
    skipIntro() {
      if (timeline === STAGE_TIMELINES.none || intro === 'none') return;
      // 시계를 완성 시점 뒤로 옮긴다(조명·벽은 바로 완성, 카메라는 부드럽게 따라간다). 꽃가루는 건너뛴다
      confettiBurst = true;
      const done = timeline.call + 2.4;
      if (!started) {
        timeline = STAGE_TIMELINES.none;
        void begin();
        return;
      }
      start = Math.min(start, performance.now() - done * 1000);
      if (reduced || paused) {
        lastT = done;
        renderStill();
      }
    },
    setPaused(on) {
      paused = on;
      if (on) {
        cancelAnimationFrame(frame);
        frame = 0;
        if (started) renderStill();
      } else {
        // 멈춘 동안 흐른 시간만큼 시계를 미뤄 그 자리에서 이어 간다
        start = performance.now() - lastT * 1000;
        resume();
      }
    },
    setReducedMotion(on) {
      if (on === reduced) return;
      reduced = on;
      if (on) {
        cancelAnimationFrame(frame);
        frame = 0;
        timeline = STAGE_TIMELINES.none;
        if (started) renderStill();
      } else {
        resume();
      }
    },
    setHeroFrame(frame) {
      heroFrame = frame;
      if (started && (reduced || paused)) renderStill();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(preloadTimer);
      window.clearTimeout(heroTimer);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', resume);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      confetti.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
    },
  };
}

/** 빛줄기: 광원(꼭짓점, uv.y = 1)에서 과녁(uv.y = 0)으로 뻗는 원뿔. 더하기 혼합.
 *  광원 근처는 줄기들이 겹쳐 하늘이 뿌옇게 되므로 옅게, 가운데가 가장 진하다. 바닥 가까이(world y)에서 사라지고 잡음으로 결이 흐른다 */
function beamMaterial(color: number, alpha: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    // topCut: 이 높이(world y) 위는 그리지 않는다(결과 장면, 기본은 끊지 않음). topFade 길이에 걸쳐 차오른다
    uniforms: { color: { value: new THREE.Color(color) }, strength: { value: 0 }, alpha: { value: alpha }, time: { value: 0 }, topCut: { value: 1e4 }, topFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying float vY;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      void main() {
        vY = uv.y;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vec4 mv = viewMatrix * w;
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float strength;
      uniform float alpha;
      uniform float time;
      uniform float topCut;
      uniform float topFade;
      varying float vY;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float n(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        float edge = pow(abs(dot(vN, vV)), 1.8);
        float along = smoothstep(0.0, 0.55, vY) * (1.0 - 0.85 * smoothstep(0.55, 1.0, vY));
        float floorFade = smoothstep(0.0, 2.5, vW.y);
        vec3 q = vW * 0.35 + vec3(0.0, time * 0.25, time * 0.1);
        float grain = 0.65 + 0.35 * (0.5 * n(q) + 0.3 * n(q * 2.1) + 0.2 * n(q * 4.3));
        float top = 1.0 - smoothstep(topCut - topFade, topCut, vW.y);
        gl_FragColor = vec4(color, alpha * edge * along * floorFade * grain * strength * top);
      }`,
  });
}

/** 금속 반사용 스튜디오: 검은 방 안에 조명판(위 넓은 판, 양옆 세로 띠, 뒤 가로 띠). 화면에는 안 보이고 반사에만 쓰인다 */
function studioEnvironment(): THREE.Scene {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: 0x050403, side: THREE.BackSide }));
  room.position.y = 4;
  env.add(room);
  const panel = (w: number, h: number, x: number, y: number, z: number, level: number, color = 0xfff1dc) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(level), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 1.5, 0);
    env.add(m);
  };
  panel(6, 1.4, 0, 9.5, 1, 6); // 위
  panel(0.7, 7, -7.5, 4, 2.5, 4.5); // 왼쪽 세로 띠
  panel(0.7, 7, 7.5, 4, -1.5, 3.5); // 오른쪽 세로 띠
  panel(9, 0.5, 0, 6, -9, 3, 0xffd9a0); // 뒤 가로 띠(따뜻하게)
  panel(4, 0.35, 0, 1.2, 9, 1.2); // 앞 낮은 띠(정면 몰딩에 가는 선)
  return env;
}

/** 안개 막: 아주 낮은 알파의 흐르는 잡음. 위·아래·옆 끝은 사라진다 */
function hazeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { level: { value: 0 }, time: { value: 0 }, color: { value: new THREE.Color(0xc9a46a) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float level;
      uniform float time;
      uniform vec3 color;
      varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
      void main() {
        vec2 p = vUv * vec2(6.0, 3.0) + vec2(time * 0.03, time * 0.012);
        float f = 0.5 * n(p) + 0.3 * n(p * 2.2 + 3.1) + 0.2 * n(p * 4.7 + 7.3);
        float mask = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
        gl_FragColor = vec4(color, level * f * mask);
      }`,
  });
}

/** 원뿔(꼭짓점이 원점, 몸통이 -y)을 광원에서 과녁까지 눕히고 늘인다. widen = 길이당 벌어짐 */
function aimBeam(beam: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, tmp: THREE.Vector3, widen: number) {
  tmp.subVectors(to, from);
  const len = tmp.length();
  beam.position.copy(from);
  beam.scale.set(1 + len * widen, len, 1 + len * widen);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tmp.normalize());
}

/** 우승작 그림의 적응형 밝기(lib/awards/brightness, 대결 카드와 같은 식). 텍스처는 같은 출처 중계·CORS 주소라 화소를 읽을 수 있다.
 *  못 읽으면(교차 출처 오염 등) HERO_LIFT_FALLBACK */
function measureLift(img: CanvasImageSource, targets: BrightnessTargets, win: { repeatX: number; repeatY: number; offsetX: number; offsetY: number }): number {
  try {
    const c = document.createElement('canvas');
    c.width = 36;
    c.height = 48;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g === null) return HERO_LIFT_FALLBACK;
    const { width, height } = img as { width: number; height: number };
    // 텍스처 offset.y는 아래에서 잰다(flipY). 창이 가운데라 위아래가 같아 그대로 쓴다
    g.drawImage(img, win.offsetX * width, win.offsetY * height, win.repeatX * width, win.repeatY * height, 0, 0, 36, 48);
    return artBrightness(lumaStats(g.getImageData(0, 0, 36, 48).data), targets);
  } catch {
    return HERO_LIFT_FALLBACK;
  }
}

/** 가운데가 밝은 동그란 점 */
function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
