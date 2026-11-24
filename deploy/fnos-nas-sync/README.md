# 飞牛 NAS (fnOS) Docker 端到端加密实时同步 + 网页控制台部署指南

本服务用于在你的 **飞牛 NAS（fnOS）** 上实时保存幻触（役次元）酒馆的角色卡、聊天记录、历史存档、世界书与预设，并自带一个 **网页管理控制台（`http://你的飞牛IP:8788`）**。

- **零依赖极速启动**：直接使用官方 `node:20-alpine`，无需打包镜像，内存占用约 25MB。
- **自带网页控制面板（可视化选盘 + 自动迁移 + 历史版本回滚）**：
  - 浏览器打开 `http://飞牛IP:8788` 输入主口令即可登录（浏览器本地做 `PBKDF2 + HMAC-SHA256` 挑战签名，HTTP 局域网登录也不发送明文密码）；
  - 可直接看到你在 Docker 里挂载的多块飞牛硬盘的 **总容量 / 剩余可用空间**，一键切换保存磁盘并自动把现有密文迁移过去，**无需重启容器**；
  - 支持查看每个同步库的密文元数据，并对任意误删/误改条目 **一键回滚历史版本**。
- **纯 HTTP 链路同样安全（YCY-E2EE-V1）**：
  - 手机端先用 **PBKDF2-HMAC-SHA256 (10万次) + AES-256-CBC + HMAC-SHA256（Encrypt-then-MAC）** 加密后再发出；
  - NAS 硬盘里保存的全部是 `.ycyenc` 密文，**服务端本身也无法查看任何明文**。

---

## 一、飞牛 NAS 3 分钟部署步骤（支持挂载多块盘）

1. 在飞牛 NAS「文件管理」里新建一个目录，例如：
   `/vol1/1000/docker/ycy-nas-sync`
2. 把本文件夹里的 `server.mjs` 和 `docker-compose.yml` 上传到该目录。
3. 打开飞牛 NAS 的 **Docker -> Compose -> 新增项目**：
   - **项目名称**：`ycy-nas-sync`
   - **路径**：选择刚才建好的 `/vol1/1000/docker/ycy-nas-sync`
   - 加载或粘贴 `docker-compose.yml`
4. 修改两处配置：
   - 把 `YCY_SYNC_PASSPHRASE` 改成你自己的强口令（建议先在 App 里点「生成强口令」复制过来）；
   - 在 `volumes` 下把你想供网页端选择的飞牛磁盘目录挂到 `/storage/盘名称`，例如：
     ```yaml
     volumes:
       - ./server.mjs:/app/server.mjs:ro
       - ./config:/config
       - /vol1/1000/ycy-sync:/storage/盘1-SSD主盘
       - /vol2/1000/ycy-sync:/storage/盘2-机械备份盘
     ```
5. 点击 **创建并启动**，浏览器打开 **`http://你的飞牛局域网IP:8788`** 即可进入网页控制台选择保存盘！

---

## 二、手机 App 配置步骤

1. 打开 App -> **酒馆 -> API/配置**（或 **设置 -> 通用 -> 本地数据管理**）-> 找到 **飞牛 NAS 端到端实时加密同步**。
2. 选择模式 **飞牛 NAS Docker（推荐）**。
3. 填写：
   - **服务地址**：`http://你的飞牛局域网IP:8788`（例如 `http://192.168.1.50:8788`）
   - **同步库名称**：默认 `default`
   - **端到端加密口令**：填写与上面 `YCY_SYNC_PASSPHRASE` 完全一致的口令
4. 点 **保存并测试连接** -> 提示连接成功 -> 开启 **启用 NAS 实时加密同步**！

---

## 三、出门在外（4G/5G）也能安全实时同步（强烈推荐）

不建议把家庭宽带 HTTP 端口直接映射到公网，推荐两种零成本安全外网方案：

1. **Tailscale（最推荐）**：在飞牛应用中心装 Tailscale，手机装 Tailscale，登录同一账号后，把服务地址填成飞牛的 Tailscale 内网 IP（如 `http://100.x.x.x:8788`）。享受 **WireGuard 传输隧道 + YCY-E2EE-V1 文件加密** 双重加密，全网漫游不断连。
2. **飞牛自带反向代理 / HTTPS 域名**：如果有公网域名，可在飞牛设置反向代理指向 `127.0.0.1:8788`，App 填入 `https://你的域名` 即可。

---

## 四、Windows 服务器也可直接运行（无需 Docker）

如果某天想迁移到 Windows 服务器，装好 Node.js 18+ 后在命令行执行：

```powershell
$env:YCY_SYNC_PASSPHRASE="你的强口令"
$env:DATA_DIR="D:\ycy-nas-sync-data"
$env:PORT="8788"
node .\server.mjs
```
