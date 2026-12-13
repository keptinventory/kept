---
title: 标签 Webhook
description: "把标签发送到你自己的打印服务，而不是在浏览器中打印：如何设置、Kept 发送什么、如何签名，以及通过 API 打印。"
---

**标签 Webhook** 会让标签上的 **打印** 把该标签发送到你运营的地址，例如打印桥接、打印机前面的小型服务，或 n8n 中的自动化流程。Kept 本身不与打印机通信，也不绘制标签：它只 POST 标签的数据，版式和打印机由你的接收端决定。

一个空间最多有一个标签 Webhook。设置之后，标签上的 **打印** 不再打开浏览器的打印对话框，而是询问份数并把标签发送到 Webhook。同一对话框中的 **改在浏览器中打印** 仍可使用原来的方式。没有标签 Webhook 时，一切照旧。

可选功能：只有在你想用浏览器以外的方式打印标签时才需要。

## 设置

空间的所有者或管理员：**空间设置 → 标签 Webhook**，然后点击 **设置 Webhook**。

| 字段 | 说明 |
|---|---|
| **Webhook 地址** | 必填。Kept 把标签发送到的地址，例如 `https://labels.example.com/print`。`http` 或 `https`，最多 500 个字符，不含 `#fragment`。 |
| **请求头名称** | 可选。密钥所在的请求头，例如 `Authorization`。字母、数字和连字符，以字母开头。不能是 HTTP 或 Kept 自身使用的名称，如 `Host`、`Cookie`、`Content-*`、`Proxy-*` 或 `Kept-*`。 |
| **密钥** | 可选。通过上面的请求头发送，并用于为每个请求签名。可打印字符，最多 512 个；空格只能出现在中间，开头和结尾不能有。对于 `Authorization` 请求头，请输入完整的值，例如 `Bearer abc123`。 |
| **参数** | 可选。最多 20 对名称与值，随每个请求以 `params` 发送：打印机名称、标签尺寸，以及接收端需要的任何内容。名称由字母、数字和 `_ . -` 组成；值最多 200 个字符。 |

**测试 Webhook** 会向已保存的地址发送一张示例标签，并显示接收端返回的状态。示例是一个真实的 `label.print` 请求，数据是虚构的（“家”中的“无线电钻”）。它带有测试标记：请求体中是 `"test": true`，另有请求头 `Kept-Test: true`；真正的打印则是 `"test": false`，没有这个请求头。不查看该标记的接收端无法把它与一次真正的打印区分开，所以 **它可能会真的打印一张标签**。每分钟最多测试六次。

## 签名和认证都是可选的

只有地址是必填的。Kept 发送什么取决于你填写了什么：

| 请求头名称 | 密钥 | Kept 发送 |
|---|---|---|
| 已填写 | 已填写 | 该请求头中的密钥，以及 `Kept-Signature` |
| 空 | 已填写 | 仅 `Kept-Signature` |
| 已填写 | 空 | 没有额外内容：不含密钥的请求头绝不会发送 |
| 空 | 空 | 没有额外内容 |

没有密钥时，请求 **不带签名，也不带任何认证**，设置页面会明确提示。任何知道该地址的人都可以向它 POST，所以请使用密钥，除非接收端所在的网络只有你能访问。

如果地址以 `http://` 开头，密钥会以明文传输，设置页面会对此给出警告。接收端支持时，请使用 `https://` 地址。

