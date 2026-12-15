import { useState } from "react";
import {
  Bot,
  FileText,
  Folder,
  Play,
  Save,
  Send,
  Shield,
  Terminal,
} from "lucide-react";

export default function App() {
  const [token, setToken] = useState("");
  const [tab, setTab] = useState("Agent");
  const [msg, setMsg] = useState("");
  const [reply, setReply] = useState(
    "Craddle is ready. Enter your API token, then ask a question.",
  );
  const [cmd, setCmd] = useState("whoami && pwd && ls -la");
  const [out, setOut] = useState("Sandbox terminal output will appear here.");
  const [busy, setBusy] = useState(false);
  const [hostPath, setHostPath] = useState("");
  const [hostText, setHostText] = useState("");
  const [roots, setRoots] = useState("");

  const headers = {
    "Content-Type": "application/json",
    "X-Nexus-Token": token,
  };

  async function chat() {
    if (!msg.trim() || !token) return;

    setBusy(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({ message: msg }),
      });
      const data = await response.json();
      setReply(data.reply || data.detail || "No response");
      setMsg("");
    } catch (error) {
      setReply(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    if (!cmd.trim() || !token) return;

    setBusy(true);
    setOut(`$ ${cmd}\nRunning...`);
    try {
      const response = await fetch("/api/command", {
        method: "POST",
        headers,
        body: JSON.stringify({
          command: cmd,
          cwd: "/workspace",
          timeout: 30,
        }),
      });
      const data = await response.json();
      setOut(
        `$ ${cmd}\n${data.stdout || ""}` +
          (data.stderr ? `\n[stderr]\n${data.stderr}` : "") +
          `\n[exit ${data.exit_code}]`,
      );
    } catch (error) {
      setOut(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function hostRoots() {
    try {
      const response = await fetch("/api/host/roots", { headers });
      const data = await response.json();
      setRoots(data.roots?.join("\n") || JSON.stringify(data));
    } catch (error) {
      setRoots(String(error));
    }
  }

  async function readHost() {
    if (!hostPath.trim()) return;

    setBusy(true);
    try {
      const response = await fetch("/api/host/read", {
        method: "POST",
        headers,
        body: JSON.stringify({ path: hostPath }),
      });
      const data = await response.json();
      setHostText(data.content || data.detail || "");
    } catch (error) {
      setHostText(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function writeHost() {
    if (!hostPath.trim()) return;

    const confirmed = window.confirm(
      `Write changes to this host file?\n${hostPath}`,
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      const response = await fetch("/api/host/write", {
        method: "POST",
        headers,
        body: JSON.stringify({ path: hostPath, content: hostText }),
      });
      const data = await response.json();
      setRoots(data.ok ? `Saved: ${data.path}` : JSON.stringify(data));
    } catch (error) {
      setRoots(String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="layout">
      <aside>
        <div className="brand">
          <b>CRADDLE</b>
          <small>LOCAL INTELLIGENCE</small>
        </div>

        {["Agent", "Terminal", "Host files", "Security"].map((item) => (
          <button
            key={item}
            className={tab === item ? "active" : ""}
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}

        <small className="foot">DOCKER SANDBOX · LOCAL</small>
      </aside>

      <main>
        <header>
          <span>{tab}</span>
          <span>● Local workspace</span>
        </header>

        <section>
          <p className="eyebrow">YOUR LOCAL AI WORKSPACE</p>
          <h1>{tab === "Agent" ? "What are we building today?" : tab}</h1>
          <p className="muted">
            Small local model. Isolated execution. Visible actions.
          </p>

          <div className="panel">
            <label>API TOKEN</label>
            <input
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Paste NEXUS_API_TOKEN from .env"
            />
          </div>

          {tab === "Agent" && (
            <div className="panel">
              <h3>
                <Bot /> Agent conversation
              </h3>
              <pre>{reply}</pre>
              <div className="row">
                <input
                  value={msg}
                  onChange={(event) => setMsg(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && chat()}
                  placeholder="Ask Craddle..."
                />
                <button onClick={chat} disabled={busy}>
                  <Send />
                </button>
              </div>
              <small>
                Chat is advisory in this milestone; commands are not
                autonomously executed.
              </small>
            </div>
          )}

          {(tab === "Agent" || tab === "Terminal") && (
            <div className="panel">
              <h3>
                <Terminal /> Docker sandbox terminal
              </h3>
              <pre className="terminal">{out}</pre>
              <div className="row">
                <input
                  value={cmd}
                  onChange={(event) => setCmd(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && run()}
                  placeholder="Bash command..."
                />
                <button onClick={run} disabled={busy}>
                  <Play />
                </button>
              </div>
              <small>
                Commands execute as an unprivileged user inside /workspace.
              </small>
            </div>
          )}

          {tab === "Host files" && (
            <div className="panel">
              <h3>
                <Folder /> Controlled host files
              </h3>
              <p>
                Only directories configured in the native companion are
                accessible. Reads and writes require explicit UI actions.
              </p>
              <button onClick={hostRoots}>Show allowed directories</button>
              <pre>{roots || "Host companion status not checked."}</pre>
              <div className="row">
                <input
                  value={hostPath}
                  onChange={(event) => setHostPath(event.target.value)}
                  placeholder="/home/you/NexusShared/example.txt"
                />
                <button onClick={readHost} disabled={busy}>
                  <FileText />
                </button>
              </div>
              <textarea
                value={hostText}
                onChange={(event) => setHostText(event.target.value)}
                placeholder="File contents (max 200 KB)"
              />
              <button onClick={writeHost} disabled={busy}>
                <Save /> Write host file
              </button>
            </div>
          )}

          {tab === "Security" && (
            <div className="panel">
              <h3>
                <Shield /> Security boundaries
              </h3>
              <p>
                Sandbox has no Docker socket, runs non-root, drops Linux
                capabilities and has CPU/RAM/PID limits. Host bridge only
                permits file operations inside configured directories; it has
                no host shell endpoint.
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
