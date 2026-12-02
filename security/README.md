# 当前插件市场的检测与签署

适用于鲸鲸 4.3 的 `whale-plugin/1`。普通作者从 [创作指南](../docs/authoring.md) 和 [投稿指南](../docs/submission.md) 开始。本页说明实际门禁和证据边界，不将检测称为无毒保证或现实身份认证。

## 作者需要提交什么

PR 目标为 `Banan1cee/whale-girl-plugins:main`，只提交插件源码目录和固定版本 ZIP。清单写明等级、运行时、扩展点、宿主调用及数据访问；设置集中在插件卡片「设置」。不要提交目录补丁、作者签名或额外 provenance 文件。

先运行 `node scripts/submit.js plugins/<id>`，确认 Python 校验没有被跳过；再报告自己的行为测试和客户端试装结果。市场通用文档、检查器及工作流变更独立走维护 PR，不能夹在插件投稿中。

## 正式门禁

| 阶段 | 运行内容 | 信任与权限 |
| --- | --- | --- |
| 静态检查 | 可信生成器派生 v5 目录，校验清单、展示文件、ZIP 条目、大小、SHA-256、源码一致性、版本与包不可变性 | PR 只 checkout base；通过 API 将候选下载为数据，不运行候选源码、构建或自带测试 |
| 隔离检测 | 1–4 级在固定 OCI digest 镜像中，经固定宿主 Runtime/Dispatcher 调用声明的 providers；`agent.tool@1` 逐工具使用合成参数、显式合成同意和 Runtime 直调；使用合成 grant 与模拟宿主返回 | 独立无 token/secret 任务，不 checkout 候选；无网络、只读根、非 root 和资源限制 |
| 签署 | 将通过检测的报告所列 ZIP 逐一重验哈希，并绑定隔离结果，然后生成 GitHub artifact attestation | 仅 main 的 push 或指定的手动复检；独立 OIDC 任务，不运行插件 |

0 级主题没有执行体，只做静态校验。隔离不可用、pin 无效、输出格式或哈希不符都会拒绝通过，不以空报告替代检测。PR 检查不会签署正式包；`security-selftest` 是检查器开发回归，不能替代正式门禁。

## 已验证的固定运行时

`plugin-runtime.json` 固定宿主提交 `50e4142f5ed04bd6ae9785f4d94515673b383048`、依赖文件哈希、适配器 SHA-256 及容器镜像摘要，并包含 4 级 `agent.tool@1` 的逐工具直调和 `message.sendImage@1` 覆盖。当前 `harness.state` 为 `verified`。2026-12-02 已在固定镜像验证全部 18 个可执行条目，覆盖 1–4 级和梗 Wiki 1.0.0，记录见[验证证据](verification/2026-12-02-fixed-image-50e4142.json)。更早的记录只属于旧提交，已被本 pin 取代。

检测覆盖 schema、超时、取消、授权撤销及状态等合成用例，不连接真实微信、模型或外部 CLI。4 级在用户机器上仍有完整系统权限；有限输入、同 UID 的候选与适配器及容器边界不能证明代码无害，认证输出也不等于完整的敌对进程隔离。详细架构见 [GATE.md](GATE.md)。

## 使用签署证据

```bash
gh attestation verify plugin.zip --repo Banan1cee/whale-girl-plugins --signer-workflow Banan1cee/whale-girl-plugins/.github/workflows/security.yml
```

对照目标包 SHA-256、源码提交及该运行静态/隔离报告的 `passed` 结论。签署的对象是报告列出的 ZIP，不是插件输出或任意路径。签署证明来源与流程，不证明安全；客户端目前校验目录哈希，尚未内置上述 attestation 的自动验签。

## 维护与补签

检查器、工作流和策略由维护者审核，候选不能更新自己的可信检查器。CI 通过不等于自动批准 PR。main 的具体必需检查以仓库规则为准；不能以文档声称已设置某项保护。

已合并投稿需要补签时，在 main 手动运行 `market-security`，填写原插件投稿完整提交 SHA（`audit_commit`）及其原可信 main 基线 SHA（`audit_base`）。当前可信 main 提供检查器，目标提交仍只作为数据。复检重新执行范围、包不可变性、静态及固定镜像隔离检查，通过后才能签署；分支手动运行不签署。

Actions 报告 artifact 默认保留 90 天，需要长期明细时另行备份。风险版本不覆盖原 ZIP，按维护流程撤回目录并发布新版本；不承诺客户端自动远程停用。发送队列受理、模拟调用成功或市场检测通过都不是微信送达证据。

仅更新插件 README、图片或展示元数据、没有 ZIP 变更时，main 投稿模式重新检测全部派生包并生成明确包清单，不把空集合视作通过；每个选中包仍须完整静态与隔离检查后才能签署。
