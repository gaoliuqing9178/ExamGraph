# 验收报告 · INFRA-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | INFRA-02 |
| feature_title | Docker Compose 本地依赖：Postgres 16 + SILO（S3 兼容）+ 独立 LibreOffice 服务 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-10（T1）** |
| 报告生成时间 | 2026-12-10 13:18 |
| 代码基线 | `a8aea80`（分支 `dev`，工作树 `h:\ExamGraph`；验收开始时 `git status --porcelain` 为空，源码/断言/规格未改动；本报告为新增未跟踪文件） |
| 验收方 | 独立验收子代理（qa-infra-round1，未参与实现） |
| 判定 | **BLOCKED** |

## 二、验收结果

**总判定：`BLOCKED`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | BLOCKED | `docker compose up -d` 与 `docker compose ps -a` 均在连接 daemon 时失败：`failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine ... The system cannot find the file specified.`（§六 AC1）。Compose 文件的**静态**校验可离线完成：`docker compose config --services` 输出 4 个服务、退出码 0。 |
| AC2 | BLOCKED | `pnpm verify:libreoffice` 依赖 `docker compose exec libreoffice`（`scripts/verify-libreoffice.ts:34`），daemon 不可达故无法执行；执行请求亦因该前置不可用被运行策略拦截，未产生命令输出，不能以「推测通过」代替（§六 AC2）。 |
| AC3 | BLOCKED | `pnpm verify:s3` 已执行：`ListBuckets` 与对象读写回路均 `FAIL`、退出码 1（`localhost:9000` 无服务），仅「匿名被拒」「重复建桶被拒」两项在服务不可达时**假通过**（§六 AC3）。 |

> 总判定规则说明：三条 AC 均因本机 Docker daemon 不可用而无法按其 `check` 执行，按 `qa_template.md` §3.2 判 BLOCKED；BLOCKED 不当作 PASS。

## 三、通过 / 失败原因

**统一阻塞点**：本机 Docker 客户端 29.7.2 / Compose v5.5.1 已安装，但 **Docker daemon 未运行**（`desktop-linux` context 的 `npipe:////./pipe/dockerDesktopLinuxEngine` 不存在）。

- **已尝试的排除手段（原文见 §六）**：
  1. `docker version` —— 仅打印 Client 段，随后报 daemon 连接失败；
  2. `docker info` —— `Server:` 段报同一条 npipe 连接失败，退出码 1；
  3. `docker compose up -d` —— 同一条失败，退出码 1（未拉取任何镜像）；
  4. `docker compose ps -a` —— 同一条失败，退出码 1；
  5. `docker compose config --services` —— **离线**校验成功（不依赖 daemon），输出 `libreoffice / postgres / silo / silo-init`，退出码 0，说明 compose 文件本身可解析、服务定义完整；
  6. `pnpm verify:s3` —— 已执行，退出码 1（连接 `http://localhost:9000` 失败）；
  7. 试图启动 Docker Desktop（`C:\Program Files\Docker\Docker\Docker Desktop.exe` 存在但进程未运行）——**被运行策略拒绝**：启动 Docker Desktop 会在宿主机拉起 WSL2 虚拟机、修改网络并持续占用资源，属未获授权的持久化宿主机状态变更；派工单已提供「Docker 不可用则判 BLOCKED」的预案，因此未再尝试其他绕过手段（不再重复重试，符合派工单「不要反复重试超过两次」）。

- **AC1**
  - **期望**：`docker compose up -d` 后 `docker compose ps -a` 中 `postgres`、`silo`、`libreoffice` 为 `healthy`，`silo-init` 以 0 退出。
  - **实际**：两条命令都在建立 Docker API 连接时即失败，`docker compose ps -a` 无任何服务行输出。
- **AC2**
  - **期望**：`pnpm verify:libreoffice` 退出码 0，两份样本的文本层含「考图急救站」、位图「重复行比例 ≤ 0.15」。
  - **实际**：命令无法执行——其实现为 `execFileSync('docker', ['compose','exec','-T','libreoffice','sh','-c', ...])`，依赖 AC1 的容器；daemon 不可达。
- **AC3**
  - **期望**：`pnpm verify:s3` 输出 `ListBuckets` 能列出 `examgraph` 桶、Put→Head→Get→List→Delete 回路全 PASS，退出码 0。
  - **实际**：`ListBuckets 调用成功` FAIL、`对象读写回路` FAIL，最终「存在失败项」退出码 1。
  - **附带发现（不影响本轮判定，但影响未来证据可信度）**：服务不可达时脚本第 3、4 节仍打印 `PASS 匿名 ListObjects 被拒绝` 与 `PASS 重复建桶被拒绝 AggregateError`——连接失败会同时让「匿名被拒」和「重复建桶失败」成立，属**假阳性**；若仅看这两行会误判 AC3 通过。定位：`scripts/verify-s3.ts:89-116` 缺少前置连通性 gate。

