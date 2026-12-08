# 许可与来源 · 法理学

- **文件**：`philosophy-of-law.pdf`（PDF；页数与字节数见 `../manifest.json`）
- **课程**：法理学 —— Roscoe Pound《An Introduction to the Philosophy of Law》（1922 年出版）
- **来源**：Project Gutenberg 电子书 #32168
- **来源链接**：<https://www.gutenberg.org/ebooks/32168>（取用 `https://www.gutenberg.org/cache/epub/32168/pg32168-images.html`）
- **作者 / 署名**：Roscoe Pound（1870–1964）
- **许可**：**Public Domain**（美国 1922 年出版；作者 1964 年去世，中国「作者死后 50 年」亦已进入公有领域）
- **改动**：**格式转换** —— 用**无头 Chrome（Chromium，`--headless=new --print-to-pdf`；PDF `Producer` 为 `Skia/PDF`）**把 Project Gutenberg 的 HTML 转成 PDF；文字内容未改写。
  容器镜像 `examgraph-libreoffice` 里的 LibreOffice **缺少 HTML 导入过滤器**（实测连最简 HTML 也报 `source file could not be loaded`），故改用本机 Chrome。
- **入库日期**：2026-12-08
- **用途**：ExamGraph TRACK-01 评测样本（本地解析 / 验收测试）

## 公有领域声明

```text
"An Introduction to the Philosophy of Law" by Roscoe Pound (1870-1964),
originally published 1922. Public domain in the United States (published before
1929) and in China (author died 1964; life + 50 years elapsed).

Source: Project Gutenberg eBook #32168 (https://www.gutenberg.org/ebooks/32168).
Changes made: the Project Gutenberg HTML was converted to PDF with headless Chrome
(Chromium --print-to-pdf); no textual modification.
```

## 与 §9.4 的形态偏差（须在验收报告中确认）

§9.4 期望法理学是「PPTX，纯文字、理论抽象」。本样本是 **public domain 专著的 PDF**，原因：

1. 调研未找到许可达标的法理学**课件**（中国高校法理学课件无开放许可；Duke Open IP Casebook 为 CC BY-NC-SA；
   Kant《The Philosophy of Right》的 Liberty Fund PDF 含其排版内容，页脚标注 All rights reserved）。
2. Project Gutenberg 只提供 txt / html / epub，**无 PDF**，故由本项目自行转换。

可满足的验证目的：无图无公式、纯文字、理论抽象（概念串联）——这一条与 §9.4 的目的一致；
缺失的是「PPTX 形态」。偏差记入 manifest 与验收报告。

## 已知风险与备注

1. Project Gutenberg 的 HTML 含其页眉页脚与许可声明段落，转换后的 PDF 中同样保留；
   如需对外分发，建议保留这些段落以维持来源可追溯。
2. 本文件不构成法律意见；公有领域判断依据为出版年份与作者卒年，若对外分发请按目标法域复核。
