# 对话归属识别（addressing-guard）2.0.0

- 等级：**4 级 · Node.js（node-full）**
- 扩展点：`chat.pre_reply@1`（gate / all）
- 宿主能力：`memory.recent@1`（显式请求发送者身份）、`model.complete@1`
- 数据访问：`chat.history`
- 最低客户端：4.3.0

## 行为

群聊接话窗口内，插件只对短句、疑问句或含「你 / 咱」的消息做归属判断：
明确 `@`、引用机器人、正文点名都直接放行；模型判定 `OTHER` 时跳过，
`BOT`、`UNSURE`、读不到身份历史、超时或连续失败都放行，宁可不拦也不误拦。

## 设置

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关 |
| `botNames` | `鲸鲸,小鲸,大肥鱼,鲸鱼娘` | 逗号分隔的机器人名字 |
| `windowMs` | `360000` | 接话窗口 |
| `modelTimeoutMs` | `12000` | 单次模型判定超时 |
| `useModel` | `true` | 关闭后只做快筛，不调模型 |
| `cacheTtlMs` | `600000` | 同一消息判定缓存 |

可直接复制的设置：

```json
{
  "enabled": true,
  "botNames": "鲸鲸,小鲸,大肥鱼,鲸鱼娘",
  "windowMs": 360000,
  "modelTimeoutMs": 12000,
  "useModel": true,
  "cacheTtlMs": 600000
}
```

## 验证

`node plugins/addressing-guard/tests/worker.test.js` 覆盖 OTHER 拦截、BOT/UNSURE 放行、
BOT/OTHER/UNSURE 缓存、连续失败熔断、明确点名放行与身份历史不可用放行。

## 已知限制

模型失败只保证本轮放行；缓存与熔断依赖宿主跨调用保存的 `state`。
真实模型的服务商、延迟和误判率仍需在用户自己的群聊样本上验收。
