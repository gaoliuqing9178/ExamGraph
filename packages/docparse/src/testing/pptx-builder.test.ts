import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';

import {
  ALL_SPECS,
  cjkFontsSpec,
  emptySlideSpec,
  minimalSpec,
  mixedShapesSpec,
  notesHeavySpec,
  outOfOrderExpectedTitles,
  outOfOrderSpec,
} from './fixtures.js';
import { SLIDE_H_EMU, SLIDE_W_EMU, buildPptx, shapes } from './pptx-builder.js';

function unzip(bytes: Uint8Array): Record<string, string> {
  const raw = unzipSync(bytes);
  const out: Record<string, string> = {};
  for (const [path, data] of Object.entries(raw)) {
    out[path] = strFromU8(data);
  }
  return out;
}

/** 从 presentation.xml 的 sldIdLst 解析出演示顺序（rId 序列） */
function sldIdOrder(files: Record<string, string>): string[] {
  const xml = files['ppt/presentation.xml'] ?? '';
  const list = xml.slice(xml.indexOf('<p:sldIdLst>'), xml.indexOf('</p:sldIdLst>'));
  return [...list.matchAll(/r:id="(rId\d+)"/g)].map((m) => m[1] ?? '');
}

/** rId → slide 文件名 */
function rIdToSlide(files: Record<string, string>): Record<string, string> {
  const rels = files['ppt/_rels/presentation.xml.rels'] ?? '';
  const map: Record<string, string> = {};
  for (const m of rels.matchAll(/Id="(rId\d+)"[^>]*Target="(slides\/slide\d+\.xml)"/g)) {
    if (m[1] !== undefined && m[2] !== undefined) map[m[1]] = m[2];
  }
  return map;
}

/** 按演示顺序取出每页标题文本 */
function titlesInPresentationOrder(bytes: Uint8Array): string[] {
  const files = unzip(bytes);
  const order = sldIdOrder(files);
  const map = rIdToSlide(files);
  return order.map((rid) => {
    const xml = files[`ppt/${map[rid] ?? ''}`] ?? '';
    const texts = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1] ?? '');
    return texts[0] ?? '';
  });
}

describe('buildPptx —— 输出结构', () => {
  it.each(ALL_SPECS)('$name 是合法 ZIP 且含 OOXML 必需部件', ({ spec }) => {
    const files = unzip(buildPptx(spec));

    expect(files['[Content_Types].xml']).toBeDefined();
    expect(files['_rels/.rels']).toBeDefined();
    expect(files['ppt/presentation.xml']).toBeDefined();
    expect(files['ppt/_rels/presentation.xml.rels']).toBeDefined();
    expect(files['ppt/slideMasters/slideMaster1.xml']).toBeDefined();
    expect(files['ppt/slideLayouts/slideLayout1.xml']).toBeDefined();
    expect(files['ppt/theme/theme1.xml']).toBeDefined();
  });

  it.each(ALL_SPECS)('$name 每个 slide 都有对应 rels 与 content-type override', ({ spec }) => {
    const files = unzip(buildPptx(spec));

    for (const slide of spec.slides) {
      expect(files[`ppt/slides/slide${slide.fileIndex}.xml`]).toBeDefined();
      expect(files[`ppt/slides/_rels/slide${slide.fileIndex}.xml.rels`]).toBeDefined();
      expect(files['[Content_Types].xml']).toContain(`/ppt/slides/slide${slide.fileIndex}.xml`);
    }
  });

  it('页面尺寸写入 sldSz（解析端归一化 bbox 的分母）', () => {
    const files = unzip(buildPptx(minimalSpec));

    expect(files['ppt/presentation.xml']).toContain(
      `<p:sldSz cx="${SLIDE_W_EMU}" cy="${SLIDE_H_EMU}"/>`,
    );
  });

  it('输出完全确定：同一 spec 两次构建字节一致', () => {
    for (const { spec } of ALL_SPECS) {
      expect(buildPptx(spec)).toEqual(buildPptx(spec));
    }
  });
});

