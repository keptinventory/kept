---
title: 为 Kept 启用 HTTPS
description: Kept 为什么需要 HTTPS，以及如何启用：compose.full.yaml 中的 Caddy、Tailscale、NetBird、Twingate、Cloudflare Tunnel 或你自己的代理。
sidebar:
  order: 2
---

Kept 可以通过普通 HTTP 使用，但手机会把普通 HTTP 地址视为不安全，有几项功能会因此无法使用：

- **相机**（Kept 会退回到文件选择器），
- **安装 Kept** 到主屏幕，以及从主屏幕离线使用，
- **推送通知**，
- **位置**。

`localhost` 算作安全地址；通过 HTTP 访问的局域网地址则不算。当 `KEPT_PUBLIC_URL` 为 `https:` 时，
Kept 还会把它的 cookie 标记为 `Secure` 并发送 HSTS；当使用普通 http 的服务共用同一主机名时，`KEPT_HSTS=off`
会清除它（[HSTS](/zh/install/reverse-proxy/#hsts)）。

只要 `KEPT_PUBLIC_URL` 是 `http:`，即使在 `localhost` 上，Kept 也会直接拒绝某些操作，因为它们会发放或更改机密：显示机密值、含机密值的导出、导入时打开导出文件中的机密、在浏览器中创建访问令牌、通过
OAuth 连接应用、下载恢复工具包，以及更改或测试备份设置。不含机密值的导出可以使用，不含机密值的导入也可以。HTTP
下的会话也更短。Kept 通过 HTTP 提供服务时，首页上的“开始使用”清单会把“为 Kept 启用 HTTPS”放在第一位，直到管理员选择“仅在家庭网络内使用”。普通
HTTP 下所有可用的功能汇总在一张表中：[家庭网络中的 Kept](/zh/install/home-network/)。

无论选择哪种方式，都请把 `KEPT_PUBLIC_URL` 设为大家要打开的 `https://` 地址，然后重启 Kept。

## Compose 的 Caddy profile

适用于指向这台机器的域名，并且 80 和 443 端口可以从互联网访问（Caddy 通过它们向 Let's Encrypt 或
ZeroSSL 证明域名所有权）。Caddy 包含在 `compose.full.yaml` 中，而不是 `compose.yaml`（[Caddy 和 Ollama](/zh/install/compose/#caddy-和-ollama)）：

```sh
# in .env
COMPOSE_FILE=compose.full.yaml
KEPT_DOMAIN=kept.example.org
KEPT_PUBLIC_URL=https://kept.example.org
```

Caddy 读取 Compose 文件旁边的 `docker/caddy/Caddyfile`。仓库的代码检出中两个文件都有；没有检出的安装只需下载一次：

```sh
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v1.14.14/compose.full.yaml
mkdir -p docker/caddy
curl -fsSLo docker/caddy/Caddyfile https://raw.githubusercontent.com/keptinventory/kept/v1.14.14/docker/caddy/Caddyfile
docker compose --profile https up -d
```

没有这个文件时，`docker compose --profile https up -d` 会停止并提示“bind source path does not
exist”。也可以改用其他任何代理；它转发到 Kept 的端口，如下文各节所述。

Caddy 负责获取和续期证书，并把所有请求转发给 Kept。Compose 在 Caddy 自己的网络上给它一个固定地址，并把这个地址作为
`KEPT_TRUSTED_PROXIES` 传给 Kept，所以 Kept 只相信 Caddy 的 `X-Forwarded-For`，不相信其他任何来源。之后你可以把普通 HTTP
只绑定到回环地址：`KEPT_HTTP_PORT=127.0.0.1:8080`。

如果 `172.29.72.0/24` 与你的局域网冲突，请在 `compose.full.yaml` 中同时修改该网络的子网、它的 `ip_range`、Caddy 的
`ipv4_address` 和 `KEPT_TRUSTED_PROXIES`。

## Tailscale

适用于只有你自己的设备才能访问、不向互联网开放任何端口的 Kept：在运行 Kept 的机器上，为你的 tailnet 开启 HTTPS 证书后，运行

```sh
tailscale serve --bg 8080
```

它会在 `https://<machine>.<tailnet>.ts.net` 上用真实证书提供 Kept，tailnet 中的任何设备都能访问。把
`KEPT_PUBLIC_URL` 设为这个地址。

Tailscale 的代理运行在同一台机器上，从 `127.0.0.1` 连接 Kept；除非你信任它，否则 Kept 会认为每个请求都来自那里。在只有一个家庭的实例上，这只影响
[设置锁定](/zh/install/reverse-proxy/#设置锁定)。

## NetBird

NetBird 的反向代理会为某个节点的端口提供一个带证书的公网 `https://` 地址：

```sh
netbird expose 8080
```

它会打印这个地址。把 `KEPT_PUBLIC_URL` 设为它（或设为你自己的域名，使用
`--with-custom-domain kept.example.org`，需先在 NetBird 中配置）。除非你在控制台中为该服务选择 **NetBird-Only Access**（这会把访问限制在你的节点内），否则这个地址是公开的。账号管理员需要先在 Settings → Clients 下开启 **Peer Expose**。

## Twingate

Twingate 让你的设备无需开放端口就能访问 Kept，但证书要你自己准备：在你拥有的域名下给 Kept 一个主机名（`kept.example.org`），用
DNS 验证为它获取证书（Caddy、Traefik 或 cert-manager 都可以），并把该主机名添加为 Twingate 资源。把 `KEPT_PUBLIC_URL` 设为 `https://kept.example.org`。

## Cloudflare Tunnel

适用于不开放端口的公网地址。Cloudflare 通过 HTTPS 提供该主机名，并通过 `cloudflared` 转发给
Kept：

```sh
cloudflared tunnel login
cloudflared tunnel create kept
cloudflared tunnel route dns kept kept.example.org
cloudflared tunnel run kept
```

配合 `~/.cloudflared/config.yml`：

```yaml
tunnel: kept
credentials-file: <home>/.cloudflared/<tunnel id>.json
ingress:
  - hostname: kept.example.org
    service: http://localhost:8080
  - service: http_status:404
```

把 `KEPT_PUBLIC_URL` 设为 `https://kept.example.org`。Cloudflare Access 可以在它前面加一道登录。像 claude.ai
这样的网页应用要 [连接 Kept 的 MCP 服务器](/zh/users/mcp-clients/#以连接器方式连接oauth)，也需要公网地址。

`cloudflared` 和这里的其他隧道一样，从同一台机器访问 Kept；请按
[反向代理](/zh/install/reverse-proxy/#信任代理且只信任代理) 中的方法信任它。

## 你自己的反向代理

任何终止 TLS 并转发到 8080 端口的代理都可以。阅读
[反向代理](/zh/install/reverse-proxy/)，了解三项关键设置。

## 只有你的设备信任的证书

在没有域名的局域网中，mkcert 可以为这台机器的地址生成证书，通过任意 TLS 代理提供服务。之后每部手机都必须信任 mkcert
的根证书；在 iPhone 上，这意味着把它作为描述文件安装，并在设置 → 通用 → 关于本机 → 证书信任设置 中开启完全信任。Tailscale 通常更省事。
