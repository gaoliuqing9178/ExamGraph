# 验收报告 · INFRA-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | INFRA-02 |
| feature_title | Docker Compose 本地依赖：Postgres 16 + SILO（S3 兼容）+ 独立 LibreOffice 服务 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-10（T1）** |
| 报告生成时间 | 2026-12-10 13:48 |
| 代码基线 | `1541180f5d1aa819065071c11602162b0769ae19`（分支 `dev`，工作树 `h:\ExamGraph`；验收开始时 `git status --porcelain` 为空，源码/断言/规格未改动；本报告为新增未跟踪文件） |
| 验收方 | 独立验收子代理（qa-infra-round2，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `docker compose up -d` 退出码 0；`docker compose ps -a` 显示 `postgres` / `silo` / `libreoffice` 均 `(healthy)`，一次性容器 `silo-init` 为 `Exited (0)`，`docker compose logs silo-init` 打印「bucket examgraph 已存在」（§六 AC1）。 |
| AC2 | PASS | `pnpm verify:libreoffice` 退出码 0：`cjk-fonts.pptx`（296 字符，含「考图急救站」，墨迹 0.0282，重复行 0.0484）与 `mixed-shapes.pptx`（150 字符，含「协议分层」，墨迹 0.0155，重复行 0.0811）两例文本层与位图指标分别成立，均「无豆腐块」（§六 AC2）。 |
| AC3 | PASS | `pnpm verify:s3` 退出码 0：`ListBuckets` 列出 `[examgraph]`，Put→Head→Get→List→Delete 回路全 PASS，匿名请求被拒、重复建桶被拒（§六 AC3）。 |
| 批次附加检查 `pnpm verify` | PASS | 与 INFRA-01 同一基线、同一命令，六阶段全绿，完整原文归档于 `h:\ExamGraph\qa_reports\INFRA-01-round2.md` §七「附加检查 A」（§七引用）。 |

> 总判定规则说明：三条 AC 全部 PASS，批次附加检查通过 → `PASS`。round 1 的 Docker daemon 不可用阻塞在本轮已解除（`docker version` 的 `Server:` 段可用，见 §六 AC1）。

## 三、通过 / 失败原因

全部 AC 达成。round 1 的统一阻塞点（Docker daemon 未运行、npipe 连接失败）在本轮不再出现：`docker version` 返回完整的 `Server: Docker Desktop 4.90.0 (238679)` 段，`docker compose up -d` 可直接操作已存在的三个常驻容器与一次性 `silo-init`。

## 四、复现步骤

> 环境：Windows 11 + PowerShell 7、Node v22.20.0、pnpm 11.1.3、Docker 客户端 29.7.2、Docker Compose v5.5.1、Docker Desktop 4.90.0（daemon 运行中）。全部命令工作目录 `h:\ExamGraph`。

```powershell
cd h:\ExamGraph
git rev-parse HEAD                        # 期望 1541180f5d1aa819065071c11602162b0769ae19
git status --porcelain                    # 期望无输出（干净）

# 0. daemon 可用性
docker version                            # 期望出现 Server: Docker Desktop 4.90.0

# AC1
docker compose up -d
echo "EXITCODE=$LASTEXITCODE"             # 期望 0
docker compose ps -a                      # 期望 postgres/silo/libreoffice healthy，silo-init Exited (0)
docker inspect -f '{{.Name}} {{.State.Status}} exit={{.State.ExitCode}}' examgraph-silo-init
docker compose logs silo-init | Select-Object -Last 10

# AC2
Get-FileHash data\fixtures\pptx\cjk-fonts.pptx, data\fixtures\pptx\mixed-shapes.pptx -Algorithm SHA256 | Format-List Hash,Path
pnpm verify:libreoffice
echo "EXITCODE=$LASTEXITCODE"             # 期望 0，全部通过

# AC3
pnpm verify:s3
echo "EXITCODE=$LASTEXITCODE"             # 期望 0，全部通过
```

**复现稳定性**：AC1–AC3 每次必现（本轮各执行 1 次，两次 `docker compose up -d` 均退出码 0、`silo-init` 均 `Exited (0)`）。

**最小复现数据**：`docker-compose.yml`、`docker/Dockerfile.libreoffice`、`docker/init.sql`、`data/fixtures/pptx/cjk-fonts.pptx`、`data/fixtures/pptx/mixed-shapes.pptx` 均在基线提交中。

## 五、解决方案

本轮无需修复：三条 AC 均 PASS。后续仅需父 Agent 按流程归档报告、更新 `qa_reports/INDEX.md` 与 `feature_list.json` 状态。无需改动源码或断言。