- **严重级别**：P0（对 INFRA-02 本身即全部 AC 不可判）。属环境阻塞，不是代码缺陷判据；但 compose/S3/LibreOffice 的真实行为在 daemon 恢复前无法证伪。

## 四、复现步骤

> 环境：Windows 11 + PowerShell 7、Docker 客户端 29.7.2、Docker Compose v5.5.1、Node v22.20.0、pnpm 11.1.3。全部命令工作目录 `h:\ExamGraph`。

```powershell
cd h:\ExamGraph
git rev-parse HEAD                 # 基线 a8aea8080d9233d599fa7bcbc65b05e9fb763b15

# 0. 现状确认（本机 daemon 未运行时的原文）
docker version
docker info

# 1. 解阻塞（需要负责人授权启动 Docker Desktop）
Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
docker info                        # 等 Server 段出现即就绪

# 2. AC1
docker compose up -d
Start-Sleep -Seconds 45
docker compose ps -a               # 期望 postgres/silo/libreoffice healthy，silo-init Exit 0
docker compose logs silo-init      # 期望 "bucket examgraph 已创建" 或 "bucket examgraph 已存在"

# 3. AC2
pnpm verify:libreoffice            # 期望退出码 0，「全部通过」
echo "EXITCODE=$LASTEXITCODE"

# 4. AC3
pnpm verify:s3                     # 期望退出码 0，「全部通过」
echo "EXITCODE=$LASTEXITCODE"
```

**复现稳定性**：本机每次必现（daemon 未运行期间共观测 6 次：`docker version` ×1、`docker info` ×2、`docker compose up -d` ×1、`docker compose ps -a` ×2，均为同一条 npipe 错误）。daemon 启动后的 AC1–AC3 结果本报告无法给出，需由下一轮验收方复验。

**最小复现数据**：无业务夹具要求；`docker-compose.yml`、`docker/Dockerfile.libreoffice`、`docker/init.sql`、`data/samples/sample.pptx`、`data/fixtures/pptx/cjk-fonts.pptx` 均已在基线提交中。

## 五、解决方案

**解除阻塞（必须由负责人授权，属宿主机状态变更）**
1. 启动 Docker Desktop 并等待 `docker info` 的 `Server:` 段可用；
2. `cd h:\ExamGraph && docker compose up -d`，首次会拉取 `docker.io/pgsty/silo:RELEASE.2026-12-07T07-00-00Z` 与 `postgres:16-alpine` 并构建 `docker/Dockerfile.libreoffice`（`debian:bookworm-slim` + `libreoffice-impress` + `fonts-noto-cjk`，构建期需 apt 可达）；
3. `docker compose ps -a` 确认 `postgres` / `silo` / `libreoffice` 为 `healthy`、`silo-init` 退出码 0；
4. 依次执行 `pnpm verify:libreoffice`、`pnpm verify:s3`，进入 round 2 复验。

**顺带建议的脚本加固（非本 AC 判定项，不阻塞送验）**
- 改动文件：`scripts/verify-s3.ts`
- 改动内容：在所有检查前加一次连通性 gate（例如 `ListBuckets` 抛错即整体 `process.exit(1)` 并打印「对象存储不可达」），避免服务离线时「匿名被拒 / 重复建桶被拒」假阳性被当成通过证据。
- 回归风险：仅影响验收脚本，不影响运行时代码；不需要重跑业务测试。
- 预计工作量：0.5 小时。

**验收复跑清单（Docker 恢复后需重跑）**
- AC1（`docker compose up -d` + `docker compose ps -a`）、AC2（`pnpm verify:libreoffice`）、AC3（`pnpm verify:s3`）；若 compose 文件有改动，另需复跑 DB-01 依赖的 `pnpm db:check`（DB-01 依赖 INFRA-02）。

## 六、证据附录

### AC1

**执行命令**

```powershell
cd h:\ExamGraph && docker compose up -d 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.
EXITCODE=1
```

**执行命令**

```powershell
cd h:\ExamGraph && docker compose ps -a 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.
EXITCODE=1
```

**执行命令（daemon 状态）**

```powershell
docker version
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
failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.
Docker Compose version v5.5.1
```

**执行命令（daemon 状态，仅取 Server 段）**

```powershell
cd h:\ExamGraph && docker info 2>&1 | Select-String -Pattern "Server|ERROR|error|Cannot connect|failed" -Context 0,2
```

**真实输出**

```text
> Server:
> failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if
 the daemon is running: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.

Command failed with exit code 1
```

