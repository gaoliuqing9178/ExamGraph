# 许可与来源 · 微观经济学

- **文件**：`principles-of-economics-ch4-19.pdf`（PDF；92 页 / 1,615,975 字节 / 6 幅插图，明细见 `../manifest.json`）
- **课程**：微观经济学 —— Frank A. Fetter《The Principles of Economics, with Applications to Practical Problems》**第 4–19 章**
- **来源**：Project Gutenberg 电子书 #40077
- **来源链接**：<https://www.gutenberg.org/ebooks/40077>（按 Gutenberg ToU 要求链**落地页**，不深链具体文件；本仓库自托管副本）
- **作者 / 署名**：Frank A. Fetter（1863–1949）
- **许可**：**Public Domain** —— Gutenberg 页面元数据 `dc.rights` = `"Public domain in the USA."`；
  原书 1904 年由 The Century Co. 出版（版权页 "Copyright, 1904, by The Century Co."）；作者 1949 年去世，
  「生命 + 70 年」辖区自 2020 年起进入公有领域，中国「生命 + 50 年」亦已满足
- **改动**：**切片 + 格式转换** —— 从 Gutenberg 的 HTML 包（`pg40077-h.zip`）按 `<h2>CHAPTER N</h2>` 切出第 4–19 章
  （整书 HTML 含 `CHAPTER I` 与 `CHAPTER 2`–`CHAPTER 57` 共 57 章，切片止于第 19 章），切片与 `images/` 同目录后用**无头 Chrome**（`--headless=new --print-to-pdf`；
  PDF `Producer` 为 `Skia/PDF m158`）打印为 PDF；文字内容未改写
- **入库日期**：2026-12-08
- **用途**：ExamGraph TRACK-01 评测样本（本地解析 / 验收测试）

## 公有领域声明

```text
"The Principles of Economics, with Applications to Practical Problems" by
Frank A. Fetter (1863-1949), originally published 1904 by The Century Co.
Public domain in the United States (published before 1929) and in life+70
jurisdictions (author died 1949); also public domain in China (life + 50 years).

Source: Project Gutenberg eBook #40077 (https://www.gutenberg.org/ebooks/40077).
Changes made: chapters 4-19 were sliced out of the Project Gutenberg HTML and
printed to PDF with headless Chrome (Chromium --print-to-pdf); no textual
modification.
```

## 生成式 AI 条款核查（round 1 的 FAIL 项，此处逐条留证）

round 1 验收失败的直接原因是 OpenStax 样本含「不得用于训练大语言模型 / 不得被生成式 AI 产品摄取」条款。
本样本的核查结果：

1. Gutenberg 页面元数据只有 `dc.rights = "Public domain in the USA."`，**无附加素材分层许可**（不像 OpenStax 把图片单列为 CC BY-NC-SA）。
2. 对随包下载的 HTML（含完整 Project Gutenberg License 全文）做关键词扫描：
   `machine learning` / `artificial intelligence` / `generative` / `large language` / `training of` / `noncommercial`
   **命中数全部为 0**。
3. PG License 中唯一的限制是**不得滥用 Project Gutenberg 商标**（`Project Gutenberg™` 为注册商标），
   与内容使用无关；本仓库不把样本标称为 Gutenberg 官方发行物。

## 与 §9.4 的形态偏差（须在验收报告中确认）

§9.4 期望微观经济学是「PPTX，图表多（供需曲线）」。本样本是 **1904 年公有领域英文教科书的 PDF**：

- ✅ 可满足：确实含供需曲线图 —— 例如第 10 页（印刷页 `[Pg 36]`）为「Buyers' Demand Curve / Sellers' Supply Curve」坐标图，
  已用 `pdftoppm` 渲染肉眼核验，**非破图占位**；可支撑「图表类课件能否生成 `compare`」这一验证目的。
- ❌ 缺失：**PPTX 形态**；插图总量仅 6 幅（92 页），远少于现代课件的「图表多」。
- 原因：调研未找到许可达标且可下载的微观经济学**课件**（OpenStax 两版分别因 AI 摄取禁令与 CC BY-NC-SA 图片被排除；
  Marshall《Principles of Economics》不在 Gutenberg；archive.org / HathiTrust / Wikimedia Commons 在本机网络不可达）。

## 已知风险与备注

1. **PD 的地域性**：Fetter 1949 年去世，在「生命 + 80 / 100 年」辖区（墨西哥、哥伦比亚等）可能仍受保护；
   美国、欧盟、中国均已进入公有领域。若对外分发，请按目标法域复核。
2. **Gutenberg 站点 ToU 限制的是「访问」而非「内容」**：站点声明面向人类用户，自动化批量抓取可能被封 IP。
   本项目只下载一次并自托管副本，不在 CI 中联网抓取。
3. 转换后的 PDF 保留了 Gutenberg HTML 的页眉页脚与 `[Pg NN]` 印刷页锚点，便于来源可追溯。
4. 本文件不构成法律意见。
