// 인용이 원문 페이지에 실제로 있는지 대조한다(정적 HTML 기준). 동적 페이지는 브라우저 innerText로 다시 본다.
// 사용: node check-quotes.mjs quotes.json
// quotes.json: [{ "url": "https://…", "quotes": ["원문 그대로", …] }, …]
// 비교는 공백만 하나로 접는다(띄어쓰기 차이까지 원문과 같아야 '있음').
import { readFileSync } from 'node:fs';

const items = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const squash = (s) => s.replace(/\s+/g, ' ');
const strip = (html) => squash(html
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)));

let ok = 0, bad = 0, err = 0;
for (const { url, quotes } of items) {
  let text = '';
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'ko,en;q=0.8' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    text = strip(await r.text());
  } catch (e) {
    err += quotes.length;
    console.log(`열지 못함  ${url}  (${e.message}) → 브라우저로 다시 대조`);
    continue;
  }
  for (const q of quotes) {
    const hit = text.includes(squash(q));
    if (hit) ok++; else bad++;
    console.log(`${hit ? '있음' : '없음'}  ${q}  ← ${url}`);
  }
}
console.log(`\n있음 ${ok} · 없음 ${bad} · 열지 못함 ${err}`);
process.exit(bad || err ? 1 : 0);
