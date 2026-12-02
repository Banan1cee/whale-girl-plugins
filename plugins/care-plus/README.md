# 主动搭话增强（care-plus）

- 版本：`1.1.1`
- 最低宿主：`4.3.0`
- 等级：`4`（`node-full` / `plugin.js`）
- provides：`tool.run@1`、`task.tick@1`、`app.start@1`、`app.stop@1`
- calls：`persona.read@1`、`memory.recent@1`、`model.complete@1`、`message.send@1`、`care.decide@1`、`features.control@1`
- dataAccess：无

## 恢复范围

- 启用后通过 `features.control@1` 临时禁用官方 `proactiveCare`，不改 `config.json`，不在停用后自行重新打开用户原本关掉的功能。
- `app.start@1` 建立 lease，`task.tick@1` 每次补建，`app.stop@1` 只释放本插件自己的 lease；撤权、换授权代次或宿主进程重启后旧 lease 由宿主授权闭包失效。
- 多个插件同时禁用同一运行时开关时，`disabledBy` 会叠加；本插件停止只移除 `care-plus`，不会清掉其他来源。
- 支持插件设置里的多个目标。每轮逐个扫描目标状态，仍保持原有“一次 tick 只发一条，其余留到后续 tick”的节奏。
- 保留启动静默、时段、每日上限、候选生成、相似度淘汰、`dryRun` 和手动 `tool.run`。
- 与 `smart-care` 共用 `<插件数据父目录>/care-shared-ledger.json` 发送账本。账本只记录目标 ID、时间和来源插件，不记录消息正文；默认 10 分钟内同一联系人或群不再由另一来源重复发送。

## 官方 care lease

`features.control@1` 只能临时禁用九项 `runtime` 开关：`stickers`、`pat`、`envContext`、`memorySnapshot`、`relations`、`careGroups`、`careOthers`、`momentsPublish`、`proactiveCare`。本插件只使用 `proactiveCare`。

不能关闭 `plugins`、`groupAddressGuard`、`wechatAccountGuard`、`careOnlyMaster`、`memoryV2`、`mediaCleanup` 等受保护、启动时或需重启项。lease 不写回基础配置，也不能把用户关掉的功能临时开启。

手动操作：

```json
{ "action": "restore" }
```

释放官方 `proactiveCare` lease，并暂停本插件后续自动接管；此时插件不会继续主动发送，避免和官方双开。

```json
{ "action": "takeover" }
```

清除暂停并重新建立 lease。

```json
{ "action": "status" }
```

查看当前状态和暂停标记。

```json
{ "action": "tick" }
```

按当前设置手动执行一次判定。

## 设置

```json
{
  "targets": "wxid_friend,123@chatroom",
  "windows": "10:00-23:59",
  "minIntervalMinutes": 25,
  "maxIntervalMinutes": 300,
  "maxPerDay": 5,
  "bootSilentMinutes": 30,
  "maxChars": 60,
  "dryRun": false
}
```

- `targets`：会话 ID，逗号或空白分隔。为空时尝试在本插件 lease 建立前用 `care.decide@1` 取一个建议目标。
- `windows`：可填 `10:00-23:59` 等时段，逗号分隔，支持跨零点；空表示不限。
- `minIntervalMinutes` / `maxIntervalMinutes`：同一目标的随机沉默间隔范围。
- `maxPerDay`：插件每天最多排队发送的次数；`0` 表示不发送，但插件启用时仍会接管官方主动搭话。
- `bootSilentMinutes`：宿主重启后的启动静默。
- `maxChars`：单句最大字数。
- `dryRun`：只生成不发送，同时释放本插件自己的官方 care lease。

## 限制

- 新协议没有读取官方 care 白名单、频率、时段和主人名单的能力；目标与节奏以插件设置为准。
- `care.decide@1` 仍只给一个建议目标，且它读取最终运行时开关；lease 生效后，本插件不会靠它做多目标调度。
- `message.send@1` 返回 `queued` 只代表进入宿主发送队列，不代表微信已送达。
- 插件 worker 单独异常退出没有 `app.stop@1` 语义；不要把它当作保证释放。停用/更新插件、授权代次变化或宿主进程重启会让旧 lease 失效。
- `features.control@1` 依赖 `4.3.0` 的真实运行时能力，不兼容旧客户端。

## 行为回归

独立测试在 `tests/care-plus-smart-care/behavior.test.js`，用 fake host 模拟真实 `features.control@1` 的 `disable/release`、`disabledBy` 多来源、撤权和本插件发出形状，不启动微信、不访问真实密钥或网络。
