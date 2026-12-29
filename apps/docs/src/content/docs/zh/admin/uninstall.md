---
title: "卸载"
description: "移除 Kept 及其保存的所有内容，在此之前先带走你想保留的东西。"
sidebar:
  order: 9
---

**先把你的数据导出来。** 卷一旦删除，除了备份，没有任何办法能找回它们。

1. 每位所有者导出自己的空间（**设置 → 导出**），或者把最新的备份和[恢复工具包](/zh/admin/recovery-kit/)保存在安全的地方：之后只用 restic 仍然可以[读取你的物品清单](/zh/admin/read-with-restic/)。
2. 在存放 `.env` 的文件夹中，停止并移除容器**及其卷**：

   ```sh
   docker compose --profile https --profile ollama down --volumes
   ```

   这会移除 `kept-db`（数据库）、`kept-data`（文件）、`kept-config`（生成的密钥和数据库密码）和 `kept-owner`（所有者登录的密码）；使用 `compose.full.yaml` 时，还会移除 Caddy 的证书和 Ollama 的模型。不加 `--volumes` 时，数据会留在这台机器上。
3. 移除镜像：`docker image rm ghcr.io/keptinventory/kept:<version>`（你运行的标签，自行构建时则是 `kept:local`），并删除 Compose 文件旁边的 `.env`。
4. 在这台机器之外，移除你自己为 Kept 配置的内容：
   - **文件存储桶**，如果使用了 `KEPT_STORAGE=s3`（如果开启了版本控制，连同其旧版本）；
   - **备份**：备份磁盘上的 `restic` 目录、备份存储桶中的 `restic/` 前缀，或 SFTP 服务器上的仓库，以及旁边任何 alpha 版的 `runs/` 和 `blobs/`；
   - 数据库，如果它由服务商托管：`kept_*` 角色以及数据库本身；
   - 你添加的 DNS 记录、代理路由和 Tailscale `serve`。
