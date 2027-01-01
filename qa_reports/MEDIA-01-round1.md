# 验收报告 · MEDIA-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | MEDIA-01 |
| feature_title | TTSClient 适配层：本轮以火山方舟 Seed-Audio 1.5（contents/generations）返回 mp3 与逐字时间戳，统一接口与主备切换；Azure 适配留后续批次（2026-12-15 负责人裁决） |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-15 / T10**（按实际验收日 + 排期日记录） |
| 报告生成时间 | 2026-12-15 13:35 |
| 代码基线 | dev HEAD `c49f1a2b92b35c9346fdbc0a4ebfb578fee27614` + 当前工作区待提交候选变更（`git status --porcelain` 原文见 `qa_reports/ENGINE-11-round1.md` §七；验收期间源码与测试未改动） |
| 验收方 | QA-R1-EAM（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实合成一句中文：返回 51552 字节 mp3（ffprobe 可解码，24 kHz 双声道，3.674625 s），16 个逐字时间戳（含标点），首尾 80–3480 ms 且位于音频内（§六 AC1）。 |
| AC2 | PASS | 真实合成 200 个汉字（含标点共 214 字符）：mp3 367968 字节、ffprobe 43.242042 s、解码退出 0、无尾部静音；200/200 个可朗读汉字按序覆盖、缺词 0、乱码控制字符 0，仅 1 处标点 `；`→`。`（provider 归一化，非乱码）（§六 AC2）。 |
| AC3 | PASS | 用真实 volcengine provider 对 mock 端点返回 HTTP 500（共请求 2 次），自动重试后切备 provider，返回备 provider 的 mp3 与时间戳，结果标注 `provider=azure`、`fallback=true`、`attempts=3`（§六 AC3）。 |
| AC4 | PASS | 21 个时间戳覆盖 19 个可朗读汉字及 2 个句号（缺词 0、额外 0）；非负/有序/越界均为 0，且不超过 ffprobe 5243 ms；400 ms `<break>` 样本在段间实测停顿 800 ms（silencedetect 859.5 ms），停顿时长单列（§六 AC4）。 |

## 三、通过 / 失败原因

全部 AC 达成。火山方舟 Seed-Audio 1.5 真实合成返回 mp3 与逐字时间戳，中文段可解码且无静音截断，主 provider 500 时自动切备并标注来源，时间戳覆盖朗读词序且 400 ms 段间停顿可保留并单列。环境变量仅经本地 `.env.local` 的 `ARK_API_KEY` 注入，未打印或入库。

## 四、复现步骤

环境：Node 22 / pnpm 11 / Windows 11 或 Ubuntu 22.04；真实合成需 `.env.local` 中 `ARK_API_KEY`（不得打印值），可选 `ARK_AUDIO_BASE_URL` / `ARK_AUDIO_MODEL`；本机已安装 `ffprobe`/`ffmpeg` 用于音频独立核验。

```bash
cd H:/ExamGraph
pnpm install

# AC1：真实合成一句并保存 mp3，随后用 ffprobe/ffmpeg 独立核验
pnpm exec tsx -e 'import { writeFileSync } from "node:fs"; import { loadEnv } from "./scripts/lib/env.ts"; import { TTSClient, VOLCENGINE_VOICE_PROFILES, createVolcengineProvider, DEFAULT_VOLCENGINE_BASE_URL, DEFAULT_VOLCENGINE_MODEL } from "./packages/media/src/index.ts"; (async () => { const env=loadEnv(); const apiKey=env["ARK_API_KEY"]; if(!apiKey) throw new Error("MISSING_ARK_API_KEY"); const provider=createVolcengineProvider({apiKey,baseUrl:env["ARK_AUDIO_BASE_URL"]??DEFAULT_VOLCENGINE_BASE_URL,model:env["ARK_AUDIO_MODEL"]??DEFAULT_VOLCENGINE_MODEL,timeoutMs:300000}); const client=new TTSClient({primary:provider,timeoutMs:300000,maxAttempts:2}); const text="路由选择是计算机网络的核心功能。"; const r=await client.synthesize(text,VOLCENGINE_VOICE_PROFILES["zh-female-warm"]); writeFileSync(".tmp/workflow/qa-r1/media01-ac1.mp3",r.audio); console.log(JSON.stringify({input:text,provider:r.provider,fallback:r.fallback,attempts:r.attempts,format:r.format,audioBytes:r.audio.byteLength,durationMs:r.durationMs,boundaryCount:r.wordBoundaries.length,wordBoundaries:r.wordBoundaries},null,2)); })();' | tee .tmp/workflow/qa-r1/media01-ac1.log
ffprobe -v error -show_entries format=format_name,duration,bit_rate,size -show_entries stream=codec_name,codec_type,sample_rate,channels -of json .tmp/workflow/qa-r1/media01-ac1.mp3
ffmpeg -v error -i .tmp/workflow/qa-r1/media01-ac1.mp3 -f null - 2>&1; echo "AC1_DECODE_EXIT=$?"

# AC2：真实合成 214 字符（200 个汉字）中文段（完整命令见 §六 AC2 第一条），随后 ffprobe/ffmpeg/silencedetect
ffprobe -v error -show_entries format=format_name,duration,bit_rate,size -show_entries stream=codec_name,codec_type,sample_rate,channels -of json .tmp/workflow/qa-r1/media01-ac2.mp3
ffmpeg -v error -i .tmp/workflow/qa-r1/media01-ac2.mp3 -f null - 2>&1; echo "DECODE_EXIT=$?"
ffmpeg -hide_banner -i .tmp/workflow/qa-r1/media01-ac2.mp3 -af silencedetect=noise=-40dB:d=0.3 -f null - 2>&1 | grep -E "silence_(start|end|duration)"
# AC2 字符对照复跑（完整命令见 §六 AC2 第二条）

# AC3：主 provider mock HTTP 500，切备（完整命令见 §六 AC3）
# AC4：带 <break time="400ms"/> 的真实合成（完整命令见 §六 AC4 第一条），随后 ffprobe/ffmpeg/silencedetect
ffprobe -v error -show_entries format=format_name,duration,bit_rate,size -show_entries stream=codec_name,codec_type,sample_rate,channels -of json .tmp/workflow/qa-r1/media01-ac4.mp3
ffmpeg -v error -i .tmp/workflow/qa-r1/media01-ac4.mp3 -f null - 2>&1; echo "DECODE_EXIT=$?"
ffmpeg -hide_banner -i .tmp/workflow/qa-r1/media01-ac4.mp3 -af silencedetect=noise=-40dB:d=0.2 -f null - 2>&1 | grep -E "silence_(start|end|duration)"
```

