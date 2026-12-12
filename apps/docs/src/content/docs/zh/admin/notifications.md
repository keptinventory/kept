---
title: 邮件、推送和日历订阅
description: 为 Kept 服务器设置发信和网页推送，以及运维者需要了解的、用户创建的私密日历链接。
---

Kept 在应用之外通过以下方式联系用户：**邮件**、发往浏览器或已安装应用的**网页推送**、
**ntfy**、**Telegram**、**Discord**、**Slack** 和 **Apprise**，以及供日历应用订阅的**日历订阅源**。所有内容也会进入应用内的通知中心，无需任何设置。用户在 **设置 → 通知**（提醒与告警 → **打开**）中选择接收哪些内容。本页讲的是运维者这一侧。所有变量都列在[配置参考](/zh/reference/configuration/)中。

## 邮件

| 变量 | 作用 |
|---|---|
| `KEPT_SMTP_URL` | SMTP 服务器，格式为 `smtp://` 或 `smtps://`，需要时带上凭据：`smtps://user:password@mail.example.org:465`。 |
| `KEPT_SMTP_FROM` | 每封邮件的发件人（From）。默认：`Kept <no-reply@<your KEPT_PUBLIC_URL host>>`。大多数服务商只允许以已验证的地址发信，所以请设置它。 |

使用 Compose 时，把两者都写进 `.env`；`compose.yaml` 会把它们传给 `kept` 和 `migrate`。使用
Helm chart 时，`smtp.existingSecret` 指定一个包含 `KEPT_SMTP_URL` 的 Secret，`smtp.from` 设置发件人。Kept 每封邮件打开一个连接；nodemailer 自己的 URL 选项（例如 `?pool=true`）会通过 URL 传递过去。

### 未设置 `KEPT_SMTP_URL` 时

邮件只会被记录为待发送：每封邮件一条警告，`mail not sent: no mail transport is
configured`，写明邮件类型，但绝不包含地址、链接或令牌。**管理员 → 状态**
会显示 **邮件：未配置** 以及提示 **邮件服务未配置**。没有邮件，就没有登录链接、密码重置、邮件邀请、邮件告警和邮件报告。链接邀请和密码登录不受影响，提醒仍会通过推送和应用内通知送达。打印清单 中的 **发送到我的邮箱** 和 **重新发送** 会被锁定，所有者和管理员会看到一个指向本页的 **配置邮件** 链接；API 会以 409 `mail_not_configured` 拒绝 `email: true`
和报告计划。

配置了邮件后，邮箱地址未经验证的账号在验证之前不能添加通行密钥或验证器应用。

### Kept 会发送什么

每封邮件都以纯文本和 HTML 两种格式、用收件人的语言发送（Kept 不知道其语言时用英语）。链接把令牌放在 `#` 之后，因此邮件扫描器或服务器日志永远拿不到可用的令牌。

