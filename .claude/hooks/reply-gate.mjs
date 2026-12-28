// Stop: 답을 끝내기 전에 두 가지를 막는다(2026-12-28, 되풀이된 실패).
// 1) 새 화면 문구 초안을 냈는데 이 대화에서 screen-copy 스킬을 연 적이 없음
// 2) 이번 차례에 조사 에이전트 결과를 받았는데 research-verify 스킬을 연 적이 없음
// 막으면 {"decision":"block","reason"}로 Claude에게 되돌린다. stop_hook_active면 한 번만 막고 통과(무한 반복 방지).
import { readFileSync, existsSync } from 'node:fs';
import { readInput } from './lib.mjs';

const input = readInput();
if (input.stop_hook_active) process.exit(0);
const path = input.transcript_path;
if (!path || !existsSync(path)) process.exit(0);

const rows = readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean)
  .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);

const content = (r) => r.message?.content;
const isRealUser = (r) => r.type === 'user' && typeof content(r) === 'string'
  && !/\[Subagent hand-back\]|<task-notification>|^<system-reminder>|^<local-command|^<command-/.test(content(r));
const handBack = (r) => r.type === 'user' && JSON.stringify(content(r) ?? '').includes('[Subagent hand-back]');
const skillsUsed = new Set(rows.filter((r) => r.type === 'assistant' && Array.isArray(content(r)))
  .flatMap((r) => content(r).filter((c) => c.type === 'tool_use' && c.name === 'Skill').map((c) => String(c.input?.skill || '').split(':').pop())));

let last = -1;
rows.forEach((r, i) => { if (isRealUser(r)) last = i; });
const turn = rows.slice(last + 1);
const text = turn.filter((r) => r.type === 'assistant' && Array.isArray(content(r)))
  .flatMap((r) => content(r).filter((c) => c.type === 'text').map((c) => c.text)).join('\n');

const reasons = [];
const quoted = (text.match(/「[^」]{2,80}」/g) || []).length;
if (quoted >= 2 && /초안|문구|카피|설명\s*한\s*줄|숫자\s*한\s*줄|라벨|문장/.test(text) && !skillsUsed.has('screen-copy'))
  reasons.push('이 답에 새 화면 문구 초안이 보이는데 이 대화에서 screen-copy 스킬을 연 적이 없다. 스킬을 열고 1단계(한국어 원문과 그 이유 조사)부터 다시 하라. 기존에 확정된 문구를 인용만 한 것이면 답에 "확정 문구 인용"이라고 밝혀라.');
const agentResearch = turn.some(handBack);
if (agentResearch && !skillsUsed.has('research-verify'))
  reasons.push('이번 차례에 조사 에이전트 결과를 받았는데 research-verify 스킬을 연 적이 없다. 결과를 사용자에게 옮기기 전에 스킬의 대조 단계(인용 원문 확인, 이유 근거 확인, 부족하면 추가 조사)를 하라.');

if (reasons.length) process.stdout.write(JSON.stringify({ decision: 'block', reason: '[하네스] ' + reasons.join(' / ') }));