**复现稳定性**：每次必现（AC3 为 mock；AC1/AC2/AC4 为真实模型合成，音频字节/时长可能随模型输出略有波动，但返回结构、覆盖、有序性与停顿保留为确定性校验点）。

**最小复现数据**：AC1/AC2/AC4 的文本内联在命令中；AC4 的 SSML 为 `子网划分用于隔离广播域。<break time="400ms"/>路由表决定下一跳。`；AC3 使用真实 `createVolcengineProvider` 加 mock `fetch` 返回 500，无需外部服务。

## 五、解决方案

本轮无失败项，无需修复。维持当前实现；后续若接入 Azure 适配或调整火山方舟模型/时间轴提示，应重跑 AC1–AC4 并重新单列停顿时长。非阻塞观察：AC4 请求 400 ms 停顿，实测段间停顿 800 ms（含句号自然停顿与 break 时间轴留白），符合「停顿时长单列」要求；若后续需要精确 400 ms 容差，需另立阈值裁决。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { writeFileSync } from "node:fs"; import { loadEnv } from "./scripts/lib/env.ts"; import { TTSClient, VOLCENGINE_VOICE_PROFILES, createVolcengineProvider, DEFAULT_VOLCENGINE_BASE_URL, DEFAULT_VOLCENGINE_MODEL } from "./packages/media/src/index.ts"; (async () => { const env=loadEnv(); const apiKey=env["ARK_API_KEY"]; if(!apiKey) throw new Error("MISSING_ARK_API_KEY"); const provider=createVolcengineProvider({apiKey,baseUrl:env["ARK_AUDIO_BASE_URL"]??DEFAULT_VOLCENGINE_BASE_URL,model:env["ARK_AUDIO_MODEL"]??DEFAULT_VOLCENGINE_MODEL,timeoutMs:300000}); const client=new TTSClient({primary:provider,timeoutMs:300000,maxAttempts:2}); const text="路由选择是计算机网络的核心功能。"; const r=await client.synthesize(text,VOLCENGINE_VOICE_PROFILES["zh-female-warm"]); writeFileSync(".tmp/workflow/qa-r1/media01-ac1.mp3",r.audio); console.log(JSON.stringify({input:text,provider:r.provider,fallback:r.fallback,attempts:r.attempts,format:r.format,audioBytes:r.audio.byteLength,durationMs:r.durationMs,boundaryCount:r.wordBoundaries.length,wordBoundaries:r.wordBoundaries},null,2)); })();' | tee .tmp/workflow/qa-r1/media01-ac1.log
```

**真实输出**

```text
{
  "input": "路由选择是计算机网络的核心功能。",
  "provider": "volcengine",
  "fallback": false,
  "attempts": 1,
  "format": "mp3",
  "audioBytes": 51552,
  "durationMs": 3768,
  "boundaryCount": 16,
  "wordBoundaries": [
    {
      "text": "路",
      "startMs": 80,
      "endMs": 120
    },
    {
      "text": "由",
      "startMs": 320,
      "endMs": 520
    },
    {
      "text": "选",
      "startMs": 600,
      "endMs": 800
    },
    {
      "text": "择",
      "startMs": 800,
      "endMs": 1000
    },
    {
      "text": "是",
      "startMs": 1160,
      "endMs": 1440
    },
    {
      "text": "计",
      "startMs": 1520,
      "endMs": 1680
    },
    {
      "text": "算",
      "startMs": 1680,
      "endMs": 1880
    },
    {
      "text": "机",
      "startMs": 1880,
      "endMs": 2080
    },
    {
      "text": "网",
      "startMs": 2160,
      "endMs": 2320
    },
    {
      "text": "络",
      "startMs": 2320,
      "endMs": 2560
    },
    {
      "text": "的",
      "startMs": 2560,
      "endMs": 2760
    },
    {
      "text": "核",
      "startMs": 2760,
      "endMs": 2960
    },
    {
      "text": "心",
      "startMs": 2960,
      "endMs": 3120
    },
    {
      "text": "功",
      "startMs": 3160,
      "endMs": 3320
    },
    {
      "text": "能",
      "startMs": 3320,
      "endMs": 3480
    },
    {
      "text": "。",
      "startMs": 3480,
      "endMs": 3480
    }
  ]
}
```

**ffprobe / 解码核验**

**执行命令**

```bash
cd H:/ExamGraph && ffprobe -v error -show_entries format=format_name,duration,bit_rate,size -show_entries stream=codec_name,codec_type,sample_rate,channels -of json .tmp/workflow/qa-r1/media01-ac1.mp3 | tee .tmp/workflow/qa-r1/media01-ac1-ffprobe.log; echo "AC1_AUDIO_SHA256=$(sha256sum .tmp/workflow/qa-r1/media01-ac1.mp3 | cut -d' ' -f1)"; ffmpeg -v error -i .tmp/workflow/qa-r1/media01-ac1.mp3 -f null - 2>&1; echo "AC1_DECODE_EXIT=$?"
```

**真实输出**

```text
{
    "programs": [

    ],
    "stream_groups": [

    ],
    "streams": [
        {
            "codec_name": "mp3",
            "codec_type": "audio",
            "sample_rate": "24000",
            "channels": 2
        }
    ],
    "format": {
        "format_name": "mp3",
        "duration": "3.674625",
        "size": "51552",
        "bit_rate": "112233"
    }
}
AC1_AUDIO_SHA256=37360aa457d36aa1c7f20fda1b342cbe43e59e83993bf5eb1c2c1b2789e250f0
AC1_DECODE_EXIT=0
```

**判定**：PASS。返回 `format=mp3`、`audioBytes=51552`、`durationMs=3768`（ffprobe 3.674625 s），16 个边界逐字覆盖输入 15 汉字+句号，时间戳均非负、有序且在音频内；ffmpeg 无错误解码，模型/provider 为 `volcengine`、未切备且首次成功。

### AC2

**执行命令（真实合成 200 汉字中文段并统计覆盖/乱码/越界）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { writeFileSync } from "node:fs"; import { loadEnv } from "./scripts/lib/env.ts"; import { TTSClient, VOLCENGINE_VOICE_PROFILES, createVolcengineProvider, DEFAULT_VOLCENGINE_BASE_URL, DEFAULT_VOLCENGINE_MODEL } from "./packages/media/src/index.ts"; (async () => { const env=loadEnv(); const apiKey=env["ARK_API_KEY"]; if(!apiKey) throw new Error("MISSING_ARK_API_KEY"); const text="路由选择是计算机网络的核心功能之一。当数据包从源主机出发时，沿途的每一台路由器都会根据目的地址查找路由表，并选择一条合适的路径将数据包转发到下一跳。静态路由由管理员手工配置，适合网络拓扑简单且变化较少的场景；动态路由则由路由协议自动学习和更新，能够适应链路故障与拓扑变化。常见的内部网关协议包括距离向量协议和链路状态协议，它们通过交换路由信息计算最短路径。数据包每经过一台路由器，其生存时间就会减一，为零时被丢弃，避免无限循环。"; const provider=createVolcengineProvider({apiKey,baseUrl:env["ARK_AUDIO_BASE_URL"]??DEFAULT_VOLCENGINE_BASE_URL,model:env["ARK_AUDIO_MODEL"]??DEFAULT_VOLCENGINE_MODEL,timeoutMs:300000}); const client=new TTSClient({primary:provider,timeoutMs:300000,maxAttempts:2}); const r=await client.synthesize(text,VOLCENGINE_VOICE_PROFILES["zh-female-warm"]); writeFileSync(".tmp/workflow/qa-r1/media01-ac2.mp3",r.audio); const expected=[...text]; const actual=r.wordBoundaries.map(b=>b.text); const fullMatch=expected.join("")===actual.join(""); const spoken=arr=>arr.filter(c=>/[A-Za-z0-9\u4e00-\u9fff]/.test(c)); const e=spoken(expected), a=spoken(actual); const lcs=(x,y)=>{const p=new Array(y.length+1).fill(0); for(let i=1;i<=x.length;i++){let d=0; for(let j=1;j<=y.length;j++){const s=p[j]; if(x[i-1]===y[j-1]) p[j]=d+1; else p[j]=Math.max(p[j],p[j-1]); d=s;}} return p[y.length];}; const l=lcs(e,a); const garbled=(actual.join("").match(/[\uFFFD\u0000-\u001f]/g)||[]).length; const negative=r.wordBoundaries.filter(b=>b.startMs<0||b.endMs<0||b.endMs<b.startMs).length; const unordered=r.wordBoundaries.filter((b,i)=>i>0&&b.startMs<r.wordBoundaries[i-1].startMs).length; const outOfRange=r.wordBoundaries.filter(b=>b.endMs>r.durationMs).length; const fullChars=[...text].length; const chineseChars=(text.match(/[\u4e00-\u9fff]/g)||[]).length; console.log(JSON.stringify({input:{fullChars,chineseChars,textChars:[...text].slice(0,4).join("")+"..."+[...text].slice(-4).join("")},provider:r.provider,fallback:r.fallback,attempts:r.attempts,format:r.format,audioBytes:r.audio.byteLength,durationMs:r.durationMs,boundaryCount:r.wordBoundaries.length,fullCharSequenceMatch:fullMatch,spokenChars:spoken(actual).length,spokenOrderMissing:a.length-l,spokenOrderExtra:e.length-l,garbledChars:garbled,negativeTimestamps:negative,unorderedTimestamps:unordered,outOfRangeTimestamps:outOfRange,firstBoundary:r.wordBoundaries[0],lastBoundary:r.wordBoundaries[r.wordBoundaries.length-1]},null,2)); })();' | tee .tmp/workflow/qa-r1/media01-ac2.log
```

