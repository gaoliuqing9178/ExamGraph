# 许可与来源 · 生理学

- **文件**：`practical-physiology-ch5-8.pdf`（PDF；108 页 / 3,486,273 字节 / 51 幅插图，明细见 `../manifest.json`）
- **课程**：生理学 —— Albert F. Blaisdell《A Practical Physiology: A Text-Book for Higher Schools》
  **第 V–VIII 章**（Food and Drink / Digestion / The Blood and Its Circulation / Respiration）
- **来源**：Project Gutenberg 电子书 #10453
- **来源链接**：<https://www.gutenberg.org/ebooks/10453>（按 Gutenberg ToU 要求链**落地页**，不深链具体文件；本仓库自托管副本）
- **作者 / 署名**：Albert F. Blaisdell, M.D.（1847–1927）
- **许可**：**Public Domain** —— Gutenberg 页面元数据 `dc.rights` = `"Public domain in the USA."`；
  前言署 "Boston, August, 1897"（1897 年出版）；作者 1927 年去世，「生命 + 70 年」辖区自 1998 年起进入公有领域，
  中国「生命 + 50 年」亦已满足
- **改动**：**切片 + 格式转换** —— 从 Gutenberg 的 HTML 包（`pg10453-h.zip`）按章节锚点 `<a id="ch05">` … `<a id="ch09">`
  切出第 V–VIII 章（止于第 IX 章之前），切片与 `images/` 同目录后用**无头 Chrome**（`--headless=new --print-to-pdf`；
  PDF `Producer` 为 `Skia/PDF m158`）打印为 PDF；文字内容未改写
- **入库日期**：2026-12-08
- **用途**：ExamGraph TRACK-01 评测样本（本地解析 / 验收测试）

## 公有领域声明

```text
"A Practical Physiology: A Text-Book for Higher Schools" by Albert F. Blaisdell
(1847-1927), originally published 1897. Public domain in the United States
(published before 1929) and in life+70 jurisdictions (author died 1927); also
public domain in China (life + 50 years).

Source: Project Gutenberg eBook #10453 (https://www.gutenberg.org/ebooks/10453).
Changes made: chapters V-VIII were sliced out of the Project Gutenberg HTML and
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

§9.4 期望生理学是「PPTX，大量截图与解剖图」，验证目的是「纯图片页的 VLM 图注质量」。本样本是 **1897 年公有领域英文教科书的 PDF**：

- ✅ 可满足：**插图密度高** —— 108 页含 51 幅插图（实验装置图、食物成分图表等），
  已用 `pdftoppm` 渲染第 7 页（`Fig. 45.—Graphic Chart of the Composition of Food Materials.`）肉眼核验，**非破图占位**；
  可支撑「图片块抽取 + VLM 图注」的验证目的。
- ❌ 缺失：**PPTX 形态**；插图为 19 世纪木刻/线图风格，与现代解剖截图的视觉特征差异较大（VLM 图注难度分布不同）；
  也没有真正的「纯图片页」（每页都带正文）。
- 原因：调研未找到许可达标的生理学**课件**（OpenStax《Anatomy and Physiology》2e 为 CC BY-NC-SA 不可用，
  1e 虽有 CC BY 4.0 但带 AI 摄取禁令；其余公开源在本机网络不可达）。

## 已知风险与备注

1. **出版者未本地核验**：Gutenberg 的 HTML 未保留版权页出版者信息，故本文件不写出版者（不引用未核验的二手说法）。
2. **Gutenberg 站点 ToU 限制的是「访问」而非「内容」**：站点声明面向人类用户，自动化批量抓取可能被封 IP。
   本项目只下载一次并自托管副本，不在 CI 中联网抓取。
3. 整书超出 TRACK-01 的 ≤5 MB 约束，故按章切片：整书 HTML→PDF 实测 **386 页 / 10,476,135 B**
   （注意口径：这是本项目自行打印出的整书 PDF 大小；Gutenberg 页面列出的 HTML zip 为 6.0 MB，两者不是同一口径）；
   **必须先切 HTML 再打印**——
   若先整书转 PDF 再用 poppler 抽页，体积会异常膨胀（微观经济学样本实测抽 92 页膨胀到 45.6 MB）。
4. 转换后的 PDF 保留了 Gutenberg HTML 的页眉页脚与插图编号（`Fig. NN`），便于来源可追溯。
5. 本文件不构成法律意见。