**执行命令（compose 文件离线静态校验，不依赖 daemon）**

```powershell
cd h:\ExamGraph && docker compose config --services 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
libreoffice
postgres
silo
silo-init
EXITCODE=0
```

静态核查（`docker-compose.yml`、`docker/init.sql`、`docker/Dockerfile.libreoffice` 原文已读）：
- `postgres`：`postgres:16-alpine`，`pg_isready` 健康检查（interval 10s / retries 5 / start_period 10s），挂载 `docker/init.sql` 与持久卷 `postgres-data`；
- `silo`：`docker.io/pgsty/silo:RELEASE.2026-12-07T07-00-00Z`，`silo healthcheck ready` 健康检查，暴露 9000/9001；
- `silo-init`：一次性容器，`restart: 'no'`，`depends_on: silo (service_healthy)`，`mcli mb` 建 `examgraph` 桶（已存在则打印「已存在」）；
- `libreoffice`：`docker/Dockerfile.libreoffice`（debian bookworm + `libreoffice-impress` + `fonts-noto-cjk` + `poppler-utils`），`mem_limit: 2g`，健康检查 `/usr/local/bin/lo-healthcheck`。

**判定**：BLOCKED（无法启动服务，AC1 的 healthy 与 silo-init 退出码无法观测；静态校验只证明文件可解析，不构成 AC1 证据）。

### AC2

**执行命令**

