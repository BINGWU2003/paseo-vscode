# Paseo for VS Code 开发约定

先读 [架构](docs/architecture.md)、[维护](docs/maintenance.md) 与 [上游升级](docs/upstream.md)。

- 生产环境只连接工作区主机的回环服务。保持 workspace 扩展宿主、命令和配置兼容。不得自行启停用户的 Daemon 或改变其访问策略。
- 仅允许设备密钥配对。邀请只在首次登录时使用，私钥由扩展宿主管理。不要记录令牌、配对链接、密钥或原始握手。测试必须使用隔离主目录。
- 宿主负责 VS Code 操作和文件访问判定。共享模块独立于 VS Code API。上游管理聊天、项目、草稿和审批。
- 保持子模块干净。补丁放在 scripts/patches 并同步更新审计表、测试与 [Web 差异说明](docs/web-diff-summary.md)。
- 使用 pnpm verify 和 pnpm ext:package 校验变更。认证或 Web 行为修改需跑真实 Daemon 和解压后的 VSIX 测试。说明未能执行的检查。
