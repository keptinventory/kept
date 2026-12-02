---
title: 家庭网络中的 Kept
description: 在家庭网络中通过普通 HTTP 运行 Kept：哪些功能可用，哪些需要 HTTPS 以及原因，以及两种无需公网域名就能添加 HTTPS 的方式：Tailscale，或使用自带证书颁发机构的 Caddy。
sidebar:
  order: 3
---

Kept 可以在你的家庭网络中通过普通的 `http://` 地址使用，例如 `http://192.0.2.20:8080`
或 `http://kept.home.arpa:8080`。你自己的数据在这里都能正常使用：添加、查找和移动物品，照片和文件，标签，报告，导入，以及不含机密值的导出。

少数功能需要 HTTPS。有些是因为 Kept 拒绝在网络上任何人都能读取的连接上发放密钥或显示机密；另一些是因为浏览器只允许在安全地址上使用它们，这一点 Kept 无法改变。

## 普通 HTTP 下哪些可用

| | 普通 HTTP 下 | 原因 |
|---|---|---|
| 物品、位置、搜索、移动、标签、报告 | 可用 | |
| 从设备中选取照片和文件 | 可用 | |
| 导入（Homebox、CSV、Kept 导出文件） | 可用 | |
| 导入时打开导出文件中的机密 | 需要 HTTPS。普通 HTTP 下，导出文件的其余部分会在不含机密的情况下导入 | Kept：口令和机密值 |
| 不含机密值的导出 | 可用。每个机密值都会被略去并标记为已略去；导出文件可以照常导入 | 你自己的数据 |
| 设置机密值 | 可用 | |
| 显示机密值 | 需要 HTTPS | Kept：机密从不通过普通 HTTP 发送 |
| 含机密值的导出 | 需要 HTTPS | Kept：机密及其口令 |
| AI 应用（MCP）和 Home Assistant 的令牌 | 不能在浏览器中创建。请在服务器上创建：`kept admin token create`（[CLI](/zh/admin/cli/#从服务器生成令牌)） | Kept：令牌就是密钥 |
| 通过 OAuth 连接应用（连接器） | 需要 HTTPS | Kept：OAuth 需要安全地址 |
| 下载恢复工具包 | 不能在浏览器中下载。在服务器上运行：`kept admin recovery-kit`（[CLI](/zh/admin/cli/)） | Kept：它包含服务器的密钥 |
| 备份设置及其测试 | 需要 HTTPS，或在服务器的环境变量中设置（[配置](/zh/reference/configuration/)） | Kept：备份密码 |
| 通行密钥 | 需要 HTTPS | 浏览器：普通 HTTP 地址上不能使用通行密钥 |
| 相机、安装 Kept、离线使用、推送通知、位置 | 需要 HTTPS | 浏览器 |

普通 HTTP 下，登录有效期为 12 小时且不续期；HTTPS 下为 30 天。要更改这 12 小时，参见 [留在你的网络中](#留在你的网络中)。

首页上的“开始使用”会请实例管理员为 Kept 启用 HTTPS。如果你打算只在家庭网络中使用，选择 **仅在家庭网络内使用**，这一步就算完成。每个页面顶部的
HTTPS 提示条也可以关闭。

浏览器把 `localhost` 视为安全地址，但 Kept 以 `KEPT_PUBLIC_URL` 为准：只要它是
`http:`，上面列出的 Kept 自身的拒绝规则在 `localhost` 上同样适用。

## 留在你的网络中

运行 Kept 的人可以在服务器上更改两件事：通过普通 HTTP 登录的有效期，以及 Kept 响应哪些地址。两者都无法在应用中更改，管理员 → 状态 会显示当前生效的设置。

### 延长普通 HTTP 下的登录有效期

普通 HTTP 下，你每 12 小时需要重新登录一次。`.env` 中的 `KEPT_HTTP_SIGN_IN_DAYS` 把它改为相应的天数，1 到
30，使用时自动续期。7 适合家庭网络或 Tailscale：

```sh
KEPT_HTTP_SIGN_IN_DAYS=7
```

然后运行 `docker compose up -d`。在 Home Assistant 应用中，它是 **明文 http 登录有效期** 选项。

如果只通过更改 `KEPT_IMAGE` 从 1.14.4 升级，安装中仍是旧的 `compose.yaml`，它不会传递这个设置：请先
[下载新的文件](/zh/admin/upgrades/#需要新-composeyaml-的设置)。

**代价：** 在普通 HTTP 下，任何能看到流量的人都可以复制登录 cookie。
开启该设置后，被复制的 cookie 只要一直被使用就会一直有效，直到那台设备退出登录，或你的其他设备被退出登录。所以请只在你信任的网络中使用它，并在丢失设备时退出该设备的登录。

| | 未设置 | 已设置 |
|---|---|---|
| 普通 HTTP 下登录的有效期 | 12 小时 | 相应的天数 |
| 续期 | 否 | 每使用一天续期一次（设为 1 天时，过半天后续期） |
| HTTPS 下 | 30 天，自动续期 | 30 天，自动续期：该设置不起作用 |
| 普通 HTTP 下的机密和密钥 | 拒绝 | 拒绝 |
| 敏感操作 | 需要密码，或最近十分钟内登录过 | 相同；续期不算作登录 |
| 退出所有设备 | 结束所有登录 | 结束所有登录 |

其他任何值（0、31、`7d`）都会让 Kept 在启动时停止，并提示它接受的值。留空等同于不设置。

开启后，已有的登录会在下次使用时采用更长的有效期。关闭后，已有的登录按各自的时间到期，最长为它原来的有效期；要更早结束它们，请在管理员 → 用户 中使用 **退出所有设备**。

### 多个地址

Kept 只接受来自 `KEPT_PUBLIC_URL` 的登录和保存，所以访问同一个 Kept 的第二种方式，例如局域网名称之外的
Tailscale 名称，或名称之外的 IP，会提示“此 Kept 实例配置的地址为……”。
`KEPT_EXTRA_ADDRESSES` 列出其他地址，用逗号分隔，与浏览器显示的完全一致：

```sh
KEPT_PUBLIC_URL=http://kept.lan:8080
KEPT_EXTRA_ADDRESSES=http://192.0.2.20:8080,http://<machine>.<tailnet>.ts.net:8080
```

然后运行 `docker compose up -d`。在 Home Assistant 应用中，它是 **额外访问地址** 选项。在 HTTPS
下用法相同。

如果只通过更改 `KEPT_IMAGE` 从 1.14.4 升级，安装中仍是旧的 `compose.yaml`，它不会传递这个设置：请先
[下载新的文件](/zh/admin/upgrades/#需要新-composeyaml-的设置)。

| | `KEPT_PUBLIC_URL` | 额外地址 |
|---|---|---|
| 使用 Kept，用密码或一次性验证码登录 | 可以 | 可以 |
| 邮件链接或密码重置 | 在这里打开 | 在 `KEPT_PUBLIC_URL` 打开 |
| 通行密钥 | 可以，需 HTTPS | 不行；通行密钥属于某一个地址 |
| Google 和 OIDC 登录 | 可以 | 按钮会打开 `KEPT_PUBLIC_URL` |
| AI 应用（MCP、OAuth） | 可以 | 请在 `KEPT_PUBLIC_URL` 连接它们：`/mcp` 拒绝这个地址，OAuth 授权在这里也会被拒绝 |
| 链接、标签、二维码、邮件、日历订阅 | 指向这里 | 仍然指向 `KEPT_PUBLIC_URL` |

- **每个地址分别登录，并作为各自独立的应用安装，** 因为浏览器按地址保存 cookie
  和离线数据。在一个地址上退出登录，另一个仍保持登录；**退出所有设备** 会同时结束两者。推送通知（在 HTTPS
  允许的情况下）会在设备开启它们时所用的地址上打开。同一主机名上的两个端口共享 cookie：浏览器不会按端口区分保存它们。
- **邮件链接** 如果是在额外地址上请求的，会在 `KEPT_PUBLIC_URL` 打开并在那里让你登录，而不是在你请求的地址上。密码重置会在那里设置密码；之后请在你原来使用的地址上登录。如果你所在的位置无法访问
  `KEPT_PUBLIC_URL`，请使用密码。
- **通行密钥：** 请在 `KEPT_PUBLIC_URL` 添加和使用。额外地址会提供密码或邮件链接，并说明原因。
- **精确地址：** 协议、主机和端口，整体比较。`http://kept.lan` 不等于
  `http://kept.lan:8080`，`kept.lan.example.com` 也不等于 `kept.lan`。通配符、路径、登录信息，或混用
  `http` 和 `https`，都会让 Kept 在启动时停止，并提示是哪一项。留空等同于不设置。
- **转发头：** `Host` 和 `X-Forwarded-*` 不起任何作用，所以你的代理不会意外添加或移除地址。请让代理为你列出的每个地址都指向 Kept。

**代价：** 在列出的地址上提供的页面会被视为 Kept 本身，并且可以使用在那里打开它的人的登录状态。所以只列出能访问到这个 Kept 的地址，并且这些名称和 IP 都由你控制。

## 添加 HTTPS：首选 Tailscale

对一个家庭来说最省事：在运行 Kept 的机器上，以及每台使用它的手机和电脑上安装 Tailscale，为你的 tailnet
开启 HTTPS 证书，然后这样提供 Kept：

```sh
tailscale serve --bg 8080
```

之后 Kept 位于 `https://<machine>.<tailnet>.ts.net`，所用证书每台设备都已信任，在家或在外都能访问。把
`KEPT_PUBLIC_URL` 设为这个地址并重启 Kept。更多内容见
[为 Kept 启用 HTTPS](/zh/install/https/#tailscale)。

## 添加 HTTPS：使用自带证书颁发机构的 Caddy

没有 Tailscale 也没有公网域名时，Caddy 可以自己为家庭网络中的名称签发证书（`tls internal`）。这能用，但并不快捷：**每台打开 Kept
的设备都必须设置为信任 Caddy 的根证书**，一台一台地设置，家里每个人的设备都要。在设备信任它之前，浏览器会显示安全警告。

1. 选一个每台设备都能解析到这台机器的名称，例如 `kept.home.arpa`（在路由器上添加 DNS
   记录，或在每台设备的 hosts 文件中添加一条）。
2. 在 `.env` 中设置：

   ```sh
   KEPT_DOMAIN=kept.home.arpa
   KEPT_PUBLIC_URL=https://kept.home.arpa
   ```

3. Caddy 包含在 `compose.full.yaml` 中：下载它和 `docker/caddy/Caddyfile`，并在 `.env` 中设置
   `COMPOSE_FILE=compose.full.yaml`，方法同
   [为 Kept 启用 HTTPS](/zh/install/https/#compose-的-caddy-profile)。然后在 Caddyfile 中添加 `tls internal`：

   ```caddy
   {$KEPT_DOMAIN} {
   	tls internal
   	encode zstd gzip
   	reverse_proxy kept:8080
   }
   ```

4. 启动 Caddy，并从它的数据卷中复制出根证书：

   ```sh
   docker compose --profile https up -d
   docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./kept-root.crt
   ```

5. 在每台设备上安装并信任 `kept-root.crt`：
   - **iPhone 和 iPad：** 把它发送到设备上（AirDrop 或邮件），在设置 → 通用 → VPN 与设备管理
     中安装描述文件，然后在设置 → 通用 → 关于本机 → 证书信任设置 中为它开启完全信任。
   - **Android：** 在安全设置中把它安装为 CA 证书（菜单名称因厂商而异）。有些应用会忽略用户安装的证书。
   - **电脑：** 把它添加到系统的受信任证书中（Mac 上用钥匙串访问，Windows 上用证书管理器，Linux
     上用发行版的 CA 存储）。Firefox 可能有自己的证书列表。

Caddy 的根证书有效期为十年；用它签发的证书会自动续期。根证书的私钥保存在 `caddy-data`
卷中：任何复制了它的人，都能为你的设备现在信任的任何名称签发证书，所以请像保护密码一样保护这个卷。[mkcert](/zh/install/https/#只有你的设备信任的证书) 是同样的思路，只是换了一个工具。

## 在正确的地址打开 Kept

请在 `KEPT_PUBLIC_URL` 中的地址打开 Kept。如果在其他地址打开（例如 URL 写的是 `kept.home.arpa`，你却用机器的
IP 地址打开），登录页面会说明这个 Kept 配置的是哪个地址，并附上指向它的链接。
