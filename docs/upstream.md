# 上游升级与回滚

`.paseo-release.json` 锁定稳定标签和完整提交。宿主从同一子模块引用客户端签名与邀请解析源码，Web 从该提交的归档构建。

1. 确认子模块没有修改，保存当前工作。运行 `pnpm upstream:check` 或 `pnpm update:upstream --check` 查询最新稳定版。脚本先用 `git ls-remote` 校验锁定标签的实际提交，标签漂移会中止检查。定时检查还会先比较仓库记录的子模块指针，版本未变时可在 Actions 中手动勾选 `force` 验证锁定版本。
2. 用 `pnpm update:upstream --tag v0.23.0` 指定目标版本。省略 `--tag` 会选择最新稳定版。回滚时指定之前的稳定标签。原有 `pnpm upstream:update` 仍可使用。
3. 脚本核对 Release、标签和源码版本，切换子模块，更新锁文件与两份 README 徽章，运行类型检查、测试和构建。验证失败时恢复原子模块、文档、锁文件与 dist。缓存按提交隔离。
4. 检查 [补丁清单](../scripts/patch-audit.mjs)、客户端签名依赖、许可证、设备凭据字段和拒绝原因。审查 `git diff --submodule`。运行 `pnpm ext:package`，使用目标版本 CLI 对隔离服务和成品包做 [集成测试](maintenance.md)。

若更新过程中机器异常关机，先核对子模块和锁文件。原构建可能仍在 `.cache/upgrade-*/dist` 中。自动升级检查只在临时 CI 环境切换版本，不推送提交。
