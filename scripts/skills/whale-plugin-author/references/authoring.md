# 插件创作指南（whale-plugin/1）

本文面向鲸鲸 4.3 插件市场。先确定用户要完成的行为，再选择等级、扩展点和授权。当前协议的事实源是市场根目录的 `protocol.json`：使用 `registry.levels`、`registry.providers`、`registry.calls` 和 `registry.schemas`，不要凭相近名称猜接口。

## 选择入口与等级

| 需求 | 等级 | 入口与运行时 | 授权边界 |
| --- | --- | --- | --- |
| 颜色、字体、间距与圆角 | 0 | `theme.json` / `theme-data` | 纯数据，没有执行体 |
| 手动整数工具 | 1 | `plugin.wasm` / `wasm-restricted` | 无网络、文件、进程及宿主能力调用 |
| 手动文本工具 | 2 | `plugin.wasm` / `wasm-restricted` | 同上 |
| 观察当前消息、拦截回复、增强提示词或草稿 | 3 | `plugin.wasm` / `wasm-restricted` | 按声明授权聊天历史和提示词；`calls` 必须为空 |
| 模型、搜索、定时、发送、文件、进程或外部服务 | 4 | `plugin.js` / `node-full` | 启用时确认完整系统权限；Node 本身不是沙箱 |

等级由实际入口及能力决定。不能把需要 Node 的实现改成低等级标签。3 级支持的聊天扩展点以 `registry.levels["3"].providers` 为准；4 级也只能调用自己声明且宿主启用的能力。

## 从可安装示例开始

在市场仓库根目录执行以下命令，先复制一份，再改自己的 ID、名称和作者。示例目录不是已上架插件。

```powershell
Copy-Item scripts/skills/whale-plugin-author/assets/templates/4 plugins/my-tool -Recurse
```

制作主题时复制 `scripts/skills/whale-plugin-author/assets/templates/0`。制作 Wasm 时需要自己的源码、构建步骤和真实 `plugin.wasm`；已有 `plugins/group-invite-reply/` 的构建与测试可供理解 gate 行为，但它是已发布插件，不要覆盖其源码或安装包。

4 级最小清单：

```json
{
  "format": "whale-plugin/1",
  "level": 4,
  "id": "my-tool",
  "name": "我的工具",
  "author": "你的署名",
  "version": "1.0.0",
  "minAppVersion": "4.3.0",
  "description": "手动统计输入字符数",
  "entry": "plugin.js",
  "runtime": "node-full",
  "provides": {
    "tool.run@1": { "mode": "tool", "scope": "manual" }
  },
  "calls": []
}
```

对应的 `plugin.js`：

```js
'use strict';
exports.providers = {
  'tool.run@1': async input => ({ chars: [...String(input.text || '')].length }),
};
```

`exports.providers` 的键要与清单逐字匹配。需要宿主能力时，把实际使用的名称加入 `calls`，再使用 `host.call(名称, 输入对象)`；参数和返回值按注册表 schema 校验，见 [4 级 Node 创作](node-plugins.md)。

## 扩展点怎么选

| 用户行为 | provides | mode / scope | 等级 |
| --- | --- | --- | --- |
| 卡片手动运行 | `tool.run@1` | `tool` / `manual` | 1–4 |
| 消息观察 | `chat.received@1` | `observe` / `all` | 3–4 |
| 回复前判断 | `chat.pre_reply@1` | `gate` / `all` | 3–4 |
| 增强系统提示词 | `chat.prompt@1` | `enhance` / `all` | 3–4 |
| 草稿处理 | `chat.reply@1` | `observe`、`enhance` 或 `replace` / `all` | 3–4 |
| 发送前处理文本 | `chat.before_send@1` | `enhance` / `all` | 3–4 |
| 替换生成或接管回复 | `chat.generate@1`、`chat.handle@1` | `replace` / `all` | 4 |
| 替换或增强检索 | `chat.search@1` | `replace` 或 `enhance` / `all` | 4 |
| 定时运行 | `task.tick@1` | `schedule` / `all`，另填 `intervalSeconds` | 4 |
| 启停与提交结果观察 | `app.start@1`、`app.stop@1`、`chat.dispatched@1` | `observe` / `all` | 4 |
| Agent 查询工具 | `agent.tool@1` | `tool` / `agent` | 2、4 |

生成支持 `replace` / `route`，检索支持 `replace` / `enhance` / `route`；需要多个插件按条件接力时使用 route 和严格 `{ "action": "pass" }`，优先级规则见 [当前能力](host-capabilities.md)。

完整输入输出见 `registry.schemas`，表格只用于选型。声明一个扩展点不会自动补出其实现或额外权限。`observe` 的返回值不能用来修改宿主；`chat.dispatched@1` 也不是微信送达证明。

