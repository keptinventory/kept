---
title: 切换文件存储
description: 通过经过校验的复制，把 Kept 的文件在服务器磁盘和 S3 存储桶之间迁移。
sidebar:
  order: 6
---

Kept 把文件（照片、收据、文档）存放在数据卷上（`KEPT_STORAGE=local`，默认）
或 S3 兼容的存储桶中（`KEPT_STORAGE=s3`，配合 `KEPT_S3_*` 变量）。只改
`KEPT_STORAGE` 不会移动任何东西：已存储的文件留在原处，Kept 会找不到它们。迁移靠的是复制。

## 迁移

文件一旦存储就不会再变，所以可以在 Kept 运行时安全复制，而且可以重复执行：目标处已存在且哈希正确的文件会被跳过。

1. 在现有设置旁加上目标存储的设置（S3 需要：`KEPT_S3_BUCKET`、
   `KEPT_S3_ACCESS_KEY_ID`、`KEPT_S3_SECRET_ACCESS_KEY`，必要时还有 `KEPT_S3_ENDPOINT`、
   `KEPT_S3_REGION`、`KEPT_S3_FORCE_PATH_STYLE`），`KEPT_STORAGE` 保持不变。
2. **在 Kept 运行时复制：** `kept admin storage copy --to s3`（或 `--to local`）。数据库引用的每个文件
   及其缩放版本都会被复制，并校验 SHA-256。`--dry-run`
   只计数。
3. **停止 Kept**，再复制一次：只会复制这期间新增的文件。
4. 把 `KEPT_STORAGE` 设为新的存储，然后启动 Kept。
5. **验证：** `kept admin storage verify --store s3` 会检查数据库引用的每个文件。

旧文件留在原处；确认无误后请自行删除。

## 选择 S3 之前

- 开启**存储桶版本控制**：使用 S3 存储时，备份不包含文件，被删除或覆盖的文件只能靠版本控制找回
  （[备份](/zh/admin/backups/#当文件存放在-s3-时)）。
- 手机通过短时有效的签名链接直接从存储桶获取文件。如果服务器访问存储桶用的地址是手机访问不到的（比如在 Compose 内部），
  请把 `KEPT_S3_PUBLIC_ENDPOINT` 设为手机能访问的地址。
- 让存储桶使用自己的主机名，绝不要和 Kept 共用。
