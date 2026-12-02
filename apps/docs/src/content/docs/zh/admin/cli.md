---
title: 运维命令行工具
description: kept migrate 和 kept admin：每条命令做什么，以及如何在 Compose 下运行。
sidebar:
  order: 7
---

镜像里带有一个供服务器运维者使用的 `kept` 命令：迁移、没人能登录时的恢复入口、密钥、备份。
`kept admin --help` 会列出全部命令；每条会改动内容的命令都会记入审计日志，被影响账号的本人会收到邮件通知。

## 在 Compose 下运行

大多数命令需要数据库**所有者**的登录信息（`KEPT_OWNER_DATABASE_URL`）。一次性的
`migrate` 服务持有它，1.14.9 的 `compose.yaml` 中的 `kept` 服务也持有它（用于每晚备份）。
`migrate` 的入口点是 `kept`，所以：

```sh
docker compose run --rm migrate admin <command>
```

有两类命令改为需要正在提供服务的容器的卷：

- `recovery-kit` 从配置卷读取密钥，即使没有数据库也能把它们打印出来：
  `docker compose exec kept kept admin recovery-kit`。有了所有者登录信息（1.14.9 的
  `compose.yaml`），它还会包含备份仓库、仓库密码和访问凭据。
- `token create` 需要密钥和服务用的登录信息，`kept` 容器里都有：
  `docker compose exec kept kept admin token create …`（[见下文](#从服务器生成令牌)）。
- `rotate-key`、`backup`、`restore` 和 `export` 除了所有者登录信息，还需要密钥或文件，
  `kept` 服务都具备（[所有者登录信息](/zh/admin/backups/#所有者登录)）。请在一次性容器中运行它们：
  `docker compose run --rm --no-deps --entrypoint kept kept admin <command>`。

## 命令

| 命令 | 作用 |
|---|---|
| `kept migrate` | 在数据库锁下执行一次待执行的迁移（`migrate` 服务每次启动都会运行它）。 |
| `kept admin setup-code` | 在初始设置尚未完成时重新签发首次设置码，并解除整个实例范围的锁定。 |
| `kept admin reset-password <login>` | 一次性密码重置码，有效期一小时；会让该账号在所有设备上退出登录。 |
| `kept admin disable-user <login>` / `enable-user <login>` | 禁止某个账号登录（并结束其会话），或重新允许其登录。 |
| `kept admin transfer-ownership <locationId> <toUserId>` | 把一个空间交给另一位所有者；原所有者成为该空间的管理员。 |
| `kept admin recovery-kit [--format text\|html] [--out <file>]` | 要保存在服务器之外的恢复工具包：密钥、备份仓库及其凭据、恢复步骤。见[恢复工具包](/zh/admin/recovery-kit/)。 |
| `kept admin token create --user <login> --scope read\|write --name <name>` | 供 MCP 客户端和 Home Assistant 使用的个人令牌，只打印一次；可选 `--expires <days>`、`--location <id or name>`（可重复）、`--confirm-cross-location`。自 1.13.0 起。见[从服务器生成令牌](#从服务器生成令牌)。 |
| `kept admin gen-key` | 打印一个新密钥，用于自行设置 `KEPT_SECRET_KEY` 或 `KEPT_AUTH_SECRET`。 |
| `kept admin rotate-key` | 启用一个新的密钥，并用它重新封装每一个已存储的机密。`--resume` 完成一次中断的轮换；`--drop <version>` 删除一个已停用且不再被使用的密钥。 |
| `kept admin backup` | 立即备份（一个 restic 快照）；`--list` 列出快照以及更早的 restic 之前的备份；`--accept-size` 把一个小得多的备份接受为新的正常大小。见[备份](/zh/admin/backups/)。 |
| `kept admin backup verify` | 检查备份仓库；`--read-data <percent>` 还会读取该比例的数据；使用 S3 文件存储时，会对照存储桶检查文件（`--all-files` 检查每一个，而不是每 20 个抽查一个）。 |
| `kept admin backup drill --into <database>` | 把最新的备份恢复到一个**空的**临时数据库中并检查：即[每月演练](/zh/admin/restore/#每月演练)。 |
| `kept admin backup unlock` | 崩溃后移除残留的 restic 锁；备份运行期间会拒绝执行。 |
| `kept admin restore <snapshot>` | 把一个快照（或 `latest`）恢复到一个**空的**数据库并加以验证；`--legacy <id>` 恢复 restic 之前的备份，仅保留一个版本周期。见[恢复](/zh/admin/restore/)。 |
| `kept admin readable --out <dir>` | 把每个空间的[可读副本](/zh/admin/read-with-restic/)（HTML、CSV、文件）写入一个目录；`--location <id>` 只导出一个，`--no-pdf` 不生成清单 PDF。 |
| `kept admin storage copy --to s3\|local` | 把每个文件复制到另一个存储，并逐一核对哈希；`--dry-run` 只计数。见[切换文件存储](/zh/admin/storage/)。 |
| `kept admin storage verify --store s3\|local` | 检查数据库引用的每个文件是否都在该存储中，且字节内容正确。 |
| `kept admin export --out <dir>` | 把每一行原始数据（机密仍保持封存）和每个文件导出到一个新目录：这是最后的退路，敏感程度与备份相同。 |
| `kept admin backfill-pdf-text` | 读取 Kept 支持读取 PDF 之前上传的 PDF 的文字，让搜索能找到它们。 |
| `kept admin config` | 打印此版本的[配置参考](/zh/reference/configuration/)。 |

`kept admin seed` 仅用于开发，在生产环境中会拒绝运行。

## 从服务器生成令牌

应用只在 HTTPS 下生成个人令牌（设置 → 外部连接 在明文 `http` 下会拒绝）。
运行在家庭网络、使用 `http` 的 Kept 仍然可以连接 AI 应用或
[Home Assistant](/zh/users/home-assistant/)：由运行服务器的人在服务器上生成令牌。
自 1.13.0 起：

```sh
docker compose exec kept kept admin token create \
  --user ibrahim@example.com --scope read --name "Home Assistant"
```

- `--user` 是令牌所代表的人：他们的邮箱地址，或托管账号的用户名。
  令牌能做的事与此人相同，不会更多。
- `--scope read` 只读；`--scope write` 还能修改内容。
- 不加 `--location` 时，它可访问此人所属的每个空间，但以下空间除外：
  要求双重验证的空间（在这里生成的令牌没有第二重验证；请通过 HTTPS 在
  设置 → 外部连接 中生成），以及对写入令牌而言，此人只是查看者的空间。每个被排除的空间都会列出名字。
  用 `--location`（id 或名称，可重复）可以自行指定空间。
- 跨越成员不同的多个空间的写入令牌会因警告而停止，与应用中一样；
  `--confirm-cross-location` 会照样生成。
- `--expires <days>` 让令牌在指定天数后失效；不加时，令牌一直有效，直到被撤销。

它只打印一次令牌，在以 `KEPT TOKEN:` 开头的那一行，同时打印 MCP 服务器地址。Kept 只保存
令牌的指纹。此人会在 **设置 → 外部连接** 中看到它，可以在那里撤销，并会收到邮件通知。
