# 轻问路由 2.1.4

轻问路由在鲸鲸决定回复后，用本地规则识别简短、可独立回答的消息。它可以把问候、简短日常请求和少量短词翻译交给 DeepSeek、Gemini 等自选渠道。复杂消息和难以确定的短消息使用鲸鲸当前配置的主模型。

## 安装和切换渠道

1. 在鲸鲸 4.3 或以上的「插件市场 → 已安装」打开轻问路由的「设置」。如需本地安装，请选择 `model-router-2.1.4.zip`。
2. 启用插件并确认完整系统权限、聊天生成、回复前门禁、手动运行、主模型调用、提示词和聊天历史授权。主模型需要先在鲸鲸的聊天模型设置中配置好。
3. 在「轻量渠道」下拉框选 **DeepSeek**，在 DeepSeek 配置区填入此渠道的 API Key。模型 ID 留空时使用表中的默认值。
4. 勾选「启用轻量分流」并保存。要切到 **Gemini**，在 Gemini 配置区填独立的 Key，在下拉框选 Gemini，再保存。切换回 DeepSeek 时会读取 DeepSeek 自己的配置。
5. 在插件详情的「手动运行」中输入 `{"text":"早安！"}`，确认显示 `route: "light"` 和相应渠道。输入 `{"text":"比较 PostgreSQL 和 MySQL 的索引实现"}`，结果应为 `route: "main"`。预览只检查本地规则和配置，两个模型都不会被调用，也不会发送微信消息。

| 消息 | 预期处理 |
| --- | --- |
| 「早安！」 | 已配置的轻量渠道 |
| 「讲个笑话」 | 已配置的轻量渠道 |
| 「hello 的中文怎么说？」 | 已配置的轻量渠道 |
| 「继续说」 | 主模型 |
| 引用机器人回复再发「早安！」 | 主模型 |
| 「比较这两种迁移方案」 | 主模型 |
| 群里说「早安！」 | 默认走主模型。可在设置中明确允许群聊使用轻量渠道 |
| 「早安！」遇到轻量接口超时、限流、鉴权失败或返回空回复 | 调用一次主模型 |

## FAQ 客服与旧问答库

在插件设置中将「回复模式」选为 `faq` 并保存。私聊中的标准问题或相似问法直接返回预设答案，关键词匹配会列出最多三条问题。对方可以回复 `1` 或 `选2`，菜单只对同一对话的同一发言人生效，默认五分钟后失效。未匹配时显示客服提示。FAQ 私聊只使用本地问答库。群聊照常走聊天，设置改回 `chat` 即可恢复私聊模型路由。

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

发「我要退款」可直接查看答复。发「退款问题」会列出两个选项，再发「2」查看到账时间。提交真实对话前可先运行 `{"action":"faqPreview","question":"退款问题"}`，结果为 `menu` 表示会显示编号。状态可通过 `{"action":"faqStatus"}` 查看。用 `faqList` 列出编号，`faqGet` 查一条的内容，`{"action":"faqDelete","id":"refund","confirm":true}` 可删除单条问答。

### 从 1.4.x 导入

1. 在旧鲸鲸目录的 `data/plugins/model-router.data/` 中找到 `faq-knowledge.json`，将它**复制**到新版的插件数据目录，同时将副本命名为 `faq-import.json`。
2. 在新版「手动运行」输入 `{"action":"faqPreviewImport","source":"legacy"}`，检查新增和同编号更新条数。
3. 用上一步提供的确认码运行 `faqConfirmImport`，然后用 `faqStatus` 和 `faqPreview` 检查结果。CSV 上限 512 KiB，问答库上限 2,000 条或 4 MiB。

## 配置项

