# Nexus OS setup (Linux, 8 GB RAM, CPU-only)

1. Install Docker Engine and the Compose plugin using your distribution's official instructions.
2. Copy .env.example to .env and set NEXUS_API_TOKEN to a random value (openssl rand -hex 32).
3. Run docker compose up --build -d.
4. Open http://localhost:5173 and paste the token.
5. Run whoami && pwd && python3 --version && node --version in the terminal panel.

Optional local inference: put a trusted, chat-template-compatible Qwen3-0.6B Instruct GGUF Q4_K_M file at models/model.gguf, then run docker compose --profile ai up -d. The llama.cpp endpoint is loopback-only on port 8081.

Do not mount /var/run/docker.sock into the agent. Do not expose the API or model ports to the LAN or public internet. The first milestone deliberately does not enable host command execution or autonomous model tool calling.
