# 许可与来源 · 微观经济学

`friberg-supply-and-demand.pptx` 是英文课程节选，采用 Richard Friberg（Stockholm School of Economics）的《Microeconomics: An Open Introduction》第 2 章 “Supply and demand”（Routledge，第 1 版，印刷页 8–29）。来源标识为 `routledge-friberg-9781003623854-2`。出版社网页记载 2025 年首次上线，开放版版权页标记 “First published 2026” 和 “© 2026 Richard Friberg”。

- [出版社第 2 章（DOI 10.4324/9781003623854-2）](https://doi.org/10.4324/9781003623854-2) · [出版社正式开放版全书](https://doi.org/10.4324/9781003623854) · [出版社提交的章节许可元数据](https://api.crossref.org/works/10.4324/9781003623854-2)
- [出版社第 2 章 PDF（实际使用的输入）](https://api.taylorfrancis.com/content/chapters/oa-mono/download?identifierName=doi&identifierValue=10.4324%2F9781003623854-2&type=chapterpdf) · [含版权页的出版社开放预览 PDF](https://api.taylorfrancis.com/content/books/mono/download?identifierName=doi&identifierValue=10.4324%2F9781003623854&type=googlepdf)

## 署名、许可与使用范围

> Richard Friberg, *Microeconomics: An Open Introduction*, Chapter 2, “Supply and demand,” Routledge, © 2026 Richard Friberg. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted by ExamGraph. Original figures were cropped from the published chapter and rearranged. Slide headings, explanations, and speaker notes were added by ExamGraph.

开放版版权页原文为 “The Open Access version of this book, available at www.taylorfrancis.com, has been made available under a Creative Commons Attribution (CC-BY) 4.0 International license.” 同页明确将第三方材料排除，除非其署名行另有授权。章节元数据也对正式出版版标注 CC BY 4.0。逐图核对了原版图题及相邻图注，入选的 16 幅供需模型图没有标出其他权利人或第三方图源。图 2.11、2.12、2.13、2.16 图注附教学视频链接，PPTX 只收录书中的图版，没有收录视频。节选排除了 Illustration 2.1（Pexels / Mark Dalton）、图 2.1 和图 2.14（带外部数据来源的行情图），也未使用封面和外部媒体。

[CC BY 4.0 法律文本](https://creativecommons.org/licenses/by/4.0/legalcode.en)允许按署名和改动标注条件复制、再分发和改编，无 NC、SA、ND 或额外的 AI 使用限制。该节选可按这些条件进行平台 LLM/VLM 的文本、图片输入和分析。分发时保留版权、来源、许可和改动说明。幻灯片页脚保留版权和许可链接，图注链接到原章节，备注列有原书页码、图号和改编声明。

## 页码对照

| PPTX 页 | 原书图号及印刷页 | 内容 |
| --- | --- | --- |
| 1–2 | 2.2、2.3（11–12） | 草莓需求曲线及自身价格变化引起的沿曲线移动 |
| 3 | 2.4、2.5（13） | `compare`：收入上升时正常品与劣等品的需求曲线向相反方向移动 |
| 4 | 2.6、2.7（14–15） | `compare`：替代品与互补品自身价格上升时，对草莓需求的相反影响 |
| 5–7 | 2.8、2.9、2.10（17–19） | 需求曲线的形状、草莓供给曲线、投入品涨价导致供给曲线向内移 |
| 8–9 | 2.11、2.12、2.13（20–21） | 草莓市场均衡（€6、4 升）。`compare`：低于均衡的短缺与高于均衡的过剩 |
| 10–11 | 2.15、2.16（25） | `compare`：钯市场仅需求外移，与需求外移叠加供给内移。第二种情况中均衡数量的变化方向取决于两种位移的大小 |
| 12 | 2.17、2.18（26–27） | `compare`：供给曲线陡峭或平坦时，需求外移对均衡价格和数量的不同影响 |

## 取得、转换与复核

1. 下载上面的章节 PDF 到独立的新空目录。记录的原件为 22 个 PDF 页和 5,203,459 bytes，SHA-256 为 `c5c8db5a34c352518857b72e3f082c1ca8f932d6209ba36fdf9dd3ffa1d619ee`。原书印刷页 8 是 PDF 第 1 页，故按“印刷页 − 7”获取 PDF 页码。
2. 用 PyMuPDF 1.27.2.3 的 `page.get_image_info()` 获取图片边界。每页按边界的 `y0` 从小到大对应上表图号。对每个 `info['bbox']` 调用 `page.get_pixmap(matrix=fitz.Matrix(4, 4), clip=fitz.Rect(info['bbox']), alpha=False, annots=False)`，输出 PNG 到另一个新空目录。只导出对应图框，保留曲线、坐标与图内原标注。由可信目录用 `python -I` 读取下载文件。
3. 用 python-pptx 1.0.2 新建 16:9 幻灯片，按上表页序插入 PNG，第 3、4、9、12 页并排放两幅图，其他页各放一幅。标题、图注、解说为原生可选中文字，发言稿写入 notes body 占位符。对应讲解、逐图引用和顺序可从交付件用 `slide_text.py` 提取。此方法可复现所选素材及结构，重新封包的 ZIP 时间戳可能改变二进制散列。
4. 交付件 SHA-256 为 `73f36e7e091b5675b4e0dd00463bece5db783dd86e9d571e77ba568d4fd4c706`。文件为 1,645,854 bytes。`ppt/presentation.xml` 的 `p:sldId` 共 12 个。`ppt/slides/slideN.xml` 内 `a:blip` 逐页为 `1, 1, 2, 2, 1, 1, 1, 1, 2, 1, 1, 2`，合计 16。`ppt/media` 有 16 个 PNG。`ppt/notesSlides/notesSlideN.xml` 有 12 个实际包条目，12 个均有实质讲稿。全部 12 页均有 `<a:t>` 可选文字。

剩余差异为英文单章节选，PPTX 由原书图版和新增解说编排而成。图版内部文字保留在图片中，无法作为 PPTX 原生文本提取。图中的供需曲线是出版教材用于比较静态分析的模型图，行情数据属于本节选排除的材料。
