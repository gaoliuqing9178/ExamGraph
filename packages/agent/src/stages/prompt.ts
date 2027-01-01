import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * prompts/<stage>_v<N>.md 集中管理（§5.5）。
 *
 * 源码运行时 import.meta.url 在 src/stages/，构建后 tsup 打成 dist/index.js；
 * 两个位置都尝试，确保源码测试与构建产物都能读取同一份提示词文件。
 */
const PROMPT_DIRS = [
  new URL('../../prompts/', import.meta.url),
  new URL('../prompts/', import.meta.url),
];

export function promptFilePath(fileName: string): string {
  for (const dir of PROMPT_DIRS) {
    const candidate = fileURLToPath(new URL(fileName, dir));
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`MISSING_PROMPT: ${fileName}`);
}

export function loadPrompt(fileName: string): string {
  const text = readFileSync(promptFilePath(fileName), 'utf8').trim();
  if (text === '') throw new Error(`EMPTY_PROMPT: ${fileName}`);
  return text;
}
