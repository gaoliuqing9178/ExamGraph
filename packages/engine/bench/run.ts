/**
 * `pnpm bench:engine` 入口。
 * 基准内容（120 节点排期 p95 < 100 ms、二次判定 p95 < 200 ms、敏感性 40 次抽样）
 * 依赖 ENGINE-* 的实现；当前引擎尚未交付，此处如实报告并以 0 退出，不伪造数据。
 */
const ENGINE_IMPLEMENTED = false;

if (!ENGINE_IMPLEMENTED) {
  console.log('[bench:engine] 引擎算法尚未实现（待 ENGINE-* 交付），本次基准跳过。');
  console.log('[bench:engine] 目标见 examgraph.md §1.3：排期 p95 < 100 ms，二次判定 p95 < 200 ms。');
  process.exit(0);
}
