# Nexus host file companion

Run this process directly on the Linux host, not in Docker. It exposes only list/read/write operations over a Unix socket for explicitly allowed directories. It does not expose a shell, process execution, desktop control, or Docker API.

```bash
mkdir -p "$HOME/NexusShared" runtime/host-socket
python3 host-bridge/host_bridge.py
```

Set these variables before starting it:
- `NEXUS_HOST_ALLOWED_DIRS="$HOME/NexusShared"`
- `NEXUS_HOST_SOCKET="$PWD/runtime/host-socket/host.sock"`

The API container mounts the socket directory. Keep it local and do not make the socket world-writable. Review all writes; only grant directories intended for Nexus use.