**真实输出**

```text
{
  "input": {
    "fullChars": 214,
    "chineseChars": 200,
    "textChars": "路由选择...限循环。"
  },
  "provider": "volcengine",
  "fallback": false,
  "attempts": 1,
  "format": "mp3",
  "audioBytes": 367968,
  "durationMs": 43320,
  "boundaryCount": 214,
  "fullCharSequenceMatch": false,
  "spokenChars": 200,
  "spokenOrderMissing": 0,
  "spokenOrderExtra": 0,
  "garbledChars": 0,
  "negativeTimestamps": 0,
  "unorderedTimestamps": 0,
  "outOfRangeTimestamps": 0,
  "firstBoundary": {
    "text": "路",
    "startMs": 80,
    "endMs": 160
  },
  "lastBoundary": {
    "text": "。",
    "startMs": 43080,
    "endMs": 43080
  }
}
```

**ffprobe / 解码 / 静音检测**

**执行命令**

```bash
cd H:/ExamGraph && ffprobe -v error -show_entries format=format_name,duration,bit_rate,size -show_entries stream=codec_name,codec_type,sample_rate,channels -of json .tmp/workflow/qa-r1/media01-ac2.mp3 | tee .tmp/workflow/qa-r1/media01-ac2-ffprobe.log; echo "--- decode check ---"; ffmpeg -v error -i .tmp/workflow/qa-r1/media01-ac2.mp3 -f null - 2>&1; echo "DECODE_EXIT=$?"; echo "--- silencedetect ---"; ffmpeg -hide_banner -i .tmp/workflow/qa-r1/media01-ac2.mp3 -af silencedetect=noise=-40dB:d=0.3 -f null - 2>&1 | grep -E "silence_(start|end|duration)" | tee .tmp/workflow/qa-r1/media01-ac2-silence.log; echo "SILENCE_EXIT=${PIPESTATUS[0]}"
```

