#!/bin/sh
# LibreOffice 健康检查 = 真实跑一次 PPTX→PDF 转换，并**从渲染位图验证中文字形**。
#
# 为什么不用 `soffice --version`：证明不了转换链路可用。
# 为什么不用 `pdftotext` + grep 中文（早期版本，已废弃）：
#   实测把容器内 CJK 字体全部删除后，pdftotext 依然能提取出完整中文，
#   但页面渲染出来全是空心方框（豆腐块）。文本层检测在原理上测不出豆腐块。
# 为什么不断言字体名：删掉 Noto Sans CJK 后会回退到 Noto Serif CJK，中文仍正常，
#   按字体名判会误报。
#
# 判据：把首页渲染成灰度位图，统计墨迹密度。
# 正常中文笔画密集；豆腐块是空心方框，墨迹显著更少。
# PGM 是 P5 二进制格式，必须用 perl 按字节读（awk 按空格切二进制会全部误判为深色）。
set -eu

PROFILE="file:///tmp/lo-health-$$"
OUT="/tmp/lo-health-out-$$"
mkdir -p "$OUT"

# 1. 转换链路可用
soffice --headless --norestore \
  "-env:UserInstallation=$PROFILE" \
  --convert-to pdf /opt/lo-healthcheck.pptx --outdir "$OUT" >/dev/null 2>&1

test -s "$OUT/lo-healthcheck.pdf" || { echo "FAIL: PDF 未生成"; exit 1; }

# 2. 文本层非空（空文本会让后续判断失去意义）
pdftotext "$OUT/lo-healthcheck.pdf" "$OUT/text.txt" 2>/dev/null || {
  echo "FAIL: pdftotext 执行失败"; exit 1;
}
test -s "$OUT/text.txt" || { echo "FAIL: 提取到空文本"; exit 1; }
grep -q "考图急救站" "$OUT/text.txt" || { echo "FAIL: 中文标题未提取到"; exit 1; }

# 3. 渲染位图
pdftoppm -gray -r 60 -f 1 -l 1 "$OUT/lo-healthcheck.pdf" "$OUT/gray" 2>/dev/null || {
  echo "FAIL: pdftoppm 渲染失败"; exit 1;
}
test -s "$OUT/gray-1.pgm" || { echo "FAIL: 位图未生成"; exit 1; }

# 4. 逐行墨迹统计：跳过 P5 头部（3 行），按字节读
#    PGM 是二进制格式，awk 按空格切分会全部误判为深色（踩过这个坑）。
STATS=$(perl -e '
  open(my $fh, "<:raw", $ARGV[0]) or die "open: $!";
  my $hdr = 0;
  while ($hdr < 3) { my $l = <$fh>; last unless defined $l; $hdr++; }
  my $w = 0; my $h = 0;
  # 头部第二行是 "宽 高"，重新读一遍拿宽度
  open(my $fh2, "<:raw", $ARGV[0]) or die "open: $!";
  my @lines;
  while (scalar(@lines) < 3) { my $l = <$fh2>; last unless defined $l; push @lines, $l; }
  ($w, $h) = split /\s+/, $lines[1];
  close $fh2;

  my @row;
  my $cur = 0; my $col = 0;
  while (read($fh, my $buf, 65536)) {
    for my $b (unpack("C*", $buf)) {
      $cur++ if $b < 128;
      $col++;
      if ($col >= $w) { push @row, $cur; $cur = 0; $col = 0; }
    }
  }
  close $fh;

  my @ink = grep { $_ > 0 } @row;
  my $n = scalar(@ink);
  if ($n == 0) { print "0 0 0"; exit 0; }
  my $repeats = 0;
  for my $i (1 .. $n - 1) { $repeats++ if $ink[$i] == $ink[$i - 1]; }
  my $dark = 0; $dark += $_ for @row;
  my $total = $w * $h;
  printf "%.4f %.4f %d", $dark / $total, $repeats / $n, $n;
' "$OUT/gray-1.pgm")

INK=$(echo "$STATS" | cut -d" " -f1)
REPEAT=$(echo "$STATS" | cut -d" " -f2)
ROWS=$(echo "$STATS" | cut -d" " -f3)

if [ "$ROWS" = "0" ]; then
  echo "FAIL: 页面无任何墨迹（空白页）"
  exit 1
fi

# 主判据：相邻重复行比例。
# 豆腐块是整齐方框阵列，相邻行高度重复；真字形笔画有疏密变化。
# 实测：正常态 6.4%，豆腐块态 24.4%（3.8 倍区分度）。
# 阈值取 15%，位于两者之间且留有余量。
if [ "$(perl -e "print ($REPEAT > 0.15 ? 1 : 0)")" = "1" ]; then
  echo "FAIL: 重复行比例 $REPEAT 高于 0.15，疑似豆腐块（ink=$INK）"
  exit 1
fi

# 辅判据：墨迹密度过低也说明渲染异常
if [ "$(perl -e "print ($INK < 0.008 ? 1 : 0)")" = "1" ]; then
  echo "FAIL: 墨迹密度 $INK 过低（重复行比例 $REPEAT）"
  exit 1
fi

rm -rf "$OUT" "$PROFILE"
echo "ok (ink=$INK repeat=$REPEAT rows=$ROWS)"