- **登录与账号**：登录链接、密码重置、确认并验证新邮箱地址以及发给旧地址的通知、有人用已有账号的地址注册时的通知，以及凭据变更的通知：密码、添加或移除通行密钥、解除外部登录关联、开启、重新设置或关闭双重验证、生成新的备用恢复码，以及使用备用恢复码登录（附带时间、设备和剩余的恢复码）。
- **人员与空间**：邮件邀请；发给空间所有者的：每个新成员或托管账号，以及每个到期的成员资格。
- **透明度**：实例管理员（或 `kept admin`）对某人的账号进行操作时；以及当实例的 OIDC 登录、发信设置或默认 AI 服务商变更时，通知每个活跃用户。
- **提醒**：逾期事项立即发送、每日汇总、渠道测试，以及某人自己的 webhook 持续失败时的通知。
- **AI**：每月额度达到 80% 或 100%，以及可选的每月 AI 摘要。
- **发给实例管理员**：管理员告警，每条告警每天最多一次（[状态页和告警](/zh/admin/observability/#状态页和告警)）。

### 更换邮件服务器

Kept 每次启动时都会把 SMTP 主机和发件人与上次看到的进行比较，但从不比较密码。如果任一项发生变化，该变更会记入审计日志，并通过新的发信途径通知每个活跃用户。首次在配置了邮件的情况下启动时只会记录下来。

## 网页推送

推送**不需要你提供任何密钥**。首次启动时 Kept 会生成一对 VAPID 密钥并保存在数据库中，私钥用 `KEPT_SECRET_KEY` 封存。如果要使用自己的密钥对，请同时设置：

| 变量 | 作用 |
|---|---|
| `KEPT_VAPID_PUBLIC_KEY` | 公钥：65 字节、无填充的 base64url，与 web-push 的 `generateVAPIDKeys()` 输出格式相同。 |
| `KEPT_VAPID_PRIVATE_KEY` | 对应的私钥（32 字节，编码相同）。永不写入日志。只设置其中一个会让 Kept 在启动时停止。 |
| `KEPT_VAPID_SUBJECT` | 推送服务可以联系谁：一个 `https:` URL 或 `mailto:` 地址。默认：`KEPT_PUBLIC_URL` 为 `https` 时用它，否则用 `mailto:` 加 `KEPT_SMTP_FROM` 地址。 |

以下情况推送**不可用**：

- `KEPT_PUBLIC_URL` 在 localhost 以外使用明文 `http`：浏览器只在安全页面上订阅推送。用户会看到“推送通知需要 HTTPS 连接。”（[HTTPS](/zh/install/https/)）
- 没有 subject：没有 `KEPT_VAPID_SUBJECT`、没有 `https` 公开 URL，也没有 `KEPT_SMTP_FROM`。用户会看到“此服务器尚未配置推送通知”。

无论哪种情况，邮件和通知中心仍可正常使用。

用户在 **Kept 联系你的方式** 下点 **启用**，在浏览器询问后为每台设备开启推送。
**在 iPhone 和 iPad 上，通知只能在已安装的应用中使用**：Kept 会说明这一点，并提供
**安装指南**（[手机应用](/zh/users/phone-app/)）。

离开服务器的内容：Kept 通过 HTTPS 把每条推送发给浏览器订阅时所用的推送服务，因此需要能访问外网；内网和本地地址会被拒绝。一条推送包含一个标题、一行文字和一个链接，小于 3 KB，绝不包含金额或联系方式。设备离线时，推送服务最多保留一天。推送服务报告已失效的订阅会被删除。

:::caution[丢失密钥]
如果存储的私钥无法打开（因为封存它的密钥已经丢失），
Kept 会生成一对新密钥并丢弃所有推送订阅。其他内容不受影响：用户在每台设备上重新开启推送即可。保管好[恢复工具包](/zh/admin/recovery-kit/)，在恢复或[迁移](/zh/admin/move-server/)时就不会发生这种情况。
:::

## ntfy 和 Telegram

用户在 设置 → 我 → 通知 中自行添加；服务器上无需任何配置。
Kept 向 ntfy 服务器的 JSON 端点和 Telegram 的 Bot API（`api.telegram.org`）发送消息，两者同时进行，并经过与 webhook 相同的防护：位于内网地址的 ntfy 服务器只有在开启 **允许内网地址**（管理员 → 设置）时才能使用，重定向会被拒绝。它们的设置（ntfy 主题和令牌、Telegram 机器人令牌）像 webhook 的密钥一样加密，并纳入[密钥轮换](/zh/admin/recovery-kit/)。发送失败时会随提醒重试，并把该渠道标记为
“自 … 起持续失败”；下一次成功发送会清除该标记。管理员告警不会发给它们。

从 1.14.15 起，用户还可以添加 **Discord** 和 **Slack** 渠道，因此任何用户都能让服务器向 `discord.com` 和 `hooks.slack.com` 发送 POST 请求，就像 Telegram 的 `api.telegram.org` 一样。如果出站流量受白名单限制，请放行这两个主机。

## Apprise

[Apprise](https://github.com/caronc/apprise) 可以连接 Discord、Slack、Matrix、Signal、Pushover 以及
100 多种其他服务。Kept 与你在它旁边运行的 **Apprise API** 服务器通信，只有当
`KEPT_APPRISE_URL` 指向这样一个服务器时，才会向用户提供 **添加 Apprise**：

```yaml
# compose.yaml, beside the kept service
  apprise:
    image: caronc/apprise:2.0.0
    restart: unless-stopped

# and in the kept service's environment
KEPT_APPRISE_URL: http://apprise:8000
```

- 每个人添加自己的 **Apprise URL**（一个或多个，例如 `discord://…` 或 `mailto://…`）。它们像 webhook 的密钥一样加密，不会再次显示，并纳入
  [密钥轮换](/zh/admin/recovery-kit/)。
- Kept 使用 Apprise API 的无状态接口 `POST /notify/`，每条消息都附带这些 URL，因此
  Apprise 服务器不保存任何内容。它有意通过你的内网访问，并拒绝重定向。
- Apprise 的通用 `json://`、`xml://` 和 `form://` URL（以及它们带 `s` 的形式）可以指向任何主机，包括你网络中的机器，所以除非开启了 **允许内网地址**（管理员 → 设置），
  Kept 会拒绝它们。
- 发送失败时（某个服务拒绝时 Apprise 返回 424）会随提醒重试，并把该渠道标记为
  “自 … 起持续失败”。管理员告警不会发给 Apprise。

## 日历订阅源

每个人都可以在 **设置 →
通知 → 日历订阅源 → 创建链接** 中生成一个私密的 iCal 链接，包含到期事项和即将用完的物品。服务器上无需任何配置。

- **包含什么**：从一个月前到 13 个月后的全天事件，覆盖此人的所有空间：标题、位置路径、空间名称和一个指向 Kept 的链接。绝不包含金额、机密、备注或任何人的联系方式。只包含此人在某个渠道上会收到的类型，也不包含空间已关闭的 Kept 功能中的任何内容。要求双重验证的空间不包含在内。
- **链接**：`https://kept.example.org/cal/<token>.ics`，只显示一次。Kept 只保存令牌的 SHA-256，并在请求日志中隐去它。链接在生成时根据 `KEPT_PUBLIC_URL` 构建，所以在地址变更前生成的链接仍指向旧地址。
- **谁能读取**：任何拥有该链接的人，无需登录。未知或已撤销的链接，或者属于已停用账号的链接，都会返回 404，且不说明是哪种情况。每个链接每分钟最多可获取 60
  次。
- **撤销**：在链接上点 **撤销** 会永久终止它；订阅了它的日历将不再更新。列表会保留已撤销的那一行，并显示每个有效链接最后一次被获取的时间。每人最多同时持有 3 个有效链接。

Google 日历从 Google 的服务器获取链接，所以只有当 Kept 可以从互联网访问时才能在那里使用。