| 设置 | 默认值与范围 |
| --- | --- |
| `replyMode` | 枚举 `chat`（默认）或 `faq` |
| `faqFallback` | 字符串，最多 200 字。缺省回复「我暂时没找到对应的答复。可以换个问法，或联系人工客服。」 |
| `faqMenuTtlSeconds` | 整数，默认 300，范围 30–900 |
| `lightRouting` | 布尔值，默认关闭。关闭后生成扩展点使用主模型 |
| `channel` | 字符串枚举，默认未选择 |
| `includeGroups` | 布尔值，默认关闭 |
| `simpleMaxChars` | 整数，默认 60，范围 2–120，按 Unicode 字符计数 |
| `lightTimeoutMs` | 整数，默认 4000 毫秒，范围 1000–12000 |
| 各渠道的 `model` | 字符串，最多 160 个字符，留空使用默认模型 |
| 各渠道的 `apiKey` | 字符串，最多 512 个字符。云渠道及远程自定义地址必填。本机 Ollama / 自定义服务无鉴权时可留空 |
| Ollama / 自定义的 `baseUrl` | 字符串，最多 500 个字符。远程用 HTTPS，本机回环地址可用 HTTP。接口须支持 OpenAI Chat Completions |

以下是可复制的设置 JSON。把空字符串替换为你自己在对应服务商获得的 Key，然后再启用轻量分流。支持表单的客户端可直接在插件详情填写同样的值。

```json
{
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

预览返回 `routing_disabled` 表示开关未开，`channel_incomplete` 表示渠道配置不完整，`chat_scope` 表示群聊等场景未开启，`context_or_length` 表示引用、空白或超长，`complex_or_uncertain` 表示未匹配轻量规则。预览显示轻量渠道却在聊天中得到主模型回复时，可检查 Key、模型 ID 和服务商额度。轻量渠道明确返回内容审核拒绝时会提示审核结果。

## 权限、数据和兼容性

- 协议为 `whale-plugin/1`，运行时为 4 级 `node-full`，需用户确认完整系统权限。入口为 `chat.generate@1`、`chat.pre_reply@1` 和 `tool.run@1`，唯一宿主调用为 `model.complete@1`。`chat.pre_reply@1` 让有效编号可以触发回复。
- 轻量渠道收到当前文字、固定简短提示词、模型与常规生成参数，以及其自身的 Bearer Key。群聊默认关闭。第三方服务的处理及计费规则适用。插件请求不跟随重定向，只有用户选中的渠道会被调用。
- `chat.history` 和 `model.prompt` 用于把宿主提供的本轮上下文和提示词交回鲸鲸自己的当前模型。主模型经 `model.complete@1` 调用，4.3 没有可显式恢复原生成流程的透传动作，本扩展点可能影响宿主的固定话术、聊天专用工具和生成参数。安装后只能有一个插件占用 `chat.generate@1` 的替换位置。
- Key 由鲸鲸的插件设置保存为普通文本。不要分享填写过真实 Key 的设置或截图。FAQ 只读取插件数据目录中的固定文件。它写入知识库、待确认草稿，以及含会话标识哈希、条目编号和到期时间的菜单状态。账号标识、聊天原文和 Key 不写入这些文件。
- 轻量分流通过「回复前门禁」核对本轮是否引用机器人。记录只包含消息及会话组合的哈希、是否引用和到期时间，最长用于判定 20 秒。核对不到来源时交给主模型，手动预览仍按提供的示例文字和参数判断。
- 2.1.0 支持导入 1.4.x 的 FAQ 问答库。旧版用于判断走哪个模型的路由案例和决策模型未纳入本次适配。升级后按鲸鲸提示重新授权，检查回复模式和渠道。

## 投稿自检

在市场仓库根目录运行 `node --test plugins/model-router/tests/router.test.js` 以及 `node scripts/submit.js plugins/model-router`。ZIP 根目录应只有 `plugin.json`、`plugin.js`。README 和测试留在源码目录中，市场索引、包哈希由 CI 生成。

另有宿主集成测试。将 `WHALE_ROUTER_HOST_SOURCE` 指向鲸鲸 4.3 源码或程序目录，将 `WHALE_ROUTER_UNPACKED_ZIP` 指向解压后的安装包目录，然后运行 `node --test plugins/model-router/tests/host.test.js`。测试从实际 4.3 聊天入口验证普通问候、引用回退、FAQ 菜单唤醒与一次性编号。主模型使用替身，轻量端使用回环地址上的模拟接口。真实模型可用性及微信送达需另行验证。 [市场投稿指南](https://github.com/Banan1cee/whale-girl-plugins/blob/main/docs/submission.md)
