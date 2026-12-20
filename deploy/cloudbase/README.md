# CloudBase 云托管部署说明（候选方案）

> **计费硬前提**：用户已明确要求 **严格不支持超限（0 超支风险）**。  
> 腾讯云 CloudBase 购买页默认勾选“超限按量”，且未提供可自动停服的金额硬上限；官方文档对 CPU/内存是否包含在套餐内亦存在口径差异（`docs.cloudbase.net/run/limitation` 注明关闭超限按量会导致云托管停服）。  
> **在向腾讯云明确确认“关闭超限按量后云托管仍可正常启停且无超支风险”之前，请勿下单付款或开启按量计费。**

## 已有代码适配（均在本地通过回归测试）

- **客户端传输层**：`miniprogram/utils/cloudbase.js` + `miniprogram/utils/api.js`
  - 仅在 `config.transport === 'cloudbase'` 时启用 `wx.cloud.init` / `wx.cloud.callContainer`。
  - 仅发送相对路径（`/api/*` 或 `/health`），**不回退到 HTTP**。
  - 继续使用服务端颁发的 Bearer 会话，不信任客户端自报 `openid`。
  - 环境或服务切换时自动清理旧会话，避免跨环境混用 Token。
- **服务端存储适配**：`server/postgres.py` + `server/requirements-cloudbase.txt`
  - 当 `ZHIBAN_CLOUDBASE=1` 且未配置 `ZHIBAN_DATABASE_URL` 时拒绝启动，防止把容器临时 SQLite 当成持久存储。
  - 连接 PostgreSQL 强制 `sslmode=verify-full`（仅本地回环测试可通过 `ZHIBAN_PG_LOCAL_TEST=1` 豁免）。
  - 使用独立 schema `zhiban`，开启 RLS 并撤销 `PUBLIC` 权限。
- **容器构建文件**：`deploy/cloudbase/Dockerfile`（非 root 用户 `zhiban`，默认监听 `0.0.0.0:8787`）。

## 确认计费安全后的部署步骤

1. **环境变量（仅在云托管控制台私有配置，禁止提交仓库或发到聊天）**
   - `ZHIBAN_MODE=production`
   - `ZHIBAN_CLOUDBASE=1`
   - `ZHIBAN_DATABASE_URL=postgresql://...&sslmode=verify-full`（需使用独立 PostgreSQL 实例或云数据库）
   - `WX_APPID=<正式小程序 AppID>`
   - `WX_SECRET=<正式小程序 AppSecret>`
   - `PORT=8787`
2. **资源与防超限设置（待腾讯云确认关闭超限后不会停服）**
   - 最小规格：`0.25 核 / 0.5 GiB`
   - 最大实例数：`1`
   - **关闭**固定出口 IP，**不启用**付费大模型，演示后及时停服。
3. **客户端独立副本配置**
   - 仅在独立的正式上传副本 `miniprogram/config.js` 中配置（不要覆盖仓库通用配置或本地 `project.config.json`）：
     ```js
     module.exports = {
       demo: false,
       transport: 'cloudbase',
       cloudbase: {
         env: '<真实 CloudBase 环境 ID>',
         service: '<真实云托管服务名>',
       },
     };
     ```
4. **上线前验收清单**
   - `/health` 返回 HTTP 200（`status: ok`, `mode: production`）
   - 未登录 `/api/affairs` 返回 HTTP 401
   - 两个真实微信账号互相隔离，无法读写对方数据
   - 核心链路：录入通知 → 核对创建 → 生成方案并确认执行 → 勾选待办 → 导出文件 → 退出/注销
   - 重启实例后确认已写入数据仍保留（验证 PostgreSQL 持久化生效）
   - 以上全部通过后再上传独立副本并设为体验版二维码

## 验证状态（2026-12-20）

- `python scripts/run_beta_checks.py`：**73 项测试 OK**（1 项 `PostgresPersistence` 因本机无临时 PostgreSQL 实例而跳过），**13 页源码检查 PASS**，**13 WXML + 14 WXSS 编译及 76 组模板渲染检查 PASS**。
- 尚未执行真实 CloudBase 购买、镜像部署、PostgreSQL 实测或真机 `callContainer` 验收。
