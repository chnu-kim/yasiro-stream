// 오프닝 등록부(4차 공통 이음 O4-00): '시작하기' 뒤 ~ 첫 판 대결 화면까지의 안무.
// 후보마다 opening/O4-xx.ts 하나만 만들고 여기 등록한다. 무대·키트는 runtime.ts가 띄우고, 안무는 choreograph(t)만 정한다.
import type { OpeningKit, StatuePlacement, StatueId } from '../stage/opening';
import { O4_12 } from './O4-12';

/** DOM 카드 그림 상자(화면 비율 0~1, 왼쪽 위 원점) */
export interface CardRect {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface OpeningRun {
  /** 첫 판 두 편의 포스터 인덱스(92편 안). 대진이 아직 안 왔거나 92편 밖이면 null */
  pair: [number, number] | null;
  /** 대결 화면 카드 그림 상자 두 개(화면 비율). MatchScreen이 마운트되면 생긴다 */
  cards: [CardRect, CardRect] | null;
  portrait: boolean;
}

export interface Opening {
  id: string;
  /** 전체 길이(초). handoffAt과 같거나 조금 뒤 */
  length: number;
  /** DOM 카드가 겹쳐 나타나고 캔버스가 사라지기 시작하는 시각(초) */
  handoffAt: number;
  /** 대진이 이 시각까지 안 오면 시계를 여기서 붙잡고 기다린다(마지막 와이드의 느린 drift) */
  holdAt: number;
  /** 대진이 늦으면 holdAt부터 느린 시계로 여기까지 흐르다 멈춘다(없으면 holdAt에서 멈춤) */
  holdCap?: number;
  /** MatchScreen을 미리 마운트해 카드 자리를 재는 시각(초). handoffAt보다 앞 */
  mountAt: number;
  /** 준비 때 셰이더를 미리 컴파일할 비트 시각들(비트마다 재질 상태가 다르다). 없으면 runtime 기본 */
  warmTimes?: number[];
  placement?(portrait: boolean): Partial<Record<StatueId, StatuePlacement>> | undefined;
  choreograph(t: number, kit: OpeningKit, run: OpeningRun, dt: number): void;
}

export const OPENINGS: Record<string, Opening> = { 'O4-12': O4_12 };
export const DEFAULT_OPENING = 'O4-12';
