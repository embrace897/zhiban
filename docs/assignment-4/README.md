# 第四次团队作业：Beta冲刺

发布会日期：**2026-12-21**（用户确认，具体时段与博客提交时间以课程通知为准）。本轮交付是v0.2.0-beta.2阶段版本，不是全部课程验收的最终版本。

| 材料 | 状态 |
|---|---|
| [Milk Dragon-beta冲刺](Milk%20Dragon-beta冲刺.md) | 问题、探索、实现、特色与测试；个人体会和真实协作材料待本人补充 |
| [发布会流程与两位同学体验](发布会流程与两位同学体验.md) | 七分钟介绍、两轮体验步骤、应急与问答 |
| [发布会PPT逐页文案](发布会PPT逐页文案.md) / [演示稿交付记录](发布会演示稿交付.md) | 10页可编辑云端演示稿已完成；公开分享、PPTX导出与实际彩排待完成 |
| [协作记录与成员体会](协作记录与成员体会.md) | 实际交付记录、后续计划、每人不少于100字的填写区 |
| [测试报告JSON](test-report.json) / [原始输出](test-results.txt) / [HTML报告](test-report.html) | 当前开发分支54项逻辑/集成、12页源码及44组模板断言通过 |
| [测试报告截图](screenshots/test-report.png) | 实际HTML报告的浏览器截图；来源见report-screenshot-info.json |
| [源码摘要](source-sha256.json) | 对照本阶段实际源文件 |
| [模拟器结果](simulator-results.json) / [状态](simulator-status.json) | 官方模拟器8项流程通过、0运行异常，10张真实Beta.2界面，基础库3.18.1；确认弹窗使用测试桩，不等于手机与真人验收 |
| [网络恢复模拟器结果](network-results.json) | 12月13日新增4项检查通过，真实连接失败与后端启动恢复，未模拟网络回调 |
| [开发工具警告排查](开发工具警告排查.md) | 已选择非灰度3.18.1，实际SDKVersion及两组模拟器流程已复核 |

## 开发与复核

```powershell
npm ci --ignore-scripts
python scripts/run_beta_checks.py
python scripts/render_beta_report.py
python -m server.app
```

截图命令需要本机已安装Edge，也可用--browser指定兼容Chromium浏览器。截图对象为实际测试报告页面，不是伪造终端图片。

可选官方模拟器验证：在仓库外安装miniprogram-automator，启动独立本机demo API至8791端口，用官方cli auto启用9420端口，再设置ZHIBAN_AUTOMATOR_MODULE运行scripts/check_beta_simulator.js。脚本暂存并恢复模拟器原连接和会话，只使用虚构数据库；确认框回调为测试桩。没有成功的simulator-results.json就不声称该轮模拟器通过。

## 发布前仍需完成

- 五位成员各自确认不少于100字的体会，补本人提交、评审、测试和会议记录。
- Beta手机、多机型和两名真实同学试用记录；电脑官方模拟器及新界面截图已完成。
- 在本次Codex对话打开已完成的10页云端演示稿，导出PPTX或设置分享权限，实际打开并彩排；仓库中的Markdown是配套内容稿。
- 取得资源后验证正式微信登录、HTTPS和真实模型。
- 队长发布Beta博客并提交课程平台；仓库文件不等于博客已发表。

本轮用户体验增量见[用户体验优化](用户体验优化.md)：新增10项核心/UX与4项首页模拟器检查通过，手机和真人仍待补。上表旧模拟器结果属于Beta.2，新证据见[首页与本机服务优化](首页与本机服务优化.md)。
