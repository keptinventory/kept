---
title: 用 Ollama 运行本地 AI
description: 用 compose.full.yaml 中的 Ollama 配置在自己的机器上运行 AI 模型，以及它的内存开销。
sidebar:
  order: 10
---

Kept 的 AI 功能（从照片和收据中自动填写、AI 助手、语义搜索）可以使用空间所有者在
**设置 → AI** 中连接的任何服务商。Ollama 在你自己的硬件上运行模型，数据不会离开它；
Kept 把它当作 **OpenAI 兼容接口** 服务商来对接。

:::caution[未经测试]
Ollama 尚未与 Kept 一起测量过。模型与 Kept 共用机器的内存，因此要准备多于
[Kept 测试时所用的 1 GB](/zh/install/hardware/) 的内存，并预计小模型在读取收据时比托管模型更慢、
准确度更低。
:::

## 设置

1. Ollama 随 `compose.full.yaml` 提供，而不是 `compose.yaml`：下载它，并在 `.env` 中设置
   `COMPOSE_FILE=compose.full.yaml`（[Caddy 和 Ollama](/zh/install/compose/#caddy-和-ollama)）。
   用 `ollama` 配置启动 Kept，然后用 Ollama 自己的命令把模型拉取进去：

   ```sh
   docker compose --profile ollama up -d
   docker compose exec ollama ollama pull <model>
   ```

   模型保存在 `ollama` 卷中。主机上不会开放任何端口：只有 Compose 网络中的 Kept 能访问 Ollama。
   在下载任何模型之前，镜像本身约 3.8 GB（amd64）或 2.8 GB（arm64）。

2. **允许内网地址。** `http://ollama:11434` 位于 Compose 自己的网络中，属于内网地址，
   Kept 默认会拒绝这类地址（[出站请求](/zh/admin/security-model/#出站请求ssrf)）。
   实例管理员需要先开启 **管理员 → 设置 → 允许内网地址**；否则添加服务商时会提示“该地址位于内网”。
   家庭网络中其他位置的 Ollama（或 LM Studio）也是如此。

3. 在 **设置 → AI** 中，添加一个 **OpenAI 兼容接口** 服务商，基础 URL 为
   `http://ollama:11434/v1`，模型填你拉取的那个。Ollama 会忽略 API 密钥，所以填任何值都可以。
