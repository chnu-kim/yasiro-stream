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
import {
  bezier,
  cardPlacement,
  LAUNCH_TIMELINES,
  launchClock,
  launchPhase,
  pairColumns,
  smootherstep as smoother,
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
  setLaunchPair(a: StageItem | null, b: StageItem | null): void;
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
    /** 출발: 첫 판 칸이면 그 그림(띠 흐름과 상관없이) */
    force?: THREE.Texture | null;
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

  // ── 출발 연출 C안(카메라 여행, lib/awards/launch): 매크로 → 물러남 → 벽 → 두 칸 → 대결 화면 ──
  //    2D 덧칠 없이 무대 안의 카메라·조명·재질만 움직인다(사용자 결정 11-29: "그래픽 효과보다 진짜 무대 속 카메라")
  const headMeshes: THREE.Mesh[] = [];
  const UP = new THREE.Vector3(0, 1, 0);
  /** 물러남 끝 넓은 자리(트로피·링·벽 전체) */
  const LAUNCH_WIDE = compact ? { pos: new THREE.Vector3(4.5, 6.6, 31), look: new THREE.Vector3(1.2, 5.6, -4) } : { pos: new THREE.Vector3(7.5, 6.4, 26), look: new THREE.Vector3(1.6, 5.3, -4) };
  /** 두 칸이 벽에서 카메라 쪽으로 나오는 거리 */
  const LIFT_OUT = 1.6;
  interface Launch {
    kind: LaunchKind;
    tl: LaunchTimeline;
    hooks: LaunchHooks;
    at: number;
    raw: number;
    lt: number;
    pairAt: number | null;
    ids: [string | null, string | null];
    tex: [THREE.Texture | null, THREE.Texture | null];
    lift: [number, number];
    /** 현장 사진이면 16:9 액자(대결 카드와 같은 규칙) */
    photo: [boolean, boolean];
    /** 카드 그림 칸 가로:세로 ÷ 3:4(모바일 카드는 3:4보다 좁다). 1이면 벽 칸 그대로 */
    ar: [number, number];
    tiles: [number, number] | null;
    from: { pos: THREE.Vector3; look: THREE.Vector3 };
    macro: { p: THREE.Vector3; n: THREE.Vector3; t: THREE.Vector3 } | null;
    macroEnd: { pos: THREE.Vector3; look: THREE.Vector3 } | null;
    arrive: { pos: THREE.Vector3; look: THREE.Vector3; n: THREE.Vector3; slot: THREE.Vector3; targets: [THREE.Vector3, THREE.Vector3]; quat: THREE.Quaternion; final: boolean } | null;
    phase: LaunchPhase | null;
    rotY: number;
  }
  let L: Launch | null = null;
  const lPos = new THREE.Vector3();
  const afRay = new THREE.Raycaster();
  const afCenter = new THREE.Vector2(-0.15, 0);
  const lLook = new THREE.Vector3();
  const qTmp = new THREE.Quaternion();
  const mTmp = new THREE.Matrix4();

  /** 물러나며 벽이 밝아지는 배율(입장 끝의 무늬 같은 벽 → 후보 벽으로 읽히게) */
  function launchWallGain(l: Launch): number {
    const k = l.kind === 'full' ? smoother(span(l.lt, l.tl.pullAt + 1.2, l.tl.pullEnd)) : smoother(span(l.lt, 0, 0.8));
    return 1 + 1.8 * k;
  }
  /** 두 칸에 빛이 모이는 진행(0~1) */
  function launchGather(l: Launch): number {
    return smoother(span(l.lt, l.tl.gatherAt, l.tl.liftEnd));
  }

  /** 트로피 머리(꿀붕이) 볼 표면의 한 점·바깥 방향·수평 접선 */
  function computeMacro() {
    const box = new THREE.Box3();
    for (const m of headMeshes) box.expandByObject(m);
    const c = box.isEmpty() ? new THREE.Vector3(0, STAGE_TOP + trophySize.h * 0.88, 0) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? 1.6 : box.getSize(new THREE.Vector3()).length();
    const dir = new THREE.Vector3(0.74, 0.1, 0.66).normalize();
    const rc = new THREE.Raycaster(c.clone().addScaledVector(dir, size * 2), dir.clone().negate());
    const hit = headMeshes.length > 0 ? rc.intersectObjects(headMeshes, false)[0] : undefined;
    const p = hit ? hit.point.clone() : c.clone().addScaledVector(dir, size * 0.3);
    const n = p.clone().sub(c).normalize();
    const t = new THREE.Vector3().crossVectors(UP, n).normalize();
    return { p, n, t };
  }

  /** 매크로 카메라: 표면에서 한 뼘 떨어져 표면을 스치듯 보며 아주 느리게 미끄러진다(대기 중에도 계속) */
  function macroPose(l: Launch, out: THREE.Vector3, look: THREE.Vector3) {
    const m = l.macro!;
    const u = Math.min(Math.max(l.raw - l.tl.macroAt, 0), 9);
    const s = u * 0.07;
    out.copy(m.p).addScaledVector(m.n, 0.3).addScaledVector(m.t, -0.35 + s).addScaledVector(UP, 0.05 + u * 0.006);
    look.copy(m.p).addScaledVector(m.t, 0.5 + s).addScaledVector(m.n, -0.04).addScaledVector(UP, -0.02);
  }

  /** 첫 판 두 칸 고르기: 둘째 줄, 오른쪽 끝에서 셋째·둘째 자리에 가장 가까운 칸 */
  function chooseTiles(l: Launch) {
    const [c0, c1] = pairColumns(wallCols);
    const near = (c: number) => {
      let best = 0;
      let d = Infinity;
      wallTiles.forEach((w, i) => {
        const e = Math.abs(w.x - c);
        if (w.row === 1 && e < d) {
          d = e;
          best = i;
        }
      });
      return best;
    };
    l.tiles = [near(c0), near(c1)];
    applyForce(l);
  }
  function applyForce(l: Launch) {
    if (l.tiles === null) return;
    wallTiles[l.tiles[0]].force = l.tex[0];
    wallTiles[l.tiles[1]].force = l.tex[1];
  }

  /** 도착 자리: 두 칸 앞 정면. 대결 카드 자리(px)에 두 칸이 꼭 맞는 거리·높이를 lib/awards/launch cardPlacement로 */
  function computeArrive(l: Launch) {
    if (l.tiles === null) return;
    const h0 = wallTiles[l.tiles[0]].home;
    const h1 = wallTiles[l.tiles[1]].home;
    const slot = h0.clone().add(h1).multiplyScalar(0.5).add(wall.position);
    const a = Math.atan2(slot.x - wall.position.x, -(slot.z - wall.position.z));
    const n = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const got = l.hooks.cards();
    const rectH = Math.min(h * 0.53, 440);
    const rectW = rectH * 0.75;
    const fallback = {
      a: { left: w / 2 - 38 - rectW, top: h * 0.56 - rectH / 2, width: rectW, height: rectH },
      b: { left: w / 2 + 38, top: h * 0.56 - rectH / 2, width: rectW, height: rectH },
    };
    const rects = got ?? fallback;
    const fov = FOV_WIDE * fovScale;
    const pa = cardPlacement(rects.a, { width: w, height: h }, fov, TILE_H);
    const pb = cardPlacement(rects.b, { width: w, height: h }, fov, TILE_H);
    const dist = (pa.distance + pb.distance) / 2;
    const fwd = n.clone().negate();
    const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
    const avgR = (pa.right + pb.right) / 2;
    const avgU = (pa.up + pb.up) / 2;
    const pos = slot.clone().addScaledVector(n, dist + LIFT_OUT).addScaledVector(right, -avgR).addScaledVector(UP, -avgU);
    const target = (p: { distance: number; right: number; up: number }) =>
      pos.clone().addScaledVector(fwd, p.distance).addScaledVector(right, p.right).addScaledVector(UP, p.up);
    mTmp.lookAt(pos, pos.clone().add(fwd), UP);
    const quat = new THREE.Quaternion().setFromRotationMatrix(mTmp);
    // 카드 모양에 맞춰 칸 폭·그림 자르기(object-fit: cover와 같게)
    [rects.a, rects.b].forEach((r, k) => {
      const ar = r.width / r.height / (TILE_W / TILE_H);
      if (Math.abs(ar - l.ar[k]) < 0.002) return;
      l.ar[k] = ar;
      const tex = l.tex[k];
      if (tex === null || l.photo[k]) return;
      const im = tex.image as { width?: number; height?: number };
      const c = coverCrop(im.width ?? 0, im.height ?? 0, r.width / r.height);
      tex.repeat.set(c.repeatX, c.repeatY);
      tex.offset.set(c.offsetX, c.offsetY);
    });
    l.arrive = { pos, look: pos.clone().addScaledVector(fwd, 10), n, slot, targets: [target(pa), target(pb)], quat, final: got !== null };
  }

  /** 첫 판 칸 자리: 들림 동안 벽 자리에서 카드 자리로(카메라와 같은 방향을 본다) */
  function placePairTile(mesh: THREE.Mesh, idx: number, home: THREE.Vector3) {
    const ar = L?.ar[idx] ?? 1;
    mesh.scale.set(ar, L?.photo[idx] ? (TILE_W * ar) / PHOTO_ASPECT / TILE_H : 1, 1);
    mesh.position.copy(home);
    if (L === null || L.arrive === null) return;
    const s = smoother(span(L.lt, L.tl.liftAt, L.tl.liftEnd));
    tmp.copy(L.arrive.targets[idx]).sub(wall.position);
    mesh.position.lerpVectors(home, tmp, s);
    qTmp.copy(mesh.quaternion);
    mesh.quaternion.slerpQuaternions(qTmp, L.arrive.quat, s);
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
    if (l.pairAt !== null && l.tiles === null && lt >= tl.pullAt) chooseTiles(l);
    if (l.tiles !== null && (l.arrive === null || lt < tl.liftAt + 0.3)) computeArrive(l);

    // 빛줄기·안개·금가루는 물러난다(빛은 금속 표면의 반사가 맡는다)
    const away = phase === 'cover' ? 1 - span(lt, 0, 0.6) * 0.5 : 0.25 * (1 - span(lt, tl.wallAt, tl.arriveAt));
    for (const b of beams) (b.mat.uniforms.strength as { value: number }).value *= away;
    dustMat.opacity *= away;
    for (const m of hazeMats) (m.uniforms.level as { value: number }).value *= away;
    if (bloom) bloom.strength = BRIGHTNESS.bloomStrength * (1 - launchGather(l));

    if (phase === 'cover') {
      bokeh.enabled = false;
      return false;
    }
    let aperture = 0;
    let focus = 10;
    /** 직접 조명·환경 반사 배율(매크로에서 낮췄다가 물러나며 원래대로) */
    let lightK = 1;
    let envK = 1;
    if (phase === 'macro' || (phase === 'pull' && l.macro !== null)) {
      if (l.macro === null) l.macro = computeMacro();
      macroPose(l, lPos, lLook);
      if (phase === 'macro') {
        aperture = 0.03;
        // 자동 초점: 화면 가운데에 걸린 표면까지 거리(실제 카메라처럼 초점이 표면을 따라간다)
        camera.position.copy(lPos);
        camera.lookAt(lLook);
        camera.updateMatrixWorld();
        afRay.setFromCamera(afCenter, camera);
        const hit = afRay.intersectObjects(headMeshes, false)[0];
        focus = hit ? hit.distance : lPos.distanceTo(l.macro.p);
        // 표면을 따라 흐르는 따뜻한 반사: 작은 빛 하나가 볼 옆을 천천히 지나간다(실제 광원)
        const m = l.macro;
        const sw = smoother(span(l.raw, tl.macroAt, tl.macroAt + 6));
        tipLight.position.copy(m.p).addScaledVector(m.n, 1.1).addScaledVector(m.t, -1.4 + 2.8 * sw).addScaledVector(UP, 0.7);
        tipLight.intensity = 1.0 * smoother(span(l.raw, tl.macroAt, tl.macroAt + 2.5));
        goldMatte.roughness = 0.16;
        // 어둠에서 윤곽 먼저: 위 조명은 낮추고 반사(환경)가 표면을 그린다. 밝기는 오르기만
        const rise = smoother(span(l.raw, tl.macroAt, tl.pullAt));
        lightK = 0.05 + 0.11 * rise;
        envK = 0.55 + 0.45 * rise;
      } else {
        if (l.macroEnd === null) l.macroEnd = { pos: lPos.clone(), look: lLook.clone() };
        const e = smoother(span(lt, tl.pullAt, tl.pullEnd));
        const m = l.macro;
        const p0 = l.macroEnd.pos;
        const W = LAUNCH_WIDE.pos;
        const p1 = p0.clone().addScaledVector(m.n, 2.4);
        const p2 = W.clone().sub(m.p).normalize().multiplyScalar(-7).add(W);
        lPos.set(bezier(p0.x, p1.x, p2.x, W.x, e), bezier(p0.y, p1.y, p2.y, W.y, e), bezier(p0.z, p1.z, p2.z, W.z, e));
        const l0 = l.macroEnd.look;
        const l1 = m.p;
        const l2 = new THREE.Vector3(0, STAGE_TOP + trophySize.h * 0.55, 0);
        const L3 = LAUNCH_WIDE.look;
        lLook.set(bezier(l0.x, l1.x, l2.x, L3.x, e), bezier(l0.y, l1.y, l2.y, L3.y, e), bezier(l0.z, l1.z, l2.z, L3.z, e));
        // 초점은 트로피를 따라가고 심도는 넓어진다
        focus = lPos.distanceTo(m.p);
        aperture = 0.03 * (1 - smoother(span(lt, tl.pullAt, tl.pullAt + 2.6)));
        tipLight.intensity = 1.0 * (1 - span(lt, tl.pullAt, tl.pullAt + 1.5));
        goldMatte.roughness = 0.16 + 0.34 * smoother(span(lt, tl.pullAt + 1, tl.pullEnd));
        const k = smoother(span(lt, tl.pullAt, tl.pullAt + 3));
        lightK = 0.16 + 0.84 * k;
        envK = 1;
      }
    } else if (phase === 'pull') {
      lPos.copy(LAUNCH_WIDE.pos);
      lLook.copy(LAUNCH_WIDE.look);
    } else {
      goldMatte.roughness = 0.5;
      tipLight.intensity = 0;
      const start = l.kind === 'full' ? LAUNCH_WIDE : l.from;
      const A = l.arrive;
      if (A === null) {
        lPos.copy(start.pos);
        lLook.copy(start.look);
      } else {
        const e = smoother(span(lt, tl.wallAt, tl.arriveAt));
        const p0 = start.pos;
        const p1 = p0.clone().add(new THREE.Vector3(1.5, -1.8, -7));
        const p2 = A.pos.clone().addScaledVector(A.n, 6).add(new THREE.Vector3(0, -0.5, 0));
        lPos.set(bezier(p0.x, p1.x, p2.x, A.pos.x, e), bezier(p0.y, p1.y, p2.y, A.pos.y, e), bezier(p0.z, p1.z, p2.z, A.pos.z, e));
        const l0 = start.look;
        const l1 = start.look.clone().add(new THREE.Vector3(3, 0, -2));
        const l3 = A.look;
        const l2 = A.slot.clone().lerp(l3, 0.5);
        lLook.set(bezier(l0.x, l1.x, l2.x, l3.x, e), bezier(l0.y, l1.y, l2.y, l3.y, e), bezier(l0.z, l1.z, l2.z, l3.z, e));
      }
    }
    if (lightK < 1) {
      for (const s of [key, poolSpot, pinSpot, back, fill, ...rims]) s.intensity *= lightK;
      edgeMat.color.multiplyScalar(lightK);
    }
    scene.environmentIntensity *= envK;
    bokeh.enabled = aperture > 0.0005;
    const u = bokeh.uniforms as Record<string, { value: number }>;
    u.focus.value = focus;
    u.aperture.value = aperture;
    u.maxblur.value = 0.012;
    camera.position.copy(lPos);
    if (phase === 'still' || phase === 'handoff' || phase === 'done' || (l.arrive && lt >= tl.arriveAt)) {
      if (l.arrive) camera.quaternion.copy(l.arrive.quat);
    } else camera.lookAt(lLook);
    smoothPos.copy(lPos);
    smoothLook.copy(lLook);
    const fov = FOV_WIDE * fovScale;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    return true;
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
      const item = n === 0 ? -1 : (((w.row * rowBase + w.col - wrap * ROW_TILES) % n) + n) % n;
      if (w.force !== undefined) {
        if (w.mat.map !== w.force) {
          w.mat.map = w.force;
          w.mat.needsUpdate = true;
        }
      } else if (item !== w.item) {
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
      const pairIdx = L?.tiles?.indexOf(i) ?? -1;
      if (L !== null) {
        // 출발: 물러나며 벽이 조금 밝아지고(후보 92편이 보이게), 두 칸에 빛이 모이면 나머지는 어둠으로 물러난다
        level *= launchWallGain(L);
        if (pairIdx < 0) level *= 1 - 0.9 * launchGather(L);
      }
      // 켜지기 전 칸은 그리지 않는다(검은 칸이 안개에 물들어 회색 네모로 비쳤다)
      w.mesh.visible = ((on > 0.002 && edge > 0.002) || w.pop > 0.002 || pairIdx >= 0);
      w.pop += ((i === hovered ? 1 : 0) - w.pop) * Math.min(1, dt * 10);
      if (w.sat) w.sat.value = BRIGHTNESS.wallSat + (1 - BRIGHTNESS.wallSat) * w.pop;
      const lit = level + (1 - level) * w.pop;
      // 약한 탈채도 느낌: 따뜻한 회색 쪽으로 살짝 기운 배율
      w.mat.color.setRGB(lit, lit * 0.96, lit * 0.9);
      if (!w.mat.map) w.mat.color.multiplyScalar(0.15);
      if (L !== null && pairIdx >= 0) {
        // 첫 판 두 칸: 흑백 → 색, 벽 밝기 → 대결 카드 밝기(lift). 들림 동안 카드 자리로
        const g = launchGather(L);
        if (w.sat) w.sat.value = BRIGHTNESS.wallSat + (1 - BRIGHTNESS.wallSat) * smoother(g);
        const full = Math.pow(L.lift[pairIdx], 2.2);
        const v = Math.max(level, 0.0005) * (1 - g) + full * g;
        w.mat.color.setScalar(v);
        placePairTile(w.mesh, pairIdx, w.home);
        continue;
      }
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
      const byName: Record<string, THREE.Material> = { gold: goldMatte, kkul: goldMatte, edge: goldEdge, black: stoneBlack };
      g.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const name = (mesh.material as THREE.Material).name;
        if (name === 'kkul') headMeshes.push(mesh);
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
      L = {
        kind,
        tl: LAUNCH_TIMELINES[kind],
        hooks,
        at: lastT,
        raw: 0,
        lt: 0,
        pairAt: null,
        ids: [null, null],
        tex: [null, null],
        lift: [HERO_LIFT_FALLBACK, HERO_LIFT_FALLBACK],
        photo: [false, false],
        ar: [1, 1],
        tiles: null,
        from: { pos: camera.position.clone(), look: smoothLook.clone() },
        macro: null,
        macroEnd: null,
        arrive: null,
        phase: null,
        rotY: trophy.rotation.y,
      };
      // 무대가 아직 출발 전이거나 멈춤·동작 줄이기면 연출 없이 바로 넘긴다
      if (!started || reduced) hooks.onPhase('done');
    },
    setLaunchPair(a, b) {
      const l = L;
      if (l === null || l.pairAt !== null) return;
      l.pairAt = l.raw;
      [a, b].forEach((it, k) => {
        if (it === null) return;
        l.ids[k] = it.id;
        const idx = items.findIndex((x) => x.id === it.id);
        const got = idx >= 0 ? itemTex[idx] : null;
        const use = (src: THREE.Texture) => {
          if (L !== l) return;
          // 현장 사진은 가운데 16:9 창만(벽 칸의 3:4 자르기와 따로)
          // 벽 칸과 따로 자르므로 사본(그림은 같은 것)
          const tex = src.clone();
          tex.needsUpdate = true;
          disposables.push(tex);
          if (it.photo === true) {
            const im = src.image as { width?: number; height?: number };
            const c = photoWindow(im.width ?? 0, im.height ?? 0);
            tex.repeat.set(c.repeatX, c.repeatY);
            tex.offset.set(c.offsetX, c.offsetY);
            l.photo[k] = true;
          }
          l.tex[k] = tex;
          const img = tex.image as CanvasImageSource;
          l.lift[k] = measureLift(img, CARD_TARGETS, { repeatX: tex.repeat.x, repeatY: tex.repeat.y, offsetX: tex.offset.x, offsetY: tex.offset.y });
          applyForce(l);
        };
        if (got) use(got);
        else
          loader.load(it.url, (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            const img = tex.image as { width?: number; height?: number };
            const c = coverCrop(img.width ?? 0, img.height ?? 0, TILE_W / TILE_H);
            tex.repeat.set(c.repeatX, c.repeatY);
            tex.offset.set(c.offsetX, c.offsetY);
            tex.anisotropy = 8;
            renderer.initTexture(tex);
            disposables.push(tex);
            use(tex);
          });
      });
    },
    stopLaunch() {
      if (L === null) return;
      for (const w of wallTiles) delete w.force;
      for (const w of wallTiles) w.item = -2;
      L = null;
      bokeh.enabled = false;
      goldMatte.roughness = 0.5;
      tipLight.intensity = 0;
      if (bloom) bloom.strength = BRIGHTNESS.bloomStrength;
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
