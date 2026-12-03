---
name: whale-plugin-author
description: 制作、测试、打包鲸鲸 whale-plugin/1 的 0–4 级插件与主题，低等级优先；提供独立作者工具、市场投稿流程及公开能力不足时的定向源码调查。用于插件创作，不用于未经授权修改宿主。
metadata:
  version: 1.1.1
---

# 鲸鲸插件作者

默认只用本 skill，不下载宿主源码。先分析必要/可选功能、触发、输入输出、数据、外部服务和设置，不先选语言。

## 先定范围和等级

检查 **0–3 → 4 → 源码调查**。选最低充分等级，不牺牲必要功能；Node 好写、缺编译器、模板方便或未来可能联网都不是升级理由。可选功能单独导致升级时说明取舍。

制作前输出简短约定：目标；建议等级及理由；必要能力；为什么更低等级不够；完整系统权限/源码调查是否需要；触发与输入输出；设置；宿主调用与数据申请；依赖；交付内容；不包含；验证方式。

- 0：纯主题；1：手动整数工具；2：手动 UTF-8 文本工具或只读 Agent 工具。
- 3：协议允许的聊天观察、gate、提示词/草稿/发送前增强，或文本工具。无网络、文件、进程或 host.call。
- 4：确需公开的 Node 专属扩展点、宿主调用、网络/文件/进程，或需要联网的 Agent 查询工具。必须指出低等级的具体能力缺口；Node 不是沙箱。

## 按需读取

- [协议参考](references/protocol.md)：ABI、清单、授权、生命周期；机器契约见 `protocol.json` 的 registry。文档随市场维护，机器契约和纯校验模块来自 source.json 标记的同一宿主提交。
- [Agent 查询工具](references/agent-tools.md)：2 级受限 Wasm 与 4 级 Node 的 `agent.tool@1` 清单、授权边界和模板。
- [当前宿主能力与边界](references/host-capabilities.md)：route/pass、图片、记忆、人设、进程、转发及设置控件。
- [制作与测试](references/workflow.md)：独立命令、源码构建、字段查询、排错和交付。
- [市场与安装](references/market.md)：skill 安装、投稿、CI、审核、上架与更新。

先区分宿主 main 开发契约与正式客户端版本；快照里有能力不代表已发布的旧客户端可用，不降低 minAppVersion 来绕过。不要凭记忆写字段或固定能力数量。通过 `protocol.json` 查询 provider/call 对应的 schema；未登记就不支持。

## 执行

1. 定范围和等级，选择 `assets/templates/0` 至 `4`。2 级只读 Agent 工具用 `agent-tool`；需要联网的 4 级 Agent 工具用 `agent-tool-node`；额外 Node 示例为 host-tool、scheduled-task，不能作为低等级需求的默认模板。
2. 用 `scripts/author.js init <新目录> <等级|agent-tool|agent-tool-node>` 初始化独立作者目录，修改清单、入口、源码、设置、README 与 `market.json`。
3. 用项目 build/test 验证真实行为，另跑 author 的 test、market-check、pack、trial。后四者均为静态，不安装、不授权、不执行插件；Wasm 编译检查不实例化。
4. 插件安装 ZIP 只有清单和等级入口；源码、测试、README、`market.json` 与展示图片留在作者项目。需要展示图片时把文件放进插件目录并列入 `market.json.images`，README 引用本地图片时也必须先列入；作者提供合法爱发电主页时才写 `donation.afdian`，只接受 `https://afdian.com/a/<名称>`，不要填占位链接。`plugin.json.description` 的市场卡片只展示前 30 个 Unicode 文本元素，超过时显示前 29 字加省略号，核心用途必须放在前 30 字。
5. 需要聊天模型按需查插件自带数据时用 `agent-tool` / 2 级 `agent.tool@1`；需要联网查询时用 `agent-tool-node` / 4 级 `agent.tool@1`。不要把手动 `tool.run@1` 误当成 Agent 接口。
6. 交付等级、声明用途、数据/系统权限、构建命令、ZIP SHA-256、测试证据和未验证项。queued/submitted/confirmed:false 不是微信送达。需要路由组合时优先核对 route/pass，不把多个 replace 当成可串联。

默认不安装启用插件、不真实发送、不投稿、不推送、不修改宿主。要求制作不等于授权这些行为。行为测试只运行已检查的本地作者代码，用合成数据和假 host.call；第三方插件测试先确认风险，不能把 Node vm 当沙箱。

## 4 级仍不足时

先列公开契约缺口与调查问题；只读查看官方 `Banan1cee/whale_girl`，固定提交，按注册表→协议/相关测试→最小实现片段调查。使用远程查看或独立缓存，不将源码放入插件包。报告纯插件能做/不能做、所需最小宿主接口、安全兼容影响、替代方案与先后关系。

调查不授权修改。需要宿主/启动器扩展时先确认范围，未经明确授权停在草稿与缺口报告。不得用 Node 权限读取宿主私有数据、改配置/安装文件或绕过 host.call。公开契约足够时不读宿主实现。
