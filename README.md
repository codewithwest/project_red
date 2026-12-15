# project_red — Nexus OS

Nexus is a local-first AI workstation for Linux PCs, initially targeting 8 GB RAM and CPU-only inference.

## Design goals
- A React + Vite control centre for chat, terminal, workspace files and activity.
- A FastAPI orchestrator with explicit tool boundaries.
- A Docker sandbox for untrusted Bash/Python/Node workloads.
- A separate, narrowly scoped host companion for explicitly allowlisted host-file operations.
- Optional local GGUF inference through llama.cpp.

## Safety model
The model never receives unrestricted host shell access. Sandbox commands execute only inside the container. Host access is provided through narrow file APIs rooted in user-configured directories. Never mount the Docker socket into the agent. Keep all services bound to loopback unless a separately reviewed authentication and network policy is added.

## Development
See `docs/architecture.md` and `docs/setup.md`. The first implementation is being developed on `nexus/initial-implementation`.
