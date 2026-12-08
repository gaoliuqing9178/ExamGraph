/**
 * INFRA-02 AC3 —— 用 S3 SDK 验证对象存储可访问。
 *
 * 不用 aws cli（宿主机未安装），直接用规格 §2.1 指定的 @aws-sdk/client-s3，
 * 这也更贴近将来 apps/api 的真实用法。
 *
 * 验证内容：
 * 1. ListBuckets 能列出 examgraph bucket；
 * 2. 完整的对象读写回路：Put → Head → Get → List → Delete（只验证数据通路可用，
 *    不代表这是最终的对象存储封装——那属于后续 feature）；
 * 3. 私有性：未签名请求必须被拒绝（§1.3「课件默认私有；他人不可索引」）。
 *
 * 用法：pnpm verify:s3
 */
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { loadEnv } from './lib/env.js';

const env = loadEnv();

const endpoint = env['S3_ENDPOINT'] ?? 'http://localhost:9000';
const accessKeyId = env['S3_ACCESS_KEY_ID'] ?? 'examgraph_dev';
const secretAccessKey = env['S3_SECRET_ACCESS_KEY'] ?? 'examgraph_dev_secret';
const bucket = env['SILO_BUCKET'] ?? 'examgraph';

const client = new S3Client({
  endpoint,
  region: 'us-east-1',
  credentials: { accessKeyId, secretAccessKey },
  // 本地开发走 HTTP，必须显式允许 path-style（MinIO/SILO 默认风格）
  forcePathStyle: true,
});

let allPass = true;
const check = (name: string, pass: boolean, detail = ''): void => {
  if (!pass) allPass = false;
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};

console.log(`== S3 SDK 验证（endpoint=${endpoint}，bucket=${bucket}）==\n`);

console.log('--- 1. ListBuckets ---');
try {
  const res = await client.send(new ListBucketsCommand({}));
  const names = (res.Buckets ?? []).map((b) => b.Name ?? '');
  check('examgraph bucket 可被列出', names.includes(bucket), `实际: [${names.join(', ')}]`);
} catch (err) {
  check('ListBuckets 调用成功', false, (err as Error).message);
}

console.log('\n--- 2. 对象读写回路 ---');
const key = '_infra02-probe/probe.txt';
const body = 'ExamGraph INFRA-02 探针（含中文：考图急救站）';

try {
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body }));
  check('PutObject', true);

  const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  check('HeadObject', true, `ContentLength=${head.ContentLength}`);

  const got = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const text = await got.Body?.transformToString();
  check('GetObject 内容一致', text === body, `读回 ${text?.length ?? 0} 字符`);

  const list = await client.send(
    new ListObjectsV2Command({ Bucket: bucket, Prefix: '_infra02-probe/' }),
  );
  const keys = (list.Contents ?? []).map((o) => o.Key ?? '');
  check('ListObjectsV2 可见', keys.includes(key), `实际: [${keys.join(', ')}]`);

  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  const after = await client.send(
    new ListObjectsV2Command({ Bucket: bucket, Prefix: '_infra02-probe/' }),
  );
  check('DeleteObject 后列表为空', (after.Contents ?? []).length === 0);
} catch (err) {
  check('对象读写回路', false, (err as Error).message);
}

console.log('\n--- 3. 私有性（匿名请求必须被拒） ---');
try {
  const anon = new S3Client({
    endpoint,
    region: 'us-east-1',
    credentials: { accessKeyId: '', secretAccessKey: '' },
    forcePathStyle: true,
  });
  // 匿名访问必须失败；成功反而说明桶是公开的
  let denied = false;
  try {
    await anon.send(new ListObjectsV2Command({ Bucket: bucket }));
  } catch {
    denied = true;
  }
  check('匿名 ListObjects 被拒绝', denied);
} catch (err) {
  check('匿名访问检查', false, (err as Error).message);
}

console.log('\n--- 4. 建桶幂等性（重复建同名桶应报错而非静默覆盖） ---');
try {
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  check('重复建桶被拒绝', false, '意外成功');
} catch (err) {
  const name = (err as Error).name;
  check('重复建桶被拒绝', true, `${name}`);
}

console.log(`\n${allPass ? '全部通过' : '存在失败项'}`);
process.exit(allPass ? 0 : 1);
