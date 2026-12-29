---
title: 安装到 Proxmox VE
description: 在 Proxmox VE 主机的 shell 中运行一条命令，创建一个内含 Kept 的非特权 Debian 13 容器，不使用 Docker。
sidebar:
  order: 2
  label: Proxmox VE
---

:::caution[尚未在真实的 Proxmox VE 主机上测试]
每次改动都会检查这些脚本：先运行 shellcheck，再在带 systemd 的全新 Debian 13 上执行安装、更新和回滚，主机脚本则用
Proxmox 工具的替身来测试。它们还没有在真实的 Proxmox VE 主机上运行过。为 amd64 上的 Proxmox VE 8 和 9
编写；arm64 主机未经测试。请把第一次安装当作一次测试。
:::

Kept 按照 Proxmox 的建议，在自己的非特权 Debian 13 容器中运行，不使用 Docker：PostgreSQL、Node 和 Kept 都由
systemd 管理。Proxmox 的备份会包含它，主机上的其他内容不会改变。

## 安装

在 Proxmox VE 主机的 shell 中，以 root 身份运行：

```sh
bash -c "$(curl -fsSL https://raw.githubusercontent.com/keptinventory/kept/v1.14.17/deploy/proxmox/kept.sh)"
```

- **Default：** 使用下面的设置，只要求确认。
- **Advanced：** 逐项询问设置：ID、名称、CPU、内存、磁盘、存储、网桥、静态地址及其网关、VLAN、DNS、SSH
  密钥、root 密码、时区。
- **确认页面** 会在创建任何内容之前显示每项设置和完整的 `pct create` 命令。

它先检查主机（root、Proxmox VE 8 或 9、网桥、有足够空间的存储、DNS），没有 Debian 13
模板时会下载，然后创建容器，在其中安装 Kept，并打印地址。如果有任何一步失败，它会说明原因并删除未完成的容器。

### 先阅读脚本

下载脚本和该版本的 `SHA256SUMS`，校验、阅读，然后运行：

```sh
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v1.14.17/deploy/proxmox/kept.sh
curl -fsSLO https://github.com/keptinventory/kept/releases/download/v1.14.17/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS && bash kept.sh
```

`SHA256SUMS` 包含 `kept.sh`、`kept-install.sh`（在容器内运行的脚本）和各发布压缩包的
SHA-256。它由发布密钥签名：`kept.sh` 和 `kept-install.sh` 在使用该版本的任何内容之前，都会用 openssl
检查这个签名。要自己检查，请从同一版本下载 `SHA256SUMS.sigstore.json`，并参阅
[验证版本](/zh/admin/verify-release/)：

```sh
cosign verify-blob --key cosign.pub --bundle SHA256SUMS.sigstore.json SHA256SUMS
```

## 它会创建什么

- **容器：** 非特权 Debian 13，`nesting=1`（Debian 13 的 systemd 需要它），随主机启动，标签为 `kept`。
- **容器内：** 带 pgvector 的 PostgreSQL 18（来自 PostgreSQL 自己的软件源）、Node 24（来自
  nodejs.org）、restic 和 Kept 的发布压缩包，每一项都固定版本并经过校验。
- **服务：** `kept-bootstrap`（数据库及其登录角色，每次启动时运行）和 `kept`（先执行迁移，然后以用户 `kept`
  在 8080 端口运行 Kept）。
- **文件：** Kept 位于 `/opt/kept`，设置在 `/etc/kept/kept.env`，密钥在
  `/etc/kept/config`，照片和文档在 `/var/lib/kept`，地址和设置码在 `/root/kept.creds`。

没有遥测，没有定时任务，没有自动更新，除容器外不对主机做任何改动。

## 默认值

| 设置 | 默认值 | 预设变量 |
|---|---|---|
| CPU | 2 核 | `var_cpu` |
| 内存 | 2048 MB，swap 512 MB | `var_ram`、`var_swap` |
| 磁盘 | 8 GB | `var_disk` |
| 存储 | 第一个可存放容器的存储 | `var_storage` |
| 网络 | `vmbr0` 上的 DHCP | `var_bridge`、`var_ip`、`var_gateway`、`var_vlan`、`var_dns` |
| ID、名称 | 下一个可用 ID、`kept` | `var_ctid`、`var_hostname` |
| 时区 | 与主机相同 | `var_timezone` |
| SSH 密钥 | 无 | `var_ssh_key`（主机上的公钥文件） |

