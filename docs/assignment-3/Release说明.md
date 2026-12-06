# v0.1.0-alpha.5

本版补齐可在现有资源下完成的MCP资料工具、偏好筛选和部署运维工具。

- 助手真实启动固定的本地只读MCP服务，依次初始化、发现并调用campus_knowledge_search。只返回有效发布资料，不提供任意SQL、shell或写入工具；失败回退本地检索。
- 偏好按当前问题和事务相关性筛选，最多3条；页面展示场景、检索和偏好筛选步骤。工具输出不直接修改学生任务。
- 新增正式配置预检，默认不联网、报告不输出凭证；可选HTTPS健康探测，配置通过也不等于真实登录或上线通过。
- 新增SQLite在线备份和恢复到新文件工具，完整性、外键及版本检查；恢复撤销旧会话，拒绝覆盖现有文件。
- 新增Compose与Caddy容器网络配置、持久卷、日志轮换、资源约束；正式模式启动检查微信凭证；登录/本人API/提问接口有单实例限流。
- 43项逻辑测试通过；12份WXML、13份WXSS编译和33组虚拟节点断言通过。新增实际子进程协议及本机HTTP模型适配测试，不冒充外网模型验收。

用户确认仍无正式AppID、服务器/域名和模型服务。本版未部署公网HTTPS、未完成真实微信code兑换或真实模型效果验收；Docker/Compose未在本机运行。Alpha.4的官方预览、9项模拟器及手机反馈作为上一版本证据保留，本版不重复声称新增页面已通过实机验证。

MCP限定为内置stdio工具与2025-11-25协议子集，不支持任意第三方远程MCP。向量检索、OCR/PDF、课表冲突、微信订阅推送仍未实现。团队工时、成员感想、14天过程和正式博客发布仍需真实材料。未公开访问码、二维码或本机AppID。

运行：`python -m server.app`；检查：`python scripts/run_checks.py`；部署预检：`python scripts/check_production.py`。完整步骤见[部署与工具补全记录](https://github.com/embrace897/zhiban/blob/main/docs/assignment-3/部署与工具补全记录.md)。

## 项目Vlog

[下载《Milk Dragon · 知办Alpha冲刺Vlog》压缩播放版（MP4）](https://github.com/embrace897/zhiban/releases/download/v0.1.0-alpha.5/Milk-Dragon-Zhiban-Alpha-Sprint-Vlog-2026-12-06-web.mp4)。视频约1分28秒、3.9 MiB，含影视剪辑，作为团队选用的Vlog材料；公开附件为压缩副本，原文件保留在本机。

[查看冲刺计划与总结合并博客](https://github.com/embrace897/zhiban/blob/main/docs/assignment-3/Milk%20Dragon第三次团队作业——Alpha冲刺计划与总结.md)。
