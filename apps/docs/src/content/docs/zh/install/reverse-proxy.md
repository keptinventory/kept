---
title: 在反向代理之后
description: Kept 位于 nginx、Traefik、Caddy 或其他代理之后时的关键设置：受信任的地址、上传大小、使用哪个主机名、地址错误和 HSTS。
sidebar:
  order: 3
---

Kept 监听 8080 端口，使用普通 HTTP；它前面的代理负责终止 TLS。让代理指向 8080 端口，把 `KEPT_PUBLIC_URL`
设为大家打开的地址，然后检查下面几项。Compose 自带的 [Caddy profile](/zh/install/https/#compose-的-caddy-profile) 已经处理好了前三项。

## 信任代理，且只信任代理

Kept 对登录、设置码和其他敏感请求 **按客户端地址** 限速。在代理之后，客户端地址通过 `X-Forwarded-For`
传来，而任何人都可以写这个头。Kept 只相信来自 `KEPT_TRUSTED_PROXIES` 中地址的这个头：

```sh
KEPT_TRUSTED_PROXIES=10.0.0.5            # one proxy
KEPT_TRUSTED_PROXIES=10.0.0.5,10.0.1.0/24  # several, or a range
```

Kept 从右往左读取 `X-Forwarded-For`，在第一个它不信任的地址处停下：那就是客户端。留空时（默认），socket
的地址就是客户端。请列出 Kept 看到的代理地址（在 Docker 网络中，是代理容器的地址，而不是主机的地址），不要列出陌生人可能用来发送请求的任何地址。

使用 Compose 时，把它写在 `compose.yaml` 旁边的 `.env` 中。在 1.14.5 之前，`compose.yaml` 会设置自己的值，`.env`
中的这一行永远到不了 Kept；在这些版本上，请在 `compose.override.yaml` 中为 `kept` 服务设置它。使用 `compose.full.yaml`
的 Caddy 时，请留空（Caddy 的地址是默认值），或在列表中保留 `172.29.72.200`。

### 设置锁定

输错设置码会让发送它的地址被锁定一段时间，多次输错会锁定整个实例。如果代理不在 `KEPT_TRUSTED_PROXIES`
中，所有访问者都共用代理的地址，一个人的猜测就会把所有人锁在外面。`kept admin setup-code` 会签发新的设置码并解除整个实例的锁定，但不会解除按地址的锁定：那个会自行结束。

## 允许上传通过

代理接受的请求体大小必须至少与 Kept 相同，并且不应缓冲不需要缓冲的上传：

| 上传 | Kept 的限制 |
|---|---|
| 照片、收据或文档 | `KEPT_MAX_FILE_MB`，默认 25 MB；流式传输，过大时在读取之前就以 413 拒绝 |
| CSV 导入 | 8 MB |

大多数代理的默认值更小（例如 nginx 的 `client_max_body_size`）；请至少调到
`KEPT_MAX_FILE_MB`。超时设置应允许通过慢速手机网络上传大文件。

## 给 Kept 一个专用主机名

请把 Kept 放在一个父域名下没有你无法控制的站点的主机名上，或放在它专用的域名上。通过 HTTPS 访问时，Kept 的会话 cookie 带有
`__Secure-` 前缀，但这仍然允许 **同级** 子域名上的页面（`kept.example.org` 旁边的 `other.example.org`）为
`example.org` 设置一个浏览器也会发送给 Kept 的 cookie。由他人运营的同级子域名可能借此固定会话。你自己在同级子域名上的其他服务则没有问题。

## “此 Kept 实例配置的地址为……”

当 Kept 在 `KEPT_PUBLIC_URL` 以外的地址被打开时，应用会提示“此 Kept 实例配置的地址为 *地址*。请从该地址打开。”。

- **原因：** Kept 只接受来自 `KEPT_PUBLIC_URL` 中地址的写入，依据是浏览器的
  `Origin`：协议、主机和端口，必须完全一致。代理不起任何作用；它自己的地址和
  `X-Forwarded-*` 头都不会改变这一点。
- **解决：** 把 `KEPT_PUBLIC_URL` 设为大家实际打开的地址（`https://kept.example.org`，
  而不是代理的上游地址 `http://kept:8080`），然后重启 Kept。
- **多个地址：** `KEPT_EXTRA_ADDRESSES` 列出其他地址，每个地址也都必须通过你的代理访问到
  Kept（[多个地址](/zh/install/home-network/#多个地址)）。

更多内容见 [故障排除](/zh/admin/troubleshooting/#this-kept-is-set-up-for-或the-request-did-not-come-from-this-site)。

## HSTS

当 `KEPT_PUBLIC_URL` 为 `https:` 时，Kept 发送 `Strict-Transport-Security: max-age=31536000`：
之后一年内，浏览器只会通过 https 打开这个主机名。使用 `http:` 时它什么都不发送。

- **整个主机名，所有端口：** 浏览器把该策略应用于主机名，而不是 Kept 的端口。同一名称上使用普通 http 的服务，例如
  `https://server.lan` 上的 Kept 旁边的 `http://server.lan:8081`，会被强制改用 https 而无法加载。浏览器会忽略来自 IP
  地址的 HSTS。
- **关闭它：** 当其他使用普通 http 的服务与 Kept 共用主机名时，设置 `KEPT_HSTS=off` 并重启。之后 Kept 发送
  `max-age=0`，已保存该策略的浏览器会在下次通过 https 访问 Kept 时忘掉它。直接不发送这个头则无法清除它。
- **你的代理：** 如果它自己添加了 `Strict-Transport-Security` 头，也请在那里关闭。
- **预加载域名：** 在浏览器 HSTS 预加载列表中的顶级域名下，例如
  `.dev` 或 `.app`，无论 Kept 发送什么，每个名称都只能使用 https。

### 手动清除已保存的策略

当 Kept 已经无法通过 https 访问时，`max-age=0` 就到不了浏览器。请在每个访问过该主机名的浏览器中清除它：

- **Chrome、Edge 和其他 Chromium 浏览器：** 打开 `chrome://net-internals/#hsts`（在 Edge 中为
  `edge://net-internals/#hsts`），在 **Delete domain security policies** 下输入主机名，然后选择
  **Delete**。
- **Firefox：** 历史 → 管理历史记录，找到该网站，右键单击并选择 **忘记此网站**。这也会删除它的历史记录、cookie 和已保存的登录信息。
- **Mac 上的 Safari：** 没有 HSTS 页面。删除该网站的数据（设置 → 隐私 → 管理网站数据，选中它，点击 **移除**）；如果普通 http 仍然变成 https，请同时清除历史记录
  （历史记录 → 清除历史记录）。
- **iPhone 或 iPad 上的 Safari：** 设置 → App → Safari 浏览器（iOS 18 之前为设置 → Safari 浏览器）→
  高级 → 网站数据，找到该网站并删除；如果还不够，在 Safari 浏览器页面上点击 **清除历史记录与网站数据**。