**真实输出**

```text
{
    "programs": [

    ],
    "stream_groups": [

    ],
    "streams": [
        {
            "codec_name": "mp3",
            "codec_type": "audio",
            "sample_rate": "24000",
            "channels": 2
        }
    ],
    "format": {
        "format_name": "mp3",
        "duration": "43.242042",
        "size": "367968",
        "bit_rate": "68075"
    }
}
--- decode check ---
DECODE_EXIT=0
--- silencedetect ---
[silencedetect @ 000001f5a9a60a00] silence_start: 14.403375
[silencedetect @ 000001f5a9a60a00] silence_end: 14.757583 | silence_duration: 0.354208
[silencedetect @ 000001f5a9a60a00] silence_start: 27.155625
[silencedetect @ 000001f5a9a60a00] silence_end: 27.691833 | silence_duration: 0.536208
SILENCE_EXIT=0
```

**执行命令（字符对照复跑，定位 `fullCharSequenceMatch=false` 差异）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { writeFileSync } from "node:fs"; import { loadEnv } from "./scripts/lib/env.ts"; import { TTSClient, VOLCENGINE_VOICE_PROFILES, createVolcengineProvider, DEFAULT_VOLCENGINE_BASE_URL, DEFAULT_VOLCENGINE_MODEL } from "./packages/media/src/index.ts"; (async () => { const env=loadEnv(); const apiKey=env["ARK_API_KEY"]; if(!apiKey) throw new Error("MISSING_ARK_API_KEY"); const text="路由选择是计算机网络的核心功能之一。当数据包从源主机出发时，沿途的每一台路由器都会根据目的地址查找路由表，并选择一条合适的路径将数据包转发到下一跳。静态路由由管理员手工配置，适合网络拓扑简单且变化较少的场景；动态路由则由路由协议自动学习和更新，能够适应链路故障与拓扑变化。常见的内部网关协议包括距离向量协议和链路状态协议，它们通过交换路由信息计算最短路径。数据包每经过一台路由器，其生存时间就会减一，为零时被丢弃，避免无限循环。"; const provider=createVolcengineProvider({apiKey,baseUrl:env["ARK_AUDIO_BASE_URL"]??DEFAULT_VOLCENGINE_BASE_URL,model:env["ARK_AUDIO_MODEL"]??DEFAULT_VOLCENGINE_MODEL,timeoutMs:300000}); const client=new TTSClient({primary:provider,timeoutMs:300000,maxAttempts:2}); const r=await client.synthesize(text,VOLCENGINE_VOICE_PROFILES["zh-female-warm"]); writeFileSync(".tmp/workflow/qa-r1/media01-ac2-rerun.json",JSON.stringify({input:text,durationMs:r.durationMs,boundaries:r.wordBoundaries},null,2)); const exp=[...text]; const act=r.wordBoundaries.map(b=>b.text); const diff=[]; for(let i=0;i<Math.max(exp.length,act.length);i++){ if(exp[i]!==act[i]) diff.push({index:i,expected:exp[i],actual:act[i]}); } const garbled=(act.join("").match(/[\uFFFD\u0000-\u001f]/g)||[]).length; console.log(JSON.stringify({provider:r.provider,format:r.format,audioBytes:r.audio.byteLength,durationMs:r.durationMs,boundaryCount:r.wordBoundaries.length,inputFullChars:exp.length,charSequenceDiffCount:diff.length,charSequenceDiff:diff,garbledChars:garbled},null,2)); })();' | tee .tmp/workflow/qa-r1/media01-ac2-diff.log
```

**真实输出**

```text
{
  "provider": "volcengine",
  "format": "mp3",
  "audioBytes": 363552,
  "durationMs": 42768,
  "boundaryCount": 214,
  "inputFullChars": 214,
  "charSequenceDiffCount": 1,
  "charSequenceDiff": [
    {
      "index": 103,
      "expected": "；",
      "actual": "。"
    }
  ],
  "garbledChars": 0
}
```

**判定**：PASS。输入含 200 个汉字（共 214 字符）；返回 mp3 367968 字节，ffprobe 43.242042 s，ffmpeg 解码退出 0；silencedetect 仅检出于句间 14.403–14.758 s（0.354 s）与 27.156–27.692 s（0.536 s），无尾部静音段，非静音截断；200/200 个可朗读汉字按输入顺序完整覆盖（缺失 0、额外 0），无 U+FFFD/控制字符乱码；字符级唯一差异为第 103 位 `；` 被 provider 归一化为 `。`（标点差异，不影响朗读字序）。时长 43.32 s 对 200 汉字合理。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { TTSClient, VOLCENGINE_VOICE_PROFILES, createVolcengineProvider } from "./packages/media/src/index.ts"; (async () => { const frame=new Uint8Array(417); frame.set([0xff,0xfb,0x90,0x00]); const audio=new Uint8Array(frame.length*4); for(let i=0;i<4;i++) audio.set(frame,i*frame.length); const primaryFetchCalls=[]; const primary=createVolcengineProvider({apiKey:"mock-key-not-real", baseUrl:"https://mock.invalid/api/v3/contents/generations", fetch: (async (input, init) => { primaryFetchCalls.push({url:String(input), method:init?.method, status:500}); return new Response("",{status:500}); })}); const fallbackCalls=[]; const fallback={ provider:"azure", async synthesize(text,profile,options){ fallbackCalls.push({text,provider:profile.provider,voiceName:profile.voiceName,hasSignal:options?.signal instanceof AbortSignal}); return { audio, format:"mp3", wordBoundaries:[{text:"你",startMs:0,endMs:120},{text:"好",startMs:120,endMs:240}] }; } }; const client=new TTSClient({primary,fallback,retryDelayMs:1,sleep:async()=>{},maxAttempts:2,timeoutMs:10000}); const r=await client.synthesize("你好",VOLCENGINE_VOICE_PROFILES["zh-female-warm"]); console.log(JSON.stringify({primaryMock:{httpStatus:500,requests:primaryFetchCalls.length,urls:primaryFetchCalls.map(c=>c.url)},fallback:{calls:fallbackCalls},result:{provider:r.provider,fallback:r.fallback,attempts:r.attempts,format:r.format,audioBytes:r.audio.byteLength,durationMs:r.durationMs,wordBoundaries:r.wordBoundaries}},null,2)); })();' | tee .tmp/workflow/qa-r1/media01-ac3-fallback.log
```

