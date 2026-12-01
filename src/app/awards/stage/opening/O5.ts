// 오프닝 5차 컷1 "각인 띠를 스치는 빛 → 92편"(시작하기 → 첫 판, 약 8초).
// 0.0–1.4  입장 카메라 자리에서 받침 띠로 날아든다. 무대 빛줄기·벽·링이 걷히고 띠는 아직 어둡다
// 1.4–4.8  띠 표면을 따라 천천히 옆으로 흐른다(띠에서 0.36m). 왼쪽 뒤 낮은 데서 비스듬히 스치는 빛(실제 스폿)이 띠를 따라 돌며
//          빛의 경계(띠가 빛을 등지는 선)가 '2026 · YASIRO GAME AWARDS'를 한 글자씩 넘어간다 → 글자가 차례로 옆면·그림자를 얻으며 깨어난다.
//          깨어난 글자는 위 앞 부드러운 키가 서서히 받쳐 읽힌다(상태 변화: 어두운 띠 → 다 깨어난 띠)
// 4.8–6.8  물러나며 올라선다. 초점이 띠에서 벽으로 넘어가고, 트로피 뒤 92편이 트로피 머리에서 바깥으로 물결처럼 밝아진다.
//          트로피는 무대 역광을 받은 실루엣·반사로만 보인다(근접하지 않는다)
// 6.9–8.0  원통의 두 판이 카드 자리로 날아와 8.0에 첫 판으로 이어진다.
// 가드: 석상 없음(statues: []), 2D 오버레이·섬광 없음, 화면 안 광원 없음, bloom 임계 1.05.
import * as THREE from 'three';
import { HermitePath, type HKey } from './hermite';
import { layoutCylinder, type OpeningKit, type Slot } from './index';
import { createReliefBand, type ReliefBand } from './band';
import type { Opening } from './O4-08';

export { cardSlot, type OpeningRun } from './O4-08';

type V = [number, number, number];

// ── 시각 ──
const LAND = 1.4;
const SLIDE_END = 4.8;
const OPEN_END = 6.8;
const CARDS_AT = 6.9;
const HANDOFF = 8.0;
/** 92편 점등(트로피 머리에서 바깥으로) */
const WAVE_T0 = 5.35;

// ── 띠(월드: 트로피 그룹이 (0, 1.6, 0), 회전 0) ──
export const BAND_Y = 1.6 + 0.064 + 0.086;
/** 띠 위 카메라 미끄러짐: 방위각(도, +z에서 +x 쪽으로) */
const SLIDE_A0 = -40;
const SLIDE_A1 = 43;
/** 바라보는 점은 카메라보다 이만큼 앞 */
// Codex 진단 1의 3: 비스듬히(시선과 면 법선 67°) 보면 띠가 화면 왼쪽 60%만 차고 먼 글자가 납작했다 → 약 35°
const LOOK_AHEAD = 12;
/** 문구 시작각(도): 착지 화면 가운데 즈음 '2026'이 온다 */
export const PHRASE_AT = -36;
/** 빛 경계(띠가 빛을 등지는 선)가 지나가는 각: 착지 직전 문구 앞 → 미끄러짐 끝에는 문구 끝 너머 */
const WAKE_A0 = -80;
const WAKE_A1 = 70;
const WAKE_T0 = 1.1;
const WAKE_T1 = 4.75;

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const sm = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const rad = THREE.MathUtils.degToRad;
/** 방위각 a(도), 반지름 r, 높이 y의 월드 점 */
export const around = (a: number, r: number, y: number): V => [Math.sin(rad(a)) * r, y, Math.cos(rad(a)) * r];

// ── 92편(O4-08 원통 그대로: 검사값이 있다) ──
const CYL = { radius: 19, rows: 4, arc: 50 / 19, size: 2.3, y0: 9.5, eye: 8, lean: 0.12, depth: 0.4, tilt: 0.05 };
const CYL_DIP = 4;
const CYL_CENTER: V = [0, 0, -3];
const CYL_TALL = { radius: 17, rows: 9, arc: 1.25, size: 1.75, y0: 12.6, eye: 8, lean: 0.25, depth: 0.3, tilt: 0.04 };
const CYL_TALL_CENTER: V = [0, 0, -6];
/** 세로 와이드 카메라 z */
const WIDE_TALL_Z = 15.5;

/** 대기(뒤 하늘 안개): 입장 무대의 검정·금 사이 깊은 호박빛 */
const AIR_LOW = new THREE.Color(0x5a3414);
const AIR_HIGH = new THREE.Color(0x160c05);

