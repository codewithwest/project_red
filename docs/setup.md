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

The mounted host folder runs natively on Linux. Create a dedicated shared folder and start the companion:

```bash
mkdir -p "$HOME/NexusShared" runtime/host-socket
```

Craddle's **Files** view lists directories and files inside configured roots, allows you to open files up to 200 KB, and asks before writing changes. Directories are never added automatically.

If you explicitly want to browse your whole home directory, set the allowlist to it before starting the bridge:

```bash
```

This exposes your home directory to Craddle's host-file API, so the safer default is a dedicated folder or selected subdirectories (for example, `$HOME/Documents:$HOME/Projects`). The bridge still does not provide host shell execution, desktop control, Docker access, or access outside configured roots.

Do not mount `/var/run/docker.sock`, expose API ports to the LAN, or make the host socket world-writable.


## Mount a host folder into the sandbox

Set these values in `.env` before starting Compose:

```bash
HOST_FILES_DIR=/home/YOUR_USER/Documents/Craddle
HOST_UID=1000
HOST_GID=1000
```

Use your actual numeric IDs from `id -u` and `id -g`. The folder is mounted read-write at `/host` inside the sandbox. Keep this folder narrow: anything in it is visible to Bash running in the sandbox. Never mount your entire home directory unless you intentionally want to expose all of it.
