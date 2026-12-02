# 语音语气（voice-tone）2.1.1

- 等级：**4 级 · Node.js（node-full）**
- 扩展点：`chat.prompt@1`（enhance / all）、`chat.before_send@1`（enhance / all）
- 宿主能力：`voice.settings@1`（只读投影本轮可用声音配置和预设）
- 数据访问：`model.prompt`
- 最低客户端：4.3.0

## 恢复的行为

- `chat.prompt@1` 追加旧版语音标签规则，已有标记时不重复追加。
- `chat.before_send@1` 恢复旧版五套预设、自定义 `presetsJson`、旧 `voice-presets.json` 的 `active`、规则顺序和每套预设 `voiceChance`。
- 用户明确要语音、零概率、关闭语音、群聊/私聊开关、文字回复要求和概率覆盖都按旧版语义处理。
- 每轮回复通过 `chat.before_send@1` 返回 `voice:{delivery,instructions}`；宿主只把本轮选择交给语音发送器，不再改写全局 `voice-send.json`，并发会话不会互相污染。

## 设置

```json
{
  "enabled": true,
  "preset": "",
  "voiceChanceOverride": -1,
  "presetsJson": "",
  "injectTagRules": true
}
```

- `enabled`：默认 `true`，关闭后不改提示词、不改草稿、不干预本轮通道。
- `preset`：留空使用预设文件 `active`；未知值不猜测。
- `voiceChanceOverride`：`-1` 表示使用预设概率，`0..100` 表示覆盖。
- `presetsJson`：可粘贴旧版自定义预设；无效 JSON 时本轮不改写。
- `injectTagRules`：默认 `true`，关闭后不追加标签规范。

## 已知差异

- 旧版为了实现当前回复语音化，会临时写全局 `voice-send.json` 的 `Instructions`/`Probability`，发送后恢复；新版改为每轮独立决策，实际朗读效果一致，但不再持久修改语音设置文件。
- 标签只在插件判断本轮会发语音时加入。真实语音是否成功仍受宿主 TTS、微信前台、目标会话和发送策略影响。
- 自定义预设如果超过宿主 32 KiB 上限，宿主的语音预设投影会不可用；插件会退回内置预设。

## 验证

```bash
node plugins/voice-tone/test/legacy-parity.test.js
```

覆盖：自定义规则、旧文件 `active`、概率覆盖、关闭/私聊群聊/文字要求、引号中的台词、并发会话隔离。
