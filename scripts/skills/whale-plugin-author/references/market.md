# 安装 skill 与市场投稿

## 从官方市场安装 skill

维护位置放在已允许的 scripts/ 维护命名空间：现有可信门禁不允许新的顶层 skills/ 路径。这样不修改安全检查器，也不把 skill 混入 plugins/ 安装包投稿。

### GitHub 链接与 npx 安装

分享 [官方 GitHub skill 目录](https://github.com/Banan1cee/whale-girl-plugins/tree/main/scripts/skills/whale-plugin-author) 即可；目录包含 SKILL.md、模板、参考和工具，不能只下载单个 SKILL.md。

已有 Node.js 22.20.0+ 和 Git 时，用通用 [skills 安装器](https://github.com/vercel-labs/skills) 安装到 Codex：

```bash
npx skills add Banan1cee/whale-girl-plugins --skill whale-plugin-author --agent codex --global
```

- `--agent codex` 只选 Codex，`--global` 跨项目可用；去掉后安装到当前项目。CLI 提供复制/链接选择，在 Windows 不便建链接时选 copy，或加 `--copy`。
- 安装器截至 2026-12-03 的已核实版本为 skills 1.10.0，要求 Node.js 22.20.0+；如需固定安装器，使用 `npx skills@1.10.0 add ...`。这不是鲸鲸运行时要求，skill 自带作者工具仍只需 Node.js 18+。
- npm 提供的是通用安装器，skill 从 GitHub 下载；没有单独发布名为 whale-plugin-author 的 npm 包，也不会安装或启用鲸鲸插件。
- 首次安装先查看来源与文件。已有同名 skill 时先备份，通用安装器可能覆盖它；不要对未知来源加 `--yes`。需要“不覆盖已有目录”保证时改用下面的 Codex/Python 安装器。
- `main` 会变化；需要复现时把源换为 `https://github.com/Banan1cee/whale-girl-plugins/tree/<完整提交SHA>/scripts/skills/whale-plugin-author`，保留安装器锁文件并核对其中的来源/commit。只有已合并到 main 的修改才包含在默认安装里。

通用安装器用法与平台兼容性以 [官方 CLI 文档](https://github.com/vercel-labs/skills/blob/main/docs/commands.md) 为准。

### Codex 内置安装器（无需 npm）

正式来源：Banan1cee/whale-girl-plugins，目录 scripts/skills/whale-plugin-author。没有新版 Node.js，或由 AI 代为安全安装时，优先使用 Codex 内置 skill-installer，按其实际脚本位置运行：

```text
python <skill-installer>/scripts/install-skill-from-github.py --repo Banan1cee/whale-girl-plugins --path scripts/skills/whale-plugin-author --ref <完整提交SHA> --dest <skills目录>
```

默认 main 时先用 GitHub API/gh 解析 main 为完整 SHA，使用该 SHA 安装并记录；不要将 main 这个字符串当成可复现版本。现成安装器拒绝覆盖同名目录。若安装器未生成来源记录，安装 AI 应在目标 skill 写 installation.json，记录 repo、ref 和实际完整 commit；再运行 verify-sources.js，不执行插件。无需为已支持 GitHub 子目录安装的环境增加复杂安装器。

本 skill 另有 scripts/install.py，供无现成安装器或需要原子安装与来源记录时使用：`python install.py --dest <skills目录> [--ref main或完整SHA]`。只从官方市场下载，安装前固定 SHA，完整检查后才原子移入目标；不覆盖同名 skill，不执行下载内容，不安装插件。默认目录为 CODEX_HOME/skills 或 ~/.codex/skills；不自动后台更新。失败不产生最终同名目录，临时缓存可能保留，不做激进清理。

远程验证必须写清实际安装的完整提交和安装器版本；PR 分支的远程安装成功不等于 main 已更新。检查 verification.json，不把本地复制测试称为官方远程已成功。

用户提示词：
> 从 Banan1cee/whale-girl-plugins 的 scripts/skills/whale-plugin-author 安装鲸鲸插件作者 skill。先解析 main 的完整提交并记录，优先用内置 skill-installer；不覆盖已有版本，不安装或启用插件。安装后检查文件与引用，告诉我何时可调用。

使用提示词：
> 使用 $whale-plugin-author 为我制作【需求】。先拆分必要和可选功能，优先 0–3 级，只有必要能力缺口才用 4 级；4 级仍不足时先定向调查并报告，不改宿主。交付源码、构建、测试、ZIP、权限和未验证项，不安装、不真实发送、不投稿。

## 实际市场流程（固定来源见 source.json）

1. 独立完成插件与行为测试。准备 plugins/<id>/ 下清单、入口、源码、README、可选 market.json/图片。
2. 本地 skill market-check 只是预检。如需完整仓库投稿自检，可在**市场仓库**运行 `node scripts/submit.js plugins/<id>`；会打包、在临时副本生成目录并执行 Python 校验，不执行插件、不提交。不要先重复打同版本包。
3. 经用户授权后，PR 仅提交 plugins/<id>/ 与 packages/<id>-<version>.zip，目标 Banan1cee/whale-girl-plugins:main。不提交 index*.json、provenance 或作者签名；skill/工作流修改单独走维护 PR。
4. 可信 pull_request_target 使用 base 检查器，将候选源码、构建脚本与自带测试作为数据，不直接执行它们。静态检查包含清单、实际 ZIP、大小、哈希、源码一致性、版本与不可变性。
5. 1–4 级随后在固定镜像和固定宿主中执行候选**安装包入口**，合成输入、模拟宿主、无网络凭据、只读与资源限制；0 级不执行。不是“市场永不运行插件”，也不是“运行作者构建脚本”。
6. CI 绿仍须维护者审核合并；不虚构审核时限、必需审批人数或分支保护。具体规则以当前仓库设置为准。
7. main 合并后工作流生成索引/讨论入口、同步下载资产；正式 security 流程对实际通过检查且重验哈希的包产生 attestation。PR 不签正式包，selftest 不替代正式门禁。
8. 合并、索引生成成功、资源可用、客户端可见是不同状态。客户端从市场索引及其包/展示 URL 获取，缓存/刷新时机取决于客户端版本；不承诺即时上架或自动远程停用。

README ≤64 KiB；图片最多8张、每张≤2 MiB；market.json 只允许 readme/images/donation。精确格式由工具校验。默认 README.md；设置、预览、运行都在插件卡片设置，不新增启动器入口。

`plugin.json.description` 会进入市场卡片，只展示前 30 个 Unicode 文本元素；超过 30 字时显示前 29 字加省略号。核心用途写在前 30 字，完整说明放在 README。

`market.json` 初始化时只声明 README；需要图文预览或捐赠时再补：

```json
{
  "readme": "README.md",
  "images": ["preview.png"],
  "donation": { "afdian": "https://afdian.com/a/your-name" }
}
```

`donation` 可选，且只能由作者提供合法爱发电个人主页；用户没给链接就不要生成。README 引用的本地图片必须在 `images` 中声明；GIF 可直接作为展示图片。

“官方”身份由宿主内嵌登记、版本与包摘要核验，不按作者名称判断，也不减免权限确认；不要通过自称鲸鲸作者来承诺官方身份。

安全检测不证明代码无害、身份真实或微信送达，4 级安装到用户机器后仍是完整系统权限。合成输入不能覆盖所有分支，客户端不因有 attestation 就已内置自动验签。

失败时修作者声明/实现/资料后重跑；不得降门禁或改生成索引。缺宿主扩展点停在草稿。更新同 ID 必须提高 version、author 不变；已发布同版本 ZIP 不覆盖、不删除，撤回不重写历史包。

## 审计结论

当前市场 submission/security 文档与实际工作流已支持 whale-plugin/1；旧宿主原文中“尚未开放投稿”是历史状态，不能照抄为当前市场结论。3级 dataAccess 由固定注册表、宿主 validateManifest 和市场检查器判断，不沿用旧说明中“必须只有 chat.reply”的笼统限制。trial 实现为静态预览，市场 authoring 原文“会执行”描述不能用于本工具。