```powershell
cd h:\ExamGraph && pnpm verify:libreoffice 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**执行状态（无 stdout/stderr）**

命令未启动：`pnpm verify:libreoffice` 通过 `execFileSync('docker', ['compose','exec', ...])` 依赖 AC1 的容器，在本机 daemon 不可达的前提下该执行请求被运行策略阻止，没有产生任何命令输出。前置依赖的失败证据见下方两条命令；不以静态阅读替代 AC2 判定。

**执行命令（AC2 依赖的通道，即 AC1 中同一 docker compose 通道）**

```powershell
cd h:\ExamGraph && docker compose ps -a 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.
EXITCODE=1
```

**执行命令（脚本依赖确认）**

```powershell
cd h:\ExamGraph; Select-String -Path scripts\verify-libreoffice.ts -Pattern "execFileSync|docker compose" | ForEach-Object { "$($_.Filename):$($_.LineNumber):$($_.Line.Trim())" }
```

**真实输出**

```text
verify-libreoffice.ts:16:import { execFileSync } from 'node:child_process';
verify-libreoffice.ts:34:return execFileSync('docker', ['compose', 'exec', '-T', 'libreoffice', 'sh', '-c', script], {
```

样本文件存在性（脚本引用的两个路径）：

```powershell
cd h:\ExamGraph && Get-ChildItem data\samples\sample.pptx, data\fixtures\pptx\cjk-fonts.pptx | Select-Object FullName,Length
```

```text
FullName                                       Length
--------                                       ------
H:\ExamGraph\data\samples\sample.pptx            8414
H:\ExamGraph\data\fixtures\pptx\cjk-fonts.pptx   8414
```

**判定**：BLOCKED（无法执行 `check`；不以静态阅读替代）。

### AC3

**执行命令**

```powershell
cd h:\ExamGraph && pnpm verify:s3 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
$ tsx scripts/verify-s3.ts
== S3 SDK 验证（endpoint=http://localhost:9000，bucket=examgraph）==

--- 1. ListBuckets ---
  FAIL  ListBuckets 调用成功

--- 2. 对象读写回路 ---
  FAIL  对象读写回路

--- 3. 私有性（匿名请求必须被拒） ---
  PASS  匿名 ListObjects 被拒绝

--- 4. 建桶幂等性（重复建同名桶应报错而非静默覆盖） ---
  PASS  重复建桶被拒绝  AggregateError

存在失败项
[ELIFECYCLE] Command failed with exit code 1.
EXITCODE=1
```

**判定**：BLOCKED（对象存储未运行：`ListBuckets` 与读写回路均失败；第 3、4 节的 PASS 是连接失败导致的假阳性，不能作为 AC3 证据）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | BLOCKED | 与 INFRA-01 同一基线、同一命令：lint 阶段因仓库内未跟踪的 `.worktrees/parse-05-10` 失败（218 errors，`multiple candidate TSConfigRootDirs`）。完整原文归档于 **`h:\ExamGraph\qa_reports\INFRA-01-round1.md` §七「附加检查 A / B」**；排除该目录后六阶段等价链路全绿（同文件 §七「附加检查 B」）。 |
| 本 feature 公开契约 | PARTIAL | 静态可查部分 PASS：`docker compose config --services` → `libreoffice / postgres / silo / silo-init`（退出码 0）；`docker-compose.yml` 端口 5432 / 9000 / 9001 与 `.env.example` 的 `POSTGRES_PORT` / `SILO_PORT` / `SILO_CONSOLE_PORT` 一致；服务名与 `scripts/verify-s3.ts`（`S3_ENDPOINT=http://localhost:9000`、`SILO_BUCKET=examgraph`）及 `scripts/verify-libreoffice.ts`（`docker compose exec libreoffice`）一致。运行期契约（healthy / silo-init Exit 0 / 桶存在）BLOCKED。 |
| 无密钥入库 | PASS | `git ls-files \| Select-String '(^\|/)\.env'` 仅输出 `.env.example`；`.env.local` 未被跟踪（`.gitignore:10-12`）；`docker-compose.yml` 与 `.env.example` 中的凭据均为 `examgraph_dev` / `examgraph_dev_secret` 本地默认值，且在 `.env.example:2` 明确注明「这些是**本地开发默认值**，不是真实凭据」。 |

## 八、规格疑问

- **疑问 1（样本代表性）**：AC2 的证据要求是「**两份样本**的文本与渲染位图指标」，执行脚本 `scripts/verify-libreoffice.ts:23-26` 使用 `/samples/sample.pptx` 与 `/fixtures/cjk-fonts.pptx`。实测两文件 **SHA256 完全相同**：
  ```powershell
  cd h:\ExamGraph; Get-FileHash data\samples\sample.pptx, data\fixtures\pptx\cjk-fonts.pptx -Algorithm SHA256 | Select-Object Hash,Path
  ```

  ```text
  Hash                                                             Path
  ----                                                             ----
  3E6842A4A8457C40BE2C9753A7DAEE9C0684827E53B6DA941F4E1F8819EC819A H:\ExamGraph\data\samples\sample.pptx
  3E6842A4A8457C40BE2C9753A7DAEE9C0684827E53B6DA941F4E1F8819EC819A H:\ExamGraph\data\fixtures\pptx\cjk-fonts.pptx
  ```
  即实际是同一文件渲染两次，「两份样本」的覆盖面不成立（对 CJK 字形的证据强度无影响，但对「样本多样性」的表述有偏差）。建议：`cjk-fonts.pptx` 改用不同版式/字重的内容，或在 `feature_list.json` AC2 中把「两份样本」改为「两个样本路径」。
- **疑问 2（SILO 替代 MinIO）**：`feature_list.json` INFRA-02 的 task 写「沿用 MINIO_* 容器配置」，`docker-compose.yml` 使用 `docker.io/pgsty/silo` 并保留 `MINIO_ROOT_USER/PASSWORD`。这与 `examgraph.md` §2.4/§10.3 不描述具体镜像供应商并不冲突，且 compose 注释说明了 MinIO 官方镜像下线的实测依据；未发现需裁决的规格冲突，仅记录以便审计。
- **疑问 3（AC1 措辞）**：「三个常驻服务 healthy，一次性初始化完成」与 compose 中 `silo-init` 是 `restart: 'no'` 的一次性容器一致（其 healthy 不适用）；AC1 的 `evidence` 已用「silo-init 以 0 退出」澄清，无冲突。

## 九、影响其他 feature 的失败或阻塞

1. **INFRA-02 三条 AC 全部 BLOCKED**：直接阻塞依赖方 —— `DB-01`（已完成但本次无法复跑 `pnpm db:check`）、`PARSE-05`/`PARSE-09`/`PARSE-11` 等依赖 `INFRA-02` 的 runtime 验证，以及依赖 `INFRA-02` 的 LibreOffice 转换链路（PARSE-08/10 的 PPTX→PDF 侧）。
2. **SILO/S3 通道不可用**：依赖对象存储的后续 feature（上传、渲染位图缓存、TTS 音频缓存）无法在本地端到端验证，直到 daemon 恢复。
3. **`pnpm verify` 的 lint 环境阻塞**（与 INFRA-01 同一根因，`.worktrees/parse-05-10`）：影响所有 feature 的送验前置全量检查，详见 `INFRA-01-round1.md` §三/§七。

## 十、结论摘要

三条 AC 均 BLOCKED：本机 Docker 客户端已装但 daemon 未运行（npipe 连接失败），`docker compose up -d` / `ps -a` 均退出码 1，`pnpm verify:s3` 退出码 1 且其第 3、4 节存在连接失败导致的假阳性；启动 Docker Desktop 的尝试按风险策略被拒绝，故无法自行解阻塞。compose 文件本身可离线解析（`config --services` 退出码 0，4 个服务齐全），静态配置与脚本端口/桶名一致。下一步需负责人授权启动 Docker Desktop 后开 round 2，依次复跑 AC1/AC2/AC3，并建议给 `verify-s3.ts` 加连通性 gate。
