/** Vitest（Vite）`?raw` 导入：以字符串读取源码，仅供测试做静态核对，不进构建产物。 */
declare module '*?raw' {
  const source: string;
  export default source;
}
