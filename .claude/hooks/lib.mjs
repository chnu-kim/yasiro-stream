// hook 공용: stdin JSON 읽기, 경로 정규화.
import { readFileSync } from 'node:fs';

export function readInput() {
  const raw = readFileSync(0, 'utf8');
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

// Windows 경로(D:\a\b)와 POSIX 경로를 같은 모양(/)으로.
export const norm = (p) => String(p || '').replace(/\\/g, '/');
