# 轻问路由 2.1.5 · README 与使用教程

轻问路由是鲸鲸的聊天模型路由插件。鲸鲸决定回复后，插件用本地规则判断这句话能否单独回答。选择保守规则后，你可以让费用较低的模型接手「早安」「讲个笑话」，把「继续说」「比较两种迁移方案」留给能看到上下文的主模型。

| 你想做什么 | 选择哪种模式 | 从哪里开始 |
| --- | --- | --- |
| 日常聊天，简单问题用另一款模型 | 聊天 `chat` | 第 1 至 3 节 |
| 私聊中按关键词列出问题，让对方选答案 | 客服 `faq` | 第 1、4 节 |
| 找不到反馈，或结果和预期不同 | 保留当前设置 | 第 5 节 |

插件不会自动收集所有聊天问题，也不会从历史对话中学习。客服答案来自你导入的问答库。聊天模式每次只选一个轻量渠道，实际费用取决于所选模型和调用量。

适用版本为鲸鲸 4.3.0 起，插件 ID 为 `model-router`。鲸鲸原作者为 @Banan1cee。本插件由 WhaleGirl社区贡献，属于第三方插件。

## 升级前先选路由规则

2.1.5 沿用 2.1.4 的两种规则和原生回退机制，更新了教程与测试。从 2.1.2 升级后，请在接入真实聊天前检查「路由规则」。以下默认值指未设置相应字段时的行为。

| 行为 | 旧版规则 `legacy`（默认） | 保守规则 `conservative`（本教程） |
| --- | --- | --- |
| 哪些消息可能分流 | 排除复杂关键词、多行和命令等，其他短句如「继续说」也可能分流 | 只匹配问候、少量短请求和短词翻译 |
| 轻量分流和群聊 | 两项默认允许，引用消息也可能外发 | 两项默认关闭，引用机器人时交回鲸鲸 |
| 发给轻量渠道的历史 | 默认 0 条，可选最多 5 条 | 只发当前消息 |
| 渠道选择 | 优先使用旧版列表或 JSON，未设置时使用下拉渠道 | 直接使用下拉渠道 |

预览中的 `main` 表示由鲸鲸继续原生生成，通常使用主模型。插件返回 `pass`，具体回复由鲸鲸决定。

## 1. 安装后，先看一次运行结果

1. 已安装的用户直接进入「插件市场 → 已安装 → 轻问路由 → 设置」。首次安装时，在「插件市场 → 从本地安装」选择可信的 `model-router-2.1.5.zip`，无需解压。4.2.x 客户端不支持本版协议。
2. 插件需要 4 级完整系统权限。核对来源、版本和权限后再启用。手动运行需要鲸鲸内核已启动、插件总开关已打开、轻问路由已启用。下面的预览无需向联系人发消息。
3. 先把「回复模式」设为 `chat`，「路由规则」设为 `conservative`，关闭「启用轻量分流」并保存。
4. 在设置页向下找到「手动运行」。用下面这行替换输入框中的 `{}`，点击「运行一次」，查看按钮下方的结果框。

```json
{"text":"早安！"}
```

按上一步关闭分流后，看到下面的结果就说明插件已收到测试输入。已有配置的用户可能看到 `light` 或 `faq`。

```json
{"route":"main","reason":"routing_disabled"}
```

**在哪里看反馈？** 这次预览只显示分流决定。它不会生成聊天回答、调用模型或发送微信消息。平时的聊天回复也不会自动附上模型名称。每次预览只输入一个 JSON 对象，API Key 只填在设置区。

## 2. 用 DeepSeek 处理问候，再切换到 Gemini

### 第一次配置

