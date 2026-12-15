# Architecture

- **UI:** React/Vite built into Nginx at 127.0.0.1:5173. Includes Agent, Terminal, Host files and Security views.
- **API:** FastAPI at 127.0.0.1:8000. API requests require the local X-Nexus-Token.
- **Sandbox:** Separate non-root container with Bash, Python and Node. Commands are limited to the persistent /workspace, with read-only root filesystem, dropped capabilities, CPU/RAM/PID limits and no Docker socket.
- **Inference:** Optional llama.cpp GGUF server under the ai Compose profile, loopback-only on port 8081.
- **mounted host folder:** Native Python Unix-socket service. It exposes only list/read/write operations rooted in HOST_FILES_DIR. It has no shell, process execution, desktop control or Docker API. Host writes are initiated explicitly from the UI and confirmed by the user.

The initial chat endpoint is advisory and does not execute model-generated tool calls. The user explicitly submits terminal commands. Autonomous planning, tool routing, granular approval policies, browser automation and desktop streaming remain later milestones.


## Mount a host folder into the sandbox

Set these values in `.env` before starting Compose:

```bash
HOST_FILES_DIR=/home/YOUR_USER/Documents/Craddle
HOST_UID=1000
HOST_GID=1000
```

Use your actual numeric IDs from `id -u` and `id -g`. The folder is mounted read-write at `/host` inside the sandbox. Keep this folder narrow: anything in it is visible to Bash running in the sandbox. Never mount your entire home directory unless you intentionally want to expose all of it.