**真实输出**

```text
{
  "primaryMock": {
    "httpStatus": 500,
    "requests": 2,
    "urls": [
      "https://mock.invalid/api/v3/contents/generations",
      "https://mock.invalid/api/v3/contents/generations"
    ]
  },
  "fallback": {
    "calls": [
      {
        "text": "你好",
        "provider": "azure",
        "voiceName": "清晰温暖的中文女声",
        "hasSignal": true
      }
    ]
  },
  "result": {
    "provider": "azure",
    "fallback": true,
    "attempts": 3,
    "format": "mp3",
    "audioBytes": 1668,
    "durationMs": 104,
    "wordBoundaries": [
      {
        "text": "你",
        "startMs": 0,
        "endMs": 120
      },
      {
        "text": "好",
        "startMs": 120,
        "endMs": 240
      }
    ]
  }
}
```

**判定**：PASS。主 provider（真实 volcengine adapter + mock 端点 HTTP 500）按 `maxAttempts=2` 被调用 2 次后切换备 provider；备 provider 被调用 1 次并返回 mp3 与逐字时间戳；结果 `provider="azure"`、`fallback=true`、`attempts=3`，来源标注明确。

### AC4

**执行命令（带 400 ms `<break>` 的真实合成与逐字时间戳核验）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { writeFileSync } from "node:fs"; import { loadEnv } from "./scripts/lib/env.ts"; import { TTSClient, VOLCENGINE_VOICE_PROFILES, createVolcengineProvider, DEFAULT_VOLCENGINE_BASE_URL, DEFAULT_VOLCENGINE_MODEL } from "./packages/media/src/index.ts"; (async () => { const env=loadEnv(); const apiKey=env["ARK_API_KEY"]; if(!apiKey) throw new Error("MISSING_ARK_API_KEY"); const text="子网划分用于隔离广播域。<break time=\"400ms\"/>路由表决定下一跳。"; const plain=text.replace(/<break\s+time="\d+ms"\s*\/>/g,""); const firstSegment="子网划分用于隔离广播域。"; const provider=createVolcengineProvider({apiKey,baseUrl:env["ARK_AUDIO_BASE_URL"]??DEFAULT_VOLCENGINE_BASE_URL,model:env["ARK_AUDIO_MODEL"]??DEFAULT_VOLCENGINE_MODEL,timeoutMs:300000}); const client=new TTSClient({primary:provider,timeoutMs:300000,maxAttempts:2}); const r=await client.synthesize(text,VOLCENGINE_VOICE_PROFILES["zh-female-warm"]); writeFileSync(".tmp/workflow/qa-r1/media01-ac4.mp3",r.audio); writeFileSync(".tmp/workflow/qa-r1/media01-ac4.json",JSON.stringify({input:text,plain,durationMs:r.durationMs,wordBoundaries:r.wordBoundaries},null,2)); const expected=[...plain]; const actual=r.wordBoundaries.map(b=>b.text); const spoken=arr=>arr.filter(c=>/[A-Za-z0-9\u4e00-\u9fff]/.test(c)); const lcs=(x,y)=>{const p=new Array(y.length+1).fill(0); for(let i=1;i<=x.length;i++){let d=0; for(let j=1;j<=y.length;j++){const s=p[j]; if(x[i-1]===y[j-1]) p[j]=d+1; else p[j]=Math.max(p[j],p[j-1]); d=s;}} return p[y.length];}; const e=spoken(expected), a=spoken(actual); const l=lcs(e,a); const negative=r.wordBoundaries.filter(b=>b.startMs<0||b.endMs<0||b.endMs<b.startMs).length; const unordered=r.wordBoundaries.filter((b,i)=>i>0&&b.startMs<r.wordBoundaries[i-1].startMs).length; const outOfRange=r.wordBoundaries.filter(b=>b.endMs>r.durationMs).length; const prefixLength=[...firstSegment].length; const beforePause=r.wordBoundaries[prefixLength-1]; const afterPause=r.wordBoundaries[prefixLength]; const measuredPauseMs=beforePause&&afterPause?afterPause.startMs-beforePause.endMs:null; const gaps=[]; for(let i=1;i<r.wordBoundaries.length;i++){const g=r.wordBoundaries[i].startMs-r.wordBoundaries[i-1].endMs; if(g>=100) gaps.push({after:r.wordBoundaries[i-1].text,before:r.wordBoundaries[i].text,gapMs:g});} console.log(JSON.stringify({input:{text,plain,plainChars:expected.length,readableChars:e.length},provider:r.provider,fallback:r.fallback,attempts:r.attempts,format:r.format,audioBytes:r.audio.byteLength,durationMs:r.durationMs,boundaryCount:r.wordBoundaries.length,boundaryTexts:actual,spokenOrderMissing:a.length-l,spokenOrderExtra:e.length-l,negativeTimestamps:negative,unorderedTimestamps:unordered,outOfRangeTimestamps:outOfRange,requestedPauseMs:400,pauseAfterBoundary:beforePause,pauseBeforeBoundary:afterPause,measuredPauseMs,gapsOver100ms:gaps},null,2)); })();' | tee .tmp/workflow/qa-r1/media01-ac4.log
```

**真实输出**

```text
{
  "input": {
    "text": "子网划分用于隔离广播域。<break time=\"400ms\"/>路由表决定下一跳。",
    "plain": "子网划分用于隔离广播域。路由表决定下一跳。",
    "plainChars": 21,
    "readableChars": 19
  },
  "provider": "volcengine",
  "fallback": false,
  "attempts": 1,
  "format": "mp3",
  "audioBytes": 64032,
  "durationMs": 5328,
  "boundaryCount": 21,
  "boundaryTexts": [
    "子",
    "网",
    "划",
    "分",
    "用",
    "于",
    "隔",
    "离",
    "广",
    "播",
    "域",
    "。",
    "路",
    "由",
    "表",
    "决",
    "定",
    "下",
    "一",
    "跳",
    "。"
  ],
  "spokenOrderMissing": 0,
  "spokenOrderExtra": 0,
  "negativeTimestamps": 0,
  "unorderedTimestamps": 0,
  "outOfRangeTimestamps": 0,
  "requestedPauseMs": 400,
  "pauseAfterBoundary": {
    "text": "。",
    "startMs": 2400,
    "endMs": 2400
  },
  "pauseBeforeBoundary": {
    "text": "路",
    "startMs": 3200,
    "endMs": 3280
  },
  "measuredPauseMs": 800,
  "gapsOver100ms": [
    {
      "after": "子",
      "before": "网",
      "gapMs": 200
    },
    {
      "after": "网",
      "before": "划",
      "gapMs": 160
    },
    {
      "after": "划",
      "before": "分",
      "gapMs": 120
    },
    {
      "after": "分",
      "before": "用",
      "gapMs": 120
    },
    {
      "after": "离",
      "before": "广",
      "gapMs": 120
    },
    {
      "after": "播",
      "before": "域",
      "gapMs": 240
    },
    {
      "after": "。",
      "before": "路",
      "gapMs": 800
    },
    {
      "after": "路",
      "before": "由",
      "gapMs": 200
    }
  ]
}
```

**ffprobe / 解码 / 静音检测**

**执行命令**

```bash
cd H:/ExamGraph && ffprobe -v error -show_entries format=format_name,duration,bit_rate,size -show_entries stream=codec_name,codec_type,sample_rate,channels -of json .tmp/workflow/qa-r1/media01-ac4.mp3 | tee .tmp/workflow/qa-r1/media01-ac4-ffprobe.log; echo "--- decode check ---"; ffmpeg -v error -i .tmp/workflow/qa-r1/media01-ac4.mp3 -f null - 2>&1; echo "DECODE_EXIT=$?"; echo "--- silencedetect ---"; ffmpeg -hide_banner -i .tmp/workflow/qa-r1/media01-ac4.mp3 -af silencedetect=noise=-40dB:d=0.2 -f null - 2>&1 | grep -E "silence_(start|end|duration)" | tee .tmp/workflow/qa-r1/media01-ac4-silence.log; echo "SILENCE_EXIT=${PIPESTATUS[0]}"
```

**真实输出**

```text
{
    "programs": [

    ],
    "stream_groups": [

    ],
    "streams": [
        {
            "codec_name": "mp3",
            "codec_type": "audio",
            "sample_rate": "24000",
            "channels": 2
        }
    ],
    "format": {
        "format_name": "mp3",
        "duration": "5.243125",
        "size": "64032",
        "bit_rate": "97700"
    }
}
--- decode check ---
DECODE_EXIT=0
--- silencedetect ---
[silencedetect @ 000002421a9a7b00] silence_start: 2.3855
[silencedetect @ 000002421a9a7b00] silence_end: 3.245 | silence_duration: 0.8595
SILENCE_EXIT=0
```

**执行命令（按 ffprobe 实际时长复核越界）**

```bash
cd H:/ExamGraph && node -e "const j=require('./.tmp/workflow/qa-r1/media01-ac4.json'); const ff=5243; console.log(JSON.stringify({durationMs:j.durationMs,ffprobeDurationMs:ff,lastBoundary:j.wordBoundaries[j.wordBoundaries.length-1],overFfprobe:j.wordBoundaries.filter(b=>b.endMs>ff).length,negative:j.wordBoundaries.filter(b=>b.startMs<0||b.endMs<0).length,unordered:j.wordBoundaries.filter((b,i)=>i>0&&b.startMs<j.wordBoundaries[i-1].startMs).length},null,2))"
```

**真实输出**

```text
{
  "durationMs": 5328,
  "ffprobeDurationMs": 5243,
  "lastBoundary": {
    "text": "。",
    "startMs": 5120,
    "endMs": 5120
  },
  "overFfprobe": 0,
  "negative": 0,
  "unordered": 0
}
```

**执行命令（`<break>` 转为时间轴提示）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { buildVolcenginePrompt, VOLCENGINE_VOICE_PROFILES } from "./packages/media/src/index.ts"; const text="子网划分用于隔离广播域。<break time=\"400ms\"/>路由表决定下一跳。"; const prompt=buildVolcenginePrompt(text, VOLCENGINE_VOICE_PROFILES["zh-female-warm"]); console.log(JSON.stringify({containsBreakTag:prompt.includes("<break"),containsPauseMs:prompt.includes("约 400 毫秒"),containsFirst:prompt.includes("子网划分用于隔离广播域。"),containsSecond:prompt.includes("路由表决定下一跳。"),prompt},null,2));' | tee .tmp/workflow/qa-r1/media01-ac4-prompt.log
```