### 2 级只读与 4 级联网 Agent 工具

2 级受限 Wasm 与 4 级 Node 插件可以让聊天模型调用查询工具：`provides` 声明 `agent.tool@1`（`mode: "tool"`、`scope: "agent"`），清单再写 `agentTools`：

```json
"agentTools": {
  "word": {
    "description": "查询词条",
    "parameters": {
      "type": "object",
      "additionalProperties": false,
      "properties": {"term": {"type": "string", "maxLength": 64}},
      "required": ["term"]
    }
  }
}
```

- 每个插件最多 4 个工具，键名须匹配 `^[a-z][a-z0-9_]{0,23}$`（完整 `plugin_<id>_<key>` 最长 64 字符）；`description` 非空、最多 480 字节。
- `parameters` 是宿主校验的参数 schema：最多 8 个参数，参数名 `^[a-zA-Z][a-zA-Z0-9_]{0,31}$`，类型只用 `string` / `integer` / `number` / `boolean`，不能嵌套对象或数组；字符串参数必须写 `maxLength`（≤512），`enum` 最多 8 项。
- 声明 `agentTools` 时等级必须是 2 或 4，不能声明 `compat`。2 级的 `calls` 必须为空，不得声明 `dataAccess`；4 级可按授权声明 `calls`，也可组合合法聊天 provider 并申请 `dataAccess`，但不向 Agent 调用注入聊天上下文。2 级保持按插件 ID 单独同意；4 级须在 settingsSchema 提供布尔字段 `allowAgentQueries`（缺省关闭），保存为 true 且宿主联网、聊天工具均开启才公布工具。4 级仍需完整权限确认，并非只读沙箱。工具只接收校验后的参数；Node 上下文另提供自己的 settings（可含 Key），不得回显给模型。2 级超时 3 秒，4 级 10 秒，输出统一最多 4096 字节。

## 设置与用户说明

所有配置、预览、运行和结果统一放在「插件市场 → 已安装 → 插件卡片 → 设置」。用 `settingsSchema` 描述表单：根必须为 object，支持的关键字见 `registry.settingsSchema.supportedKeywords`。不要加入该白名单没有的 `default` 等关键字；默认值由实现处理并写进 README。

- 控件形态：`string` 可用 `format` 选 `text`（默认）、`multiline`（多行）、`secret`（密码框 + 显示切换）、`color`（色块 + 调色窗）、`file` / `directory`（本机选择）、`time` / `ranges`（24 小时制时间 / 时段）、`notice`（宿主渲染的只读提示条，不是输入项）。
- 数字：`minimum` + `maximum` 会渲染成滑块加输入框；`step` 指定滑块刻度，没写时按范围自动取。
- 枚举：`enum` 不超过 4 项时用单选按钮，多了是下拉。
- 列表：`type: "array"` + 标量 `items`，支持 `minItems` / `maxItems`；列表项不接受 `format`。
- 表格：`items` 写成一层对象（`properties` + `required` + `additionalProperties: false`）时渲染成表格，单元格只收标量且不带 `format`；不支持嵌套表格。
- 保存时宿主会归一化取值（`9:00` → `09:00`、`#a1b2c3` → `#A1B2C3`），插件按归一化后的写法读取。

代码必须消费用户保存的设置，并测试缺项、非法值和改变设置后的行为。需要系统提示词或历史时显式申请 `dataAccess` 中的 `model.prompt` / `chat.history`；不要用文件访问绕过宿主数据授权。插件 README 应包含用途、最低版本、等级、provides/calls、设置表、可复制 JSON、故障处理及未实现能力。

## 自测与交付

1. 为实际行为写测试：正常输入、空输入、范围边界、禁用和依赖不可用；修改设置后结果应符合预期。
2. 市场静态自检使用 `node scripts/submit.js plugins/my-tool`。它生成新版本包、在临时副本生成目录并调用 Python 校验；若提示缺少 Python，应安装后重新验证，不能声称检查已通过。
3. 使用随 skill 的 `node <skill>/scripts/author.js validate <绝对目录>`、`test <绝对目录>`、`market-check <绝对目录>` 和 `trial <绝对目录>`；这些都是静态检查，trial 不会试运行。另跑作者行为测试，不能把静态通过当作行为通过。
4. 在目标客户端验证安装、授权拒绝与允许、设置、运行、停用、更新和卸载。没有客户端时，如实写「未完成客户端试装」。
5. 按 [投稿指南](submission.md) 提交源码和固定版本 ZIP。宿主接口有缺口时交付草稿和缺口说明，不能伪造等价实现。

复制主题示例并修改插件 ID 时，`theme.json` 的 `id` 也必须与 `plugin.json` 同步，否则包校验会拒绝。
