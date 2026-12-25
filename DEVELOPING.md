# EChat App — 开发指南

> 产品需求见根目录 `README.md`（文档索引）与 `docs/`。本文档面向开发者。

## 仓库结构

```
├── docs/        # 产品文档（市场/需求/产品方案/技术可行性）
├── shared/      # @yueju/shared — 全栈共享 TS 类型契约
├── server/      # Hono + PostgreSQL + WebSocket（自建 IM 网关）
├── app/         # Expo React Native（Android-only，expo-router）
├── landing/     # GitHub Pages 获客落地页（下载 + 邀请码）
└── .github/     # CI：EAS 云端出 APK → GitHub Release；落地页部署
```

当前为 **MVP 迭代 1（M1）**：全栈骨架 + 聊天/圈子/相册/获客链路。M2（组局/记账/局册）、M3（低打扰调度/偏好库/状态/回忆/周报）按里程碑迭代。

## 本地开发

### 1. 依赖与数据库

```bash
npm install                                             # monorepo 统一安装
docker compose -f server/docker-compose.yml up -d       # PostgreSQL 17（:5432）
```

### 2. 后端

```bash
cd server
Copy-Item .env.example .env   # Windows；默认连接本地 postgres
npm run db:push               # Drizzle 推送 schema
npm run dev                   # tsx watch，http://localhost:3000
```

- 固定验证码：开发环境恒为 `123456`（`.env` 的 `DEV_FIXED_CODE`）。生产接真实短信时置空该值，并实现 `src/routes/auth.ts` 中的 TODO 占位。
- 照片存服务器本地卷 `server/uploads/`，经 `/uploads/*` 静态服务；量大后迁对象存储（docs/04 §7）。

### 3. 客户端

```bash
cd app
npm start                    # Expo dev server（Expo Go 扫码，或 adb 直连）
```

- API/WS 地址在 `app/app.json` → `extra.apiUrl / wsUrl`：
  - 真机：改成电脑局域网 IP（本机 WiFi 实测 `192.168.0.113:3000`，已配置；换网络后用 `ipconfig` 重新确认并改回）
  - Android 模拟器：`http://10.0.2.2:3000`
- 真机联调前置条件：电脑防火墙放行 Node.js 入站（本机已有规则）；后端 `npm run dev` 保持运行；手机与电脑同一 WiFi。
- 首启剪贴板识别：复制 6 位邀请码后打开 app 自动弹窗入圈；未识别走「加入圈子」页手动输入兜底。

### 4. 全链路验收

```bash
node server/scripts/smoke-test.mjs http://localhost:3000
```

21 项断言：注册 → 建圈 → 持码入圈 → agent 欢迎 → 聊天 → 点赞 → 未读数 → 相册上传 → 圈外人 403 → 评论/评论点赞 → 星标 → 公告（含越权 403）→ 消息置顶 → 编辑/撤回 → 邀请码重置旧码失效 → 圈内单聊 / 圈外单聊 403。

类型检查：

```bash
npm run typecheck --workspace server
cd app && npx tsc --noEmit
```

## 构建与分发（Android）

1. **EAS 云端出 APK**（Expo 账号已绑 GitHub，可直接用 GitHub 登录）：

   ```bash
   cd app
   npx eas-cli login
   npx eas-cli build --platform android --profile production
   ```

   或在 GitHub Secrets 配置 `EXPO_TOKEN`，推送 `v*` tag 触发 `.github/workflows/release-apk.yml` 自动构建并挂到 Release。

2. **落地页（已配置 `HankKillenger/EChat`）**：仓库 Settings → Pages → Build and deployment → Source 选 GitHub Actions（`build_type: workflow`）。两个常见坑：
   - 新仓库需在 Settings → Environments → github-pages → Deployment branches 放行部署分支（本项目为 `master`），否则 `deploy-pages` 报 "Branch is not allowed to deploy"；
   - Settings → Actions → Workflow permissions 需为 Read and write。
   圈子二维码内容 = `<落地页URL>?c=<6位邀请码>`（邀请码由页面 JS 从 URL 参数读取并展示，`landing/index.html` 顶部可改 `REPO_OWNER/REPO_NAME`）。

3. 用户侧链路：扫码 → 落地页下载 APK（侧载，允许一次未知来源安装）→ 复制邀请码 → 打开 app 自动识别入圈。

## M1 已交付 / 后续里程碑

- **M1 ✅**：手机号登录（固定验证码）、圈子 + 6 位邀请码（重置旧码立即失效）、圈内群聊/单聊（文本/emoji/图片）、撤回/编辑、群公告、消息置顶、会话置顶、星标好友、共同相册 + 评论（零推送）、消息/评论点赞（数据进金句池，供 M3 周报）、agent 入圈欢迎、剪贴板识别入圈、落地页 + QR、GitHub Releases 分发配置。
- **M2**：组局双流程（轻量/完整）、agent 汇总提案与组局邀请识别、AA 两段式记账与分段结算（含定金分类与日常账本）、局册与照片可见性、中途加入/离开、局通知、退出通知、最低人数阈值、申请查看。
- **M3**：无推送两级标记（五类重要事件醒目标记 + 置顶分组 + 横幅）、个人偏好库、圈内状态、回忆推送、圈子周报、位置共享、好友时间轴、agent 规则调教面板、BYOK 面板。

## 技术要点（docs/04）

- **自建 IM**：WebSocket 长连接 + PostgreSQL 落库；在线广播、离线重连补偿拉取（`GET /api/messages?before=`）；消息体扩展 JSON 承载 `@人/@局/@照片` 实体指针（`refs` 字段）。
- **零推送**：无系统推送与角标；点赞/评论/状态变更只在 app 内实时刷新（WS）；两级标记体系在 M3 落地。
- **权限模型**：唯一关系 = 圈子成员（`circle_members`）；圈内互可单聊（存在共同圈子校验）；好友 = 星标；圈外人对相册/消息/单聊全部 403。
- **agent**：规则引擎先行、LLM 兜底（BYOK 用户自备 key，M3 接入；无 key 用户走模板化文案）。
