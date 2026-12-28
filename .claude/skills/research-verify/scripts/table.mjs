#!/usr/bin/env node
// 조사표 검사: 빈칸, 근거 강도·확인 표기, 출처 자리, 근거 있는 줄이 절반 이상인지 본다. 통과 0 / 모자람 1.
//   node .claude/skills/research-verify/scripts/table.mjs <파일.md>
// 다른 세션(Vod 프로젝트 scripts/dev/table.mjs, 2026-12-28)의 방식을 이 프로젝트 칸에 맞춰 옮겼다.
// 이 검사는 모양만 본다. 출처가 정말 그 말을 하는지는 check-quotes.mjs나 브라우저로 직접 대조한다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const COLUMNS = ['정할 것', '본 사례', '그렇게 한 이유', '근거 강도', '출처', '확인', '우리 조건에서', '반대 근거', '결정'];
const STRENGTH = ['팀이 직접', '전문가 지침', '연구', '2차 기사', '근거 못 찾음'];
const SEEN = ['직접 봄', '원문 대조', '자막·챕터만', '제목만', '기사 인용', '원문 불일치'];
const LINK = /https?:\/\/\S+|`[^`]+`/;
const EMPTY = /^(-|–|—|\?|TODO|미정)?$/i;

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());

/** 조사표를 모두 찾아 모자란 점을 돌려준다. 표가 없으면 null */
export function checkTable(text) {
  const lines = text.split(/\r?\n/);
  const bad = [];
  const rows = [];
  lines.forEach((line, i) => {
    if (!line.trim().startsWith('|')) return;
    const head = cells(line);
    if (!COLUMNS.every((c) => head.includes(c))) return;
    for (let n = i + 2; n < lines.length && lines[n].trim().startsWith('|'); n += 1) {
      const row = Object.fromEntries(cells(lines[n]).map((c, k) => [head[k], c]));
      rows.push(row);
      const empty = COLUMNS.filter((c) => EMPTY.test(row[c] ?? ''));
      for (const c of empty) bad.push(`${n + 1}행: '${c}'가 비었다(없으면 "없음"과 찾아본 곳을 적는다)`);
      if (empty.length) continue;
      if (!STRENGTH.includes(row['근거 강도'])) bad.push(`${n + 1}행: '근거 강도'는 ${STRENGTH.join('·')} 가운데 하나다: ${row['근거 강도']}`);
      if (!SEEN.some((s) => row['확인'].includes(s))) bad.push(`${n + 1}행: '확인'에 ${SEEN.join('·')} 가운데 하나를 적는다: ${row['확인']}`);
      if (row['근거 강도'] !== '근거 못 찾음' && !LINK.test(row['출처'])) bad.push(`${n + 1}행: 출처에 링크나 \`파일\` 자리가 없다`);
      if (/직접 봄/.test(row['확인']) && !LINK.test(row['본 사례'] + row['출처'])) bad.push(`${n + 1}행: 직접 봤다면 캡처 파일이나 링크를 적는다`);
    }
  });
  if (!rows.length) return null;
  const weak = rows.filter((r) => ['근거 못 찾음', '2차 기사'].includes(r['근거 강도'])).length;
  if (weak * 2 > rows.length) bad.push('근거를 찾은 줄(팀이 직접·전문가 지침·연구)이 절반이 안 된다: 더 찾거나 사용자에게 먼저 알린다');
  return bad;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) { console.error('쓰기: node table.mjs <파일.md>'); process.exit(2); }
  const bad = checkTable(readFileSync(file, 'utf8'));
  if (bad === null) { console.error(`조사표가 없다. 칸: | ${COLUMNS.join(' | ')} |`); process.exit(1); }
  for (const line of bad) console.error(line);
  if (!bad.length) console.log('조사표 통과');
  process.exitCode = bad.length ? 1 : 0;
}
