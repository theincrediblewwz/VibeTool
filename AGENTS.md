<!-- vibetool:start -->
## VibeTool

开工时，继续队列用 `vibetool start`，点名批次用 `vibetool start --batch ID`。临时任务用 `vibetool start --json -` 提交目标、范围和验收条件，创建修复批次。按任务单里的通用法则、项目流程和验收条件执行。用 `vibetool search` 或 `vibetool get` 查找相关资料，并用 `vibetool write --json -` 保存进展、实际验证结果和反馈。改架构、公共接口或开发规则时先提交提案，等用户确认对应方案后继续。运行 `vibetool help` 可查看数据格式。
<!-- vibetool:end -->

## Windows 本机更新

每次更新本机 Windows 版必须执行[完整更新与验收流程](docs/desktop/WINDOWS.md#每次本机更新)。先测试、打包并用隔离工作区验证。保留旧包和项目，确认可以安全退出后运行 `npm.cmd run windows:update` 和 `npm.cmd run windows:verify`。逐项核验桌面、开始菜单、任务栏固定项、共用程序、命令行、系统索引和实际后台。把版本号、检查记录路径及回退位置写入批次。任何一项未通过均不得报为交付完成。禁止强退、放弃草稿或为通过检查擅自更改固定项。
