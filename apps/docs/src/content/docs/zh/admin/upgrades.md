---
title: "升级与回滚"
description: "升级 Kept、升级前自动生成的快照、回退一个版本，以及 Postgres 主版本升级。"
sidebar:
  order: 5
---

## 升级

使用 Compose 时，把 `.env` 中的 `KEPT_IMAGE` 指向新版本，然后执行：

```sh
docker compose pull
docker compose up -d
```

如果是从源码检出自行构建：先 `git pull`，再 `docker build -t kept:local .`，然后在 `KEPT_IMAGE=kept:local` 下执行 `docker compose up -d`。

Kept 停止时，正在等待 AI 的助手回复、正在读取的照片或别名批次会被交回，而不是丢弃：新版本一运行就会接手，回复会从上一步继续。只有崩溃（容器被强制终止、主机断电）才会让这些工作搁置到其任务过期，回复最长约 15 分钟。`compose.yaml` 中的 `kept` 服务给 Kept 40 秒来停止（`stop_grace_period`），而不是 Docker 通常的 10 秒：其他工作（例如备份）可能需要最多 30 秒才能完成。如果你使用自己的 compose 文件，请加上同样的一行。

新版本也可能修改 `compose.yaml`，版本说明中会写明。下载该版本的文件覆盖你的文件（`curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v<version>/compose.yaml`，如果你用的是 `compose.full.yaml`，就下载那个）；`.env` 保持不变。

### 需要新 compose.yaml 的设置

`compose.yaml` 只把它列出的设置传给 Kept，其他的都不传。升级到 1.14.5 时如果只改了 `KEPT_IMAGE`，用的仍是 1.14.4 的文件，它不会传递 `KEPT_HTTP_SIGN_IN_DAYS` 或 `KEPT_EXTRA_ADDRESSES`，并且自己设置了 `KEPT_TRUSTED_PROXIES`。在你下载 1.14.5 的 `compose.yaml`（或 `compose.full.yaml`）并执行 `docker compose up -d` 之前，`.env` 中的这些行都不起作用。

### 在 管理员 → 备份 中设置的备份（1.14.9）

