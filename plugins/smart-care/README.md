# 智能搭话（smart-care）

- 版本：`2.1.1`
- 最低宿主：`4.3.0`
- 等级：`4`（`node-full` / `plugin.js`）
- provides：`task.tick@1`、`chat.pre_reply@1`、`chat.prompt@1`、`chat.search@1`
- calls：`care.decide@1`、`contacts.list@1`、`persona.read@1`、`model.complete@1`、`message.send@1`、`search.query@1`
- dataAccess：`model.prompt`

## 恢复范围

- 保留点名搭话、搜索增强、定时主动搭话、被无视生气和按会话注入怒气。
- `care.decide@1` 现在会收到最近 20 分钟内出现在聊天扩展点里的活跃会话，避免主动搭话选中正在聊的目标。
- 与 `care-plus` 共用 `<插件数据父目录>/care-shared-ledger.json` 发送账本。账本只记录目标 ID、时间和来源插件，不记录消息正文；默认 10 分钟内同一联系人或群不再由另一来源重复发送。
- 点名、定时搭话、生气消息在调用 `message.send@1` 前都会占用共享账本；发送失败会回滚占用，下一轮可以重试。
- `task.tick@1` 和聊天扩展点仍使用插件私有 `smart-care-state.json`；`task.tick` 用 `smart-care.lock` 防同一插件并发。

## 设置

```json
{
  "enabled": true,
  "minIntervalMinutes": 30,
  "maxPerHour": 4,
  "careInterestChance": 90,
  "autoCare": true,
  "angryEnabled": true,
  "ignoreThreshold": 2,
  "ignoreWindowMinutes": 20,
  "outboundGapMinutes": 10,
  "angryStartDelayMinutes": 30,
  "angryLevelUpMinutes": 60,
  "interestWords": ""
}
```

- `enabled`：总开关；关闭后点名、定时、搜索和生气全部停。
- `minIntervalMinutes` / `maxPerHour`：搜索增强限流。
- `careInterestChance`：点名/定时搭话使用兴趣话题的百分比。
- `autoCare`：是否使用 `care.decide@1` 做定时主动搭话。
- `angryEnabled`：是否启用被无视生气。
- `ignoreThreshold` / `ignoreWindowMinutes`：连续几次、多久没回算被无视。
- `outboundGapMinutes`：搭话和生气之间的最小间隔。
- `angryStartDelayMinutes` / `angryLevelUpMinutes`：生气触发延迟和升级间隔。
- `interestWords`：兴趣词；逗号或空白分隔。

## 官方 care 边界

旧版通过桥接共享 `care-state.json` 软压官方 care。新协议没有这个共享账本能力，也没有“先按官方 care 判定、再原子禁用并发送”的组合接口。

本插件不在插件目录里调用 `features.control@1` 去长期禁用 `proactiveCare`，因为 `care.decide@1` 读取最终运行时状态：一旦本插件持有 `proactiveCare` lease，`care.decide@1` 会直接返回 `disabled`，定时搭话本身就会停摆。

因此当前恢复的是：

- `care.decide@1` 的 `activeWxids` 过滤；
- 本插件与 `care-plus` 之间的共享发送去重；
- 发送失败回滚账本；
- 插件自己的定时状态与生气状态。

仍无法恢复：

- 与官方 care / bridge 的跨进程共享账本；
- 在读取官方 care 决策后原子建立 lease 再发送，且不留下竞态窗口；
- 把插件主动发出的消息写入宿主“最近动态”。

最小宿主缺口：需要一个可忽略调用方自身 lease 的 `care.decide@1`，或一个原子的“判定并临时禁用官方 proactiveCare”能力。只有该接口到位后，才能无竞态地恢复旧 shared-ledger 软压，并避免宣称“不会双发”。

## 其他限制

- `features.control@1` 只能临时禁用九项 `runtime` 开关；不能关闭 `plugins`、`groupAddressGuard`、`wechatAccountGuard`、`careOnlyMaster`、`memoryV2`、`mediaCleanup` 等受保护、启动时或需重启项。
- `message.send@1` 返回 `queued` 只代表进入宿主发送队列，不代表微信已送达。
- `persona.read@1` 只返回 `name/ownerName/tone/style`，不含 `customPrompt`；兴趣词需要显式填写。
- `chat.search@1` 是 `replace`，没有 pass 语义；未命中兴趣时仍会做一次普通搜索兜底。

## 行为回归

独立测试在 `tests/care-plus-smart-care/behavior.test.js`，覆盖 `activeWxids`、私聊/群聊跨插件去重、发送失败释放共享占用，以及 `care-plus` 的官方 lease 启停/撤权回归；不启动微信、不访问真实密钥或网络。
