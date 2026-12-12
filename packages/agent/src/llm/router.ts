export type TaskTier = 'fast' | 'reasoning' | 'verify' | 'vision';
interface Target {
  provider: string;
  model: string;
}
export type Routes = Record<TaskTier, { primary: Target; fallback: Target }>;
export function routesFromEnv(env: NodeJS.ProcessEnv = process.env): Routes {
  function target(key: string): Target {
    const match = /^([\w-]+):([^\s]+)$/.exec(env[key] ?? '');
    if (!match?.[1] || !match[2]) throw new Error(`Missing provider:model for ${key}`);
    return { provider: match[1], model: match[2] };
  }
  function pair(t: TaskTier) {
    const prefix = `LLM_${t.toUpperCase()}_`;
    return { primary: target(prefix + 'PRIMARY'), fallback: target(prefix + 'FALLBACK') };
  }
  return {
    fast: pair('fast'),
    reasoning: pair('reasoning'),
    verify: pair('verify'),
    vision: pair('vision'),
  };
}