interface Plan {
  kit: OpeningKit;
  portrait: boolean;
  path: HermitePath;
  wall: Slot[];
}
let cache: Plan | null = null;
let entry: { pos: V; look: V; fov: number } | null = null;
let band: { kit: OpeningKit; band: ReliefBand } | null = null;
let rot0: { kit: OpeningKit; r: number } | null = null;

function entryKey(kit: OpeningKit) {
  if (entry) return entry;
  const cam = kit.ctx.camera;
  const dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  const look = cam.position.clone().addScaledVector(dir, cam.position.length());
  return { pos: cam.position.toArray() as V, look: look.toArray() as V, fov: cam.fov };
}

function plan(kit: OpeningKit): Plan {
  if (cache?.kit === kit && cache.portrait === kit.portrait) return cache;
  const portrait = kit.portrait;
  const n = kit.posters?.count ?? 92;
  const wall = portrait
    ? layoutCylinder(n, { ...CYL_TALL, center: new THREE.Vector3(...CYL_TALL_CENTER) })
    : layoutCylinder(n, { ...CYL, center: new THREE.Vector3(...CYL_CENTER) }).map((s) => {
        const a = Math.atan2(s.p.x - CYL_CENTER[0], -(s.p.z - CYL_CENTER[2]));
        s.p.y -= CYL_DIP * (1 - Math.cos(a));
        return s;
      });
  cache = { kit, portrait, path: new HermitePath(keys(kit, portrait)), wall };
  return cache;
}

/** 미끄러짐: 원호를 따라 0.4초마다 키(속도 = 접선), 카메라·바라보는 점 모두 */
function slideKeys(portrait: boolean): HKey[] {
  // 눈높이를 띠보다 조금 낮게(단 윗면이 지평선 아래 가는 띠로 눌리고, 띠 뒤가 대기 색이 된다)
  const r = portrait ? 1.68 : 1.75;
  const y = portrait ? 1.72 : 1.7;
  const out: HKey[] = [];
  const N = 9;
  const w = rad(SLIDE_A1 - SLIDE_A0) / (SLIDE_END - LAND); // rad/s
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    const t = lerp(LAND, SLIDE_END, k);
    const a = lerp(SLIDE_A0, SLIDE_A1, k);
    const la = a + LOOK_AHEAD;
    const pos = around(a, r, y);
    // 세로 화면은 위아래가 넓어 단 윗면(검정)이 아래 절반을 채웠다 → 띠를 화면 아래쪽에 두고 위를 대기 색으로
    const look = around(la, 1.2, BAND_Y + (portrait ? 0.07 : 0.012));
    const v: V = [Math.cos(rad(a)) * r * w, 0, -Math.sin(rad(a)) * r * w];
    const lv: V = [Math.cos(rad(la)) * 1.2 * w, 0, -Math.sin(rad(la)) * 1.2 * w];
    const focus = new THREE.Vector3(...pos).distanceTo(new THREE.Vector3(...look));
    out.push({ t, pos, look, fov: portrait ? 34 : 28, focus, aperture: portrait ? 0 : 0.0016, v, lv });
  }
  return out;
}

