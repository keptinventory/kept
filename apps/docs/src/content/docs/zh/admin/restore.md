---
title: "恢复与演练"
description: "把备份恢复到一个新的空数据库，证明内容一致，再替换上线，并且每月演练一次。"
sidebar:
  order: 2
---

Kept **只恢复到新的空数据库**，恢复后进行校验，替换上线则交给你来做。它会拒绝任何已有内容的数据库，因此不会被误指向正在使用的数据库。

## 恢复

1. **列出快照：**

   ```sh
   docker compose run --rm --no-deps --entrypoint kept kept admin backup --list
   ```

   这会在一个一次性的 `kept` 容器中运行命令行工具，该容器拥有数据卷、密钥、所有者登录（从 1.14.9 起由 `compose.yaml` 提供）以及备份设置（来自 `.env`，或保存在 管理员 → 备份 中的设置；见[备份](/zh/admin/backups/#开启备份)）。

2. **在正在使用的数据库旁边新建一个空数据库**，以数据库超级用户身份执行：

   ```sh
   docker compose exec db psql -U postgres -c "CREATE DATABASE kept_restored OWNER kept_owner"
   docker compose exec db psql -U postgres -d kept_restored -c \
     "CREATE EXTENSION pg_trgm; CREATE EXTENSION unaccent; CREATE EXTENSION vector; ALTER SCHEMA public OWNER TO kept_owner;"
   ```

   如果使用托管 Postgres，请改为对新数据库执行[服务商 SQL](/zh/install/managed-postgres/#sql) 中创建扩展和设置所有权的那几行。

3. **恢复到这个数据库**，先把 `.env` 加载到 shell 中（`set -a; . ./.env; set +a`）：

   ```sh
   docker compose run --rm --no-deps --entrypoint kept \
     -e KEPT_OWNER_DATABASE_URL="postgres://kept_owner:${KEPT_DB_OWNER_PASSWORD}@db:5432/kept_restored" \
     kept admin restore <snapshot>
   ```

   Kept 从快照中取出数据库和文件，按清单检查导出文件，检查 `pg_restore` 与服务器的主版本一致、所需扩展都已存在，在一个事务中完成恢复，然后把**每张表的行数和数据摘要**与清单比对：任何一张表的数据不一致，即使行数相同，恢复也会失败。文件会放回 `KEPT_STORAGE` 指定的存储中，每个文件都会校验 SHA-256。最后它会打印替换上线的命令。

4. **替换上线**，先停止 Kept，以超级用户身份执行：

   ```sh
   docker compose stop kept
   docker compose exec db psql -U postgres -c "ALTER DATABASE kept RENAME TO kept_before_restore"
   docker compose exec db psql -U postgres -c "ALTER DATABASE kept_restored RENAME TO kept"
   docker compose up -d
   ```

   保留 `kept_before_restore`，确认无误后再删除。

重命名数据库需要超级用户，而 Kept 的登录都不是超级用户：所以 Kept 只打印这些命令，而不是自己执行。

## 服务器丢失之后

在新机器上：按[使用 Docker Compose 安装](/zh/install/compose/)安装 Kept，并在首次启动前把**恢复工具包中的密钥**写入 `.env`（`KEPT_SECRET_KEY`、`KEPT_AUTH_SECRET`，如果工具包中列出了 `KEPT_SECRET_KEY_VERSION` 和 `KEPT_SECRET_KEYS_RETIRED`，也一并写入），并把备份目标及其密码写入 `compose.override.yaml`。然后：

```sh
docker compose up -d db
docker compose run --rm --no-deps --entrypoint kept kept admin backup --list
docker compose run --rm --no-deps --entrypoint kept kept admin restore <snapshot>
docker compose up -d
```

新安装的 `kept` 数据库此时仍是空的（`migrate` 服务还没有运行），所以可以直接恢复进去，无需替换。
没有密钥时，除私密值和 AI 密钥外的所有内容都能恢复，这两者将保持无法读取。

## 每月演练

没人恢复过的备份只是一种期望，不是备份。每月一次，把最新的快照恢复到一个临时数据库，让 Kept 进行比对（同上，先加载 `.env`）：

```sh
docker compose exec db psql -U postgres -c "CREATE DATABASE kept_drill OWNER kept_owner"
docker compose exec db psql -U postgres -d kept_drill -c \
  "CREATE EXTENSION pg_trgm; CREATE EXTENSION unaccent; CREATE EXTENSION vector; ALTER SCHEMA public OWNER TO kept_owner;"
docker compose run --rm --no-deps --entrypoint kept kept admin backup drill \
  --into "postgres://kept_owner:${KEPT_DB_OWNER_PASSWORD}@db:5432/kept_drill"
docker compose exec db psql -U postgres -c "DROP DATABASE kept_drill"
```

演练会恢复最近一个成功的快照，比对行数和摘要，校验 50 个文件的 SHA-256（`--all-files` 校验全部文件），并把演练记录写入**正在使用的**数据库，从而清除 管理员 → 状态 上的“该进行恢复演练了”提醒。它从不触碰正在使用的数据。

## 检查仓库

后台任务进程每周检查一次仓库（`restic check`）。要立即检查，或同时读回一部分数据：

```sh
docker compose run --rm --no-deps --entrypoint kept kept admin backup verify --read-data 5%
```

使用 S3 文件存储时，verify 还会把清单中的每个文件与存储桶进行核对。如果崩溃在仓库上留下了过期的锁，`kept admin backup unlock` 可以移除它；备份运行期间它会拒绝执行。
