// 석상 목록. 석상마다 load()가 교체 지점이다: 지금은 직접 깎은 지오메트리를 돌려주고, 나중에 실제 모델(glb)로 바꾸면
// 이 함수만 GLTFLoader로 읽어 { geometry 또는 object, gold 마스크 }를 돌려주게 고친다(배치·조명·카메라 초점은 그대로).
import * as THREE from 'three';
import type { StoneGoldOptions } from '../stoneGold';

export type StatueId = 'illaoi' | 'spelunky' | 'magnus' | 'steve' | 'eve' | 'marine';

type V = [number, number, number];

export interface StatueDef {
  id: StatueId;
  /** 사람이 읽는 이름 */
  label: string;
  /** 림 라이트 색(석상마다 다르게, WCS 참고) */
  rim: number;
  /** 둘째 림(반대쪽 뒤 아래, 색을 조금 비틀어). WCS 석상은 양쪽 윤곽에 서로 다른 색이 묻는다(r2 심사 7) */
  rim2: number;
  /** 림 라이트가 오는 쪽(석상 기준 -1 왼쪽 뒤, 1 오른쪽 뒤) */
  rimSide: -1 | 1;
  /** 모델 높이(받침 위, m) 대략. 배치·카메라 거리 계산에 쓴다 */
  height: number;
  /** 카메라 초점(석상 로컬, 받침 윗면이 원점). 근접 컷의 '부분 → 얼굴' 순서에 쓴다 */
  focus: { face: V; prop: V; base: V };
  material?: StoneGoldOptions;
  /** 림 세기 배율(평평한 면이 많은 석상은 낮게: 면 전체가 네온판처럼 빛났다) */
  rimGain?: number;
  /** 뒤 색 안개 배율 */
  glowGain?: number;
  /** 정면 중성 키 세기 배율 */
  keyGain?: number;
  /** 둘째 림 세기 배율 */
  rim2Gain?: number;
  /** 정면 키 자리(석상 로컬, 배율 전, 받침 윗면 원점). 부조처럼 앞면이 평평하면 옆에서 비껴(그레이징) */
  keyAt?: V;
  /** 근접 카메라가 설 방향(석상 로컬 yaw, rad). 기본 0 = 정면 */
  view?: number;
  /** 근접 구도(석상 로컬, 받침 윗면 원점, 배율 전): WCS '부분 → 얼굴' 두 컷. cam = 카메라 자리, look = 바라볼 점 */
  shots: { part: { cam: V; look: V }; face: { cam: V; look: V } };
  /** 교체 지점. compact = 모바일(칸을 키워 폴리곤을 줄인다) */
  load(compact: boolean): Promise<THREE.BufferGeometry>;
}

export const STATUES: Record<StatueId, StatueDef> = {
  illaoi: {
    id: 'illaoi',
    label: '일라오이',
    rim: 0x3fd6a8,
    rim2: 0x4aa8d8,
    rimSide: 1,
    height: 5.7,
    focus: { face: [0, 3.65, 0.1], prop: [-1.1, 4.95, 0.15], base: [0.9, 1.6, -0.2] },
    // r3: 근접은 부분만(얼굴 없는 머리를 가운데 두지 않는다, r2 심사 2·10). face = 높이 든 금 신상과 팔을 아래에서
    shots: { face: { cam: [1.5, 3.3, 2.2], look: [-0.7, 4.6, 0] }, part: { cam: [-0.1, 4.1, 1.5], look: [-1.1, 4.95, 0.15] } },
    rimGain: 0.4,
    material: { hammer: 0.12, goldRoughness: 0.42 },
    rim2Gain: 0.45,
    load: (c) => buildOffThread('illaoi', c),
  },
  spelunky: {
    id: 'spelunky',
    label: '스펠렁키 2 아나',
    rim: 0xff9a3c,
    rim2: 0x5f86ff,
    rimSide: -1,
    height: 4.5,
    focus: { face: [0, 2.7, 0.2], prop: [-0.9, 3.1, 0.2], base: [0.9, 2.2, 0.3] },
    shots: { face: { cam: [-1.3, 2.45, 2.4], look: [-0.35, 2.95, 0.4] }, part: { cam: [0.3, 2.5, 1.7], look: [-0.75, 3.0, 0.4] } },
    material: { cracks: 0.45 },
    keyAt: [4.6, 4.4, 1.2],
    rimGain: 0.5,
    load: (c) => buildOffThread('spelunky', c),
  },
  magnus: {
    id: 'magnus',
    label: '매그너스',
    rim: 0xff4a3a,
    rim2: 0xffa040,
    rimSide: -1,
    height: 4.0,
    focus: { face: [0.26, 3.55, 0], prop: [1.4, 1.95, 0], base: [-1.6, 0.73, 0.4] },
    shots: { face: { cam: [4.4, 2.5, 4.4], look: [0.3, 1.95, 0] }, part: { cam: [2.9, 1.0, 1.8], look: [1.3, 1.2, 0] } },
    material: { grain: 1.4 },
    view: 0.75,
    load: (c) => buildOffThread('magnus', c),
  },
  steve: {
    id: 'steve',
    label: '스티브',
    rim: 0x7dff5a,
    rim2: 0x4ad8ff,
    rimSide: 1,
    height: 5.6,
    focus: { face: [0, 3.2, 0.5], prop: [0.6, 5.0, 0.4], base: [0, 1.4, 0.3] },
    shots: { face: { cam: [1.9, 3.3, 2.5], look: [0.6, 4.8, 0.3] }, part: { cam: [1.9, 3.9, 2.0], look: [0.8, 5.0, 0.3] } },
    material: { voxel: true, cracks: 0.6, goldRoughness: 0.5 },
    rimGain: 0.15,
    rim2Gain: 0.6,
    glowGain: 0.35,
    load: (c) => buildOffThread('steve', c),
  },
  eve: {
    id: 'eve',
    label: '이브',
    rim: 0xff5fc8,
    rim2: 0x8a6bff,
    rimSide: -1,
    height: 4.2,
    focus: { face: [0, 3.9, 0.1], prop: [0.9, 1.3, 0.35], base: [-0.2, 3.0, -0.4] },
    shots: { face: { cam: [1.3, 1.4, 1.3], look: [0.72, 1.85, 0.25] }, part: { cam: [1.7, 1.3, 1.6], look: [0.8, 1.6, 0.35] } },
    material: { grain: 1.8 },
    rimGain: 0.7,
    load: (c) => buildOffThread('eve', c),
  },
  marine: {
    id: 'marine',
    label: '해병',
    rim: 0x4a8cff,
    rim2: 0xa66bff,
    rimSide: 1,
    height: 4.0,
    focus: { face: [0, 3.5, 0.4], prop: [-0.9, 3.2, 0.95], base: [0.86, 3.2, 0] },
    shots: { face: { cam: [2.0, 3.2, 1.7], look: [0.35, 3.35, 0.1] }, part: { cam: [-1.7, 2.5, 2.3], look: [-0.7, 3.0, 0.7] } },
    material: { goldRoughness: 0.45 },
    load: (c) => buildOffThread('marine', c),
  },
};

