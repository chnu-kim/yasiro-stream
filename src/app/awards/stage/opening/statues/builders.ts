// 직접 깎은 석상 생성기 묶음(작업자 스레드와 메인 스레드가 같이 쓴다)
import type * as THREE from 'three';
import { buildEve } from './eve';
import { buildIllaoi } from './illaoi';
import { buildMagnus } from './magnus';
import { buildMarine } from './marine';
import { buildSpelunky } from './spelunky';
import { buildSteve } from './steve';
import type { StatueId } from './index';

/** compact = 모바일: SDF 칸을 키워 폴리곤을 줄인다 */
export function buildStatue(id: StatueId, compact: boolean): THREE.BufferGeometry {
  switch (id) {
    case 'illaoi':
      return buildIllaoi(compact ? 0.05 : 0.032);
    case 'magnus':
      return buildMagnus(compact ? 0.05 : 0.032);
    case 'eve':
      return buildEve(compact ? 0.045 : 0.028);
    case 'marine':
      return buildMarine(compact ? 0.05 : 0.034);
    case 'steve':
      return buildSteve();
    case 'spelunky':
      return buildSpelunky();
  }
}