1. 在鲸鲸的聊天模型设置中选好主模型。它负责复杂问题和轻量接口故障时的回复。
2. 回到轻问路由设置，确认插件设置内的「总开关」开启，使用 `chat` 和 `conservative`，在「轻量渠道」下拉框选 **DeepSeek**。
3. 找到 **DeepSeek** 配置区，填入该渠道的 API Key。在「模型 ID」填入你的账户可调用的模型标识。留空会使用第 6 节列出的插件默认值。
4. 打开「启用轻量分流」，先保持「群聊也参与轻量分流」关闭，点击「保存设置」。
5. 再运行第 1 节的「早安！」。使用插件默认模型时，预期结果如下。

```json
{"route":"light","reason":"simple","channel":"DeepSeek","model":"deepseek-flash"}
```

### 切换渠道或模型

- **从 DeepSeek 切换到 Gemini**。在 **Gemini** 配置区填写 Gemini 自己的 Key 和可用模型 ID，再把「轻量渠道」改成 **Gemini** 并保存。重新预览「早安！」，检查 `channel` 是否变成 `Gemini`，`model` 是否与选择一致。只填写 Gemini 的 Key 不会切换渠道。
- **在 Gemini 内换模型**。保留渠道和 Key，只改 Gemini 区的「模型 ID」，保存后再看 `model`。要切回 DeepSeek，重新选中它并保存即可，两套配置独立保留。
- **接入自定义服务**。选择「自定义」，填入兼容 OpenAI Chat Completions 的 Base URL、模型 ID 和该服务的 Key。例如本机服务监听 8000 端口且提供兼容接口时，可填 `http://127.0.0.1:8000/v1`。远程地址须用 HTTPS。
- **暂时只用主模型**。选择 `chat`，关闭「启用轻量分流」并保存。若要完全恢复鲸鲸原来的生成流程，请停用插件。

## 3. 用五条消息检查分流

在 `chat` 模式下选择 `conservative`，开启轻量分流，配置好渠道，保留默认长度和群聊设置。把表中第一列逐条复制到「手动运行」，每次点击「运行一次」。

| 输入 | 预期结果 | 原因 |
| --- | --- | --- |
| `{"text":"hello 的中文怎么说？"}` | `light` | 命中短词翻译规则 |
| `{"text":"继续说"}` | `main` | 追问依赖前文 |
| `{"text":"比较两种迁移方案"}` | `main` | 需要分析 |
| `{"text":"早安！","replyToBot":true}` | `main` | 引用了机器人回复 |
| `{"text":"早安！","chatType":"group"}` | `main` | 默认不分流群聊 |

想观察开关的作用，可以打开「群聊也参与轻量分流」并保存，再跑最后一条，结果应变成 `light`。测试完按需关回去。打开后，符合规则的群聊文字也会发给所选渠道。

## 4. 搭建一个退款问答客服

可以先保持 `chat` 模式，导入并预览问答，确认内容后再切到 `faq`。客服模式仅接管私聊，群聊仍按聊天规则处理。以下答案是演示内容，请按实际业务修改。

### 批量导入 CSV

1. 用 UTF-8 保存以下内容，文件名设为 `faq-import.csv`。在 Excel 可选「CSV UTF-8」。一条问答占一行，多条相似问法或关键词用 `|` 分隔。带逗号、换行的答案用双引号括起来。
2. 把文件放到鲸鲸安装目录下的 `data/plugins/model-router/data/`。例如安装在 `D:\WhaleGirl-4.3.0` 时，使用 `D:\WhaleGirl-4.3.0\data\plugins\model-router\data\faq-import.csv`。
3. 启动内核，在插件的「手动运行」输入 `{"action":"faqPreviewImport","source":"file"}`。小批量也可以用 `csv` 字段传入 CSV 文本。
4. 看过新增和更新条目后，复制结果中的 `token`，运行 `{"action":"faqConfirmImport","token":"替换成实际确认码"}`。确认码有效期十分钟。相同编号更新，其他问答保留，校验报错时整批暂停。

```csv
编号,标准问题,相似问法,关键词,预设答案
refund,怎么申请退款,我要退款|如何退款,退款,请提供订单号和退款原因。
refund-time,退款多久到账,多久到账,退款|到账,一般需要三个工作日。
```