describe('buildPptx —— 乱序夹具（slide10 在 slide2 前面）', () => {
  it('文件名顺序与演示顺序不一致', () => {
    const files = unzip(buildPptx(outOfOrderSpec));
    const slideFiles = Object.keys(files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
      .map((p) => p.replace('ppt/slides/', '').replace('.xml', ''));

    // 字典序会是 slide1, slide10, slide2 —— 解析器若按它排就错了
    expect([...slideFiles].sort()).toEqual(['slide1', 'slide10', 'slide2']);
  });

  it('按 sldIdLst 解析得到正确的演示顺序', () => {
    expect(titlesInPresentationOrder(buildPptx(outOfOrderSpec))).toEqual([
      ...outOfOrderExpectedTitles,
    ]);
  });

  it('若错误地按文件名排序会得到不同结果（证明该夹具有区分力）', () => {
    const files = unzip(buildPptx(outOfOrderSpec));
    const byFileName = ['slide1', 'slide10', 'slide2'].map((name) => {
      const xml = files[`ppt/slides/${name}.xml`] ?? '';
      return [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)][0]?.[1] ?? '';
    });

    expect(byFileName).not.toEqual([...outOfOrderExpectedTitles]);
  });
});

describe('buildPptx —— 形状覆盖', () => {
  it('表格以 graphicFrame + a:tbl 表达，单元格文本可提取', () => {
    const files = unzip(buildPptx(mixedShapesSpec));
    const xml = files['ppt/slides/slide1.xml'] ?? '';

    expect(xml).toContain('<a:tbl>');
    expect(xml).toContain('<a:gridCol');
    expect(xml).toContain('应用层');
    expect(xml).toContain('报文段');
  });

  it('组合形状递归包含子形状', () => {
    const files = unzip(buildPptx(mixedShapesSpec));
    const xml = files['ppt/slides/slide2.xml'] ?? '';

    expect(xml).toContain('<p:grpSp>');
    expect(xml).toContain('客户端');
    expect(xml).toContain('服务端');
  });

  it('图片形状带 blip 引用，且包内有对应 media 文件', () => {
    const files = unzip(buildPptx(mixedShapesSpec));
    const xml = files['ppt/slides/slide2.xml'] ?? '';

    expect(xml).toContain('<p:pic>');
    expect(xml).toContain('r:embed="rId2"');
    expect(files['ppt/media/image1.png']).toBeDefined();
  });

  it('备注页存在且写入了 notesSlide 关系', () => {
    const files = unzip(buildPptx(notesHeavySpec));

    for (const n of [1, 2, 3]) {
      // 备注页部件：根元素必须是 <p:notes>
      expect(files[`ppt/notesSlides/notesSlide${n}.xml`]).toContain('<p:notes');
      // slide → notesSlide 的关系
      expect(files[`ppt/slides/_rels/slide${n}.xml.rels`]).toContain(
        `Target="../notesSlides/notesSlide${n}.xml"`,
      );
      // content-type override
      expect(files['[Content_Types].xml']).toContain(`/ppt/notesSlides/notesSlide${n}.xml`);
    }
    expect(files['ppt/notesSlides/notesSlide1.xml']).toContain('窗口大小的单位是字节');
    expect(files['ppt/notesMasters/notesMaster1.xml']).toBeDefined();
  });

  it('无备注时不生成 notesSlides 部件', () => {
    const files = unzip(buildPptx(emptySlideSpec));

    expect(Object.keys(files).some((p) => p.startsWith('ppt/notesSlides/'))).toBe(false);
  });

  it('空页不产生任何形状', () => {
    const files = unzip(buildPptx(emptySlideSpec));
    const xml = files['ppt/slides/slide1.xml'] ?? '';

    expect(xml).not.toContain('<p:sp>');
    expect(xml).not.toContain('<a:t>');
  });
});

