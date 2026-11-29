---
name: freellmapi
description: "Query and route requests through local FreeLLMAPI router (http://localhost:3001/v1 or /mcp) aggregating 87 free LLM provider tiers (Groq, Google AI Studio, Cerebras, Cloudflare Workers AI, etc.). Use when the user asks to query free models, offload heavy generation or batch tasks to free endpoints, inspect available free models, or check FreeLLMAPI router status."
---

# FreeLLMAPI Integration Skill

This skill connects Antigravity to a local or self-hosted **FreeLLMAPI** instance, providing access to 1,300+ free model endpoints across 87 AI providers behind a single unified interface.

---

## Architecture & Endpoints

When FreeLLMAPI is running locally, it exposes:
* **Dashboard & Web UI**: `http://localhost:3001`
* **OpenAI-Compatible API**: `http://localhost:3001/v1/chat/completions`
* **MCP Server**: `http://localhost:3001/mcp` (Streamable HTTP)
* **Model Catalog**: `http://localhost:3001/v1/models`

---

## Operating Modes

### 1. MCP Server Tool Mode (Automatic)
Configured in `~/.gemini/config/mcp_config.json`:
* Tools like `ask_freellmapi` allow the agent to directly delegate prompts to FreeLLMAPI models during conversation turns.
* Ensure the MCP toggle is enabled in the FreeLLMAPI dashboard under **Keys -> Agent compatibility**.

### 2. Script & Command Mode (Local Automation)
To query models or check status programmatically from Python or curl:

```bash
# Check router status & available models
curl http://localhost:3001/v1/models

# Send a chat completion request to the best free model (auto-routed)
curl -X POST http://localhost:3001/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <your-unified-key>" \
  -d '{
    "model": "auto",
    "messages": [
      {"role": "user", "content": "Hello from Antigravity"}
    ]
  }'
```

---

## Common Use Cases

1. **Offloading Bulk Operations**: For large text translations, bulk embeddings, or multi-prompt batch jobs where you want to conserve primary quota.
2. **Model Benchmarking**: Testing a prompt across diverse model families (e.g., Llama 3.3, Qwen 2.5, DeepSeek, Gemma, Mistral) without paying per token.
3. **Failover & High Availability**: Automatically falling back to alternate providers when one encounters rate limits.
