---
title: 监控
description: 健康检查、状态页、告警、指标、日志，以及可选的链路追踪和错误上报。
sidebar:
  order: 12
---

除非你自己设置，否则 Kept 不会向任何地方发送关于自身的信息：**没有任何形式的遥测**，连可选的安装计数都没有。

## 健康检查

| 路径 | 响应 |
|---|---|
| `/healthz` | 进程在提供 HTTP 服务时返回 200。用于存活探针（liveness probe）。 |
| `/readyz` | 网页端的两个数据库连接都有响应时返回 200，否则返回 503。用于就绪探针，也是镜像自带的 `HEALTHCHECK`。 |
| `/version` | 版本、构建所用的提交、源码仓库，以及第三方声明的位置（镜像中的 `/notices.txt`）。 |

只运行后台进程的容器（`KEPT_ROLE=worker`）不提供 HTTP 服务。镜像的
`HEALTHCHECK` 会跟随 `KEPT_ROLE`：对后台进程，它检查任务循环在最近两分钟内是否轮询过数据库（循环运行时会 touch `/tmp/kept-worker-alive`），因此拆分部署不需要覆盖健康检查。

## 状态页和告警

**管理员 → 状态** 显示需要处理的事项：恢复工具包、邮件、失败的后台任务、提醒扫描，以及备份：备份的年龄、上一次恢复演练、存储桶版本控制、磁盘空间、版本及其迁移、更新检查、HTTPS 和各项连接器。管理员告警列在「管理员 → 告警」中，并通过每位实例管理员选择的渠道发送（[通知](/zh/admin/notifications/)）；原因消除后，每条告警都会自动解除。

## 指标

设置 `KEPT_METRICS_TOKEN` 后，`/metrics` 会向以 bearer 令牌形式携带它的请求（`Authorization: Bearer <token>`）提供 Prometheus 文本格式的数据；不设置该变量时，这个路径不存在。Compose 会从 `.env` 传入该变量。

| 指标 | 含义 |
|---|---|
| `kept_build_info{version, revision}` | 始终为 1；正在运行的构建 |
| `kept_process_uptime_seconds` | 进程启动以来的秒数 |
| `kept_process_resident_memory_bytes` | 进程占用的内存 |
| `kept_db_pool_connections{pool, state}` | 每个数据库连接池的连接数：total、idle、waiting |
| `kept_backup_last_success_timestamp_seconds` | 上一次成功备份完成的时间（第一次之前为 0） |
| `kept_backup_last_run_status{status}` | 上一次完成的运行所处的状态为 1，其他状态为 0 |
| `kept_disk_used_ratio{volume}` | 数据盘以及目录型备份目标的使用比例 |
| `kept_update_available` | 更新检查发现比当前运行版本更新的版本时为 1 |

标签中绝不会包含路径或备份目标。数据库无法响应时，会省略备份、磁盘和更新这几行；抓取本身仍然成功。

## 日志

以 JSON 行输出到标准输出（`KEPT_LOG_FORMAT=json`，默认），或设为 `pretty`，方便直接阅读
`docker compose logs`；`KEPT_LOG_LEVEL` 设置日志级别。每个请求都有一个 id，通过响应头 `x-request-id` 返回，因此可以把一份问题报告对应到它的日志行。URL 中的令牌会在日志中被隐去，机密和密码永远不会写入日志。

## 链路追踪和错误上报

两者都是可选的，默认关闭。

- **链路追踪：** 设置 `OTEL_EXPORTER_OTLP_ENDPOINT` 后，Kept 会把其 HTTP
  请求和数据库查询的 OpenTelemetry 追踪数据发送到你的收集器。不设置时，追踪相关的代码根本不会加载，收集器宕机也绝不会拖慢请求。
- **错误上报：** 在 `KEPT_ERROR_DSN` 中设置一个兼容 Sentry 的 DSN 后，未处理的错误会连同请求 id 和路由一起上报，绝不包含请求体、请求头、查询字符串、名称或存储在空间中的任何内容。
