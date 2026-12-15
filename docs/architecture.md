# Architecture
- React/Vite UI served by Nginx at 127.0.0.1:5173.
- FastAPI orchestrator at 127.0.0.1:8000, protected by a local API token.
- Non-root Docker sandbox with Bash, Python and Node, persistent /workspace, read-only root filesystem, dropped capabilities, CPU/RAM/PID limits.
- Optional llama.cpp GGUF server under the ai Compose profile.
- Host bridge is intentionally deferred. It will be a separate native companion with allowlisted filesystem actions, never generic host shell execution.

The initial chat endpoint is advisory and does not execute model-generated tool calls. Users run commands explicitly in the terminal until a reviewed planner/approval protocol is added.
