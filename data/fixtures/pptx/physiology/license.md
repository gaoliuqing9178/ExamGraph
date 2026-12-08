# 来源与许可 · 生理学

- **课件** `phyl142l-heart-circulation.pptx`（*PHYL 142L | Heart and circulation*）
- **课程来源** [University of Hawaiʻi OER Pressbooks · *Anatomy and Physiology 2 Lab Manual*](https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/)。参考 Sheryl Shook 的 [*Chapter 3. Cardiovascular Anatomy*](https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/chapter/chapter-3-cardiovascular-anatomy/)（© 2019），以及 Marissa Sumida 的 [*PHYL 142L Study Guide*](https://pressbooks.oer.hawaii.edu/anatomyandphysiology2lab/front-matter/phyl-142l-study-guide/)、*Heart Structures List* 和 *Circulatory System Structures List*（后二者见第 3 章末尾署名）。上述章文与清单采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。仅参考心脏模型、循环系统模型复习范围及第 3 章的解剖结构术语。教材的其他图、实验与解剖操作材料均未使用。
- **改编说明** ExamGraph 独立制作的英文复习节选。保留课程编号、教材标题及章名，按复习顺序选图排版，新增心脏结构、血流、心动周期和正常传导的解释及逐图自检备注。原始 PNG 等比缩放显示，未裁切、重绘或调色。这不是学校发布的原始幻灯片。
- **许可** 课程节选、ExamGraph 新增内容及下表图版均采用 [CC BY 4.0 国际](https://creativecommons.org/licenses/by/4.0/)。Servier 网站的文字、标识及网站其他内容未纳入课件。图版适用 [Servier Medical Art 的图像许可](https://smart.servier.com/terms-of-use/)。该许可允许复制、改编和再分发（含商业使用），未限制平台 AI 摄取、解析或图注生成。分发图版或改编内容时应保留署名与许可链接并注明改动。
- **入库日期** 2026-12-08

## 逐图署名与核对

以下所有图版均由 **Servier Medical Art** 提供，适用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。对应页的图片替代文本及备注保留来源。表中的页码为演示显示顺序。

| 页码 | 图版及权利方页面 | 原始 PNG | SHA-256 |
| --- | --- | --- | --- |
| 1、3 | [Heart](https://smart.servier.com/smart_image/heart/) | [coeur.png](https://smart.servier.com/wp-content/uploads/2016/10/coeur.png) | `81dd8bf54c02b3d160de0db89a7e52de44238265d158225f7b95e524634c7622` |
| 5 | [Heart sections](https://smart.servier.com/smart_image/heart-sections/) | [coupe_coeur1.png](https://smart.servier.com/wp-content/uploads/2016/10/coupe_coeur1.png) | `c7e8477933cc51f90e26d221287b484c76688a8987deb5dc8c3e6b186251fe37` |
| 7 | [Aorta](https://smart.servier.com/smart_image/aorta-anatomical-diagram/) | [aorte2.png](https://smart.servier.com/wp-content/uploads/2016/10/aorte2.png) | `db333eaffbfd721cfcfe776720748c049cfb3768f7db6e222a3ed438dd55939b` |
| 8 | [Heart vascularization](https://smart.servier.com/smart_image/heart-vascularization/) | [Coeur_vascularisation.png](https://smart.servier.com/wp-content/uploads/2016/10/Coeur_vascularisation.png) | `ae010f40d4cecd1524f4f517218f8109d55207471e5135808d6772abc9f7df45` |
| 10 | [The cardiac cycle](https://smart.servier.com/smart_image/the-cardiac-cycle/) | [coeur_02.png](https://smart.servier.com/wp-content/uploads/2016/10/coeur_02.png) | `aa93c978d10bafffee9e1fd42448f292ff7b6b3f7b0f4e6939fc6d01eb4ae043` |
| 12 | [Heart conduction](https://smart.servier.com/smart_image/heart-conduction/) | [coeur_13.png](https://smart.servier.com/wp-content/uploads/2016/10/coeur_13.png) | `a3a34aee5a77a0db32cb6c7927ea3f17839a40ab9b8864ff6b3f45e31df5480a` |

## 取得与转换方法

1. 在新建空目录中用 `curl -fL -o <文件名> <原始 PNG 链接>` 逐一下载上表六图，并核对 SHA-256。也可按显示页的图片关系从交付 PPTX 的 `ppt/media/` 提取，容器中的六份 PNG 与上游下载内容逐字节一致。
2. 本次使用 Python 3.13、`python-pptx 1.0.2` 与 Pillow。新建 16:9 演示文稿（13⅓ × 7½ 英寸）。选用白底空白布局，按上表把原图插入第 3、5、7、8、10、12 页。使用原像素尺寸计算比例，居中等比放入宽 10.30 英寸、高 6.90 英寸的区域。图页仅放一个嵌入图片对象，讲解与署名写入备注，占位符或可见文字均不添加到图页。第 1 页复用外观心脏图。
3. 第 2、4、6、9、11 页分别放置可编辑的解剖结构、肺循环与体循环、主动脉与冠脉、心动周期、电传导复习文本。第 13 页汇总来源与许可。对应原文和逐页讲稿可以用 `python-pptx` 读取交付物各页形状的 `text` 和 `notes_slide.notes_text_frame.text`，便于复做或替换图版。

交付 PPTX 共 13 页、910,740 字节，SHA-256 为 `4178a4fd9bb68375b667ffac5597aeb6503df4155985960b75f6356a711d240e`。含 7 处幻灯片图片引用、6 个独立 PNG 和 13 个有实质讲稿的备注页。第 **3、5、7、8、10、12** 页均为可见图像且没有文本框，各自附有不在投影片上显示的看图提示与来源。其余 7 页有可提取的英文文本。§9.4 的纯图页需求由正常人体解剖插画和生理示意图覆盖，图像风格限于图谱插画，没有临床照片或课件截图。
