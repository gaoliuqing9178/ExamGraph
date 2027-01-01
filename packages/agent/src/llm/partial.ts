/** 只发布顶层已闭合字段的内部预览；调用者仍须对最终完整响应做 schema 校验。 */
export function* closedFields(
  chunks: Iterable<Uint8Array>,
  keys: readonly string[],
): Generator<[string, unknown]> {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let depth = 0,
    quoted = false,
    escaped = false,
    part = '';
  for (const chunk of chunks) {
    for (const ch of decoder.decode(chunk, { stream: true })) {
      if (quoted) {
        part += ch;
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') quoted = false;
        continue;
      }
      if (ch === '"') quoted = true;
      if (depth === 1 && (ch === ',' || ch === '}')) {
        let field: Record<string, unknown>;
        try {
          field = JSON.parse(`{${part}}`);
        } catch {
          return;
        }
        part = '';
        for (const [key, value] of Object.entries(field))
          if (keys.includes(key)) yield [key, value];
        if (ch === '}') depth--;
        continue;
      }
      if (depth > 0) part += ch;
      if (ch === '{' || ch === '[') depth++;
      if (ch === '}' || ch === ']') depth--;
    }
  }
  decoder.decode();
}
