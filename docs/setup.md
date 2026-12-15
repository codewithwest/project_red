# Nexus OS setup (Linux, 8 GB RAM, CPU-only)

1. Install Docker Engine and the Compose plugin using your distribution's official instructions.
2. Create the bind-mount directory with `mkdir -p runtime/host-socket models`. Copy `.env.example` to `.env` and set `NEXUS_API_TOKEN` to a random value (for example, `openssl rand -hex 32`).
3. Run `docker compose up --build -d`.
4. Open http://localhost:5173 and paste the token.

## Optional local inference: Qwen3.5-0.8B

Download the official GGUF quantization to the exact path mounted by Docker:

```bash
mkdir -p models
curl -fL --retry 3 \
  "https://huggingface.co/ggml-org/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_0.gguf" \
  -o models/model.gguf
ls -lh models/model.gguf
docker compose --profile ai pull llm
docker compose --profile ai up -d llm
docker compose logs -f llm
```

Check the model server with `curl http://localhost:8081/health`. The Compose profile is `ai`; the host file `models/model.gguf` appears in the container as `/models/model.gguf`.

## Controlled host file access

The host companion runs natively on Linux. Create a dedicated shared folder and start the companion:

```bash
mkdir -p "$HOME/NexusShared" runtime/host-socket
export NEXUS_HOST_ALLOWED_DIRS="$HOME/NexusShared"
export NEXUS_HOST_SOCKET="$PWD/runtime/host-socket/host.sock"
python3 host-bridge/host_bridge.py
```

Craddle's **Files** view lists directories and files inside configured roots, allows you to open files up to 200 KB, and asks before writing changes. Directories are never added automatically.

If you explicitly want to browse your whole home directory, set the allowlist to it before starting the bridge:

```bash
export NEXUS_HOST_ALLOWED_DIRS="$HOME"
python3 host-bridge/host_bridge.py
```

This exposes your home directory to Craddle's host-file API, so the safer default is a dedicated folder or selected subdirectories (for example, `$HOME/Documents:$HOME/Projects`). The bridge still does not provide host shell execution, desktop control, Docker access, or access outside configured roots.

Do not mount `/var/run/docker.sock`, expose API ports to the LAN, or make the host socket world-writable.