### 检查导入结果并试问

空库首次预览应看到 `added: 2`、`updated: 0`、`invalid: 0`。确认后应看到 `ok: true` 和 `total: 2`。如果所有条目都没变化，`unchanged` 会显示数量，此时无需确认。每次重新预览都会让旧确认码失效。

依次在「手动运行」中检查以下内容。

| 输入 | 应当看到什么 |
| --- | --- |
| `{"action":"faqStatus"}` | 当前模式 `replyMode` 和库中总数 `total` |
| `{"action":"faqPreview","question":"我要退款"}` | `answer`，相似问法命中一条答案 |
| `{"action":"faqPreview","question":"退款问题"}` | `menu`，列出两条相关问题 |
| `{"action":"faqPreview","question":"能开发票吗"}` | 仅导入示例时为 `miss`，将使用「客服未命中回复」 |
| `{"action":"faqGet","id":"refund-time"}` | 在 `item.answer` 查看完整的到账时间答复 |

**预览不会建立聊天菜单。** `faqPreview` 只列出匹配类型、编号和问题。想核对答案，用 `faqGet`。在预览框里继续输入数字无法模拟真实对话。

### 启用客服后的对话示例

将「回复模式」改为 `faq`，点击「保存设置」。只导入上面两条示例时，同一位用户的私聊效果如下。

```text
用户：退款问题
客服：请回复编号，或直接输入问题：
      1. 怎么申请退款
      2. 退款多久到账
用户：2
客服：一般需要三个工作日。
用户：我要退款
客服：请提供订单号和退款原因。
```

关键词最多列出三项。用户可回复 `2` 或 `选2`，菜单默认有效 5 分钟，限同一会话的同一人使用，选中后失效。过期后重新提问即可。没有匹配时，插件返回客服提示，不会转给主模型。要恢复普通聊天，将「回复模式」改回 `chat` 并保存，问答库会保留。

### 维护问答库

用 `{"action":"faqList","offset":0,"limit":10}` 查看前十条编号和问题。修改答案时沿用原编号，重新预览并确认导入。删除前请备份数据目录里的 `faq-knowledge.json`。例如 `{"action":"faqDelete","id":"refund","confirm":true}` 会立即删除编号为 `refund` 的条目。

### 从 1.4.x 导入

1. 在旧鲸鲸目录的 `data/plugins/model-router.data/` 中找到 `faq-knowledge.json`，将它**复制**到新版的插件数据目录，同时将副本命名为 `faq-import.json`。
2. 在新版「手动运行」输入 `{"action":"faqPreviewImport","source":"legacy"}`，检查新增和同编号更新条数。
3. 用上一步提供的确认码运行 `faqConfirmImport`，然后用 `faqStatus` 和 `faqPreview` 检查结果。CSV 上限 512 KiB，问答库上限 2,000 条或 4 MiB。

## 5. 常见问题

| 现象或结果 | 怎么检查 |
| --- | --- |
| 点了运行没有聊天消息 | 看「运行一次」下方的结果框。若没有结果，检查内核、总开关、插件启用状态和输入的英文双引号 |
| `routing_disabled` | 检查插件内「总开关」和「启用轻量分流」，保存后再试 |
| `channel_incomplete` | 核对下拉框与填 Key 的区域是否对应，自定义渠道还要填地址和模型 ID |
| `chat_scope` | 检查是否在测试群聊，以及是否允许群聊分流 |
| `context_or_length` | 检查引用、换行和长度上限，标点也计入长度 |
| `complex_or_uncertain` | 短句也要命中规则。调高长度上限不会让「继续说」变成独立问题 |
| `route` 为 `faq` | 当前私聊使用客服模式。请用 `faqPreview` 查看匹配，或切回 `chat` |
| 预览是 `light`，实际却走主模型 | 预览不验证密钥和服务可用性。核对模型 ID、额度、接口地址和超时设置。保守规则下若无法核对引用状态，也会交给主模型 |
| 导入没有确认码 | 先看 `errors`、`warning` 和 `unchanged`。确认码过期、重新预览或库内容改变后，需使用新预览的确认码 |

