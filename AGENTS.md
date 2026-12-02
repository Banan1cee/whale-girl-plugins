# 鲸鲸插件投稿规范

本文件面向投稿作者和编码代理。协议以宿主仓库的 [插件协议](https://github.com/Banan1cee/whale_girl/blob/main/docs/插件协议.md) 为准，市场只负责目录、安装包、校验与检测。

## 1. 当前协议：whale-plugin/1

- 五个等级：0 级纯数据主题（`theme.json` / `theme-data`）、1–3 级受限 Wasm（`plugin.wasm` / `wasm-restricted`）、4 级 Node（`plugin.js` / `node-full`）。
- 安装包 ZIP 根目录只有 `plugin.json` 和该等级入口；`README.md`、`market.json`、源码、图片留在 `plugins/<id>/`，不打进 ZIP。
- 清单必须写 `format: "whale-plugin/1"`、`level`、`id`、`entry`、`runtime`、`provides`；`id` 小写字母开头，只含小写字母、数字和短横线。
- `provides` 的键必须是 `protocol.json` 里该等级允许的扩展点，`mode`/`scope` 必须合法；`task.tick@1` 还要写 `intervalSeconds`。
- `calls` 是宿主能力白名单：4 级只能声明 `protocol.json` 中 4 级 `calls` 列出的能力；1–3 级 `calls` 必须为空。
- 3 级可在清单写 `dataAccess`（`chat.history` / `model.prompt`），且必须声明实际使用的 `chat.*` 提供者；1–2 级不得声明。
- 0 级必须 `provides: {}`、`calls: []`，不得声明 `settingsSchema` / `dataAccess`，`minAppVersion` 不低于 4.3.0。
- 2 级受限 Wasm 与 4 级 Node 可声明 Agent 查询工具：`provides` 加 `agent.tool@1`（`mode: "tool"`、`scope: "agent"`），清单再写 `agentTools`（1–4 个工具，每个含 `description` 与 `parameters`）。2 级 `calls` 必须为空且不得声明 `dataAccess`；4 级可按插件授权声明 `calls` / `dataAccess`，但不得声明 `compat`，并须在 `settingsSchema` 提供布尔 `allowAgentQueries`，默认关闭。规则见 `docs/authoring.md`。
- `protocol.json` 是宿主 `pluginProtocolRegistry.json` 的副本，`_source` 记录来源仓库、提交与 sha256；等级、能力、schema 与大小限制都以它为准，升级协议时重新复制并更新 `_source`。

大小限制：清单 ≤32 KiB；1–3 级 Wasm ≤512 KiB；4 级 `plugin.js` ≤8 MiB；0 级 `theme.json` ≤64 KiB；安装包 ≤16 MiB。

## 2. 目录与生成规则

| 文件 | 内容 | 由谁生成 |
| --- | --- | --- |
| `index-personas.json` | 人设包 | `scripts/build-index.js` |
| `index-v5.json` | whale-plugin/1 插件与 0 级主题 | `scripts/build-index.js` |

`index-v5.json` 的条目形状是 `{ manifest, manifestSha256, package: { path, download, sha256, bytes }, display }`，下载地址固定在 `main/packages/<id>-<version>.zip`。

旧可执行目录与包冻结保留，不再生成或校验；新投稿仅接受 `whale-plugin/1`。独立纯数据人设包仍按人设格式校验。`DiscussionIssue` 是目录根部的可选评论编号，不属于包内清单。

当前源码放在 `plugins/<id>/`，归档实现不作为创作模板。兼容记录仅见根 README；不要改动已发布包和追溯文件。

**不要手改任何 `index*.json`。** 合并后由 `.github/workflows/index.yml` 在可信 base 上运行 `scripts/build-index.js` 生成目录；`validate-market` 用 `validate.py` 校验目录与包；`market-security` 按 `security/` 的规则检测。

## 3. 投稿流程

1. 源码放 `plugins/<id>/`：`plugin.json` + 该等级入口；可加 `README.md`（≤64 KiB）、`GUIDE.md`、`market.json`、PNG/JPG/GIF 图片（≤8 张，单张 ≤2 MiB）。
2. 自检：

   ```bash
   node scripts/submit.js plugins/<id>        # 打包 + 生成目录副本 + 跑 validate.py
   python validate.py                       # 校验工作区已有目录；新包以 submit 临时副本校验为准
   ```

submit 已包含打包，不要先执行 package 再重复生成同版本包；缺 Python 而跳过校验时不能声称自检通过。

3. PR 只提交 `plugins/<id>/` 与 `packages/<id>-<version>.zip`，目标固定 `Banan1cee/whale-girl-plugins:main`；目录条目、下载地址和 SHA-256 由 CI 生成。
4. 同一 ID 更新提高 `version`、作者不变；已发布的同版本 ZIP 不可覆盖，撤回只移除目录条目。
5. 没有可用客户端做安装自测时，在 PR 里写清自测范围（例如只跑了 `package.js`、`validate.py`），不要写成已验证客户端行为。

当前插件投稿不新增 provenance 或作者签名文件；可信门禁报告绑定源码提交与包 SHA-256，签署只覆盖实际通过检查的包。

## 4. 人设包

人设包的独立格式和分享流程只在 [根 README](README.md#人设包) 说明，不属于本页的等级插件创作流程。不要把它套用为工具或消息插件模板。

## 5. 设置、文档与展示

- 用户可调的开关、阈值、触发条件放在插件卡片「设置」，用 `settingsSchema` 描述类型与范围；插件代码要消费保存值，并为缺项、旧配置和无效值提供安全默认值或明确错误。控件形态用 `format`（多行 / 密钥 / 颜色 / 文件 / 目录 / 时间 / 时段 / 只读提示），数字用 `minimum` / `maximum` / `step` 出滑块，多值用 `array`（标量 `items` 是列表，一层对象 `items` 是表格）。
- `plugins/<id>/README.md` 写清每个字段的用途、默认值、类型与范围，以及可直接复制的设置 JSON；`GUIDE.md` 可作为独立教程。
- `plugins/<id>/market.json` 只接受 `readme`、`images`、`donation`：`readme` 默认 `README.md`；`images` 最多 8 张；`donation` 只接受爱发电个人主页链接。更新时间由生成器从 Git 提交时间推导，作者不能手写。
- 插件不得在主工作台、状态栏、系统设置或托盘自行加入口；配置、权限确认、预览、运行和结果统一在「插件市场 → 已安装 → 设置」。

## 6. 检测、不可变性与发布证据

- `security.yml` 使用 `pull_request_target`，只 checkout 可信 base 的检查器；候选分支只作为数据读取，候选源码、构建脚本和自带测试都不执行。
- 静态检查覆盖清单、实际包内容、ZIP 白名单、大小、符号链接、重复 JSON 键与 SHA-256；声明与包内容不符即失败。
- 1–4 级在固定镜像、固定宿主版本、无网络、无凭据、只读挂载和资源限制下检测；4 级启用时仍需确认完整系统权限。检测通过不代表代码无害。
- `security-selftest.yml` 验证检测流程本身；正式门禁与 attestation 以 `security.yml` 在默认分支的运行结果为准。
- 已发布的包不可变：不覆盖、不删除、不改目录里已绑定的哈希；需要修复时发新版本，撤回只移除目录条目。
- 检测器与工作流变更须维护者审核；不得在可信流程里执行候选源码或构建脚本。

## 7. 创作与适配文档

- [创作指南](docs/authoring.md)：等级、清单、处理器、设置和测试。
- [4 级 Node](docs/node-plugins.md)：宿主调用、完整系统权限与打包。
- [适配检查](docs/adaptation.md)：行为差异、授权和验收。
- [投稿指南](docs/submission.md)：单次自检、PR 范围和 CI。

## 8. 给 DSH 和其他编码代理

1. 收到「制作插件」「把功能做成插件」或「上架插件」时，先确认作者要支持的鲸鲸版本与 `protocol.json` 里已发布的扩展点；可以只读查看宿主源码核对接口。
2. 所有实现放在 `plugins/<id>/`；上架 PR 只发 `Banan1cee/whale-girl-plugins:main`，提交前核对 base repository 与 base branch。不得改宿主程序、给宿主仓库开 PR 或推送宿主分支。
3. 目标版本缺少所需扩展点时，暂停上架，保留可独立交付的源码与草稿，列出缺少的扩展点、输入输出需求和受影响版本；只有用户明确要求时才另开宿主任务。
4. 没有可用于投稿的 GitHub 登录时，交付 `plugins/<id>/` 与 `packages/<id>-<version>.zip` 供代交；目录条目、下载地址与 SHA-256 由 CI 生成，不需要附目录补丁。
5. 用户只要求制作插件时，交付源码与安装包并说明验证范围即可，不必强行投稿。

## 9. 可以直接复制给 DSH

> 按鲸鲸插件市场的 AGENTS.md 制作并上架这个功能。把实现放在独立插件里，清单用 `whale-plugin/1`，所有配置和操作放在插件卡片的「设置」。交付 README 中可复制的设置 JSON，验证保存另一个值确实改变行为。先核对 `protocol.json` 支持的扩展点，再交付源码、可独立安装的 ZIP 和测试结果（目录与 SHA-256 由市场 CI 生成，不手改 `index*.json`）。上架 PR 只发到 Banan1cee/whale-girl-plugins 的 main。缺宿主接口就停在插件草稿并列出缺口；未经我另行明确授权，不改鲸鲸主程序，也不给主仓库发 PR。
