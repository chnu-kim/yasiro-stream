// PreToolUse(Write): 새 화면 파일(src/app 아래 .tsx·.module.css, API·테스트 제외)을 만들기 전에 이 대화에서 design-decision 스킬을 열었는지 본다.
// 2026-12-28 선정 부문 발표·정리 화면은 사용자가 "진행해"라고만 해서 prompt-router(낱말 감지)가 걸리지 않았고,
// 레퍼런스 없이 9분 만에 만들어졌다. 그래서 말이 아니라 "새 화면을 만드는 일" 자체에 건다.
// 이미 있는 파일을 고치는 작은 수정은 막지 않는다.
import { readFileSync, existsSync } from 'node:fs';
import { readInput, norm } from './lib.mjs';

const input = readInput();
const file = norm(input.tool_input?.file_path);
if (!/\/src\/app\/.+\.(tsx|module\.css)$/.test(file)) process.exit(0);
if (/\/src\/app\/api\/|\.test\.tsx$/.test(file)) process.exit(0);
if (existsSync(input.tool_input.file_path)) process.exit(0);
const path = input.transcript_path;
if (!path || !existsSync(path)) process.exit(0);

const opened = readFileSync(path, 'utf8').split(/\r?\n/).some((l) => {
  if (!l.includes('design-decision')) return false;
  try {
    const r = JSON.parse(l);
    return (r.message?.content || []).some?.((c) => c.type === 'tool_use' && c.name === 'Skill'
      && String(c.input?.skill || '').split(':').pop() === 'design-decision');
  } catch { return false; }
});
if (!opened) {
  process.stderr.write('새 화면 파일을 만들려는데 이 대화에서 design-decision 스킬을 열지 않았습니다. '
    + '스킬을 열고 정할 것 목록 → 직접 본 레퍼런스와 그 이유 → 시안 2~3개 + 대조군 → 사용자 판정 순서를 따르세요. '
    + '사용자가 이미 고른 시안을 옮기는 일이면 스킬을 연 뒤 어느 판정을 옮기는지 적고 진행하세요.\n');
  process.exit(2);
}
