import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface AcceptanceItem {
  id: string;
  criterion: string;
  check: string;
  evidence: string;
}

export interface FeatureItem {
  id: string;
  day: string;
  track: string;
  owner: string;
  priority: string;
  level: string;
  status: string;
  hours: number;
  statusNote?: string;
  risks?: string;
  fallback?: string;
  dependsOn: string[];
  specRefs: string[];
  summary: string;
  tasks: string[];
  acceptance: AcceptanceItem[];
  artifacts: string[];
}

export interface FeatureManifest {
  features: FeatureItem[];
}

export const REPO_ROOT = resolve(import.meta.dirname, '..');

export function readFeatureManifest(root = REPO_ROOT): FeatureManifest {
  const path = resolve(root, 'feature_list.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as FeatureManifest;
  const ids = new Set(manifest.features.map((f) => f.id));
  if (ids.size !== manifest.features.length) throw new Error('feature_list.json 中有重复 ID');
  for (const f of manifest.features) {
    for (const id of f.dependsOn) {
      if (!ids.has(id)) throw new Error(`${f.id} 引用了未知依赖 ${id}`);
    }
  }
  return manifest;
}

export function selectFeatures(
  ids: readonly string[],
  manifest = readFeatureManifest(),
): FeatureItem[] {
  const byId = new Map(manifest.features.map((feature) => [feature.id, feature]));
  return [...new Set(ids)].map((id) => {
    const feature = byId.get(id);
    if (!feature) throw new Error(`未知 feature：${id}`);
    return feature;
  });
}

export function parseFeatureIds(value: string | undefined): string[] {
  const ids = (value ?? '')
    .split(/[,\s]+/)
    .map((id) => id.toUpperCase())
    .filter(Boolean);
  if (ids.length === 0) {
    throw new Error('请用 --features 指定 ID，多个 ID 用英文逗号分隔');
  }
  return [...new Set(ids)];
}

export function runCli(main: () => void): void {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