function keys(kit: OpeningKit, portrait: boolean): HKey[] {
  const e = entryKey(kit);
  const out: HKey[] = [{ t: 0, pos: e.pos, look: e.look, fov: e.fov, aperture: 0 }];
  // 날아들기 중간: 띠 앞 위에서 내려앉는다(트로피 몸을 스치지 않게 앞쪽으로)
  out.push({ t: 0.75, pos: around(-38, 4.2, 3.1), look: around(-20, 1.0, 2.0), fov: 32, aperture: 0 });
  out.push(...slideKeys(portrait));
  // 물러나며 올라선다: 띠 → 트로피 앞 → 벽이 보이는 와이드
  if (portrait) {
    out.push({ t: 5.6, pos: [1.7, 2.05, 5.0], look: [0.3, 3.0, 0], fov: 46, focus: 5, aperture: 0 });
    out.push({ t: OPEN_END, pos: [-0.2, 3.4, WIDE_TALL_Z], look: [0, 11.6, -6], fov: 60, focus: 24, aperture: 0, v: [0.12, 0.04, 0.25], lv: [0.05, 0.04, 0] });
    out.push({ t: HANDOFF, pos: [0.05, 3.44, WIDE_TALL_Z + 0.3], look: [0.05, 11.65, -6], fov: 60, focus: 24, aperture: 0, v: [0.06, 0.01, 0.08] });
    out.push({ t: HANDOFF + 2, pos: [0.15, 3.47, WIDE_TALL_Z + 0.45], look: [0.07, 11.65, -6], fov: 60, focus: 24, aperture: 0 });
  } else {
    // 낮게 물러나며 고개를 든다: 트로피가 화면 아래 가운데 실루엣으로 서고, 그 뒤 위로 92편 벽이 열린다
    // 띠에서 비스듬히 물러난다(빛 받은 띠·받침이 화면 아래에 남은 채 기둥이 선다) → 낮은 와이드
    out.push({ t: 5.6, pos: [1.9, 1.95, 4.3], look: [0.35, 2.7, 0], fov: 40, focus: 4.6, aperture: 0.0005 });
    out.push({ t: OPEN_END, pos: [-0.2, 2.5, 7.9], look: [0, 7.9, -6], fov: 60, focus: 20, aperture: 0, v: [0.15, 0.03, 0.2], lv: [0.05, 0.03, 0] });
    out.push({ t: HANDOFF, pos: [0.0, 2.53, 8.15], look: [0.05, 7.95, -6], fov: 60, focus: 20, aperture: 0, v: [0.08, 0.01, 0.08] });
    out.push({ t: HANDOFF + 2, pos: [0.12, 2.56, 8.3], look: [0.07, 7.95, -6], fov: 60, focus: 20, aperture: 0 });
  }
  return out;
}

const RAKE = new THREE.Color(0xffe4bd);

