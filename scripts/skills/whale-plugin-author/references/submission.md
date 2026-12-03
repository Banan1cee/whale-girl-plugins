# 插件市场投稿指南

当前市场接收鲸鲸 4.3 的 `whale-plugin/1` 插件和主题，清单以 `protocol.json` 为准。创作从 [作者指南](authoring.md) 开始；适配现有实现先看 [适配检查](adaptation.md)。

## 准备源码和资料

```text
plugins/<id>/
  plugin.json
  theme.json / plugin.wasm / plugin.js   # 按等级只选一个入口
  README.md                              # 用途、声明、设置 JSON、测试与限制
  market.json                            # 可选
  preview.png                            # 可选
  src/、tests/                           # 可选源码和行为测试
```

`id` 为小写字母开头，最多 48 个字符，只含小写字母、数字和短横线。清单使用小写 `id` / `version` / `author`，版本为三段或四段数字。更新同 ID 必须保持作者一致并提高 `version`。

展示元数据只允许 `readme`、`images`、`donation`。README 不超过 64 KiB，图片最多 8 张 PNG/JPG/GIF、单张不超过 2 MiB；本地图片引用须在 images 声明。爱发电链接格式为 `https://afdian.com/a/<名称>`。不要手填更新时间、下载地址或哈希。

## 本地自检：一次生成新版本包

在市场仓库根目录执行：

```bash
node scripts/submit.js plugins/<id>
```

该命令先打包为 `packages/<id>-<version>.zip`，再在临时副本生成目录并调用 `validate.py`，不会联网、提交或推送。Python 缺失时会提示跳过校验，此时不能把结果当成完整通过。已存在的同版本包会拒绝覆盖；不要先运行 package 再重复运行 submit。

单独打包可用 `node scripts/package.js plugins/<id>`；这只生成安装包，不完成市场自检。`node scripts/build-index.js --out <临时目录>` 只导出目录 JSON，不复制完整仓库。要手动验证新投稿，必须在包含源码、安装包和协议文件的完整临时副本中生成目录并运行校验；普通作者直接使用 submit。

`python validate.py` 校验的是当前工作区已经存在的目录，不能代替对未入目录的新包检查。`build-index.js --check` 仅检查已提交目录是否同步，新投稿目录尚未由 CI 生成时可能报告漂移，不是让作者提交目录补丁。

ZIP 根目录只能是清单和等级入口。可执行插件不需要另写 provenance 或作者签名文件；来源与包哈希由可信门禁报告绑定。人设包的独立格式说明集中在 [根 README](https://github.com/Banan1cee/whale-girl-plugins/blob/main/README.md#人设包)。

## 提交 PR

目标固定为 `Banan1cee/whale-girl-plugins:main`。只提交 `plugins/<id>/` 内的源码、展示资料和 `packages/<id>-<version>.zip`。不要手改任何 `index*.json`，不要把检查器、工作流、市场通用文档与插件数据混在同一 PR。

```bash
git add plugins/<id> packages/<id>-<version>.zip
git commit -m "新增 <插件名> <版本>"
git push -u origin <你的分支>
gh pr create --repo Banan1cee/whale-girl-plugins --base main --head <你的分支>
```

PR 写明最低客户端、等级、provides/calls、数据访问、构建步骤、设置示例、实际测试和未验证部分。缺正式客户端时不能写已完成试装；没有账号时可交付源码及 ZIP，请愿意代交的协作者投稿。

## CI 和上架

可信 `pull_request_target` 使用 base 的检查器，将候选文件作为数据读取。目录由可信生成器派生；静态检查通过后，1–4 级在固定镜像和固定宿主运行时中隔离测试。不可用或失败时门禁拒绝通过；0 级只做静态检查。

CI 通过后仍须维护者审核合并。main 合并后自动生成目录和评论入口、同步下载资产，并对通过检查的包哈希签署。流程和校验的详细边界见 [检测说明](https://github.com/Banan1cee/whale-girl-plugins/blob/main/security/README.md)。

已发布同版本包不可覆盖或删除。修复必须升版本；撤回不等于重写历史包。设置、状态迁移和客户端重新授权要在版本说明中写明。