Kept 已在 1 GB 内存上测试（[需要什么](/zh/install/hardware/)）；2 GB 能为导入和备份留出余量。照片占用大部分磁盘。

每个值都可以预设，`var_unattended=yes` 则会不提问直接运行：

```sh
var_unattended=yes var_ram=4096 var_ip=192.0.2.50/24 var_gateway=192.0.2.1 \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/keptinventory/kept/v1.14.17/deploy/proxmox/kept.sh)"
```

## 首次运行

1. 打开它打印的地址 `http://<address>:8080`。Kept 会显示 **输入设置码**。
2. 设置码在容器中：`pct exec <CTID> -- cat /root/kept.creds`。输入它，然后
   **创建第一个账号**：它会成为实例管理员。
3. 把密钥保存在这台服务器以外的地方：`pct exec <CTID> -- kept admin recovery-kit` 会打印恢复工具包。

打印的标签上带有这个地址。在打印标签之前，请给容器一个固定地址（在路由器中设置 DHCP 保留，或使用
`var_ip`）。以后要更改，请在 `/etc/kept/kept.env` 中设置 `KEPT_PUBLIC_URL`，然后运行
`systemctl restart kept`。HTTPS：[在反向代理之后](/zh/install/reverse-proxy/)。

## 更新

在容器的控制台中（`pct enter <CTID>`，或 Web 界面中该容器的 **Console**）：

```sh
update
```

`update` 会列出正在运行的版本和最新版本，并先询问你。在你回答之前，它会打印要在主机上运行的备份命令。然后它下载新版本，用该版本已签名的
`SHA256SUMS` 校验，停止 Kept，切换到与旧版本并存的新版本并启动它（先执行迁移）。如果 Kept 没有在
`/readyz` 上以新版本响应，它会切换回去并启动上一个版本。`update 1.15.0`
会安装指定的版本。更旧的版本需要 `KEPT_ALLOW_DOWNGRADE=1`，用于恢复
（[回退一个版本](/zh/admin/upgrades/#回退一个版本)）。没有任何内容会自动更新。

Debian 自身的更新是在容器中运行 `apt update && apt upgrade`，与任何 Debian 一样。

## 备份

所有内容都在容器的磁盘上，所以 Proxmox 备份会包含完整的 Kept：以 snapshot
模式把容器加入备份任务（**Datacenter → Backup**），或者单独备份一次：

```sh
vzdump <CTID> --mode snapshot
```

snapshot 模式需要支持快照的存储（LVM-thin、ZFS、Ceph）；在其他存储上请使用 `--mode stop`。恢复时使用 Web
界面中的 **Restore**，或 `pct restore`。

要在这台机器之外再保留一份，请通过 HTTPS 在 **管理员 → 备份** 中设置 Kept 自己的每晚备份
（[备份](/zh/admin/backups/)）。S3 和 SFTP 可以直接使用。如果要备份到目录，请使用
`/var/lib/kept-backups`：安装时会创建它，Kept 可以写入。它位于容器自己的磁盘上，所以请在那里挂载另一块磁盘或共享目录，并让用户
`kept` 可以写入。

## 删除

这会删除容器及其中的所有内容，包括 Kept 的数据。如果以后可能还需要，请先备份：

```sh
pct stop <CTID> && pct destroy <CTID> --purge
```

## 遇到问题？

- **安装中断：** 脚本会打印出错的步骤并删除容器。加上 `var_keep_failed=yes` 再次运行可以保留容器，然后运行
  `pct enter <CTID>` 和 `journalctl -u kept`。
- **Kept 无法启动：** 在容器中运行 `journalctl -u kept-bootstrap -u kept` 会指出问题，例如
  `/etc/kept/kept.env` 中某项设置导致的 `kept: invalid environment:`。
- **控制台是黑屏：** Debian 13 需要 `nesting=1`，脚本会设置它；手动创建且没有该选项的容器会出现这种情况。