describe('buildPptx —— 关系完整性（防回归）', () => {
  /**
   * 曾经踩过的坑：rels 的 Target 写死成 slide1/notesSlide1，
   * 导致多页文档的备注页与反向关系全部指向第一页（FR-02「备注 100% 收录」会静默出错）。
   * 这里对所有 rels 做通用校验：每条 Target 必须真实存在，且页相关的必须指向本页。
   */
  it.each(ALL_SPECS)('$name 的所有 rels Target 均指向存在的部件', ({ spec }) => {
    const files = unzip(buildPptx(spec));
    const paths = new Set(Object.keys(files));

    const resolve = (relsPath: string, target: string): string => {
      const dir = relsPath.replace(/_rels\/[^/]+$/, '').replace(/^ppt\//, 'ppt/');
      const base = dir.endsWith('/') ? dir : `${dir}`;
      const segments = `${base}${target}`.split('/');
      const out: string[] = [];
      for (const seg of segments) {
        if (seg === '..') out.pop();
        else if (seg !== '.' && seg !== '') out.push(seg);
      }
      return out.join('/');
    };

    const relsFiles = Object.keys(files).filter((p) => p.endsWith('.rels'));
    expect(relsFiles.length).toBeGreaterThan(0);

    for (const relsPath of relsFiles) {
      const xml = files[relsPath] ?? '';
      for (const m of xml.matchAll(/Target="([^"]+)"/g)) {
        const target = m[1] ?? '';
        if (target.startsWith('http')) continue;
        const resolved = resolve(relsPath, target);
        expect(paths, `${relsPath} → ${target} 解析为 ${resolved}`).toContain(resolved);
      }
    }
  });

  it('每页的 slide↔notesSlide 关系是双向且指向本页', () => {
    const files = unzip(buildPptx(notesHeavySpec));

    for (const n of [1, 2, 3]) {
      const slideRels = files[`ppt/slides/_rels/slide${n}.xml.rels`] ?? '';
      const notesRels = files[`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`] ?? '';

      expect(slideRels).toContain(`Target="../notesSlides/notesSlide${n}.xml"`);
      expect(notesRels).toContain(`Target="../slides/slide${n}.xml"`);
    }
  });

  it('presentation 的 sldIdLst rId 在 rels 中都有对应 slide', () => {
    for (const { spec } of ALL_SPECS) {
      const files = unzip(buildPptx(spec));
      const map = rIdToSlide(files);

      for (const rid of sldIdOrder(files)) {
        expect(
          map[rid],
          `sldIdLst 引用了 ${rid}，但 presentation.xml.rels 里没有对应 slide`,
        ).toBeDefined();
      }
    }
  });
});

describe('buildPptx —— 文本转义', () => {
  it('XML 特殊字符被正确转义，不会破坏文档', () => {
    const spec = {
      title: '转义测试',
      order: [1],
      slides: [
        {
          fileIndex: 1,
          shapes: [shapes.body(2, ['a < b & c > d', '引号 " 与 \' 单引号'])],
        },
      ],
    };
    const files = unzip(buildPptx(spec));
    const xml = files['ppt/slides/slide1.xml'] ?? '';

    expect(xml).toContain('a &lt; b &amp; c &gt; d');
    expect(xml).toContain('引号 &quot; 与 &apos; 单引号');
    // 未转义的裸 < 会让 XML 解析失败
    expect(xml).not.toMatch(/<a:t>[^<]*<[^/]/);
  });
});

describe('buildPptx —— 中文字形夹具', () => {
  it('覆盖 CJK、标点、希腊字母与数学符号', () => {
    const files = unzip(buildPptx(cjkFontsSpec));
    const xml = files['ppt/slides/slide1.xml'] ?? '';

    for (const ch of ['学', '，', 'α', '∑', '≈', '→', '²', '習', 'ネットワーク']) {
      expect(xml).toContain(ch);
    }
  });
});