从 1.14.9 起，`compose.yaml` 会把数据库所有者的登录交给 `kept` 服务，夜间备份需要它，因此存储桶或 SFTP 目标在 管理员 → 备份 中设置即可，无需其他改动。下载 1.14.9 的 `compose.yaml`（或 `compose.full.yaml`）即可获得它（见[上文](#需要新-composeyaml-的设置)）；在此之前，管理员 → 备份 会显示“备份暂时无法运行”。之前为备份添加所有者登录的 `compose.override.yaml` 可以删掉（留着也无妨）；其中的目录挂载需要保留。

### Caddy 和 Ollama 移到了 compose.full.yaml

从 1.14.5 起，`compose.yaml` 只运行 Kept 及其数据库。Caddy（`https` profile）、Ollama（`ollama` profile）以及注释掉的拆分部署都放在 `compose.full.yaml` 中：它就是同一个文件再加上这些内容。**如果你使用 Caddy 或 Ollama**，请改为下载 `compose.full.yaml`，并在 `.env` 中设置 `COMPOSE_FILE=compose.full.yaml`：

```sh
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v<version>/compose.full.yaml
echo COMPOSE_FILE=compose.full.yaml >> .env
docker compose --profile https up -d   # the profiles you use: https, ollama or both
```

否则，下一次下载 `compose.yaml` 时就会去掉 Caddy：Compose 会把它的容器视为孤立容器，一旦它被移除，Kept 就只剩下普通 http。Kept 的服务、网络和卷（`caddy-data` 中 Caddy 的证书，`ollama` 中的模型）在两个文件中完全相同，所以不会丢失任何内容。不使用 Caddy 或 Ollama 时，什么都不会变。

**位于你自己的代理之后时**，从 1.14.5 起，`.env` 中的 `KEPT_TRUSTED_PROXIES` 才会传到 Kept。之前，`compose.yaml` 自己设置了这个值，所以 `.env` 中的那一行会被忽略，所有访问者共用代理的登录限制。`.env` 中已有的值，在你下载 1.14.5 的 `compose.yaml` 后生效（见[上文](#需要新-composeyaml-的设置)）；写在 `compose.override.yaml` 中的值可以移到 `.env`。使用 `compose.full.yaml` 的 Caddy 时，请留空，或在列表中保留 `172.29.72.200`（见[反向代理](/zh/install/reverse-proxy/#信任代理且只信任代理)）。

### 登录链接（1.14.0）

1.14.0 把 Kept 升级到 better-auth 1.7.13，修复了一个安全公告中的问题：OAuth 登录的 state 可能被当作魔法链接，用来以他人身份登录（GHSA-965c-763c-88jm）。升级前发出的魔法链接邮件，或升级前开始的 Google 或 OIDC 登录，都将失效：请重新申请链接，或重新登录。

### 无需克隆仓库的安装（1.13.0）

从 1.13.0 起，`compose.yaml` 不再需要仓库副本，也不需要数据库密码：一个一次性的 `bootstrap` 服务会在每次启动时创建登录。之前完成的安装照常运行：`.env` 中的五行 `KEPT_DB_*_PASSWORD` 会按原样使用（见 [1.13.0 之前的安装](/zh/install/compose/#1130-之前的安装)）。有两点需要知道：`KEPT_IMAGE` 为空时不再构建源码检出（而是运行 `compose.yaml` 指定的版本），并且一旦 `.env` 中不再保存所有者密码，就会从 `kept-owner` 卷读取它（见[所有者登录](/zh/admin/backups/#所有者登录)）。

一次性的 `migrate` 服务会先运行 `kept migrate`：迁移在新版本处理任何请求之前，**在数据库锁下只执行一次**。Kept 的迁移只做添加（删除或重命名列、表要跨两个版本完成），所以上一个版本仍能在新的数据库结构上运行，这正是能够回退的原因。

升级主版本（`1.x` 到 `2.0`）前，请先阅读版本说明。

### 镜像地址变更（1.8.0）

从 1.8.0 起，镜像是 `ghcr.io/keptinventory/kept`，chart 是 `oci://ghcr.io/keptinventory/charts/kept`。1.7.1 及之前的版本仍在 `ghcr.io/ibrahimroshdy/kept`，那里不会再有新版本。升级时，把镜像名改一次即可：

- Compose：`KEPT_IMAGE=ghcr.io/keptinventory/kept:1.8.0`。
- Helm：`image.repository: ghcr.io/keptinventory/kept`，或从新地址安装 chart。

签名密钥没有变，所以 `cosign verify --key cosign.pub ghcr.io/keptinventory/kept:<version>` 照常可用（见[验证版本](/zh/admin/verify-release/)）。

### 得知新版本

Kept 可以检查新版本，此功能**默认关闭**。开启后，它每天一次，以及每次升级后一次，向 GitHub 查询构建其镜像的仓库的最新版本，除请求本身外不发送任何内容（不发送版本号，也不发送实例标识）。不会下载或安装任何东西。`KEPT_UPDATE_CHECK=true` 会开启并锁定它；`false` 会将其锁定为关闭。

开关在 管理员 → 注册 中的“新版本”下。有更新的版本时，管理员 → 状态 会显示“Kept X 现已可用”，其中的 **立即检查** 会马上查询。升级后，这条通知会立即消失，Kept 会在一小时内再次查询。

## 每次升级前的快照

当 `kept migrate` 在已有数据的数据库上发现待执行的迁移，并且配置了备份目标时，它会先生成一个只含数据库的 restic 快照，标签为 `pre_upgrade`。**如果快照失败，就不执行任何迁移**，命令会停止并给出原因。最近 3 个升级前快照会被保留。

- 没有备份目标时：Kept 仍会迁移，在日志中醒目地记录下来，并且在下一次成功备份前，管理员 → 状态 会显示它是“未先备份就升级”的。
- `KEPT_UPGRADE_SNAPSHOT=off`（或 `kept migrate --skip-snapshot`）会有意跳过快照。
- [Home Assistant 应用](/zh/install/home-assistant/)从不生成这个快照：更新前 Home Assistant 的备份就是回退的途径。
- 全新的数据库从不生成这个快照。

要让它生效，`migrate` 服务除了所有者登录，还需要密钥和备份设置。Compose 文件会把这三样都交给它；目录目标还需要在 `migrate` 上挂载（见[备份](/zh/admin/backups/#开启备份)）。

## 回退一个版本

要回滚，就再次运行上一个版本的镜像：把 `KEPT_IMAGE` 改回旧标签，然后执行 `docker compose up -d`。没有降级迁移；上一个版本直接在较新的数据库结构上运行。

Kept 会在数据库中记录每个版本的迁移，并在启动时检查：

- 数据库比镜像**领先一个版本**：Kept 正常启动，管理员 → 状态 会显示它是从 X 回滚的；
- 领先**超过一个**版本，或者领先的迁移不属于任何已记录的版本：Kept 拒绝启动（`downgrade_refused`），并给出两个版本号。这时应改为[恢复](/zh/admin/restore/)升级前的快照。`KEPT_ALLOW_DOWNGRADE=1` 会强制启动，此强制操作会被审计。

从 1.14.4 回退到 1.14.3：1.14.3 的平面地图最小尺寸为 1 m。边长不足 1 m 的房间会保持原尺寸，直到有人在 **调整布局** 中点 **完成**，这时会按 1 m 保存（或者，如果这样会与相邻房间重叠，就会拒绝保存）。要保留这些尺寸，请在回到 1.14.4 之前不要调整地图布局。

从 1.14.15 回退到 1.14.14：1.14.14 只认识六种渠道，没有 Discord 和 Slack。它的 **设置 → 我 → 通知** 无法显示 Discord 或 Slack 渠道，所以有这类渠道的人打不开这个页面，这些渠道也不会发送任何内容。回退之前，请每个人先在那里删除自己的 Discord 和 Slack 渠道；回到 1.14.15 后可以重新添加。

## Postgres 主版本升级

Kept 的 Compose 文件按摘要固定了 Postgres 18，其依赖更新从不提议主版本升级。新的主版本需要**导出再恢复**，绝不是在现有卷上改个标签（一个主版本的数据文件无法在另一个主版本中打开）：

1. 生成一次备份并等它完成：`docker compose run --rm --no-deps --entrypoint kept kept admin backup`。
2. 停止 Kept：`docker compose stop kept`。
3. 把 `db` 镜像改为新的主版本，并使用一个**新**卷（在 `compose.yaml` 中重命名 `kept-db`，或把旧卷挪开）；在完成之前保留旧卷。
4. `docker compose up -d db`：初始化脚本会在空数据库中创建角色和扩展。
5. 把备份[恢复](/zh/admin/restore/#服务器丢失之后)进去，然后执行 `docker compose up -d`。

Kept 的镜像带有它所支持的 Postgres 主版本的客户端工具，恢复时会检查它们与服务器的版本是否一致。
