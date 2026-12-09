/**
 * PARSE-07 —— EMU 坐标归一化（§3.2）。
 *
 * 原点左上，除以 sldSz 的 cx/cy；结果 clamp 到 [0,1]，并修正 x0>x1 / y0>y1。
 * 不做 IO、不依赖时间，供 PARSE-03 的形状坐标与 PARSE-08 的渲染对照共用。
 */
import type { BBox } from '@examgraph/schema';

/** 页内 EMU 矩形，允许任意两点顺序 */
export interface EmuBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** sldSz 的页宽高（EMU） */
export interface PageEmuSize {
  widthEmu: number;
  heightEmu: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** EMU → 归一化 0~1；越界裁剪、翻转修正 */
export function normalizeBBox(raw: EmuBox, page: PageEmuSize): BBox {
  if (!(page.widthEmu > 0) || !(page.heightEmu > 0)) {
    throw new RangeError(`页面尺寸必须为正数：${page.widthEmu}×${page.heightEmu}`);
  }

  return {
    x0: clamp01(Math.min(raw.x0, raw.x1) / page.widthEmu),
    y0: clamp01(Math.min(raw.y0, raw.y1) / page.heightEmu),
    x1: clamp01(Math.max(raw.x0, raw.x1) / page.widthEmu),
    y1: clamp01(Math.max(raw.y0, raw.y1) / page.heightEmu),
  };
}
