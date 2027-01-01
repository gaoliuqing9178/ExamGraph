import { readSlideShapes } from './shapes.js';
import { readSlideOrder } from './order.js';
import { unzipPptx } from './unzip.js';

/** 只读实际的图片关系；按演示页序与去重后的块 ID 查找，不把媒体写入 DocPage。 */
export function pptxImages(bytes: Uint8Array) {
  const pkg = unzipPptx(bytes);
  const order = readSlideOrder(pkg);
  const slides = new Map<number, Map<string, string>>();
  return (page: number, blockId: string) => {
    const slide = order.slides[page - 1];
    if (!slide) return;
    let media = slides.get(page);
    if (!media) {
      media = new Map();
      readSlideShapes(pkg, slide.path, page, order.slideWidthEmu, order.slideHeightEmu, media);
      slides.set(page, media);
    }
    const part = media.get(blockId);
    if (!part?.startsWith('ppt/media/')) return;
    const data = pkg.bytes(part);
    if (!data) return;
    const header = Array.from(data.slice(0, 12), (n) => n.toString(16).padStart(2, '0')).join('');
    const mime = header.startsWith('89504e470d0a1a0a')
      ? 'image/png'
      : header.startsWith('ffd8ff')
        ? 'image/jpeg'
        : /^47494638(37|39)61/.test(header)
          ? 'image/gif'
          : /^52494646.{8}57454250/.test(header)
            ? 'image/webp'
            : undefined;
    if (mime) return { mime, data };
  };
}