轻量接口超时、限流、鉴权失败或返回空回复时，插件将生成交回鲸鲸。保守规则下接口明确返回内容审核拒绝时，插件会提示审核结果。

## 6. 设置与渠道速查

| 设置 | 默认值与范围 |
| --- | --- |
| `replyMode` | 枚举 `chat`（默认）或 `faq` |
| `faqFallback` | 字符串，最多 200 字。缺省回复「我暂时没找到对应的答复。可以换个问法，或联系人工客服。」 |
| `faqMenuTtlSeconds` | 整数，默认 300，范围 30–900 |
| `enabled` | 布尔值，默认开启，关闭后聊天交回鲸鲸。私聊 FAQ 仍生效，完全关闭请停用插件 |
| `routingPolicy` | 字符串，默认 `legacy`，可选 `conservative` |
| `lightRouting` / `includeGroups` | 布尔值，分别控制轻量分流与群聊参与，默认值见上表 |
| `channel` | 字符串，枚举见渠道表。旧版规则未指定时选 DeepSeek，保守规则需指定 |
| `simpleMaxChars` | 整数，按 Unicode 字符计数。旧版默认 180，范围 20–1000。保守默认 60，范围 2–120 |
| `lightTimeoutMs` | 保守规则超时，整数，默认 4000 毫秒，范围 1000–12000 |
| `timeoutSeconds` | 旧版规则超时，整数，默认 12 秒，范围 1–18 |
| `historyLimit` | 旧版规则携带的历史条数，整数，默认 0，范围 0–5 |
| `fallbackSystemPrompt` | 旧版轻量提示词，字符串，最多 2000 字。留空使用内置的简短同语言回答提示 |
| `channels` | 旧版渠道对象数组，默认未设，最多 20 条。每项必填 `id`（字母、数字、下划线或短横线，1–40 字符）。可填 `provider`（字符串，最多 40 字符，见下表 JSON 配置区，同名 ID 自动识别，否则按自定义处理）、`baseUrl`、`model` 和 `apiKey` |
| `channelsJson` | 旧版渠道数组的 JSON 字符串，默认未设，最多 20000 字符。优先级为 `channels`、`channelsJson`、下拉渠道。空数组也会覆盖下拉选择 |
| `simpleChannelId` | 从旧版列表选用的 ID，字符串，最多 40 字符，默认 `deepseek` |
| 各渠道的 `model` | 字符串，最多 160 个字符，留空使用默认模型，自定义渠道必填 |
| 各渠道的 `apiKey` | 字符串，最多 512 个字符。云渠道及远程自定义地址必填。本机 Ollama / 自定义服务无鉴权时可留空 |
| Ollama / 自定义的 `baseUrl` | 字符串，最多 500 个字符。远程用 HTTPS，本机回环地址可用 HTTP。接口须支持 OpenAI Chat Completions |

以下是首次配置用的设置 JSON，供显示原始 JSON 编辑器的客户端使用。已有配置请只改对应字段，避免覆盖其他渠道。请勿粘贴到「手动运行」。把空字符串替换为你自己在对应服务商获得的 Key，然后再启用轻量分流。支持表单的客户端可直接在插件详情填写同样的值。

```json
{
  "routingPolicy": "conservative",
  "lightRouting": false,
  "channel": "Gemini",
  "includeGroups": false,
  "simpleMaxChars": 60,
  "lightTimeoutMs": 4000,
  "gemini": {
    "model": "gemini-4-hydrogen",
    "apiKey": ""
  }
}
```

下表记录插件 2.1.5 内置的默认值。请以你的服务商账户实际可用的模型 ID 为准。各渠道配置区均为对象，默认未填写。

