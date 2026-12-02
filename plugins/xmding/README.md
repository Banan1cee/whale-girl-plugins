# 小咪叮（xmding）2.0.4

- 等级：**4 级 · Node.js（node-full）**
- 扩展点：`tool.run@1`、`app.start@1`、`app.stop@1`
- 宿主能力：`contacts.list@1`、`message.send@1`、`message.sendImage@1`、`message.status@1`、`relay.start@1`、`relay.status@1`、`relay.stop@1`
- 最低客户端：4.3.0

## 动作

| action | 行为 |
| --- | --- |
| `send` | 按 ID / 昵称 / 备注定位会话，发送文字、语音意图或图片；支持 `dryRun` |
| `status` | 用发送返回的 `id` 查询宿主真实回执 |
| `list` | 搜索联系人缓存 |
| `ping` | 返回版本、动作和受管 relay 状态 |

图片通过 `message.sendImage@1` 复制到宿主管理的附件目录，再进入附件队列；不把任意站点或 `/api` 请求伪装成图片。回执只有 `confirmed:true` 才表示宿主观察到发送证据，`queued` 不是已送达。

## 受管转发

旧版插件自行监听 `0.0.0.0:8790`。新版由宿主管理监听器：

- 仍请求 `/api/*`，仍用 `x-bot-token` 校验；
- 插件不接触宿主 token，也不自行 `listen`；
- 插件停用、授权撤销或宿主停机时关闭监听；
- `/healthz` 返回不含 token 的存活信息。

设置默认 `relayEnabled:true`、`relayBind:"0.0.0.0"`、`relayPort:8790`，保持旧调用方习惯；不需要局域网转发时改为 `127.0.0.1` 或关闭。

## 设置

```json
{
  "keepNewline": false,
  "relayEnabled": true,
  "relayBind": "0.0.0.0",
  "relayPort": 8790
}
```

## 与旧版的实际差异

- 回执字段改为宿主统一状态：`queued/sending/done/failed/canceled/unconfirmed/unknown`，不再复用旧 `whale.delivery` 的原始状态名。
- 图片复制后由宿主附件发送器处理，必须启用宿主的实验性表情包/附件能力；旧版也依赖该功能开启。
- 受管 relay 只转发到本机现有 `/api/*`，不读取旧 `relay.config.json`，不再暴露宿主 token 给插件。
- 语音仍要求微信主窗和目标会话满足宿主语音发送器条件；插件的 `confirmed` 不是“对方已经听到”的证明。

## 验证

`node plugins/xmding/tests/worker.test.js` 覆盖文字、语音、图片、回执、目标歧义和 app.start/app.stop relay；宿主侧 `tests/plugin-relay-manager.test.js` 覆盖 token、路径限制与撤权关闭。
