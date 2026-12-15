# Nexus OS setup (Linux, 8 GB RAM, CPU-only)

1. Install Docker Engine and the Compose plugin using your distribution's official instructions.
2. Create the bind-mount directory with `mkdir -p runtime/host-socket models`. Copy `.env.example` to `.env` and set `NEXUS_API_TOKEN` to a random value (for example, `openssl rand -hex 32`).
3. Run `docker compose up --build -d`.
4. Open http://localhost:5173 and paste the token.
5. Run `whoami && pwd && python3 --version && node --version` in the terminal panel.

## Optional local inference: Qwen3.5-0.8B

Craddle uses llama.cpp with a local GGUF model. For a small CPU-only setup, start with the official **Qwen3.5-0.8B Q4_0** quantization (about 563 MB). Download it to the exact host path that Docker mounts:

```bash
mkdir -p models
curl -fL --retry 3 \
  "https://huggingface.co/ggml-org/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_0.gguf" \
  -o models/model.gguf
ls -lh models/model.gguf
```

Pull the current llama.cpp server image (Qwen3.5 uses the `qwen35` architecture, so use a recent image), then start the AI profile:

```bash
docker compose --profile ai pull llm
docker compose --profile ai up -d llm
docker compose logs -f llm
```

The model server is available on loopback at `http://localhost:8081`. Check it with:

```bash
curl http://localhost:8081/health
```

The Compose profile is named `ai` (not `llm`). Keep the model file at `models/model.gguf`; the container reads it as `/models/model.gguf`.

Do not mount `/var/run/docker.sock` into the agent. Do not expose the API or model ports to the LAN or public internet. The first milestone deliberately does not enable host command execution or autonomous model tool calling.

## Controlled host file access

The host companion runs natively on Linux, outside Docker. Create a dedicated share directory and start the companion from the repository root:

```bash
mkdir -p "$HOME/NexusShared" runtime/host-socket
export NEXUS_HOST_ALLOWED_DIRS="$HOME/NexusShared"
export NEXUS_HOST_SOCKET="$PWD/runtime/host-socket/host.sock"
python3 host-bridge/host_bridge.py
```

Keep that process running. The API container receives only the Unix socket directory mount. In the UI, open **Host files**, inspect the allowed roots, enter a path inside one of those roots, and explicitly choose Read or Write. Writes ask for confirmation. The companion does not provide host command execution, desktop control, Docker access, or access outside the allowlisted roots.

Use only a dedicated share directory, not your home directory. Do not make the socket world-writable or expose the API to your network.