**真实输出**

```text
{
  "containsBreakTag": false,
  "containsPauseMs": true,
  "containsFirst": true,
  "containsSecond": true,
  "prompt": "请用清晰温暖的中文女声按以下时间轴朗读，严格在指定时间点开始与结束，时间段之间的空白表示静默停顿（约 400 毫秒），不要添加或删减文字：[0.00s:2.45s]“子网划分用于隔离广播域。”[2.85s:4.69s]“路由表决定下一跳。”"
}
```

**判定**：PASS。21 个时间戳逐字覆盖输入去除 `<break>` 后的 19 个可朗读汉字与 2 个句号（`spokenOrderMissing=0`、`spokenOrderExtra=0`）；非负 0、无序 0、越界 0，最后边界 5120 ms ≤ 报告时长 5328 ms 且 ≤ ffprobe 5243 ms；ffmpeg 解码退出 0。`<break>` 被转为带「约 400 毫秒」与时间段的时间轴提示，不含原始标签。段间停顿单列为：请求 400 ms，边界上 `。(end=2400)` → `路(start=3200)` 实测 `measuredPauseMs=800`，ffmpeg silencedetect 同段为 2.3855–3.245 s = 859.5 ms，明显高于句内间隙（≤240 ms）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 同基线完整原文、退出码 0 与六阶段结果归档于 `qa_reports/ENGINE-11-round1.md` §七「完整 pnpm verify 输出」（本报告不再重复粘贴同一输出）。本 feature 所在 `packages/media` 测试 35 项通过。 |
| 本 feature 的公开契约 | PASS | `git diff --name-only -- packages/schema apps/api` 无输出；`packages/media/src/index.ts` 导出 TTSClient、Volcengine provider 与相关类型（下方原文）；`VoiceProfile` schema 未改动；按负责人裁决本轮仅实现火山引擎、Azure 留后续，不引入 Azure SDK 或新外部依赖；Node 下限未变。 |
| 无密钥入库 | PASS | `.env.local` 命中 `.gitignore:11:.env.local`；对全部已修改/新增文件扫描密钥字面量命中 0，完整原文见 `qa_reports/ENGINE-11-round1.md` §七「无密钥入库」。真实合成脚本只从 `.env.local`/环境读取 `ARK_API_KEY`，日志与报告均未打印密钥值。 |