export const STATUE_ORDER: StatueId[] = ['illaoi', 'spelunky', 'magnus', 'steve', 'eve', 'marine'];

// ── 작업자 풀: 석상 생성(SDF 메시화)을 메인 스레드 밖에서. 작업자를 못 쓰면 메인 스레드에서 만든다 ──
let pool: Worker[] | null = null;
let nextReq = 1;
let rr = 0;
const waiting = new Map<number, (geo: THREE.BufferGeometry | null) => void>();

function workers(): Worker[] {
  if (pool) return pool;
  pool = [];
  try {
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ req: number; ok: boolean; attrs?: Record<string, { array: Float32Array; itemSize: number }>; index?: Uint32Array | Uint16Array | null }>) => {
        const done = waiting.get(e.data.req);
        waiting.delete(e.data.req);
        if (!done) return;
        if (!e.data.ok || !e.data.attrs) return done(null);
        const geo = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(e.data.attrs)) geo.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize));
        if (e.data.index) geo.setIndex(new THREE.BufferAttribute(e.data.index, 1));
        done(geo);
      };
      pool.push(w);
    }
  } catch {
    pool = [];
  }
  return pool;
}

// ── 만든 석상 지오메트리 캐시(IndexedDB): 끌 자국 SDF 메시화가 석상마다 수 초라 재방문은 읽기만 한다.
//    석상 모양(builders)을 고치면 GEO_CACHE_VERSION을 올린다. 막혀 있으면(사생활 보호 모드 등) 그냥 만든다 ──
const GEO_CACHE_VERSION = 'r4o7b';
const DB_NAME = 'yasiro-awards-statues';
type GeoRecord = { attrs: Record<string, { array: Float32Array; itemSize: number }>; index: Uint32Array | Uint16Array | null };
let dbp: Promise<IDBDatabase | null> | null = null;
function openDb(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('geo');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbp;
}
async function cacheGet(key: string): Promise<GeoRecord | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const r = db.transaction('geo', 'readonly').objectStore('geo').get(key);
      r.onsuccess = () => resolve((r.result as GeoRecord | undefined) ?? null);
      r.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function cachePut(key: string, geo: THREE.BufferGeometry) {
  const db = await openDb();
  if (!db) return;
  const rec: GeoRecord = { attrs: {}, index: (geo.index?.array as Uint32Array | Uint16Array | undefined) ?? null };
  for (const [name, a] of Object.entries(geo.attributes)) rec.attrs[name] = { array: (a as THREE.BufferAttribute).array as Float32Array, itemSize: a.itemSize };
  try {
    db.transaction('geo', 'readwrite').objectStore('geo').put(rec, key);
  } catch {
    // 저장 실패는 무시(다음에 다시 만든다)
  }
}
function fromRecord(rec: GeoRecord): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(rec.attrs)) geo.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize));
  if (rec.index) geo.setIndex(new THREE.BufferAttribute(rec.index, 1));
  return geo;
}

/** 석상 하나: 캐시에 있으면 읽고, 없으면 작업자에서 만든 뒤 저장한다 */
export async function buildOffThread(id: StatueId, compact: boolean): Promise<THREE.BufferGeometry> {
  const key = `${GEO_CACHE_VERSION}-${id}-${compact ? 'm' : 'd'}`;
  const hit = typeof indexedDB === 'undefined' ? null : await cacheGet(key);
  if (hit) return fromRecord(hit);
  const geo = await buildFresh(id, compact);
  if (typeof indexedDB !== 'undefined') void cachePut(key, geo);
  return geo;
}

/** 석상 하나를 작업자에서 만든다(실패하면 메인 스레드) */
function buildFresh(id: StatueId, compact: boolean): Promise<THREE.BufferGeometry> {
  const ws = typeof Worker === 'undefined' ? [] : workers();
  const main = async () => (await import('./builders')).buildStatue(id, compact);
  if (ws.length === 0) return main();
  const req = nextReq++;
  const w = ws[rr++ % ws.length];
  return new Promise((resolve) => {
    waiting.set(req, (geo) => (geo ? resolve(geo) : void main().then(resolve)));
    w.postMessage({ req, id, compact });
  });
}

/** 작업자를 끝낸다(무대 dispose) */
export function disposeStatueWorkers() {
  for (const w of pool ?? []) w.terminate();
  pool = null;
}
