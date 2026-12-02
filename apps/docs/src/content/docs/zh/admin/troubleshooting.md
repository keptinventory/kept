---
title: 故障排查
description: Kept 服务器真实会出现的故障、每种故障的原因和修复方法。
---

每一条都包括症状、原因和修复方法。命令以 Docker Compose 为准；使用 Helm 时，
同样的检查适用于各个 pod。

## 先看一看

- **管理员 → 状态** 本身就能指出大多数问题：邮件、失败的后台任务、提醒
  扫描、备份和恢复演练、磁盘、版本及其迁移、HTTPS。
- **日志：** `docker compose logs kept` 和 `docker compose logs migrate`。`KEPT_LOG_FORMAT=pretty`
  让日志便于直接阅读；`KEPT_LOG_LEVEL`（默认 `info`）设置日志级别。
- **请求 id：** 每个响应都带有 `x-request-id`；在日志中搜索它，就能找到与某份问题报告对应的
  那一行。
- **探针：** `/healthz`（进程在提供 HTTP 服务）、`/readyz`（两个数据库连接都
  有响应）、`/version`（版本、提交、源码）。见[监控](/zh/admin/observability/)。
- **可以运行的检查：** `kept admin backup verify`、`kept admin storage verify --store local`
  （或 `s3`）以及 `kept admin config`（[命令行工具](/zh/admin/cli/)）。

## `docker compose up` 停在 `bootstrap` 服务

**原因：** 一次性的 `bootstrap`（`kept bootstrap`）无法设置数据库登录。它的日志
会说明原因：`docker compose logs bootstrap`。常见的有：镜像早于 1.13.0，没有
`bootstrap` 命令（把 `KEPT_IMAGE` 设为 1.13.0 或更高版本）；或者数据库的回环连接被设置为
需要密码，而 `.env` 中的 `KEPT_DB_SUPERUSER_PASSWORD` 不是那个密码。

**修复：** 按日志行指出的问题修正，然后再次运行 `docker compose up -d`；bootstrap 可以
安全地运行任意多次。

## Kept 启动时退出，显示 `kept: invalid environment: …` 或其他 `kept:` 开头的行

**原因：** 环境变量在任何组件启动之前就会被检查，发现的第一个问题会让
进程停止，并输出一行指出它。常见的有：

