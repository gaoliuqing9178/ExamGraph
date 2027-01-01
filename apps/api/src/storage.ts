/** API-01 对象存储适配层：S3(SILO)、本地目录与内存替身；签名 URL 不暴露存储凭据。 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

export interface StoredObject {
  body: Uint8Array;
}

export interface ObjectStore {
  put(key: string, body: Uint8Array, contentType?: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
  deleteMany(keys: readonly string[]): Promise<void>;
}

function assertSafeKey(key: string): void {
  if (key === '' || key.startsWith('/') || key.includes('\\') || key.includes('\0')) {
    throw new RangeError(`非法对象 key：${JSON.stringify(key)}`);
  }
  const segments = key.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new RangeError(`非法对象 key：${JSON.stringify(key)}`);
  }
}

export class MemoryObjectStore implements ObjectStore {
  private readonly objects = new Map<string, Uint8Array>();

  async put(key: string, body: Uint8Array): Promise<void> {
    assertSafeKey(key);
    this.objects.set(key, body);
  }

  async get(key: string): Promise<StoredObject | null> {
    const body = this.objects.get(key);
    return body === undefined ? null : { body };
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async list(prefix: string): Promise<string[]> {
    return [...this.objects.keys()].filter((key) => key.startsWith(prefix)).sort();
  }

  async deleteMany(keys: readonly string[]): Promise<void> {
    for (const key of keys) this.objects.delete(key);
  }
}

export class LocalObjectStore implements ObjectStore {
  constructor(private readonly root: string) {}

  private pathOf(key: string): string {
    assertSafeKey(key);
    const full = resolve(this.root, key);
    const base = resolve(this.root);
    if (full !== base && !full.startsWith(base + sep)) {
      throw new RangeError(`对象 key 越出存储根目录：${key}`);
    }
    return full;
  }

  async put(key: string, body: Uint8Array): Promise<void> {
    const target = this.pathOf(key);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
  }

  async get(key: string): Promise<StoredObject | null> {
    try {
      return { body: new Uint8Array(await readFile(this.pathOf(key))) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }

  async list(prefix: string): Promise<string[]> {
    const base = resolve(this.root);
    const results: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
        throw error;
      }
      for (const entry of entries) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else {
          const key = full
            .slice(base.length + 1)
            .split(sep)
            .join('/');
          if (key.startsWith(prefix)) results.push(key);
        }
      }
    };
    await walk(base);
    return results.sort();
  }

  async deleteMany(keys: readonly string[]): Promise<void> {
    for (const key of keys) await this.delete(key);
  }
}

function createS3ClientFromEnv(env: NodeJS.ProcessEnv): { client: S3Client; bucket: string } {
  const endpoint = env['S3_ENDPOINT'];
  const client = new S3Client({
    ...(endpoint === undefined || endpoint === '' ? {} : { endpoint }),
    region: env['S3_REGION'] ?? 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: env['S3_ACCESS_KEY_ID'] ?? '',
      secretAccessKey: env['S3_SECRET_ACCESS_KEY'] ?? '',
    },
  });
  return { client, bucket: env['MINIO_BUCKET'] ?? env['S3_BUCKET'] ?? 'examgraph' };
}

export class S3ObjectStore implements ObjectStore {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async put(key: string, body: Uint8Array, contentType?: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ...(contentType === undefined ? {} : { ContentType: contentType }),
      }),
    );
  }

  async get(key: string): Promise<StoredObject | null> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (result.Body === undefined) return null;
      return { body: await result.Body.transformToByteArray() };
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode;
      if (status === 404 || (error as { name?: string }).name === 'NoSuchKey') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async list(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let continuationToken: string | undefined;
    for (;;) {
      const result = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ...(continuationToken === undefined
            ? {}
            : { ContinuationToken: continuationToken }),
        }),
      );
      for (const item of result.Contents ?? []) {
        if (item.Key !== undefined) keys.push(item.Key);
      }
      if (result.IsTruncated !== true || result.NextContinuationToken === undefined) break;
      continuationToken = result.NextContinuationToken;
    }
    return keys.sort();
  }

  async deleteMany(keys: readonly string[]): Promise<void> {
    if (keys.length === 0) return;
    for (const key of keys) assertSafeKey(key);
    for (let index = 0; index < keys.length; index += 1000) {
      const batch = keys.slice(index, index + 1000);
      await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    }
  }
}

export function createObjectStoreFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
): ObjectStore {
  if (
    env['S3_ENDPOINT'] !== undefined &&
    env['S3_ENDPOINT'] !== '' &&
    env['S3_ACCESS_KEY_ID'] !== undefined &&
    env['S3_SECRET_ACCESS_KEY'] !== undefined
  ) {
    const { client, bucket } = createS3ClientFromEnv(env);
    return new S3ObjectStore(client, bucket);
  }
  return new LocalObjectStore(resolve(cwd, '.tmp/api-objects'));
}
