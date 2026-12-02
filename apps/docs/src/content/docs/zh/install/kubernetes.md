---
title: 使用 Helm 安装到 Kubernetes
description: 适用于 k3s 和其他 Kubernetes 集群的 Kept Helm chart。
sidebar:
  order: 4
---

:::caution[尚未在真实集群上测试]
Chart（仓库中的 `charts/kept/`）可以渲染并通过校验（每次检查都会运行 `helm lint`、`helm template`
和 `kubeconform`），每个版本发布时也会与镜像一起推送它，但它还没有在真实集群上安装过。请把第一次安装当作一次测试。它的 README 列出了配置值、需要创建的 secret 和命令；本页说明它做了什么。
:::

Chart 运行与 Compose 相同的镜像，使用相同的 [环境变量](/zh/reference/configuration/)。

- **先创建 secret。** Chart 从不写入 secret：安装前，你需要创建数据库登录角色的 secret（使用内置 Postgres
  时，还有它的超级用户的 secret），并在配置值中按名称引用可选的 secret（密钥、S3、备份凭据、SMTP、指标令牌）。
- **Postgres：** 一个内置的 StatefulSet，使用与 Compose 相同的固定 pgvector 镜像，便于快速上手；也可以用你自己的
  PostgreSQL 18。有数据库超级用户（或服务商管理员）的 secret 时，会由一个 Job 创建 Kept 的角色和扩展；没有时，请自己运行
  [托管 Postgres 的 SQL](/zh/install/managed-postgres/#sql)。
- **迁移** 在一个使用所有者登录角色的 hook Job 中运行，所以新版本永远不会在它的迁移完成之前提供服务。配置了备份目标时，该
  Job 会先创建一个 [升级前快照](/zh/admin/upgrades/)。使用内置 Postgres 时，首次安装的 Job 在安装之后运行，所以第一次运行
  `helm install` 时不要传入 `--wait`。
- **存储在本地的文件** 位于一个 ReadWriteOnce 卷上，所以 Deployment 使用 `Recreate`
  策略：升级时先停止旧 pod，再启动新 pod。只有使用 S3 文件存储并把密钥放在 secret 中时，才能滚动更新。
- **备份在 worker 中运行**，从不在 CronJob 中运行：与 Compose 中相同的每晚任务，在管理员 → 备份 中配置，或由
  chart 的配置值锁定。
- **web 与 worker 分离** 的 Deployment 是可选的；worker 只有一个副本。
- **卷会保留**，`helm uninstall` 不会删除它们；要删除数据，请自己删除这些 claim。
- `helm test` 向正在运行的 Kept 请求 `/readyz` 和 `/version`。

Chart 的版本就是 Kept 的版本：1.0.1 版本发布 1.0.1 版的 chart。每个版本发布时，它都会作为签名的 OCI 制品与镜像一起发布；参见
[验证版本](/zh/admin/verify-release/)。
