/**
 * INFRA-02 AC2 —— LibreOffice PPTX→PDF 转换与中文字形验证。
 *
 * 关键教训（早期版本用 pdftotext + grep，已废弃）：
 *   把容器内 CJK 字体全部删除后，pdftotext 依然能提取出完整中文，
 *   但页面渲染出来全是空心方框（豆腐块）。**文本层检测在原理上测不出豆腐块。**
 *   因此本脚本必须做视觉验证：渲染灰度位图，用「相邻重复行比例」判别。
 *
 * 判据来自实测（60 dpi 灰度，801×450）：
 *   正常态  重复行比例 6.4%   墨迹占比 0.0298
 *   豆腐块  重复行比例 24.4%  墨迹占比 0.0201
 * 豆腐块是整齐方框阵列，相邻行高度重复；真字形笔画有疏密变化。
 *
 * 用法：pnpm verify:libreoffice
 */
import { execFileSync } from 'node:child_process';

interface Case {
  name: string;
  pptx: string;
  /** 文本层必须出现的中文片段（缺了说明 CJK 抽取或字体链路坏了） */
  cjk: string;
  /** 文本层必须出现的拉丁片段 */
  latin: RegExp;
}

const CASES: readonly Case[] = [
  {
    name: 'cjk-fonts.pptx',
    pptx: '/fixtures/cjk-fonts.pptx',
    cjk: '考图急救站',
    latin: /ExamGraph/,
  },
  // 必须与 CJK 样例字节不同，否则「两份样本」只是同一文件的两次转换
  {
    name: 'mixed-shapes.pptx',
    pptx: '/fixtures/mixed-shapes.pptx',
    cjk: '协议分层',
    latin: /HTTP|TCP/,
  },
];

/** 阈值：重复行比例 > 15% 判豆腐块（正常 6.4%，豆腐块 24.4%） */
const REPEAT_THRESHOLD = 0.15;
/** 阈值：墨迹占比 < 0.8% 判空白/异常 */
const INK_MIN = 0.008;

function docker(script: string): string {
  return execFileSync('docker', ['compose', 'exec', '-T', 'libreoffice', 'sh', '-c', script], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function convertAndRender(pptx: string): { text: string; pgm: Buffer } {
  const base = pptx.replace(/^.*\//, '').replace(/\.pptx$/, '');
  docker(
    `rm -rf /tmp/v && mkdir -p /tmp/v && ` +
      `soffice --headless --norestore -env:UserInstallation=file:///tmp/v/p ` +
      `--convert-to pdf ${pptx} --outdir /tmp/v >/dev/null 2>&1 && ` +
      `pdftoppm -gray -r 60 -f 1 -l 1 /tmp/v/${base}.pdf /tmp/v/gray 2>/dev/null`,
  );
  const text = docker(`pdftotext /tmp/v/${base}.pdf - 2>/dev/null`);
  const b64 = docker(`base64 /tmp/v/gray-1.pgm`).replace(/\s/g, '');
  return { text, pgm: Buffer.from(b64, 'base64') };
}

interface BitmapStats {
  ink: number;
  repeat: number;
  rows: number;
  width: number;
  height: number;
}

/** 解析 P5 二进制 PGM 并统计逐行墨迹 */
function analyzePgm(buf: Buffer): BitmapStats {
  // 头部：P5 \n 宽 高 \n 255 \n
  let pos = 0;
  const readLine = (): string => {
    let s = '';
    while (pos < buf.length && buf[pos] !== 0x0a) s += String.fromCharCode(buf[pos++] ?? 0);
    pos++;
    return s;
  };
  const magic = readLine();
  if (magic !== 'P5') throw new Error(`不是 P5 PGM：${magic}`);
  const dims = readLine().trim().split(/\s+/);
  const width = Number(dims[0]);
  const height = Number(dims[1]);
  readLine(); // maxval

  const px = buf.subarray(pos);
  const rowInk: number[] = [];
  for (let r = 0; r < height; r++) {
    let c = 0;
    for (let i = 0; i < width; i++) {
      const v = px[r * width + i];
      if (v !== undefined && v < 128) c++;
    }
    rowInk.push(c);
  }

  const nonEmpty = rowInk.filter((c) => c > 0);
  const n = nonEmpty.length;
  let repeats = 0;
  for (let i = 1; i < n; i++) if (nonEmpty[i] === nonEmpty[i - 1]) repeats++;
  const dark = rowInk.reduce((a, b) => a + b, 0);

  return {
    ink: dark / (width * height),
    repeat: n > 0 ? repeats / n : 0,
    rows: n,
    width,
    height,
  };
}

let allPass = true;
const check = (name: string, pass: boolean, detail = ''): void => {
  if (!pass) allPass = false;
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};

console.log('== LibreOffice PPTX→PDF 转换与中文字形验证 ==\n');

for (const c of CASES) {
  console.log(`--- ${c.name} ---`);
  let text: string;
  let pgm: Buffer;
  try {
    ({ text, pgm } = convertAndRender(c.pptx));
  } catch (err) {
    check('转换与渲染', false, (err as Error).message.split('\n')[0]);
    continue;
  }

  // 1. 文本层：非空且含中文（空文本会让后续判断失去意义）
  check('文本层非空', text.trim().length > 0, `${text.length} 字符`);
  check('文本层含中文标题', text.includes(c.cjk), `期望「${c.cjk}」`);
  check('文本层含拉丁文本', c.latin.test(text));

  // 2. 视觉层：渲染位图判豆腐块
  let stats: BitmapStats;
  try {
    stats = analyzePgm(pgm);
  } catch (err) {
    check('位图解析', false, (err as Error).message);
    continue;
  }
  console.log(
    `  位图 ${stats.width}×${stats.height}，有墨行 ${stats.rows}，` +
      `墨迹占比 ${stats.ink.toFixed(4)}，重复行比例 ${stats.repeat.toFixed(4)}`,
  );
  check('页面非空白', stats.rows > 0 && stats.ink >= INK_MIN, `ink=${stats.ink.toFixed(4)}`);
  check(
    `无豆腐块（重复行比例 ≤ ${REPEAT_THRESHOLD}）`,
    stats.repeat <= REPEAT_THRESHOLD,
    `repeat=${stats.repeat.toFixed(4)}`,
  );

  console.log('');
}

console.log(allPass ? '全部通过' : '存在失败项');
process.exit(allPass ? 0 : 1);
