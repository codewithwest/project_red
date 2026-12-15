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

const tabs = ["Agent", "Terminal", "Host files", "Security"];

const buttonStyle =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-craddle-accent px-3 py-2.5 text-sm font-medium text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-50";

const inputStyle =
  "min-w-0 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-3 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-blue-400 focus:ring-2 focus:ring-blue-400/20";

const panelStyle =
  "my-4 rounded-xl border border-craddle-border bg-craddle-panel p-5 shadow-lg shadow-black/10";

function PanelTitle({ icon: Icon, children }) {
  return (
    <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-100">
      <Icon size={18} className="text-blue-300" />
      {children}
    </h2>
  );
}

function Output({ children, terminal = false }) {
  return (
    <pre
      className={`my-3 min-h-16 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-4 text-sm leading-6 text-emerald-100/90 ${terminal ? "font-mono" : ""}`}
    >
      {children}
    </pre>
  );
}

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
    if (!window.confirm(`Write changes to this host file?\n${hostPath}`)) {
      return;
    }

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
    <div className="flex min-h-screen bg-craddle-bg text-slate-100">
      <aside className="flex w-56 shrink-0 flex-col gap-2 border-r border-slate-800 bg-craddle-sidebar p-4 max-sm:w-36">
        <div className="mb-7 px-2 py-2">
          <b className="text-lg tracking-[0.2em] text-white">CRADDLE</b>
          <p className="mt-1 text-[10px] tracking-widest text-slate-500">
            LOCAL INTELLIGENCE
          </p>
        </div>

        {tabs.map((item) => (
          <button
            key={item}
            className={`rounded-lg px-3 py-2.5 text-left text-sm transition ${
              tab === item
                ? "bg-blue-500/20 text-blue-200"
                : "text-slate-400 hover:bg-slate-800 hover:text-white"
            }`}
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}

        <p className="mt-auto px-2 pt-8 text-[10px] tracking-wider text-slate-600">
          DOCKER SANDBOX · LOCAL
        </p>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="flex h-16 items-center justify-between border-b border-slate-800 px-8 text-sm text-slate-400 max-sm:px-4">
          <span>{tab}</span>
          <span className="text-emerald-400">● Local workspace</span>
        </header>

        <section className="mx-auto max-w-4xl px-7 py-12 max-sm:px-4 max-sm:py-7">
          <p className="text-[10px] font-bold tracking-[0.22em] text-blue-300">
            YOUR LOCAL AI WORKSPACE
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight max-sm:text-2xl">
            {tab === "Agent" ? "What are we building today?" : tab}
          </h1>
          <p className="mt-2 text-sm text-craddle-muted">
            Small local model. Isolated execution. Visible actions.
          </p>

          <div className={panelStyle}>
            <label className="mb-2 block text-[10px] font-semibold tracking-wider text-slate-400">
              API TOKEN
            </label>
            <input
              className={inputStyle}
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Paste NEXUS_API_TOKEN from .env"
            />
          </div>

          {tab === "Agent" && (
            <div className={panelStyle}>
              <PanelTitle icon={Bot}>Agent conversation</PanelTitle>
              <Output>{reply}</Output>
              <div className="flex gap-2">
                <input
                  className={inputStyle}
                  value={msg}
                  onChange={(event) => setMsg(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && chat()}
                  placeholder="Ask Craddle..."
                />
                <button className={buttonStyle} onClick={chat} disabled={busy}>
                  <Send size={17} />
                </button>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Chat is advisory in this milestone; commands are not
                autonomously executed.
              </p>
            </div>
          )}

          {(tab === "Agent" || tab === "Terminal") && (
            <div className={panelStyle}>
              <PanelTitle icon={Terminal}>Docker sandbox terminal</PanelTitle>
              <Output terminal>{out}</Output>
              <div className="flex gap-2">
                <input
                  className={inputStyle}
                  value={cmd}
                  onChange={(event) => setCmd(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && run()}
                  placeholder="Bash command..."
                />
                <button className={buttonStyle} onClick={run} disabled={busy}>
                  <Play size={17} />
                </button>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Commands execute as an unprivileged user inside /workspace.
              </p>
            </div>
          )}

          {tab === "Host files" && (
            <div className={panelStyle}>
              <PanelTitle icon={Folder}>Controlled host files</PanelTitle>
              <p className="mb-4 text-sm leading-6 text-slate-400">
                Only directories configured in the native companion are
                accessible. Reads and writes require explicit UI actions.
              </p>
              <button className={buttonStyle} onClick={hostRoots}>
                Show allowed directories
              </button>
              <Output>{roots || "Host companion status not checked."}</Output>
              <div className="flex gap-2">
                <input
                  className={inputStyle}
                  value={hostPath}
                  onChange={(event) => setHostPath(event.target.value)}
                  placeholder="/home/you/NexusShared/example.txt"
                />
                <button
                  className={buttonStyle}
                  onClick={readHost}
                  disabled={busy}
                >
                  <FileText size={17} />
                </button>
              </div>
              <textarea
                className={`${inputStyle} mt-3 min-h-44 resize-y font-mono leading-6`}
                value={hostText}
                onChange={(event) => setHostText(event.target.value)}
                placeholder="File contents (max 200 KB)"
              />
              <button
                className={buttonStyle}
                onClick={writeHost}
                disabled={busy}
              >
                <Save size={17} />
                Write host file
              </button>
            </div>
          )}

          {tab === "Security" && (
            <div className={panelStyle}>
              <PanelTitle icon={Shield}>Security boundaries</PanelTitle>
              <p className="text-sm leading-7 text-slate-400">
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