export const O5: Opening & { prepare(kit: OpeningKit): Promise<void> } = {
  id: 'O5-cut1',
  handoffAt: HANDOFF,
  pickableAt: HANDOFF + 0.5,
  holdAt: CARDS_AT - 0.1,
  warmTimes: [1.0, 2.6, 4.4, 5.6, 6.5, 7.4],
  allPostersWindow: [6.4, CARDS_AT],
  placement: () => ({}),
  /** 부조 띠 만들기(글꼴을 기다린다). kit.ready 뒤 setup 전에 한 번 */
  async prepare(kit) {
    if (band?.kit === kit) return;
    const b = await createReliefBand(kit.ctx.compact);
    b.mesh.visible = false;
    kit.ctx.trophy.add(b.mesh);
    band = { kit, band: b };
  },
  setup(kit) {
    kit.backdrop.low.copy(AIR_LOW);
    kit.backdrop.high.copy(AIR_HIGH);
    if (band?.kit === kit) band.band.setPhraseStart(rad(PHRASE_AT));
    entry = null;
    cache = null;
  },
  idle(kit) {
    const g = kit.ctx.gains;
    g.beams = 1;
    g.wall = 1;
    g.halo = 1;
    g.dust = 1;
    g.haze = 1;
    g.lights = 1;
    g.spin = 1;
    kit.macro = 0;
    kit.exposure = 1;
    kit.envLevel = 1;
    kit.bloomThreshold = null;
    kit.floorReflect = 1;
    kit.stairEdge = 1;
    kit.daisEnv = 1;
    kit.backdrop.level = 0;
    kit.burst.intensity = 0;
    kit.fill.intensity = 0;
    kit.camera.path = null;
    if (kit.engraving) kit.engraving.visible = false;
    if (band?.kit === kit) band.band.mesh.visible = false;
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;
    if (kit.posters) kit.posters.group.visible = false;
    fogTone(kit, 0);
  },
  choreograph(t, kit, run) {
    const { path, wall } = plan(kit);
    kit.camera.path = path;
    const portrait = kit.portrait;
    const g = kit.ctx.gains;
    // 입장 무대 → 띠: 빛줄기·벽·링·먼지를 거둔다
    g.beams = 1 - sm(0, 0.6, t);
    g.wall = 1 - sm(0.05, 0.8, t);
    g.dust = lerp(1, 0.15, sm(0, 1.2, t));
    g.haze = lerp(1, 0.25, sm(0, 1.2, t));
    g.spin = 0;
    const macroIn = sm(0.55, 1.35, t);
    const open = sm(SLIDE_END - 0.1, 6.2, t);
    const macro = macroIn * (1 - open);
    kit.macro = macro;
    // 트로피 회전을 0으로(띠 각이 월드 각과 같아지게). 날아드는 동안
    if (rot0?.kit !== kit) rot0 = { kit, r: kit.ctx.trophy.rotation.y };
    kit.ctx.trophy.rotation.y = lerp(rot0.r, 0, sm(0, 1.2, t));
    // 무대 조명: 띠 동안 거의 끔 → 와이드는 역광 쪽만 남은 실루엣
    const wideLights = portrait ? 0.28 : 0.3;
    g.lights = lerp(lerp(1, 0.015, macroIn), wideLights, sm(5.2, 6.6, t));
    g.halo = (1 - macroIn) + 0.3 * sm(5.6, 6.8, t);
    kit.stairEdge = (1 - macroIn) + 0.25 * sm(5.6, 6.8, t);
    kit.floorReflect = lerp(lerp(1, 0, macroIn), 0.12, sm(5.4, 6.6, t));
    kit.daisEnv = 1 - 0.97 * macro;
    kit.bloomThreshold = 1.05;
    kit.exposure = 1;
    kit.envLevel = 1;
    kit.camera.portraitFov = portrait ? lerp(1, 1.2, macroIn) * (1 - open) + open : 1;
    if (kit.engraving) kit.engraving.visible = false;
    const bd = band?.kit === kit ? band.band : null;
    if (bd) bd.mesh.visible = t < 7.0;
    if (kit.debris) kit.debris.mesh.visible = false;
    if (kit.debrisNear) kit.debrisNear.mesh.visible = false;

    // 지평선 이음매(Codex 진단 1): 먼 바닥·단이 검은 안개로 꺼져 대기 색과 수평으로 끊겼다 → 띠 동안 안개를 대기 색으로
    fogTone(kit, macro);
    // 대기: 띠 뒤 깊은 호박빛(검은 허공이면 금이 탁한 노랑이 된다) → 와이드에서는 낮게
    kit.backdrop.level = 1.1 * macroIn * (1 - 0.7 * sm(5.0, 6.6, t));

    // 스치는 빛(kit.burst 광원을 씀: 광원 수를 바꾸면 셰이더를 다시 만든다).
    // 띠에서 2.6m, 경계보다 58° 뒤에 두면 그 광원에서 본 띠의 지평선이 경계각 + 4.5°가 된다 → 경계 너머는 띠 자신의 그림자
    // 빛 경계: 착지하며 왼쪽에서 화면 가운데 조금 왼쪽(카메라 각 + 12°)까지 들어와 카메라와 함께 가다가, 끝에 남은 글자를 마저 넘어간다.
    // 글자는 오른쪽 지평선 쪽 어둠에서 나와 경계를 넘는 순간 옆면·그림자를 얻는다
    const camA = lerp(SLIDE_A0, SLIDE_A1, clamp01((t - LAND) / (SLIDE_END - LAND)));
    const wake = lerp(WAKE_A0, camA + 10, sm(WAKE_T0, LAND + 0.5, t)) + (WAKE_A1 - SLIDE_A1 - 10) * sm(4.1, WAKE_T1, t);
    const la = wake - 58;
    const rk = kit.burst;
    rk.color.copy(RAKE);
    rk.position.set(...around(la, 2.6, BAND_Y + 0.22));
    // 조준은 필드 높이 60%(Codex 진단 1의 2: 아래 테가 글자보다 먼저 빛났다)
    rk.target.position.set(...around(wake - 8, 1.2, BAND_Y + 0.017));
    rk.target.updateMatrixWorld();
    rk.angle = 0.3;
    rk.penumbra = 0.75;
    rk.distance = 0;
    rk.decay = 2;
    const rakeOn = sm(0.9, 1.5, t) * (1 - sm(5.0, 5.9, t));
    rk.intensity = 16 * rakeOn;
    // 깨어난 글자를 받치는 위 앞 부드러운 키(매크로 키). 미끄러짐이 진행되는 만큼 오른다
    const mk = kit.macroKey;
    const ca = lerp(SLIDE_A0, SLIDE_A1, sm(LAND, SLIDE_END, t));
    mk.position.set(...around(ca + 30, 3.4, BAND_Y + 2.6));
    mk.target.position.set(...around(ca + 26, 1.2, BAND_Y));
    mk.target.updateMatrixWorld();
    mk.angle = 0.45;
    mk.penumbra = 1;
    // 깨어난 글자 면이 검게 잠기지 않게 착지 직후부터 조금
    kit.macroKeyLevel = 0.08 * sm(1.3, 1.9, t) + 0.12 * sm(2.0, 4.7, t);
    // 반사 환경도 처음엔 낮게(경계 너머 글자가 어둠 속에서 기다리는 상태) → 깨어난 만큼 오른다
    kit.macroEnvLevel = 0.1 + 0.36 * sm(1.8, 4.7, t);
    kit.fill.intensity = 0;

    // 92편: 물러나기 시작하면 원통이 어둡게 보이고(0.12) 트로피 머리에서 바깥으로 1.0까지 밝아진다. 두 판은 카드 자리로
    const f = kit.posters;
    if (f) {
      f.group.visible = t >= SLIDE_END - 0.2;
      const cards = run.cards;
      const pair = run.pair;
      const k = sm(CARDS_AT, HANDOFF, t);
      if (cards && pair && k > 0) {
        const to = wall.slice();
        to[pair[0]] = cards[0];
        to[pair[1]] = cards[1];
        f.blend(wall, to, k, 0, (x) => x * x * (3 - 2 * x));
        const k2 = sm(CARDS_AT + 0.1, HANDOFF, t);
        const e2 = k2 * k2 * (3 - 2 * k2);
        const s = f.slots[pair[1]];
        s.p.lerpVectors(wall[pair[1]].p, cards[1].p, e2);
        s.q.slerpQuaternions(wall[pair[1]].q, cards[1].q, e2);
        s.s = lerp(wall[pair[1]].s, cards[1].s, e2);
      } else f.blend(wall, wall, 1);
      const origin = new THREE.Vector3(0, 7.2, 0);
      const speed = portrait ? 13 : 15;
      const pre = sm(SLIDE_END - 0.2, 5.6, t);
      for (let i = 0; i < f.count; i++) {
        const ti = WAVE_T0 + f.slots[i].p.distanceTo(origin) / speed;
        const kk = clamp01((t - ti) / 0.45);
        const on = kk * kk * (3 - 2 * kk);
        const d = (t - ti - 0.45) / 0.5;
        f.lit[i] = pre * (0.12 + 0.88 * on) + 0.18 * Math.exp(-d * d) * on;
      }
      // Codex 진단 1의 2: 와이드에서 트로피 뒤 표지가 어둡다 → 공개 끝에 +0.4EV
      f.uniforms.level.value = lerp(0.9, 1.2, sm(5.6, 6.8, t));
      f.uniforms.sat.value = lerp(0.5, 0.9, sm(WAVE_T0, 7.0, t));
      f.uniforms.keyMix.value = 1;
      f.uniforms.keyPos.value.set(0, portrait ? 13 : 11, 6);
      f.uniforms.keyRange.value = portrait ? 22 : 25;
      f.flat.fill(0);
      f.pop.fill(0);
      if (pair) {
        for (const [j, i] of pair.entries()) {
          const kj = sm(CARDS_AT + j * 0.1, HANDOFF - 0.1, t);
          f.flat[i] = kj;
          f.pop[i] = kj;
          f.lit[i] = lerp(f.lit[i], 1.12, kj);
        }
      }
    }
  },
  handoffCamera(kit) {
    const { path } = plan(kit);
    const s = path.sample(HANDOFF);
    return { pos: s.pos.clone(), look: s.look.clone(), fov: s.fov };
  },
};

