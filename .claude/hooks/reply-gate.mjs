// Stop: 답을 끝내기 전에 세 가지를 막는다(2026-12-28, 되풀이된 실패).
// 1) 새 화면 문구 초안을 냈는데 이 대화에서 screen-copy 스킬을 연 적이 없음
// 2) 이번 차례에 조사 에이전트 결과를 받았는데 research-verify 스킬을 연 적이 없음
// 3) 이번 차례에 화면 파일을 고쳤는데 그 뒤에 찍은 화면을 보지 않음(아래)
// 막으면 {"decision":"block","reason"}로 Claude에게 되돌린다. stop_hook_active면 한 번만 막고 통과(무한 반복 방지).
import { readFileSync, existsSync, statSync } from 'node:fs';
import { readInput, norm } from './lib.mjs';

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

// 3) 이번 차례에 화면 파일을 고쳤는데, 마지막 수정 뒤에 찍은 화면을 보지 않고 끝냄(2026-12-28: 숫자 줄을 고치고 다시 찍지 않은 채 보고했다).
//    본 것으로 치는 것: 마지막 수정보다 나중에 만들어진 이미지 파일을 Read, 또는 파일로 저장하지 않은 스크린샷(바로 보임).
const uses = turn.flatMap((r) => (r.type === 'assistant' && Array.isArray(content(r)) ? content(r) : [])
  .filter((c) => c.type === 'tool_use').map((c) => ({ c, t: Date.parse(r.timestamp || '') })));
const screenFile = (p) => /\/src\/app\/.+\.(tsx|css)$/.test(p) && !/\/src\/app\/api\/|\.test\.tsx$/.test(p);
let lastEdit = -1;
uses.forEach(({ c }, i) => { if (/^(Edit|Write|MultiEdit)$/.test(c.name) && screenFile(norm(c.input?.file_path))) lastEdit = i; });
if (lastEdit >= 0) {
  const editAt = uses[lastEdit].t;
  const seen = uses.slice(lastEdit + 1).some(({ c }) => {
    if (c.name === 'Read' && /\.(png|jpe?g|webp)$/i.test(c.input?.file_path || '')) {
      if (Number.isNaN(editAt)) return true;
      try { return statSync(c.input.file_path).mtimeMs >= editAt; } catch { return false; }
    }
    if (/take_screenshot$/.test(c.name)) return !c.input?.filePath;
    return /claude-in-chrome__computer$/.test(c.name) && c.input?.action === 'screenshot';
  });
  if (!seen && !/화면\s*확인\s*못\s*함/.test(text))
    reasons.push('이번 차례에 화면 파일을 고쳤는데 그 뒤에 찍은 화면을 원본으로 보지 않았다. 고친 화면을 다시 찍어 직접 보고(전후 비교면 같은 크기·같은 장면), 볼 수 없으면 답에 "화면 확인 못 함"과 이유를 밝혀라.');
}

if (reasons.length) process.stdout.write(JSON.stringify({ decision: 'block', reason: '[하네스] ' + reasons.join(' / ') }));