| 那一行写的是 | 修复 |
|---|---|
| `kept: invalid environment: KEPT_PUBLIC_URL` | 设置地址：`docker compose run --rm init`（[安装](/zh/install/compose/#1-写入-env)） |
| `KEPT_DATABASE_URL has no password, and KEPT_DB_APP_PASSWORD_FILE: … does not exist` | bootstrap 还没运行：用 `docker compose up -d` 启动（它会先运行 bootstrap），而不是只运行 `docker compose up kept` |
| `KEPT_SECRET_KEY and KEPT_AUTH_SECRET are set together or not at all` | 两个都设置，或者两个都不设置，以使用配置卷中自动生成的那一对 |
| `<path>/secrets.json exists but …; fix or restore it` | 自动生成的密钥文件已损坏：从[恢复工具包](/zh/admin/recovery-kit/)中放回密钥 |
| `KEPT_BACKUP_DIR is inside KEPT_DATA_DIR …` | 把备份指向另一块磁盘 |
| `a backup target is set, and the nightly backup dumps the database as kept_owner …` | 给后台进程设置 `KEPT_OWNER_DATABASE_URL`（[所有者登录信息](/zh/admin/backups/#所有者登录)） |
| `set one backup target, not …` | 在 `KEPT_BACKUP_DIR`、`KEPT_BACKUP_S3_BUCKET`、`KEPT_BACKUP_SFTP` 中只保留一个 |
| `KEPT_STORAGE=s3 needs …` | 添加它列出的 S3 设置（[存储](/zh/admin/storage/)） |
| `KEPT_OIDC_ISSUER is set without KEPT_OIDC_CLIENT_ID` | 添加 client id，或取消设置 issuer |

所有变量都在[配置参考](/zh/reference/configuration/)中。

## 修改了 `.env` 中的数据库密码，之后什么都连不上

**原因：** 使用 Kept 1.13.0 的 `compose.yaml` 时，这个问题会自行修复：每次 `docker compose up -d`，
bootstrap 都会把每个登录的密码设为 `.env`（或其指向的文件）中的密码。只有使用
较旧的 `compose.yaml` 时才会出现，它只在首次创建 `kept-db` 卷时设置一次密码。

**修复：** 使用当前的 `compose.yaml` 并运行 `docker compose up -d`。如果使用旧版本，请在 Postgres 中把
该角色的密码改成一致的，然后重启：

```sh
docker compose exec db psql -U postgres -c "ALTER ROLE kept_app PASSWORD '<the new password>'"
```

（角色为 `kept_owner`、`kept_app`、`kept_auth` 或 `kept_system`，与变量对应。）

## `/readyz` 返回 503

**原因：** 网页端的两个数据库连接之一（`app` 和 `system`，在响应体中显示为 `false` 的那个）
无法执行查询。日志中有 `readiness check failed`。启动时，Kept 会等待仍在启动中的数据库
约两分钟，然后才放弃。

**修复：** 检查 `docker compose ps db` 是否健康，以及标为 `false` 的那个登录的密码
是否正确（见上文）。使用托管 Postgres 时，检查四个登录是否都存在
（[托管 Postgres](/zh/install/managed-postgres/#四个登录角色)）。

## “This Kept is set up for …”或“The request did not come from this site.”

- **应用中：** “此 Kept 实例配置的地址为 *地址*。请从该地址打开。”，出现在登录页面，或者在保存被拒绝时
  以横条形式显示在应用上方。
- **API：** 403，“The request did not come from this site.”

**原因：** 携带 Kept cookie 的写入请求必须来自与
`KEPT_PUBLIC_URL` 或 `KEPT_EXTRA_ADDRESSES` 之一完全相同的源：协议、主机和端口。Kept 把它与浏览器的 `Origin` 请求头比较，
也就是地址栏中的地址；中间的反向代理不会改变它。用其他地址打开 Kept
（用 IP 而不是域名、用 `http` 而不是 `https`、不同的端口、代理的内部地址）会让每次写入都返回 403。
链接、二维码和邀请邮件也都根据同一个值生成，通行密钥也注册在它的主机名下。

**修复：** 把 `KEPT_PUBLIC_URL` 设为与浏览器地址栏显示的完全一致，重启，并且
始终从那个地址打开 Kept。如果你确实通过两个真实地址访问 Kept，例如局域网域名和
Tailscale 域名，请把其他地址列在 `KEPT_EXTRA_ADDRESSES` 中
（[不止一个地址](/zh/install/home-network/#多个地址)）。

## 升级后 Kept 无法启动，`migrate` 以错误退出

**原因：** `kept` 服务只在 `migrate` 成功后才启动。在迁移一个有数据的数据库之前，
如果设置了备份目标，`kept migrate` 会先拍一个升级前快照；**如果
快照失败，就不会执行任何迁移**，并会带着原因退出
（[升级](/zh/admin/upgrades/#每次升级前的快照)）。

**修复：** 查看 `docker compose logs migrate`，修好备份（目标、密码、`migrate` 上的挂载），
然后再次运行 `docker compose up -d`。如果有意不拍快照就升级，请在那次运行时设置
`KEPT_UPGRADE_SNAPSHOT=off`。

## Kept 拒绝启动，显示 `downgrade_refused`

**原因：** 镜像比数据库旧了不止一个版本（或者数据库中有任何已记录版本都没有创建过的
迁移）。允许回退一个版本；更多则不行。

**修复：** 重新运行较新的版本，或者[恢复](/zh/admin/restore/)旧版本拍下的
升级前快照。`KEPT_ALLOW_DOWNGRADE=1` 会强制启动并记入审计日志；只有在某个
版本的发布说明要求时才使用它（[回退一个版本](/zh/admin/upgrades/#回退一个版本)）。

## 设置码丢失，或设置被锁定

**原因：** 设置码只打印一次，由创建它的进程打印。输错设置码会锁定
发送它的地址，多次输错会锁定整个实例。

**修复：** `docker compose run --rm migrate admin setup-code` 会签发一个新设置码，并解除
整个实例范围的锁定；按地址的锁定会自行解除。如果所有人同时被锁定，
请看下一条。

## 所有人都撞上同样的登录限制

**原因：** 在反向代理后面，除非代理在 `KEPT_TRUSTED_PROXIES` 中，否则 Kept 看到的每个访问者
都是代理的地址，所以所有人共享同一组限制。

**修复：** 把 Kept 看到的代理地址列在 `KEPT_TRUSTED_PROXIES` 中
（[反向代理](/zh/install/reverse-proxy/#信任代理且只信任代理)）。

## 上传失败，或大照片始终传不上来

**原因：** Kept 会以 413 拒绝超过 `KEPT_MAX_FILE_MB`（默认 25 MB）的文件。前面的
代理往往有自己更小的请求体限制，会先失败。

**修复：** 把代理的限制提高到至少 `KEPT_MAX_FILE_MB`
（[允许上传通过](/zh/install/reverse-proxy/#允许上传通过)）。

## 手机上相机、安装、推送或定位不可用

**原因：** 手机只在安全源上允许这些功能；通过明文 HTTP 访问的局域网地址不算。
在 HTTP 下，Kept 还会拒绝显示机密值、导出、访问令牌、OAuth 连接、
恢复工具包下载和备份设置。

**修复：** [为 Kept 启用 HTTPS](/zh/install/https/)，并把 `KEPT_PUBLIC_URL` 设为 `https://` 地址。

## 保存 AI 服务商或 webhook 失败：“That address is on a private network.”

**原因：** 发往内网、回环和保留地址的出站请求会被拒绝
（`private_address`）。你自己网络中的服务商，包括 Compose 中的 `http://ollama:11434/v1`，
都会解析到这类地址。

**修复：** 实例管理员开启 **管理员 → 设置 → 允许内网地址**。见
[安全模型](/zh/admin/security-model/#出站请求ssrf)。

## 收不到邮件

**原因：** 没有 `KEPT_SMTP_URL` 和 `KEPT_SMTP_FROM` 时，邮件只会被记录为待发送，管理员 →
状态 会显示邮件服务未配置。

**修复：** 两者都设置好并重启（[安装](/zh/install/compose/#5-下一步)）。

## 备份没有运行，或触发了“Backup stale”告警

**原因：** 通常是以下之一：没有备份目标或没有密码（不存在未加密的备份）；后台进程
没有 `KEPT_OWNER_DATABASE_URL`（管理员 → 备份 显示“备份暂时无法运行”；属于较旧的
`compose.yaml`）；目录型备份目标没有挂载到容器上；或者该目录不归 Kept 的用户所有
（uid 10001）。

**修复：** 按照[备份](/zh/admin/backups/#开启备份)操作，然后手动运行一次，看看它的
输出：

```sh
docker compose run --rm --no-deps --entrypoint kept kept admin backup
```

遇到警告时它以 1 退出，并写明警告名称：

| 警告 | 含义及处理方法 |
|---|---|
| `backup_suspicious_size` | 比上一次成功的备份小得多；如果数据确实变少了，运行 `kept admin backup --accept-size` |
| `files_unreadable` | restic 无法读取某些文件；检查数据卷的权限 |
| `blob_checksum_mismatch` | 某个已存储的文件与其 SHA-256 不再一致；检查磁盘 |
| `readable_incomplete` | 某个空间的可读副本生成失败；日志会写明是哪个 |

崩溃后，残留的 restic 锁可能阻止每次运行：`kept admin backup unlock` 会移除它
（备份运行期间它会拒绝执行）。

## 恢复拒绝开始

**原因：** Kept 只会恢复到一个**空的**数据库中，并会检查 `pg_restore` 与
服务器的 Postgres 主版本是否一致，以及所需扩展是否存在。

**修复：** 按照[恢复](/zh/admin/restore/#恢复)中的说明，新建一个带有这些扩展的空数据库；
绝不要把恢复指向正在使用的数据库。

## 恢复后，机密值和 AI 密钥无法读取

**原因：** 它们用 `KEPT_SECRET_KEY` 封存，而这个密钥不在备份中。

**修复：** 把恢复工具包中的密钥写进 `.env`（如果工具包列出了 `KEPT_SECRET_KEY_VERSION` 和
`KEPT_SECRET_KEYS_RETIRED`，也一并写入）并重启。如果工具包列出了已停用的密钥，请在 Kept 启动后运行
`kept admin rotate-key --resume`。没有这个密钥，这些值就永久丢失了。

## `kept admin` 提示 `KEPT_OWNER_DATABASE_URL … is required`

**原因：** 大多数管理命令需要数据库所有者的登录信息，`migrate` 服务持有它，
1.14.9 的 `compose.yaml` 中的 `kept` 服务也持有它。

**修复：** 以 `docker compose run --rm migrate admin <command>` 的方式运行它们，或者下载此版本的
`compose.yaml`，它为 `kept` 服务提供所有者登录信息，供 `rotate-key`、`backup`、
`restore` 和 `export` 使用（[命令行工具](/zh/admin/cli/#在-compose-下运行)）。

## 只运行后台进程的容器状态为 unhealthy

**原因：** 设置 `KEPT_ROLE=worker` 时，健康检查读取任务循环会 touch 的那个文件
（`/tmp/kept-worker-alive`）；当循环超过两分钟没有轮询数据库时，检查就会失败。

**修复：** 检查后台进程的日志及其数据库连接；与 `/readyz` 相同的数据库检查
同样适用。

## 仍然解决不了

提交一个 issue，附上 `/version` 中的版本、Kept 的运行方式，以及相关的日志行（去掉
任何私密内容）。安全问题请改走私密漏洞报告
（[安全模型](/zh/admin/security-model/#报告漏洞)）。