（round 1 遗留的脚本健壮性建议——`scripts/verify-s3.ts` 在对象存储不可达时「匿名被拒 / 重复建桶被拒」两项假阳性——在本轮服务可达前提下未影响判定；是否加固由负责人决定，不属 AC 判定项。）

## 六、证据附录

### AC1

**执行命令**

```powershell
cd h:\ExamGraph; docker compose up -d 2>&1; echo "EXITCODE=$LASTEXITCODE"; docker compose ps -a 2>&1; echo "PS_EXITCODE=$LASTEXITCODE"; docker compose logs silo-init 2>&1 | Select-Object -Last 10
```

**真实输出**

```text
 Container examgraph-postgres Running 
 Container examgraph-silo Running 
 Container examgraph-libreoffice Running 
 Container examgraph-silo Waiting 
 Container examgraph-silo Healthy 
 Container examgraph-silo-init Starting 
 Container examgraph-silo-init Started 
EXITCODE=0
NAME                    IMAGE                                               COMMAND                  SERVICE       CREATED      STATUS                    PORTS
examgraph-libreoffice   examgraph-libreoffice                               "sleep infinity"         libreoffice   2 days ago   Up 25 minutes (healthy)   
examgraph-postgres      postgres:16-alpine                                  "docker-entrypoint.s…"   postgres      2 days ago   Up 25 minutes (healthy)   0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp
examgraph-silo          docker.io/pgsty/silo:RELEASE.2026-12-07T07-00-00Z   "/usr/bin/docker-ent…"   silo          2 days ago   Up 25 minutes (healthy)   0.0.0.0:9000-9001->9000-9001/tcp, [::]:9000-9001->9000-9001/tcp
examgraph-silo-init     docker.io/pgsty/silo:RELEASE.2026-12-07T07-00-00Z   "/bin/sh -c 'set -eu…"   silo-init     2 days ago   Up Less than a second     9000/tcp
PS_EXITCODE=0
examgraph-silo-init  | Bucket created successfully `local/examgraph`.
examgraph-silo-init  | bucket examgraph 已创建
examgraph-silo-init  | Added `local` successfully.
examgraph-silo-init  | bucket examgraph 已存在
examgraph-silo-init  | Added `local` successfully.
examgraph-silo-init  | bucket examgraph 已存在
examgraph-silo-init  | Added `local` successfully.
examgraph-silo-init  | bucket examgraph 已存在
examgraph-silo-init  | Added `local` successfully.
examgraph-silo-init  | bucket examgraph 已存在
```

> 说明：`ps -a` 取样时 `silo-init` 刚被 `up -d` 拉起，状态显示 `Up Less than a second`；等待数秒后再次查询，确认其以 0 退出。

**执行命令（等待后复查一次性初始化容器）**

```powershell
cd h:\ExamGraph; Start-Sleep -Seconds 5; docker compose ps -a 2>&1; echo "EXITCODE=$LASTEXITCODE"; docker inspect -f '{{.Name}} {{.State.Status}} exit={{.State.ExitCode}}' examgraph-silo-init
```

**真实输出**

```text
NAME                    IMAGE                                               COMMAND                  SERVICE       CREATED      STATUS                     PORTS
examgraph-libreoffice   examgraph-libreoffice                               "sleep infinity"         libreoffice   2 days ago   Up 25 minutes (healthy)    
examgraph-postgres      postgres:16-alpine                                  "docker-entrypoint.s…"   postgres      2 days ago   Up 25 minutes (healthy)    0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp
examgraph-silo          docker.io/pgsty/silo:RELEASE.2026-12-07T07-00-00Z   "/usr/bin/docker-ent…"   silo          2 days ago   Up 25 minutes (healthy)    0.0.0.0:9000-9001->9000-9001/tcp, [::]:9000-9001->9000-9001/tcp
examgraph-silo-init     docker.io/pgsty/silo:RELEASE.2026-12-07T07-00-00Z   "/bin/sh -c 'set -eu…"   silo-init     2 days ago   Exited (0) 9 seconds ago   
EXITCODE=0
/examgraph-silo-init exited exit=0
```

**执行命令（daemon 可用性）**

```powershell
docker version 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
Client:
 Version:           29.7.2
 API version:       1.55
 Go version:        go1.26.5
 Git commit:        a7dcaa6
 Built:             Wed Aug  5 18:31:33 2026
 OS/Arch:           windows/amd64
 Context:           desktop-linux

Server: Docker Desktop 4.90.0 (238679)
 Engine:
  Version:          29.7.2
  API version:      1.55 (minimum version 1.40)
  Go version:       go1.26.5
  Git commit:       6a43e3d
  Built:            Wed Aug  5 18:28:36 2026
  OS/Arch:          linux/amd64
  Experimental:     false
 containerd:
  Version:          v2.3.3
  GitCommit:        aad11006b869517fcd3009450b6f82da282e1a9b
 runc:
  Version:          1.4.3
  GitCommit:        v1.4.3-0-gbb14dabe
 docker-init:
  Version:          0.19.0
  GitCommit:        de40ad0
EXITCODE=0
```

