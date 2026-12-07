# 大陆云服务器部署

适合 Ubuntu / Debian 的轻量云服务器。网页是静态文件，2 核 2 GB 已足够开始使用；优先选择离主要访问者较近的中国大陆地域。实际可选地域、首年价及续费价以订单为准。

## 上线前需要

1. 购买服务器及可备案的域名，在同一主体下完成实名认证。
2. 完成 ICP 备案。阿里云中国内地轻量应用服务器需累计购买至少 3 个月（含续费）才可用于备案，并在备案期间保持有效。域名需先完成实名认证，以备案系统校验结果为准。
3. 服务器安装 Docker Engine 和 Compose 插件，按 Docker 官方文档安装。
4. 备案通过后，将域名的 A 记录指向服务器公网 IPv4；没有配置 IPv6 时不要添加 AAAA 记录。
5. 开放网站所需 TCP 80、443；若使用 HTTP/3，再开放 UDP 443。SSH 仅向管理者需要的来源开放。备案前不对公众开放域名网站，可使用受限来源的 IP 测试。

## 部署

```bash
git clone https://github.com/luoyh15/floorplan-3d.git
cd floorplan-3d
cp deploy/.env.example deploy/.env
# 编辑 deploy/.env：填写实际 SITE_ADDRESS 和备案通过后的 ICP_NUMBER
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yaml up -d --build
```

Caddy 在域名解析正确且 80、443 可达后自动申请与续期 HTTPS 证书。证书保存在命名卷中，更新时保留它们。

镜像构建使用固定版本 Three.js 0.160.0，并把 3D 库及所有 addon 依赖放到本站。访问者加载 2D、3D 和 USDZ 导出模块时无需连接 jsDelivr。构建阶段仍需要连接 npm 和 Docker 镜像仓库；如服务器访问这些仓库受限，可在可访问的构建机生成镜像，通过 `docker save` / `docker load` 上传。

## 更新与检查

```bash
git pull --ff-only
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yaml up -d --build
docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yaml logs --tail=100 web
```

检查域名 HTTPS 首页、户型列表中的「我家-装修版」、2D / 3D 切换、家具选择、灯控、保存与刷新。检查 `https://你的域名/floorplans/home-renovation.json` 可读取。

布置仍保存在各浏览器 localStorage 中，服务器只托管网页。手机与电脑之间不会自动同步编辑；需要使用导出 / 导入 JSON。切换到新域名也不会自动带入原 Netlify 域名下的保存，迁移前先导出备份。

## 不使用容器

```bash
npm ci --ignore-scripts
ICP_NUMBER='实际备案号' npm run build
```

将生成的 `dist/` 完整目录交给现有 Nginx / Caddy 托管即可。默认 `node scripts/build-web.mjs` 保持原 Netlify 构建方式；自托管构建使用 `--self-contained`。

参考：

- https://help.aliyun.com/zh/simple-application-server/support/faq
- https://beian.aliyun.com/
- https://help.aliyun.com/zh/simple-application-server/user-guide/
- https://docs.docker.com/engine/install/ubuntu/
- https://caddyserver.com/docs/automatic-https

## 首屏与静态资源缓存

自托管构建会把样式、2D 编辑器和 3D 引擎分别打包到带内容哈希的 `assets/` 文件，附带 gzip 预压缩文件和 `asset-manifest.json`。首页先加载 2D，首次切换到 3D 时再下载引擎，加载失败可重试；源文件中的开发与 iOS 入口保持可用。

Nginx 可采用 `deploy/nginx-site.conf`：HTML 每次校验更新，带哈希的资源使用一年不可变缓存，并通过 `gzip_static` 发送预压缩内容。修改配置后先运行 `nginx -t`，再重新加载服务。

发布新版本时，需要将当前版本的 `assets/` 中尚未存在的文件复制到新版本，保留旧资源。这让已经打开的页面在部署后仍能按旧地址加载 3D 引擎。不要覆盖相同哈希文件；切换版本应继续使用原子软链接，并在检查失败时回退。
