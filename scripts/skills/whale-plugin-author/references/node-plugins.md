# 4 级 Node 插件创作与适配

面向鲸鲸 4.3 的 `whale-plugin/1`：清单使用 `level: 4`、`runtime: "node-full"`、`entry: "plugin.js"`、`minAppVersion: "4.3.0"`。用户启用前确认完整系统权限。`calls` 限制宿主 SDK 能力，不限制 Node 自身的系统访问；不要把它称为沙箱。

## 调用契约

插件用 UTF-8 CommonJS，按清单的 provides 导出处理器：

```js
'use strict';
exports.providers = {
  'tool.run@1': async (input, { host }) => {
    const status = await host.call('status.read@1', {});
    return { chars: [...String(input.text || '')].length, appVersion: status.version };
  },
};
```

对应清单需要声明 `tool.run@1: { "mode": "tool", "scope": "manual" }` 和 `calls: ["status.read@1"]`。完整示例见 [host-tool](../assets/templates/host-tool/)。每个 handler 的输入、输出和上下文以注册表及固定运行时为准，不能沿用其他协议的字段。

在 `protocol.json` 中先看 `registry.calls[能力]` 的 `inputSchema` / `outputSchema`，再查 `registry.schemas` 对应定义。`host.call` 的第二参数是该 schema 要求的对象。多字段、缺字段、未声明调用、被禁用能力或超时都可能失败，代码应处理错误并返回合法输出。

## Agent 查询工具

需要让聊天模型按需调用联网查询时，使用 4 级 `agent.tool@1`，不要把 `tool.run@1` 当成 Agent 接口。4 级 Node 可以按需声明 `calls` 和 `dataAccess`，但必须提供布尔字段 `allowAgentQueries`，不得声明 `compat`；每次宿主调用仍须逐项授权并在调用时复核。Agent provider 本身只收到模型填写并校验后的参数和自己的设置，`dataAccess` 只影响同一插件的聊天 provider。2 级 Wasm Agent 工具仍必须 `calls: []` 且不得声明 `dataAccess`。

- 模型：`model.complete@1`；提示词与聊天历史仍需各自的数据授权。
- 搜索：`search.query@1`；结果展示按当前 schema，不承诺额外渠道元数据。
- 发送：`message.send@1`；`queued` / `confirmed: false` 表示进入队列，不能写成已送达。
- 翻唱原音频：`message.sendCover@1` 传不透明 `coverId`，信任根由宿主显式配置；不能传任意本机路径替代。
- `message.submit@1` 虽在注册表中列出，但不可作为可用发送通道。
- 定时：声明 `task.tick@1`、`mode: "schedule"`、`scope: "all"` 和 1–86400 的 `intervalSeconds`；处理器应消费注册表规定的输入。

## 系统访问和授权

外部 CLI、文件和网络依赖要写清用途、安装方式及失败处理；不要自行监听端口、调用宿主 `/api/*` 或直接读取宿主配置来代替声明能力；需要转发服务时使用已声明的 relay.* 受管能力，边界见 [当前宿主能力](host-capabilities.md)。不要在包中放 API Key、聊天记录、Cookie 或用户目录。需要第三方代码时构建成单个入口；宿主不会替插件执行 npm 安装脚本。

设置、提示词、历史与写入能力分别声明并测试。不要在停用、撤权或取消后继续发送、重试或重放请求。启停回调不能代替故障恢复设计，进程异常退出时不保证收到正常 stop。

## 打包与验收

ZIP 根目录只有 `plugin.json` 与 `plugin.js`。清单最多 32768 字节、入口最多 8 MiB、包最多 16 MiB；以当前 `protocol.json` 限额为准。README、图片、测试和源代码目录不进包。

使用 [投稿指南](submission.md) 的单次打包自检，不覆盖同版本包。先跑自己的行为测试，再运行宿主工具和客户端试装。市场 CI 只用合成输入和模拟能力检查兼容性，不会验证真实模型、外部 CLI 或微信送达。
