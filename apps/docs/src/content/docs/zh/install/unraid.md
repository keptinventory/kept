---
title: 安装到 Unraid
description: 在 Unraid 上安装 Kept：一个容器，内含 Kept 和它自己的数据库，所有内容都在 appdata 文件夹中。
sidebar:
  order: 2
  label: Unraid
---

在 Unraid 上，Kept 以一个容器运行：Kept 和它自己的 PostgreSQL 数据库，所有内容都在
`/mnt/user/appdata/kept`。不需要 Compose，也不需要自己设置密码。

## 你需要什么

| | |
|---|---|
| Unraid | 已启用 Docker |
| 内存 | Kept 和它的数据库约需 500 MB 空闲内存，导入和备份需要 1 GB |
| 一个地址 | 你打开 Kept 的地址，例如 `http://tower.local:8080`。请使用名称而不是 IP 地址：打印的标签上带有它 |

## 安装

1. Kept 尚未进入 Community Applications（**Apps** 标签页），请自行添加它的模板。在 Unraid 的终端中：

   ```sh
   curl -fsSL --create-dirs -o /boot/config/plugins/dockerMan/templates-user/my-Kept.xml https://raw.githubusercontent.com/keptinventory/kept/main/unraid/kept.xml
   ```

2. **Docker** 标签页，**Add Container**，然后在 **Template** 中选择 **Kept**。
3. **Kept's address**：你打开 Kept 的地址，不带路径。其余的可以保持不变。**Show more settings**
   中是可选设置：邮件、OIDC 和 Google 登录、反向代理、注册。
4. **Apply。** Unraid 会拉取镜像并启动容器。
5. **Docker** 标签页，Kept 的图标，**Logs**：查看设置码。

   ```text
   app: Kept is at http://tower.local:8080
   KEPT SETUP CODE: XXX-XXX
   ```

6. Kept 的图标，**WebUI**。Kept 会显示 **输入设置码**：输入设置码，然后
   **创建第一个账号**。它会成为实例管理员。
7. **保管好密钥。** Kept 的图标，**Console**，然后运行：

   ```sh
   kept admin recovery-kit
   ```

   把以 `KEPT RECOVERY KIT` 开头的文本复制到这台服务器以外的地方，例如密码管理器。没有这些密钥，备份就无法恢复机密值。

首次启动会创建数据库，大约需要一分钟。Kept 开始响应后，Docker 会把容器显示为 healthy。

## appdata 文件夹里有什么

| 文件夹 | 内容 |
|---|---|
| `postgres/` | 正在使用的数据库。归容器的 `postgres` 用户所有 |
| `kept/` | 照片和文件。归 uid 10001 所有，也就是运行 Kept 的用户 |
| `config/` | Kept 的密钥（`secrets.json`）和数据库密码。归 uid 10001 所有 |
| `owner/` | 数据库所有者的密码。只有 root 能读取：Kept 自己的进程从不读取它 |
| `backup/kept.pgdump` | 数据库转储，每次容器停止时写入 |

容器以 root 身份启动，把这些文件夹交给各自的所有者，然后分别以各自的用户运行 Postgres 和 Kept。文件夹本身归
root 所有：其他用户无法列出其中的内容。

## 备份

- **备份 appdata 文件夹** 时请先停止容器，例如使用 Unraid 的 Appdata Backup 插件。停止时会先写入
  `backup/kept.pgdump`，所以即使正在使用的数据库文件不一致，备份中也有一份一致的数据库副本。
- **恢复：** 把文件夹放回原处并启动 Kept。如果没有 `postgres/` 文件夹，而 `backup/` 中有转储，Kept
  会在启动时从转储恢复数据库；日志会显示 `database restored from the backup`。
- **Kept 自己的每晚备份**（管理员 → 备份）在这个容器中没有设置：它需要数据库所有者的登录角色，而运行中的 Kept
  并不持有它。请备份 appdata 文件夹。

## 更新

模板跟随 Kept 的主版本（`kept-unraid:1`）。有新版本时，**Docker** 标签页会显示 Kept
的更新：**apply update**。容器停止（并写入转储），新镜像启动，Kept 在启动时升级它的数据库。

## Kept 的地址

在模板中修改它（Kept 的图标，**Edit**），然后点击 **Apply**。要通过 https 提供 Kept，请在 8080
端口前放置反向代理，把 **Kept's address** 设为它的 https 地址，并把 **Trusted reverse proxies**
设为 Kept 看到的代理地址（[在反向代理之后](/zh/install/reverse-proxy/)）。相机、安装手机应用、推送和通行密钥都需要
https（[家庭网络中的 Kept](/zh/install/home-network/)）。

## 移除

1. **Docker** 标签页，Kept 的图标，**Remove**。appdata 文件夹会保留。
2. 要同时删除数据，请在终端或文件管理器中删除 `/mnt/user/appdata/kept`。此操作无法撤销：如果以后可能还需要，请先保留一份备份。
