---
title: "只用 restic 读取你的物品清单"
description: "服务器没了。只要有 restic、备份密码和任意一台电脑，就能打开你所有物品的可读副本，不需要 Kept，也不需要网络。"
sidebar:
  order: 3
---

每个夜间快照都包含每个空间的一份**可读副本**：一个可在浏览器中打开的 `index.html`、一份物品电子表格（CSV）、缩略图，以及页面链接到的收据和文档。它是为 Kept 无法运行的那一天准备的：服务器烧了，磁盘坏了，或者 Kept 早已不在。你只需要：

- **restic**，即备份程序，装在任意一台电脑上（Windows、macOS 或 Linux）。它的文档为每个系统列出了安装包或下载地址。请使用 0.19.1（Kept 使用的版本）或更新的版本。
- **仓库及其密码**，来自[恢复工具包](/zh/admin/recovery-kit/)；如果是 S3 存储桶或 SFTP 服务器，还需要工具包中一并列出的凭据。
- 备份本身：备份所发往的磁盘、存储桶或 SFTP 服务器。

## 1. 让 restic 指向备份

恢复工具包的备份部分给出了仓库位置和密码，如果是 S3，还有两个密钥。在终端中执行：

```sh
export RESTIC_REPOSITORY='<the repository line from the kit>'
export RESTIC_PASSWORD='<the backup password from the kit>'
# S3 only:
export AWS_ACCESS_KEY_ID='<from the kit>'
export AWS_SECRET_ACCESS_KEY='<from the kit>'
```

在 Windows PowerShell 中，写作 `$env:RESTIC_REPOSITORY = '…'`，其余类推。复制到笔记本电脑上的目录备份，直接用它的路径即可：也就是备份目录中的 `restic` 文件夹。

## 2. 选择一个快照

```sh
restic snapshots
```

会列出每个快照及其时间和标签。选择最新的带 `nightly`（或 `manual`）标签的快照；`pre_upgrade` 快照只包含数据库，没有可读副本。记下它的 ID。

## 3. 恢复可读副本

```sh
restic restore <snapshot ID> --target ./kept-readable --include /backup/readable
```

这只会恢复可读副本，不包括数据库导出文件和原尺寸文件，恢复到新文件夹 `kept-readable` 中。

## 4. 打开它

在浏览器中打开 `kept-readable/backup/readable/index.html`。它列出每个空间，以及空间的所有者和副本的生成时间；每个空间自己的 `index.html` 列出其中的位置和物品，包括照片、购买信息和文档。旁边的 `README.txt` 也写了同样的内容。

这些页面不需要网络，也不会从任何其他地方加载内容。每个空间的 CSV 都可以用电子表格打开。

每个空间的副本就是其**所有者**在 Kept 中能看到的内容：金额按所有者看到的样子显示，私密值（例如你保存在路由器上的 Wi-Fi 密码）永远不会包含在内。当晚副本生成失败的空间会标为“今晚未包含”；请改用之前的快照。

## 不恢复直接浏览

在 Linux 上，以及装有 macFUSE 的 macOS 上，`restic mount ./mnt` 会把每个快照显示为可直接打开的文件夹。它需要 FUSE，而 Windows 没有；`restore` 则在任何系统上都能用。
