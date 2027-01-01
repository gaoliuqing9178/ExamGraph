/**
 * WEB-08 KaTeX 公式渲染工具（2026-12-22 负责人批准引入 `katex@0.19.1` 运行时依赖）。
 * 禁用 trust 扩展（防 XSS），启用 throwOnError，异常安全降级显示原始 LaTeX 且零控制台报错。
 */
import katex from 'katex';

export interface LatexRenderResult {
  ok: boolean;
  html: string;
  error?: string;
}

export function renderLatex(formula: string, displayMode = true): LatexRenderResult {
  const trimmed = formula.trim();
  if (trimmed === '') return { ok: false, html: '', error: '空公式' };
  try {
    const html = katex.renderToString(trimmed, {
      displayMode,
      throwOnError: true,
      strict: 'ignore',
      trust: false,
    });
    return { ok: true, html };
  } catch (error) {
    return {
      ok: false,
      html: '',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function formatLectureTimestamp(raw?: string | null): string {
  if (raw === undefined || raw === null || raw.trim() === '') return '生成时间未记录';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '生成时间未记录';
  return parsed.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}
