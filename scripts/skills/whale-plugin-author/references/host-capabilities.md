# 当前宿主能力与作者边界

以随包 protocol.json 的 registry 为准；source.json 固定来源提交、宿主版本和复制日期。快照来自宿主 main 开发契约，不证明旧正式客户端已经具备这些能力。不得因本地校验通过而降低 minAppVersion 或声称已上架。

## 查真实字段，不猜名称

在 skill 目录中查询某项能力及其输入/输出 schema：

```bash
node -e "const r=require('./protocol.json').registry,n='message.sendImage@1',s=r.calls[n]||r.providers[n]; console.log(JSON.stringify({spec:s,input:r.schemas[s.inputSchema],output:r.schemas[s.outputSchema]},null,2))"
```

清单白名单用 registry.manifest.allowed；provider 的 mode/scope/priority 与 calls 的 enabled/sideEffect/requiresConsent 分别核对。levels[4].calls 是可声明列表，不把宿主内部能力当 SDK，也不固定能力数量。登记 enabled:false 的 message.submit@1 不可执行。

## 多插件生成与搜索

- chat.generate@1：replace 或 route；chat.search@1：replace、enhance 或 route。
- priority 只允许 route，整数 -1000 到 1000；默认 0，高者先执行，相同则按插件 ID。一个 route 命中返回合法结果后停止继续路由。
- 未命中只返回 `{ "action": "pass" }`，不能夹带 text/state 等字段。所有 route 都 pass 才交给唯一 replace 或内置实现；replace 本身在该能力允许时也可严格 pass 回内置。
- 空文本、异常、超时和非法输出不是 pass，不要自动重试掩盖费用和副作用；若某 schema 允许空文本，它仍是已处理结果，不触发后续路由。多个 replace 仍冲突；用户可以在插件设置撤销不需要的 provider，只保留工具等其他能力，不必修改别人的插件。

## 图片、语音与发送回执

- message.send@1 提交文本或文本合成语音；message.sendCover@1 使用宿主信任根下的不透明 coverId，不接受任意本机音频路径。
- message.sendImage@1 可用 `{chatId, file, name?}` 发送已存在的本机图片，或 `{chatId, url, name?}` 使用宿主允许的受控远端图片 URL。二者应选一个；不要因 schema 仅 required chatId 就传空图片请求。远端通道不是任意 URL 下载器。本机文件走宿主扩展名、大小与摘要缓存检查，不把聊天文件或宿主私有数据当素材。
- 上述能力独立声明、逐项授权。queued / submitted / confirmed:false 是排队或提交，不等于微信送达。需要查询时再声明 message.status@1；区分 done、failed、canceled、unconfirmed、unknown，不盲目重发。
- 3 级可在 chat.before_send@1 的合法输出的 voice 对象中选择本轮 delivery:text/voice（例如 `{text:"你好",voice:{delivery:"voice"}}`）；不能读取全局语音 Key 或上传自己的录音。4 级读取可公开语音设置用 voice.settings@1。
- chat.dispatched@1 的 sent 仅表示宿主提交结果，不是微信已读或送达回执。

## 数据和写入

- 4 级可按授权使用 memory.recent@1 / memory.recall@1 / memory.write@1，以及 persona.read@1 / persona.write@1、settings.read@1 / settings.write@1。具体可写范围、输入和结果按 schema 与宿主校验；不是任意配置文件读写接口。
- dataAccess 的 chat.history / model.prompt 是聊天 provider 输入投影授权，与 host.call 的逐项 call 授权不同；不能用其中一种替代另一种。
- 4 级 agent.tool@1 可组合其他 provider 并声明 calls；dataAccess 仍需配套合法聊天 provider。Agent 调用本身不注入聊天、历史和提示词。2 级 Agent 仍不能声明 calls/dataAccess。
- care.context@1 提供已开放的主动搭话上下文；contacts、moments、reminders 等按实际 schema 与账号闸调用，不直接读宿主数据库。设置变更不轮换 epoch 或扩大批准列表，但 grant 字节摘要变化会拒收旧运行快照结果。

## 受管进程与转发

process.start@1 / process.status@1 / process.cancel@1 管理宿主登记的任务；relay.start@1 / relay.status@1 / relay.stop@1 管理受控转发服务。声明并获得逐项授权，处理幂等键、超时、取消与撤权；不要借 Node 的文件/网络/进程权限绕过宿主私有接口或直接绑定宿主端口。

外部 CLI/服务需说明依赖和失败处理。受管接口不是“任意命令或任意上游都会被接受”的承诺；执行条件、路径、目标和结果范围以实际客户端校验为准。未知任务/不确认结果不自动重试。

## 设置控件

只用 registry.settingsSchema：基础 object/string/integer/number/boolean 及 array，最大深度 8，不支持 default。

- 字符串 format：text、multiline、secret、color、file、directory、time、ranges、notice；format 不能套在数字、布尔或数组上。
- 数字 minimum/maximum 可显示滑块；step 是正数刻度提示，不要求值是它的整数倍。
- array 必须声明 items，可用 minItems/maxItems；items 只允许标量或一层标量字段的 object 表格，不支持嵌套容器及单元格 format。
- 安装初始设置是空对象；代码提供安全缺省值，README 给可复制的设置示例，测试保存不同值确实改变行为。不要用 required 卡住初始空设置。
- 控件、权限、预览、手动运行和结果都留在「插件市场 → 已安装 → 设置」，不自行加启动器入口。secret 只是遮挡显示，不表示加密存储；日志不输出 Key、聊天或记忆正文。
