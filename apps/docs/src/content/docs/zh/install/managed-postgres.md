---
title: 托管 Postgres
description: 在服务商的 PostgreSQL 18 上运行 Kept：哪些服务商可用，以及创建 Kept 的角色和扩展的 SQL。
sidebar:
  order: 5
---

Kept 可以使用托管的 PostgreSQL 代替内置的数据库。它需要 **PostgreSQL 18**，以及 `public` schema 中的三个扩展：`pg_trgm`、`unaccent`
和 `vector`（pgvector）。

## 哪些服务商可用

以下内容于 2026-10-06 从各服务商的文档中整理；还没有一家实际运行过 Kept。

| 服务商 | PostgreSQL 18 | 说明 |
|---|---|---|
| AWS RDS for PostgreSQL | 是 | 由主用户创建扩展。如果管理员收窄了 `rds.allowed_extensions`，请把三个扩展都列进去。 |
| Google Cloud SQL | 是 | 由默认的 `postgres` 用户（`cloudsqlsuperuser` 的成员）创建。 |
| Azure Database for PostgreSQL，灵活服务器 | 是 | **先加入允许列表：** 把 `pg_trgm,unaccent,vector` 加入服务器参数 `azure.extensions`，然后以服务器管理员身份运行 SQL。 |
| DigitalOcean Managed PostgreSQL | 是 | **仅限 Standard Edition**，以 `doadmin` 身份。Advanced Edition 不能创建扩展，所以无法运行 Kept。 |
| Neon | 是 | 由项目自己的角色（`neon_superuser` 的成员）创建。 |
| Supabase | **否** | 它不提供 PostgreSQL 18，而且把扩展放在 `extensions` schema 中，而不是 `public`。 |

## SQL

`pg_trgm` 和 `unaccent` 是受信任的扩展，但 pgvector 的 `vector` 不是，所以普通的非超级用户无法创建它。请
**以服务商的管理员用户身份**，连接到 Kept 将使用的数据库运行以下 SQL，把 `…` 换成你自己的密码，把
`<database>` 换成数据库名称：

```sql
-- Azure: allow-list pg_trgm,unaccent,vector in azure.extensions first.
CREATE ROLE kept_owner  LOGIN PASSWORD '…' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
CREATE ROLE kept_app    LOGIN PASSWORD '…' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
CREATE ROLE kept_auth   LOGIN PASSWORD '…' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
CREATE ROLE kept_system LOGIN PASSWORD '…' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
-- A request can't run away or sit idle inside a transaction.
ALTER ROLE kept_app SET statement_timeout = '15s';
ALTER ROLE kept_app SET idle_in_transaction_session_timeout = '30s';
CREATE EXTENSION IF NOT EXISTS pg_trgm  WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS vector   WITH SCHEMA public;
-- A non-superuser admin may hand ownership to a role only while it is a member of that role.
GRANT kept_owner TO CURRENT_USER;
ALTER DATABASE <database> OWNER TO kept_owner;
ALTER SCHEMA public OWNER TO kept_owner;
REVOKE kept_owner FROM CURRENT_USER;
```

每条语句都已在本地 PostgreSQL 18.6 上，以具有 Azure 文档中为其管理员列出的属性的非超级用户身份运行过；只有
`CREATE EXTENSION vector` 需要更多权限，而这正是服务商的管理员角色所提供的。

`kept_app` 上的两个超时设置很重要：Kept 自己的 Compose 配置也设置了相同的值，而它的迁移无法设置（所有者角色不能修改其他角色）。

## 四个登录角色

| 变量 | 登录角色 | 用途 |
|---|---|---|
| `KEPT_DATABASE_URL` | `kept_app` | 每个请求，在行级安全策略下 |
| `KEPT_AUTH_DATABASE_URL` | `kept_auth` | 登录 |
| `KEPT_SYSTEM_DATABASE_URL` | `kept_system` | 后台任务和首次运行设置 |
| `KEPT_OWNER_DATABASE_URL` | `kept_owner` | `kept migrate`、`kept admin` 和备份的转储 |

**切勿让其中任何一个指向服务商的管理员用户。** 有几家服务商会给它 `BYPASSRLS`
（DigitalOcean 的 `doadmin`、Neon 的 `neon_superuser`），这会关闭行级安全策略，而正是它让一个家庭的数据与另一个家庭的数据互相隔离。Kept 的四个角色都是 `NOBYPASSRLS`。

大多数服务商要求 TLS：请在每个 URL 中加上它们文档给出的 `sslmode`。