**执行命令（compose 文件离线静态校验，附加）**

```powershell
cd h:\ExamGraph; docker compose config --services 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
libreoffice
postgres
silo
silo-init
EXITCODE=0
```

**判定**：PASS（AC1：三个常驻服务均 `healthy`，`silo-init` 以 0 退出并完成建桶，一次性初始化完成）。

### AC2

**执行命令（两份样本确为不同文件）**

```powershell
cd h:\ExamGraph; Get-FileHash data\fixtures\pptx\cjk-fonts.pptx, data\fixtures\pptx\mixed-shapes.pptx -Algorithm SHA256 | Format-List Hash,Path; Get-ChildItem data\fixtures\pptx\cjk-fonts.pptx, data\fixtures\pptx\mixed-shapes.pptx | Select-Object Name,Length
```

**真实输出**

```text
Hash : 3E6842A4A8457C40BE2C9753A7DAEE9C0684827E53B6DA941F4E1F8819EC819A
Path : H:\ExamGraph\data\fixtures\pptx\cjk-fonts.pptx

Hash : EF0832CF4217F66BAA583DFF485C28F2949275FFEFB04EFEE48FBD4F4B51DE66
Path : H:\ExamGraph\data\fixtures\pptx\mixed-shapes.pptx


Name              Length
----              ------
cjk-fonts.pptx      8414
mixed-shapes.pptx   9432
```

两份样本 SHA256 与字节长度均不同，确为不同文件（round 1 的「同一文件两次转换」问题已由基线提交 `1541180` 修正）。

**执行命令**

```powershell
cd h:\ExamGraph; pnpm verify:libreoffice 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
$ tsx scripts/verify-libreoffice.ts
== LibreOffice PPTX→PDF 转换与中文字形验证 ==

--- cjk-fonts.pptx ---
  PASS  文本层非空  296 字符
  PASS  文本层含中文标题  期望「考图急救站」
  PASS  文本层含拉丁文本
  位图 801×450，有墨行 186，墨迹占比 0.0282，重复行比例 0.0484
  PASS  页面非空白  ink=0.0282
  PASS  无豆腐块（重复行比例 ≤ 0.15）  repeat=0.0484

--- mixed-shapes.pptx ---
  PASS  文本层非空  150 字符
  PASS  文本层含中文标题  期望「协议分层」
  PASS  文本层含拉丁文本
  位图 801×450，有墨行 148，墨迹占比 0.0155，重复行比例 0.0811
  PASS  页面非空白  ink=0.0155
  PASS  无豆腐块（重复行比例 ≤ 0.15）  repeat=0.0811

全部通过
EXITCODE=0
```

**判定**：PASS（AC2：两份不同样本均完成 PPTX→PDF 转换，文本层分别命中「考图急救站」「协议分层」与拉丁文本，渲染位图的墨迹占比与重复行比例分别落在正常区间，中文字形可辨、无豆腐块）。

### AC3

**执行命令**

```powershell
cd h:\ExamGraph; pnpm verify:s3 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
$ tsx scripts/verify-s3.ts
== S3 SDK 验证（endpoint=http://localhost:9000，bucket=examgraph）==

--- 1. ListBuckets ---
  PASS  examgraph bucket 可被列出  实际: [examgraph]

--- 2. 对象读写回路 ---
  PASS  PutObject
  PASS  HeadObject  ContentLength=58
  PASS  GetObject 内容一致  读回 32 字符
  PASS  ListObjectsV2 可见  实际: [_infra02-probe/probe.txt]
  PASS  DeleteObject 后列表为空

--- 3. 私有性（匿名请求必须被拒） ---
  PASS  匿名 ListObjects 被拒绝

--- 4. 建桶幂等性（重复建同名桶应报错而非静默覆盖） ---
  PASS  重复建桶被拒绝  BucketAlreadyOwnedByYou

全部通过
EXITCODE=0
```