| 下拉选项 | JSON 配置区 | 默认模型 | 接口地址 |
| --- | --- | --- | --- |
| DeepSeek | `deepseek` | `deepseek-flash` | `https://api.deepseek.com` |
| Gemini | `gemini` | `gemini-4-hydrogen` | `https://generativelanguage.googleapis.com/v1beta/openai` |
| 智谱 GLM | `zhipu` | `glm-4.7-flash` | `https://open.bigmodel.cn/api/paas/v4` |
| 硅基流动 | `siliconflow` | `deepseek-ai/DeepSeek-V4.1-Flash` | `https://api.siliconflow.cn/v1` |
| 通义千问 | `qwen` | `qwen3.8-flash` | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| 豆包 | `doubao` | `doubao-seed-1-8-251228` | `https://ark.cn-beijing.volces.com/api/v3` |
| 天津大学 | `tju` | `tju-llm` | `https://ai.tju.edu.cn/api/v3`（需校内网或 VPN） |
| Ollama | `ollama` | `qwen3:8b` | `http://127.0.0.1:11434/v1`（先启动 Ollama 并安装对应模型） |
| OpenCode Go | `opencode` | `deepseek-v4.1-flash` | `https://opencode.ai/inference/go/openai/v1`（需 Go 订阅） |
| 自定义 | `custom` | 必填 | 必填，可直接填完整的 `/chat/completions` 地址 |

## 7. 权限、数据和兼容性

- 协议为 `whale-plugin/1`，运行时为 4 级 `node-full`，需用户确认完整系统权限。入口为 `chat.generate@1`、`chat.pre_reply@1` 和 `tool.run@1`，宿主调用列表为空。`chat.pre_reply@1` 让有效编号可以触发回复。
- 轻量渠道收到当前文字、轻量提示词、模型与常规生成参数，以及其自身的 Bearer Key。旧版规则还可附带历史消息，允许部分局域网地址使用 HTTP，建议只用可信 HTTPS 服务或本机回环地址。第三方服务的处理及计费规则适用。插件请求不跟随重定向，只有用户选中的渠道会被调用。
- 插件声明 `chat.history` 和 `model.prompt` 数据访问权限。轻量请求使用插件提示词。未分流时由鲸鲸继续原生流程。请避免同时启用多个替换聊天生成的插件。
- Key 由鲸鲸的插件设置保存为普通文本。不要分享填写过真实 Key 的设置或截图。FAQ 只读取插件数据目录中的固定文件。它写入知识库、待确认草稿，以及含会话标识哈希、条目编号和到期时间的菜单状态。账号标识、聊天原文和 Key 不写入这些文件。
- 保守规则优先使用宿主的引用标记。缺少标记时读取「回复前门禁」的临时记录。记录只包含消息及会话组合的哈希、是否引用和到期时间，最长用于判定 20 秒。核对不到来源时交回鲸鲸，手动预览仍按提供的示例文字和参数判断。
- 2.1.0 支持导入 1.4.x 的 FAQ 问答库。旧版用于判断走哪个模型的路由案例和决策模型未纳入本次适配。升级后按鲸鲸提示重新授权，检查回复模式和渠道。

## 开发者自检

在市场仓库根目录运行 `node --test plugins/model-router/tests/router.test.js plugins/model-router/tests/legacy-parity.test.js` 以及 `node scripts/submit.js plugins/model-router`。ZIP 根目录应只有 `plugin.json`、`plugin.js`。README 和测试留在源码目录中，市场索引、包哈希由 CI 生成。

另有宿主集成测试。将 `WHALE_ROUTER_HOST_SOURCE` 指向提供引用标记的鲸鲸源码（验证提交 `88c6f43`），将 `WHALE_ROUTER_UNPACKED_ZIP` 指向解压后的安装包目录，然后运行 `node --test plugins/model-router/tests/host.test.js`。测试从实际 4.3 聊天入口验证普通问候、引用回退、FAQ 菜单唤醒与一次性编号。主模型使用替身，轻量端使用回环地址上的模拟接口。真实模型可用性及微信送达需另行验证。