let fogRec: { kit: OpeningKit; c: THREE.Color; d: number } | null = null;
const FOG_AIR = new THREE.Color(0x1e1008);
function fogTone(kit: OpeningKit, k: number) {
  const fog = kit.ctx.scene.fog as THREE.FogExp2 | null;
  if (!fog) return;
  if (fogRec?.kit !== kit) fogRec = { kit, c: fog.color.clone(), d: fog.density };
  fog.color.copy(fogRec.c).lerp(FOG_AIR, k);
  fog.density = lerp(fogRec.d, 0.05, k);
}

/** 문구 글자 [왼쪽, 오른쪽] 끝의 방위(도, 트로피 회전 0, 빈칸 제외). 띠를 아직 안 만들었으면 null */
export function phraseGlyphSpans(kit: OpeningKit): [number, number][] | null {
  if (band?.kit !== kit) return null;
  return band.band.glyphSpans.map(([a, b]) => [PHRASE_AT + THREE.MathUtils.radToDeg(a), PHRASE_AT + THREE.MathUtils.radToDeg(b)]);
}

/** 시작하기 순간 입장 카메라·트로피 각도를 적어 둔다(경로 첫 키) */
export function beginO5(kit: OpeningKit) {
  entry = null;
  entry = entryKey(kit);
  cache = null;
  rot0 = { kit, r: kit.ctx.trophy.rotation.y };
}

export type { Opening };