**判定**：PASS（AC3：S3 SDK 能列出私有桶 `examgraph`，完成 Put→Head→Get→List→Delete 读写回路，匿名访问被拒、重复建桶被拒）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 与 INFRA-01 同一基线、同一命令，六阶段（lint / typecheck / test / check:boundaries / check:strict / check:strict --negative）全部退出码 0。完整原文归档于 **`h:\ExamGraph\qa_reports\INFRA-01-round2.md` §七「附加检查 A」**；各阶段汇总：schema 81、engine 33、docparse 117、db 44、media 1、agent 1、eval 1、apps/web 1、apps/api 15、根 50，全部 `passed`。 |
| 本 feature 公开契约 | PASS | 运行期：`docker compose ps -a` 三服务 healthy、`silo-init` 退出码 0、桶 `examgraph` 可列出并可读写（§六 AC1/AC3）；配置：`docker compose config --services` → `libreoffice / postgres / silo / silo-init`，端口 5432 / 9000 / 9001 与 `.env.example` 的 `POSTGRES_PORT` / `SILO_PORT` / `SILO_CONSOLE_PORT` 一致；服务名与 `scripts/verify-s3.ts`（`S3_ENDPOINT=http://localhost:9000`、`SILO_BUCKET=examgraph`）、`scripts/verify-libreoffice.ts`（`docker compose exec libreoffice`）一致。 |
| 无密钥入库 | PASS | `git ls-files \| Select-String '(^\|/)\.env'` 仅输出 `.env.example`；`.env.local` 不存在（`Test-Path` → `False`）且被 `.gitignore:11` 覆盖（`git check-ignore -v .env.local` → `.gitignore:11:.env.local`）；`docker-compose.yml` 与 `.env.example` 中凭据均为 `examgraph_dev` / `examgraph_dev_secret` 本地默认值，并在 `.env.example:2` 注明「不是真实凭据」。 |
| AC2 样本代表性 | PASS | `cjk-fonts.pptx` 与 `mixed-shapes.pptx` SHA256 不同（`3E6842…819A` vs `EF0832…DE66`），两例文本层分别命中不同中文片段、位图指标分别为 `ink 0.0282 / repeat 0.0484` 与 `ink 0.0155 / repeat 0.0811`，分别成立（§六 AC2）。 |

## 八、规格疑问

- **疑问 1（残留同名样本，非阻塞）**：round 1 曾指出 `data/samples/sample.pptx` 与 `data/fixtures/pptx/cjk-fonts.pptx` SHA256 相同。本轮复查仍相同（`3E6842A4…819A`），但 `scripts/verify-libreoffice.ts:27-41` 已改为使用 `cjk-fonts.pptx` + `mixed-shapes.pptx`，`data/samples/sample.pptx` 不再被该验收脚本引用，故 AC2 的「两份不同样本」要求已满足。建议后续清理或明确 `data/samples/sample.pptx` 的用途，避免读者误以为它仍参与 AC2 证据。需裁决方：项目负责人。
- **疑问 2（SILO 替代 MinIO）**：`feature_list.json` INFRA-02 的 task 写「沿用 MINIO_* 容器配置」，`docker-compose.yml` 使用 `docker.io/pgsty/silo` 并保留 `MINIO_ROOT_USER/PASSWORD`。这与 `examgraph.md` §2.4/§10.3 不描述具体镜像供应商并不冲突，compose 注释说明了 MinIO 官方镜像下线的实测依据；未发现需裁决的规格冲突，仅记录以便审计。
- **疑问 3（AC1 措辞）**：「三个常驻服务 healthy，一次性初始化完成」与 compose 中 `silo-init` 是 `restart: 'no'` 的一次性容器一致（其 healthy 不适用）；AC1 的 `evidence` 已用「silo-init 以 0 退出」澄清，无冲突。

## 九、影响其他 feature 的失败或阻塞

1. 本轮未发现影响其他 feature 的失败或阻塞。INFRA-02 三条 AC 全部 PASS，依赖方 `DB-01` 的 Postgres 集成测试在同一轮 `pnpm verify` 中实际执行并通过（`packages/db` 44 passed，含 `migration.test.ts` 集成用例）。
2. S3/SILO 通道可用（桶 `examgraph` 可读写），后续依赖对象存储的上传、渲染位图缓存、TTS 音频缓存等 feature 可正常在本地端到端验证。
3. `pnpm verify` 六阶段全绿，其他 feature 的送验前置全量检查恢复可用（与 INFRA-01 同一根因已由 `a065333` 解除）。

## 十、结论摘要

三条 AC 全部 PASS：`docker compose up -d` 退出码 0，postgres/silo/libreoffice 均 healthy、silo-init 以 0 退出并完成建桶；`pnpm verify:libreoffice` 用两份 SHA256 不同的样本完成转换，文本层与位图指标分别成立、无豆腐块；`pnpm verify:s3` 列出私有桶并完成对象读写回路与私有性/幂等性检查。批次附加检查 `pnpm verify` 六阶段全绿，密钥未入库。总判定 PASS，可按流程归档并更新进度。
