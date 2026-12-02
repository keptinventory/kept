---
title: 使用 Docker Compose 安装
description: 在你自己的服务器或家庭实验室上用 Docker Compose 运行 Kept 和它的 Postgres，首次登录，并保管好密钥。
sidebar:
  order: 1
---

Docker Compose 是在一台机器上运行 Kept 的方式：Kept 本身，加上带 pgvector 的 Postgres 18。用于 HTTPS 的
Caddy 和用于本地 AI 的 Ollama 在第二个文件里（[Caddy 和 Ollama](#caddy-和-ollama)）。你需要带 Compose
插件的 Docker。已在一台 1 GB 内存、单核 CPU 的机器上测试；Kept 和它的数据库占用其中约 200–400 MB
（[测试了什么](/zh/install/hardware/)）。

四步完成，不需要仓库副本，也不需要自己设置密码：

```sh
mkdir kept && cd kept
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v1.14.9/compose.yaml
docker compose run --rm init
docker compose up -d
```

`compose.yaml` 可以单独使用，所以也能直接粘贴到 Portainer、Dockge 等工具中（参见
[不用终端](#不用终端)）。

:::note[镜像]
版本发布到 `ghcr.io/keptinventory/kept`，标签为 `1`、`1.2` 和 `1.2.3`，从不使用
`latest`；`1.0.0` 是第一个签名的版本。相同的镜像以相同的密钥签名，也发布在 Docker Hub 上，名为
`keptinventory/kept`。`compose.yaml` 运行与它一同发布的版本，除非 `.env` 中的 `KEPT_IMAGE`
指定了另一个；`init` 会把它运行时的版本写在那里。
如果愿意，可以先 [验证它](/zh/admin/verify-release/)。要运行你自己构建的镜像，在代码检出目录中运行：
`docker build -t kept:local .`，并设置 `KEPT_IMAGE=kept:local`。
:::

## 运行了什么

| 服务 | 运行方式 |
|---|---|
| `db` | Postgres，持续运行 |
| `kept` | Kept，监听 8080 端口，持续运行 |
| `bootstrap` | 每次启动时运行一次后退出：创建数据库登录角色和扩展 |
| `migrate` | 每次启动时运行一次后退出：执行数据库迁移 |
| `init` | 仅在你运行它时（`docker compose run --rm init`）：写入 `.env` |

## Caddy 和 Ollama

`compose.yaml` 只运行 Kept。`compose.full.yaml` 是同一个文件，另外加上用于 HTTPS 的 Caddy（`https`
profile）、用于本地 AI 的 Ollama（`ollama` profile），以及已注释掉的 web 与 worker 分离部署。它同样可以单独使用。要改用它：

```sh
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v1.14.9/compose.full.yaml
docker compose -f compose.full.yaml run --rm init
echo COMPOSE_FILE=compose.full.yaml >> .env
docker compose up -d
```

`.env` 中有 `COMPOSE_FILE` 后，直接运行 `docker compose` 就会读取 `compose.full.yaml`，所以本文档中的所有命令都可以照原样使用。两个文件中
Kept 的服务、网络和卷完全相同：安装可以随时切换，数据保持不变。

## 1. 写入 `.env`

```sh
docker compose run --rm init
```

`init` 会询问 **你打开 Kept 的地址**，例如 `http://kept.home.arpa:8080` 或
`https://kept.example.org`。链接、打印标签上的二维码以及同站检查都基于这个地址生成，所以它必须与浏览器显示的完全一致，而且不应更改：**请使用域名而不是
IP 地址。** 家用路由器某天可能给这台机器分配新地址，你打印的标签就会失效。请在路由器的 DNS
或每台设备的 hosts 文件中设置这个名称。如果你确认，IP 地址也能用。

然后它会在 `compose.yaml` 旁边写入 `.env`，其中包含该地址（`KEPT_PUBLIC_URL`）、端口
（`KEPT_HTTP_PORT`，取自 `http://` 地址）、镜像和一个设置码（`KEPT_SETUP_CODE`），并显示设置码。`.env`
不包含任何密码，且只有你能读取。要更改地址，再次运行 `init`：它会更新这几行，并保留你添加的其他内容。没有交互式终端时，在命令行中给出地址：`docker compose run --rm init --url http://kept.home.arpa:8080`。

其余都是可选的；`compose.env.example` 和
[配置参考](/zh/reference/configuration/) 说明了每个变量的作用。

## 2. 启动

```sh
docker compose up -d
```

Compose 先启动数据库并等待它就绪。然后：

- **`bootstrap`**（一次性，`kept bootstrap`）创建 Kept 的四个数据库登录角色，以及
  `pg_trgm`、`unaccent` 和 `vector` 扩展。首次启动时，它把每个登录角色的密码生成到一个卷中；每次启动时，它都把每个登录角色的密码设为该值，所以
  Postgres 和 Kept 始终一致。
- **`migrate`**（一次性，`kept migrate`）在锁的保护下执行一次数据库迁移。
- **Kept** 在 8080 端口启动（`KEPT_HTTP_PORT` 可更改主机端口）。

## 3. 完成设置

打开该地址，输入 `init` 显示的设置码，并创建第一个账号：它会成为实例管理员。Kept
首次启动时也会在日志中打印设置码：

```sh
docker compose logs kept | grep "KEPT SETUP CODE"
```

设置码丢失后，可以这样重新签发：

```sh
docker compose run --rm migrate admin setup-code
```

输错设置码会被锁定一段时间，按地址锁定，也按整个实例锁定。如果 Kept 位于它不信任的代理之后，所有人共用代理的地址；参见
[反向代理](/zh/install/reverse-proxy/)。

## 4. 保管好密钥

首次启动时，如果没有设置 `KEPT_SECRET_KEY` 和 `KEPT_AUTH_SECRET`，Kept 会把两者都生成到
`kept-config` 卷中，并在日志中用一行说明位置。secret key 加密每一个机密值（AI
密钥、你存放在 Kept 中的密码）：**除非你同时拥有这个密钥，否则备份能恢复除这些值以外的所有内容。**

打印这些密钥，并把它们存放在这台服务器以外的地方，例如密码管理器：

```sh
docker compose exec kept kept admin recovery-kit
```

管理员 → 状态 会要求你确认恢复工具包，Kept 在保存第一个机密值、AI 密钥或备份设置之前要求完成确认。参见 [恢复工具包](/zh/admin/recovery-kit/)。

## 5. 下一步

- [为 Kept 启用 HTTPS](/zh/install/https/)：相机、安装应用、推送通知和位置只能在 HTTPS 下使用。
- [设置备份](/zh/admin/backups/)。
- 邮件：设置 `KEPT_SMTP_URL`（`smtp://` 或 `smtps://`，含凭据）和 `KEPT_SMTP_FROM`，用于通过邮件发送密码重置、邀请和提醒。没有它们时，提醒只会在应用内送达，管理员 → 状态 会显示邮件未配置。

## Compose 创建了什么

| 卷 | 内容 | 需要备份吗？ |
|---|---|---|
| `kept-db` | Postgres 数据库 | 通过 Kept 的备份，切勿在运行时直接复制这个卷 |
| `kept-data` | 上传的文件（`KEPT_STORAGE=local` 时，即默认值） | 通过 Kept 的备份 |
| `kept-config` | 生成的 `KEPT_SECRET_KEY` 和 `KEPT_AUTH_SECRET`，以及 `kept_app`、`kept_auth` 和 `kept_system` 登录角色的密码 | 保管好恢复工具包；密码丢失后会重新生成 |
| `kept-owner` | `kept_owner` 登录角色的密码 | 不需要；丢失后会重新生成 |
| `caddy-data`、`caddy-config` | Caddy 的证书（`compose.full.yaml` 的 `https` profile） | 不需要；Caddy 会重新获取 |

数据库的超级用户没有任何人需要知道的密码：只能从数据库容器内部访问它，即
`docker compose exec db psql -U postgres`，以及共享该容器网络的 bootstrap。通过网络连接时，每个登录角色都需要密码。切勿发布
`db` 服务的端口（不要给它加 `ports:`）：Kept 通过 compose 网络访问它。

Kept 的容器以非 root 用户（uid 10001）运行，根文件系统只读，去掉了所有 Linux
capability，并设置了 `no-new-privileges`。`migrate` 和 `kept` 服务持有数据库所有者的登录角色，其密码从
`kept-owner` 卷只读读取，从不放在 `kept-config` 中：`kept`
负责运行每晚备份（[所有者登录角色](/zh/admin/backups/#所有者登录)）。1.13.0 之前的安装如果在 `.env` 中有
`KEPT_DB_OWNER_PASSWORD`，这个密码则位于 `kept` 容器的环境变量中（`docker inspect` 能看到）。`init`
是非 root 规则的唯一例外：它以 root 运行，没有网络，只有在你的文件夹中创建 `.env` 并把它交给你所需的
capability，完成后即退出。

## 不用终端

Portainer、Dockge 等工具可以直接使用 `compose.yaml`（或 `compose.full.yaml`）。它们不会运行 `init`，所以请在它们的环境变量编辑器中设置两个变量：`KEPT_PUBLIC_URL`（地址，同上）和
`KEPT_SETUP_CODE`（六个字符，取自 0–9 和 A–Z，不含 I、L、O 和 U，例如 `KPT-2X9`；也可以留空，从 Kept
的日志中读取设置码）。如果工具没有固定版本，请把 `KEPT_IMAGE` 固定到某个版本。

## 1.13.0 之前的安装

使用仓库副本完成的安装，`.env` 中有五行 `KEPT_DB_*_PASSWORD`。
在这个 `compose.yaml` 下，它们会按原样使用，不会生成任何密码：更新代码检出（或把新的 `compose.yaml`
下载到旧的 `.env` 旁边）并运行 `docker compose up -d`。之后删除这几行，或用 `init` 重新写入
`.env`，也是安全的：下次启动会生成新密码并设置到 Postgres 中。以前，`KEPT_IMAGE` 为空表示构建代码检出；现在它运行
`compose.yaml` 指定的版本，所以如果你自己构建镜像，请设置 `KEPT_IMAGE=kept:local`。

## 分开运行 web 和 worker

一个容器同时提供 web 应用并运行后台任务（`KEPT_ROLE=all`，默认值）。要把它们分开，在一个
`KEPT_ROLE=web` 的 Kept 服务旁边再运行一个 `KEPT_ROLE=worker` 的服务。worker 不提供 HTTP；镜像的健康检查会根据
`KEPT_ROLE` 改为检查 worker 的任务循环，所以两者都不需要覆盖配置（`compose.full.yaml` 中有这两个已注释掉的服务）。worker
负责运行每晚备份，所以需要所有者登录角色和目录备份目标挂载的是它。