**公开契约检查原文**

```bash
cd H:/ExamGraph && { git diff --name-only -- packages/schema apps/api; echo "MEDIA_SCHEMA_AND_API_DIFF_END"; grep -nE "tts/" packages/media/src/index.ts; } > .tmp/workflow/qa-r1/media01-contract.log 2>&1; cat .tmp/workflow/qa-r1/media01-contract.log
```

```text
MEDIA_SCHEMA_AND_API_DIFF_END
35:} from './tts/client.js';
46:} from './tts/client.js';
56:} from './tts/volcengine.js';
57:export type { VolcengineTTSConfig } from './tts/volcengine.js';
```

**Schema 导出一致性**：同基线 `pnpm schema:check` 32/32 一致（完整原文见 `qa_reports/ENGINE-11-round1.md` §七）。

## 八、规格疑问（可选）

无阻塞规格疑问。观察：AC4 请求 400 ms 段间停顿，实测边界停顿时长 800 ms（silencedetect 859.5 ms），因 Ark 接口通过自然语言时间轴提示表达停顿而非强制 SSML 控制，实测包含句号自然停顿与提示留白；AC 仅要求「停顿时长单列」，本报告已单列，故判 PASS。若需严格 400 ms ± 容差，需负责人另定阈值。

## 九、结论摘要（不超过 5 行）

MEDIA-01 全部 AC PASS：火山方舟 Seed-Audio 1.5 真实合成返回 mp3 与逐字时间戳（AC1 16 边界/3.67 s）；200 汉字中文段可解码、43.24 s、无尾部静音、200/200 可朗读字按序覆盖且无乱码（AC2）；主 provider mock 500 后重试并切备，标注 `provider=azure/fallback=true/attempts=3`（AC3）；400 ms break 样本 21 时间戳缺词与越界 0，段间停顿单列 800 ms（AC4）。同基线 `pnpm verify` 退出码 0，无阻塞项。