`Kept-Signature` 的校验方式与[每个 Webhook 的签名](/zh/users/webhooks/#校验签名)相同：`t=<Unix 秒>,v1=<"<t>.<body>" 的 HMAC-SHA256>`。每个请求还带有 `Content-Type: application/json`、`Kept-Event: label.print`，以及一个 `Kept-Delivery` ID：使用相同 `Idempotency-Key` 发出的请求，其 ID 相同；其他每次发送的 ID 都是新的。已经收下某次投递的接收端据此可以丢弃它的重复请求。

密钥以密封方式保存，之后不再显示，也不会写入任何日志或历史记录。字段留空会保留已保存的密钥，**移除密钥** 则会清除它。

**更改地址或请求头名称会丢弃已保存的密钥**，除非你在更改的同时输入新的密钥。密钥绝不会被发送给你当初设定之外的另一个接收端。

## Kept 发送什么

每次打印一个 POST，内容为 JSON。物品和容器的结构相同，容器多一个 `details.contents`；位置有自己的 `details`。

| 字段 | 含义 |
|---|---|
| `event` | 始终为 `label.print` |
| `kind` | `thing`、`container` 或 `place` |
| `id` | 物品或位置的 ID |
| `short_code` | 它的[短 ID](/zh/users/short-ids/)，例如 `K7D2QX` |
| `label_url` | 标签二维码打开的地址：`<你的 Kept 地址>/l/<short_code>` |
| `url` | 该物品或位置在 Kept 中的页面 |
| `own_codes` | 你为它设置的自有编码，按字母顺序；没有则为空 |
| `name` | 名称 |
| `path` | 它在哪里：先是空间的名称，然后是它上面的各级位置和容器。无论 **打印位置** 如何设置都会发送；是否打印由你的模板决定 |
| `location` | 空间的 `id` 和 `name` |
| `copies` | 打印份数，1 到 99 |
| `params` | 你设置的参数，原样发送；没有则为 `{}` |
| `sent_at` | Kept 发送的时间，UTC 的 ISO 8601 格式 |
| `test` | **测试 Webhook** 发送的示例中为 `true`，每次真正的打印中为 `false` |
| `quantity` | 仅物品和容器 |
| `details` | 见下文 |

**物品**或**容器**的 `details`：`type`、`brand`、`model`、`serial` 和 `condition`（文本或 `null`），`lifecycle`（例如 `in_use`），`container`（容器为 `true`），`tags`（标签名称）以及 `purchase`，它要么是 `null`，要么只含 `purchased_on`（日期或 `null`）。**容器**还有 `contents`，即直接放在其中的物品数量。**位置**的 `details`：`place_kind`、`children`（它的直接子位置）和 `things`（直接放在其中的物品）。

**绝不会发送的内容：** 备注、价格、收据和文件、照片，以及物品上未在此列出的任何内容。Kept 从固定的清单中挑选字段，不会转发整条记录。

一个物品：

```json
{
  "event": "label.print",
  "kind": "thing",
  "id": "0190f3a2-5b7c-7d10-9e21-3c4d5e6f7a8b",
  "short_code": "K7D2QX",
  "label_url": "https://kept.example.invalid/l/K7D2QX",
  "url": "https://kept.example.invalid/t/K7D2QX",
  "own_codes": ["G-03"],
  "name": "Cordless drill",
  "path": ["Home", "Garage", "Shelf 2"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "quantity": 1,
  "copies": 1,
  "details": {
    "type": "Power tool",
    "brand": "ExampleBrand",
    "model": "X200",
    "serial": "SN-0000-EXAMPLE",
    "lifecycle": "in_use",
    "condition": "good",
    "container": false,
    "tags": ["tools"],
    "purchase": { "purchased_on": "2026-01-15" }
  },
  "params": { "printer": "garage" },
  "sent_at": "2026-12-02T09:30:00.000Z",
  "test": false
}
```

容器（箱子、抽屉柜）的 `"kind"` 为 `"container"`，`"container"` 为 `true`，`details` 中多一个字段：

```json
{
  "event": "label.print",
  "kind": "container",
  "id": "0190f3a2-6c1d-7e22-8a33-4d5e6f7a8b9c",
  "short_code": "M4PH8N",
  "label_url": "https://kept.example.invalid/l/M4PH8N",
  "url": "https://kept.example.invalid/t/M4PH8N",
  "own_codes": [],
  "name": "Winter clothes",
  "path": ["Home", "Attic"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "quantity": 1,
  "copies": 2,
  "details": {
    "type": "Box",
    "brand": null,
    "model": null,
    "serial": null,
    "lifecycle": "in_use",
    "condition": null,
    "container": true,
    "tags": [],
    "purchase": null,
    "contents": 12
  },
  "params": {},
  "sent_at": "2026-12-02T09:31:10.000Z",
  "test": false
}
```

一个位置：

```json
{
  "event": "label.print",
  "kind": "place",
  "id": "0190f3a2-7d2e-7f33-9b44-5e6f7a8b9c0d",
  "short_code": "R9WT3C",
  "label_url": "https://kept.example.invalid/l/R9WT3C",
  "url": "https://kept.example.invalid/p/R9WT3C",
  "own_codes": [],
  "name": "Shelf 2",
  "path": ["Home", "Garage"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "copies": 1,
  "details": { "place_kind": "shelf", "children": 0, "things": 14 },
  "params": {},
  "sent_at": "2026-12-02T09:32:05.000Z",
  "test": false
}
```

## 打印

标签上的 **打印**（物品或容器的标签、位置的标签、搬家箱子）会打开 **打印标签**。选择份数（1 到 99），然后点击 **打印**。Kept 发送标签，对话框随一条消息关闭；如果出了问题，对话框会保持打开，说明原因，并提供 **重试**。空间中所有可以打印标签的人都能使用。它要求 **标签** 模块处于开启状态。

- **你的接收端返回了 2xx。** 该标签视为已打印，与对纸张使用 **打印效果正常吗？** 确认的效果相同：保留第一次的时间。
- **其他情况。** 被拒绝、重定向（Kept 不会跟随重定向）、10 秒内没有响应，或地址无法访问，都会显示为“打印机未接收标签”，并在接收端有返回时附上它返回的状态。Kept 绝不会显示接收端回写的内容。该标签保持未打印状态。
- **不会自动重试。** 每次点击 Kept 只发送一次。失败的打印不会排队，请点击 **重试**。
- **限制。** 每个空间每分钟最多打印 30 次。
- **尚无短 ID 的标签**（仍在生成中）无法发送。请稍后再试。

每一次打印，以及 Webhook 的设置、更改和移除，都会记录在历史记录中：打印了什么、多少份、是否发出，但绝不包含地址、参数或密钥。

## 通过 API 打印

具有写入权限的个人令牌无需使用应用即可打印。在 **设置 → 外部连接** 中创建一个；调用需要空间的 ID：

```
POST /api/v1/locations/<location id>/label-webhook/print
Authorization: Bearer kpt_…
Idempotency-Key: print-drill-1
Content-Type: application/json

{ "target": { "kind": "thing", "id": "<thing id>" }, "copies": 2 }
```

`kind` 为 `thing`（容器也是物品）或 `place`；`copies` 可选，1 到 99，默认为 1。返回内容为 `{"ok": true, "status": 200}`，其中 `status` 是你的接收端返回的状态。如果标签已发出但 Kept 无法写入它的历史记录行，返回内容还会带有 `"auditRecorded": false`；标签已经发送，用相同的键重复请求会再发送一次，并带有相同的 `Kept-Delivery`。

请发送 `Idempotency-Key`：第一次请求得到答复之后，用相同的键重复同一个请求，会直接返回第一次请求的结果，并带有 `Idempotent-Replayed: true`，既不会再发送一张标签，也不会再写一行历史记录（[幂等性](/developers/api/#idempotency)）。如果重复请求在第一次仍在等待你的接收端时到达，可能会再发送一张标签；两次发送带有相同的 `Kept-Delivery`，丢弃已收下投递的接收端因此只会打印一次。没有键时，每次调用都会打印，且各有自己的 `Kept-Delivery`。

| 返回 | 含义 |
|---|---|
| `403` | 令牌所属用户无权在此空间打印标签（没有 `labels.use`） |
| `404` | 空间没有标签 Webhook，或该物品或位置不是你能看到的 |
| `409 conflict` | 已保存的 Webhook 无法使用：它与其密封副本不再一致，或此服务器无法打开它。所有者或管理员在应用中重新保存它，或将其移除 |
| `409 label_code_pending` | 该标签尚无短 ID |
| `429` | 此空间每分钟打印超过 30 次 |
| `502 webhook_failed` | 接收端没有接收。`reason` 为 `timeout`、`network`、`private_address`、`redirect_refused` 或 `http_<status>` |

令牌不能读取或更改 Webhook 的设置：这要由所有者或管理员在应用中完成。

## 你自己网络中的地址

Kept 拒绝向内网地址（例如 `192.168.x.x`）发送。对于位于你自己网络中的接收端，实例管理员可以在 **管理员 → 注册**（**允许内网地址**）中允许这些地址。同一个开关也会让 AI 服务商、Homebox 导入、OIDC 登录和其他所有 Webhook 能访问该网络，所以开启前要清楚谁能添加这些。参见[安全模型](/zh/admin/security-model/#出站请求ssrf)。

## 出了问题

- **“已保存的设置需要重新保存”。** 无法读取已保存的 Webhook：其数据行在 Kept 之外被改动，或此服务器无法打开它，这在没有密钥（`KEPT_SECRET_KEY`）的情况下恢复数据库之后，以及该密钥丢失或被更改时都会发生。发送会停止，**打印**会回到浏览器打印，直到所有者或管理员打开 **空间设置 → 标签 Webhook**，并选择 **重新保存 Webhook** 或 **移除 Webhook**。已保存的密钥和参数不会保留：请重新输入。
- **Kept 因为是内网地址而拒绝该地址。** 见上文。
- **测试可以，打印不行。** 打印发送的是真实物品的数据：请在接收端的日志中查找 `Kept-Delivery` 中的 ID。
