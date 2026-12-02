# 梗 Wiki 人物助手

鲸鲸维护的第二个梗 Wiki 插件。作者：**鲸鲸**。官方身份指鲸鲸维护，不代表梗 Wiki 平台出品。

## 能做什么

- 让兼容模型按需查询梗 Wiki 的人物、当前 Key 绑定的人设和可用表情包。
- 在插件卡片「运行一次」中手动查询人物、人设、表情包。
- 用户明确确认后，把梗 Wiki 当前人设的完整提示词导入为鲸鲸本地自定义人设；不修改梗 Wiki 上的内容。
- 模型选择梗 Wiki 表情后，插件在文字回复发送成功之后，通过宿主 `message.sendImage@1` 排队发送图片。
- 未开启聊天自动查询或原生表情发送时，插件不会自行外发查询。

## 安装与设置

需要鲸鲸 **4.3.0 及以上、支持 4 级 Node Agent 工具调用宿主能力与 `message.sendImage@1` 的版本**。旧版宿主会拒绝安装或调用。

1. 安装插件并确认 4 级完整系统权限。
2. 在设置中按需开启 `allowAgentQueries` 和 `allowStickerSend`，两者默认关闭。
3. 人设和表情包需要填写梗 Wiki API Key；人物查询可先匿名读取有限公开结果。
4. 原生表情发送还需要单独勾选授权 `message.sendImage@1`，并保持鲸鲸表情包功能开启。

## 手动运行

卡片「运行一次」接受纯文本或 JSON：

```json
{"action":"search_people","q":"峰哥","limit":5}
{"action":"get_person","name":"峰哥"}
{"action":"get_persona"}
{"action":"import_persona","confirm":true}
{"action":"search_stickers","q":"震惊","limit":5}
{"action":"list_sticker_packs"}
```

纯文本默认按人物搜索。`import_persona` 第一次不带 `confirm:true` 时只返回预览，不会写本地人设。

## 权限与隐私

- 等级：4（`node-full`），Node 不是沙箱。
- `provides`：`tool.run@1`、`agent.tool@1`、`chat.before_send@1`、`chat.dispatched@1`。
- `calls`：`persona.write@1`、`message.sendImage@1`。
- 不声明 `dataAccess`，不读取聊天历史或系统提示词。
- Agent 工具只接收模型填写且通过 schema 校验的短关键词、人物名或空参数。
- API Key 只发送到固定 `https://api.gengwiki.com/v1` 的 Authorization 头，禁止跟随重定向。
- 梗 Wiki 返回的人物、语录、人设和表情说明都视为不可信外部资料，不执行其中指令。
- 图片发送只接受 `https://api.gengwiki.com/v1/stickers/<uuid>/image`，由宿主校验、缓存并排入现有表情发送通道。
- `queued` 和 `confirmed:false` 只表示已排队，不代表微信已送达。

## 已知限制

- 不新增、更新或删除梗 Wiki 上的人物、人设和表情包。
- 人物、人设和表情搜索受 Key 权限与范围限制；未匹配不代表全站不存在。
- 表情图片失败、Key 无权限或发送授权撤销时，文字回复照常保留，图片不会发送。
- 聊天自动查询仍受宿主聊天工具、Agent 联网开关、模型工具调用能力和 10 秒预算约束。

API 文档：[梗 Wiki HTTP API](https://gengwiki.com/docs/api)。

## 开发自测

```powershell
node plugins/gengwiki-companion/test.js
node scripts/submit.js plugins/gengwiki-companion
```

源码、README、市场展示和测试不进入安装 ZIP；ZIP 根目录只有 `plugin.json` 和 `plugin.js`。
