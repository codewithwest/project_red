import { useState } from "react";
import {
  Activity, ArrowUpRight, Bot, Check, ChevronRight, Command, File,
  FileText, Folder, FolderOpen, HardDrive, Home, LockKeyhole, Play,
  RefreshCw, Save, Send, ShieldCheck, Sparkles, Terminal, X,
} from "lucide-react";

const nav = [
  { name: "Overview", icon: Home },
  { name: "Agent", icon: Bot },
  { name: "Terminal", icon: Terminal },
  { name: "Files", icon: Folder },
  { name: "Security", icon: ShieldCheck },
];

const panel = "rounded-2xl border border-white/[0.08] bg-[#111a27]/90 shadow-[0_18px_55px_rgba(0,0,0,.18)]";
const field = "w-full rounded-xl border border-white/10 bg-[#0a111b] px-4 py-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-cyan-400/50 focus:ring-4 focus:ring-cyan-400/10";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-[#07131b] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40";
const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40";

function SectionTitle({ icon: Icon, title, detail }) {
  return <div className="mb-5 flex items-start gap-3"><div className="rounded-xl border border-cyan-300/15 bg-cyan-300/10 p-2.5 text-cyan-300"><Icon size={18}/></div><div><h2 className="font-semibold text-white">{title}</h2>{detail && <p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>}</div></div>;
}
function TerminalOutput({ children }) {
  return <pre className="min-h-36 overflow-auto whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-[#070c13] p-4 font-mono text-xs leading-6 text-emerald-200/90">{children}</pre>;
}

export default function App() {
  const [token, setToken] = useState("");
  const [page, setPage] = useState("Overview");
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([]);
  const [command, setCommand] = useState("whoami && pwd && ls -la");
  const [terminal, setTerminal] = useState("Waiting for your first command…");
  const [busy, setBusy] = useState(false);
  const [roots, setRoots] = useState([]);
  const [currentPath, setCurrentPath] = useState("");
  const [entries, setEntries] = useState([]);
  const [selectedPath, setSelectedPath] = useState("");
  const [fileContent, setFileContent] = useState("");
  const [notice, setNotice] = useState("");
  const [apiTest, setApiTest] = useState({ status: "idle", detail: "" });

  const headers = { "Content-Type": "application/json", "X-Nexus-Token": token };
  async function request(path, options = {}) {
    const response = await fetch(path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || data.error || `Request failed (${response.status})`);
    return data;
  }
  async function testApi() {
    if (!token || busy) return;
    setBusy(true);
    setApiTest({ status: "testing", detail: "Checking API and local model…" });
    try {
      const health = await request("/health");
      if (!health.ok) throw new Error("API health check failed.");
      const result = await request("/api/chat", {
        method: "POST",
        body: JSON.stringify({
          messages: [{ role: "user", content: "Reply with: Craddle API test successful." }],
        }),
      });
      if (!result.reply?.trim()) throw new Error("API responded, but the model returned an empty reply.");
      setApiTest({ status: "success", detail: `Connected · Model replied: ${result.reply.trim()}` });
    } catch (error) {
      setApiTest({ status: "error", detail: error.message || "API test failed." });
    } finally {
      setBusy(false);
    }
  }

  async function chat() {
    const text = message.trim();
    if (!text || !token || busy) return;
    const nextMessages = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    setMessage("");
    setBusy(true);
    try {
      const data = await request("/api/chat", {
        method: "POST",
        body: JSON.stringify({ messages: nextMessages, host_path: currentPath || null }),
      });
      setMessages([...nextMessages, { role: "assistant", content: data.reply || "The model returned an empty response." }]);
      // Refresh the mounted-folder listing after Craddle runs Bash so files it creates
      // become visible immediately in the Files browser.
      if ((data.tool_steps || 0) > 0) {
        try {
          const listing = await request("/api/host/list", {
            method: "POST",
            body: JSON.stringify({ path: currentPath || "/host" }),
          });
          setCurrentPath(listing.path);
          setEntries(listing.entries || []);
        } catch {
          // Keep the chat response; the Files page can be refreshed manually.
        }
      }
    } catch (error) {
      setMessages([...nextMessages, { role: "assistant", content: error.message }]);
    } finally {
      setBusy(false);
    }
  }
  async function run() {
    if (!command.trim() || !token || busy) return;
    setBusy(true); setTerminal(`$ ${command}\nRunning…`);
    try {
      const data = await request("/api/command", { method: "POST", body: JSON.stringify({ command, cwd: command.includes("/host") ? "/host" : "/workspace", timeout: 30 }) });
      setTerminal(`$ ${command}\n${data.stdout || ""}${data.stderr ? `\n[stderr]\n${data.stderr}` : ""}\n[exit ${data.exit_code}]`);
    } catch (error) { setTerminal(error.message); } finally { setBusy(false); }
  }
  async function loadRoots() {
    try {
      const data = await request("/api/host/roots");
      setRoots(data.roots || []);
      if (!currentPath && data.roots?.length) await browse(data.roots[0]);
      setNotice("Allowed locations loaded.");
    } catch (error) { setNotice(error.message); }
  }
  async function browse(path) {
    setBusy(true);
    try { const data = await request("/api/host/list", { method: "POST", body: JSON.stringify({ path }) }); setCurrentPath(data.path); setEntries(data.entries || []); setSelectedPath(""); setFileContent(""); setNotice(""); }
    catch (error) { setNotice(error.message); } finally { setBusy(false); }
  }
  async function openFile(path) {
    setBusy(true);
    try { const data = await request("/api/host/read", { method: "POST", body: JSON.stringify({ path }) }); setSelectedPath(path); setFileContent(data.content || ""); setNotice(`Opened ${path}`); }
    catch (error) { setNotice(error.message); } finally { setBusy(false); }
  }
  async function saveFile() {
    if (!selectedPath || busy) return;
    if (!window.confirm(`Save changes to ${selectedPath}?`)) return;
    setBusy(true);
    try { await request("/api/host/write", { method: "POST", body: JSON.stringify({ path: selectedPath, content: fileContent }) }); setNotice("File saved successfully."); }
    catch (error) { setNotice(error.message); } finally { setBusy(false); }
  }

  const titles = {
    Overview: ["Good to see you.", "Your private AI workspace, running on your machine."],
    Agent: ["Talk to Craddle.", "A local assistant that can inspect mounted files and run sandbox commands."],
    Terminal: ["Your command space.", "Run Bash in the container, with your selected host folder mounted at /host."],
    Files: ["Your files, on your terms.", "Browse the host folder mounted into the container at /host."],
    Security: ["Control stays with you.", "A clear boundary between your PC and the sandbox."],
  };

  return (
    <div className="h-dvh overflow-hidden bg-[#080e17] text-slate-200">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_70%_-15%,rgba(34,211,238,.12),transparent_42%),radial-gradient(ellipse_at_0%_70%,rgba(59,130,246,.07),transparent_35%)]"/>
      <div className="relative mx-auto flex h-full min-h-0 max-w-[1600px] overflow-hidden">
        <aside className="flex h-full w-[248px] shrink-0 flex-col border-r border-white/[0.07] bg-[#0b121d]/90 px-4 py-6 max-lg:w-[76px] max-lg:items-center max-sm:w-[60px] max-sm:px-2">
          <div className="mb-10 flex w-full items-center gap-3 px-2 max-lg:justify-center max-lg:px-0">
            <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-cyan-300 text-[#07131b] shadow-lg shadow-cyan-400/20"><Command size={21}/></div>
            <div className="max-lg:hidden"><div className="text-sm font-black tracking-[.22em] text-white">CRADDLE</div><div className="mt-1 text-[9px] font-semibold tracking-[.2em] text-slate-500">LOCAL INTELLIGENCE</div></div>
          </div>
          <div className="mb-3 px-3 text-[9px] font-bold tracking-[.2em] text-slate-600 max-lg:hidden">WORKSPACE</div>
          <nav className="flex w-full flex-col gap-1">
            {nav.map(({ name, icon: Icon }) => <button key={name} onClick={() => { setPage(name); if (name === "Files" && token) loadRoots(); }} title={name} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition max-lg:justify-center max-lg:px-0 ${page === name ? "bg-cyan-300/[0.12] font-semibold text-cyan-200 ring-1 ring-cyan-300/10" : "text-slate-500 hover:bg-white/[0.04] hover:text-slate-200"}`}><Icon size={18}/><span className="max-lg:hidden">{name}</span>{page === name && <span className="ml-auto size-1.5 rounded-full bg-cyan-300 max-lg:hidden"/>}</button>)}
          </nav>
          <div className="mt-auto w-full rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3 max-lg:hidden">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-300"><ShieldCheck size={14} className="text-emerald-400"/> Private by design</div>
            <p className="text-[11px] leading-5 text-slate-500">Local model · isolated execution · explicit host access</p>
          </div>
        </aside>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <header className="flex h-[72px] shrink-0 items-center justify-between border-b border-white/[0.07] px-8 max-sm:px-4">
            <div className="flex items-center gap-2 text-xs text-slate-500"><span>Craddle</span><ChevronRight size={13}/><span className="text-slate-300">{page}</span></div>
            <div className="flex items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-3 py-1.5 text-[11px] font-medium text-emerald-300"><span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,.8)]"/> Local workspace</div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"><div className="mx-auto max-w-6xl px-8 py-6 max-md:px-5 max-sm:px-4 max-sm:py-5">
            <div className="mb-8">
              <div className="mb-3 flex items-center gap-2 text-[10px] font-bold tracking-[.22em] text-cyan-300"><Sparkles size={13}/> YOUR PERSONAL COMPUTING SPACE</div>
              <h1 className="text-3xl font-semibold tracking-tight text-white max-sm:text-2xl">{titles[page][0]}</h1>
              <p className="mt-2 text-sm text-slate-500">{titles[page][1]}</p>
            </div>

            <div className={`${panel} mb-6 p-4`}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-xl bg-white/[0.05] text-slate-400"><LockKeyhole size={16}/></div>
                <div className="min-w-[150px] flex-1"><div className="text-xs font-semibold text-slate-200">API connection</div><div className="mt-1 text-[11px] text-slate-500">Token stays in this browser session.</div></div>
                <input className={`${field} max-w-sm py-2.5`} type="password" value={token} onChange={e => { setToken(e.target.value); setApiTest({ status: "idle", detail: "" }); }} placeholder="Paste NEXUS_API_TOKEN"/>
                <button className={secondary} onClick={testApi} disabled={!token || busy}>{apiTest.status === "testing" ? <RefreshCw size={14} className="animate-spin"/> : <Activity size={14}/>} Test API</button>
                <span className={`rounded-lg px-2.5 py-2 text-[10px] font-semibold ${token ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}>{token ? "TOKEN ENTERED" : "NOT CONNECTED"}</span>
              </div>
              {apiTest.detail && <div className={`mt-3 rounded-xl border px-4 py-3 text-xs leading-5 ${apiTest.status === "success" ? "border-emerald-400/20 bg-emerald-400/[0.05] text-emerald-300" : apiTest.status === "error" ? "border-rose-400/20 bg-rose-400/[0.05] text-rose-300" : "border-white/[0.07] bg-white/[0.03] text-slate-400"}`}>{apiTest.detail}</div>}
            </div>

            {page === "Overview" && <>
              <div className="grid gap-4 md:grid-cols-3">
                {[{icon:Bot,label:"Local assistant",value:"Qwen3.5",sub:"Runs on your machine"},{icon:Terminal,label:"Execution",value:"Sandboxed",sub:"Bash · Python · Node"},{icon:HardDrive,label:"Host access",value:"Mounted",sub:"One selected folder at /host"}].map(({icon:Icon,label,value,sub}) => <div key={label} className={`${panel} p-5`}><div className="mb-5 flex size-9 items-center justify-center rounded-xl bg-cyan-300/[0.08] text-cyan-300"><Icon size={18}/></div><div className="text-xs text-slate-500">{label}</div><div className="mt-1 text-lg font-semibold text-white">{value}</div><div className="mt-1 text-[11px] text-slate-600">{sub}</div></div>)}
              </div>
              <div className="mt-5 grid gap-4 lg:grid-cols-[1.3fr_.7fr]">
                <button onClick={() => setPage("Agent")} className={`${panel} group p-6 text-left transition hover:border-cyan-300/25`}><div className="mb-8 flex items-center justify-between"><div className="rounded-xl bg-cyan-300/10 p-3 text-cyan-300"><Bot size={22}/></div><ArrowUpRight size={18} className="text-slate-600 transition group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:text-cyan-300"/></div><h2 className="text-lg font-semibold text-white">Start a conversation</h2><p className="mt-2 max-w-md text-sm leading-6 text-slate-500">Ask questions, plan a task, or get help writing a command for your local environment.</p></button>
                <button onClick={() => setPage("Terminal")} className={`${panel} group p-6 text-left transition hover:border-cyan-300/25`}><div className="mb-8 flex items-center justify-between"><div className="rounded-xl bg-blue-400/10 p-3 text-blue-300"><Terminal size={22}/></div><ArrowUpRight size={18} className="text-slate-600 transition group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:text-cyan-300"/></div><h2 className="text-lg font-semibold text-white">Open terminal</h2><p className="mt-2 text-sm leading-6 text-slate-500">Use Bash inside the container. Your selected host folder is available at /host.</p></button>
              </div>
            </>}

            {page === "Agent" && <div className={`${panel} p-5 sm:p-6`}>
              <SectionTitle icon={Bot} title="Craddle assistant" detail="Chat with your local model. Earlier turns stay in this conversation."/>
              <div className="mb-4 max-h-[520px] min-h-40 space-y-4 overflow-y-auto rounded-xl border border-white/[0.06] bg-[#0a111b] p-4">
                {messages.length === 0 && <div className="flex gap-3 text-sm leading-7 text-slate-400"><Sparkles size={17} className="mt-1 shrink-0 text-cyan-300"/><p>Hi, I’m Craddle. Ask me a question or tell me what you’re trying to do.</p></div>}
                {messages.map((item, index) => <div key={index} className={item.role === "user" ? "flex justify-end" : "flex justify-start"}>
                  <div className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-7 ${item.role === "user" ? "rounded-tr-sm bg-cyan-300/10 text-cyan-50" : "rounded-tl-sm border border-white/[0.06] bg-white/[0.035] text-slate-300"}`}>
                    <div className="mb-1 text-[10px] font-bold tracking-wider text-slate-500">{item.role === "user" ? "YOU" : "CRADDLE"}</div>
                    {item.content}
                  </div>
                </div>)}
                {busy && <div className="text-xs text-cyan-300">Craddle is thinking…</div>}
              </div>
              <div className="flex gap-2"><input className={field} value={message} onChange={e => setMessage(e.target.value)} onKeyDown={e => e.key === "Enter" && chat()} placeholder="Ask Craddle anything…"/><button className={primary} onClick={chat} disabled={busy || !token || !message.trim()}><Send size={16}/><span className="hidden sm:inline">Send</span></button></div>
              <p className="mt-3 text-[11px] text-slate-600">Craddle can inspect /workspace and the mounted /host folder. Terminal commands run inside the container.</p>
            </div>}

            {page === "Terminal" && <div className={panel + " p-5 sm:p-6"}><SectionTitle icon={Terminal} title="Sandbox terminal" detail="Commands run inside the isolated container. The host folder is mounted at /host."/><TerminalOutput>{terminal}</TerminalOutput><div className="mt-3 flex gap-2"><input className={field + " font-mono"} value={command} onChange={e => setCommand(e.target.value)} onKeyDown={e => e.key === "Enter" && run()} placeholder="Enter a Bash command…"/><button className={primary} onClick={run} disabled={busy || !token || !command.trim()}><Play size={16}/><span className="hidden sm:inline">Run</span></button></div><div className="mt-3 flex items-center gap-2 text-[11px] text-slate-600"><Activity size={13}/> Timeout 30s <span>·</span> Working directory /workspace <span>·</span> Container only</div></div>}

            {page === "Files" && <div className={panel + " p-5 sm:p-6"}><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><SectionTitle icon={FolderOpen} title="Mounted folder browser" detail="Browse the host folder mounted at /host."/><button className={secondary} onClick={loadRoots} disabled={!token || busy}><RefreshCw size={14}/> Connect</button></div>
              {roots.length > 0 && <div className="mb-4 flex flex-wrap gap-2">{roots.map(root => <button key={root} onClick={() => browse(root)} className={secondary}><HardDrive size={13}/>{root}</button>)}</div>}
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-white/[0.06] bg-[#0a111b] px-3 py-2 text-xs text-slate-400"><Folder size={14} className="shrink-0 text-cyan-300"/><span className="min-w-0 truncate">{currentPath || "Choose a mounted directory"}</span></div>
              <div className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
                <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#0a111b]">
                  <div className="border-b border-white/[0.06] px-4 py-3 text-[10px] font-bold tracking-widest text-slate-500">DIRECTORY CONTENTS</div>
                  <div className="max-h-[420px] overflow-auto p-2">
                    {entries.length === 0 && <div className="p-5 text-xs text-slate-600">No items to display. No items to display. Check the mounted folder.</div>}
                    {entries.map(item => <button key={item.path} onClick={() => item.kind === "directory" ? browse(item.path) : openFile(item.path)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs transition ${selectedPath === item.path ? "bg-cyan-300/10 text-cyan-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}>{item.kind === "directory" ? <Folder size={15} className="text-cyan-300"/> : <File size={15} className="text-slate-500"/>}<span className="min-w-0 flex-1 truncate">{item.name}</span>{item.kind === "directory" && <ChevronRight size={13}/>}</button>)}
                  </div>
                  {currentPath && <div className="border-t border-white/[0.06] p-2"><button className={secondary + " w-full"} onClick={() => { const parent = currentPath.replace(/\/$/, "").split("/").slice(0, -1).join("/") || "/"; if (roots.includes(parent) || roots.some(root => parent.startsWith(root + "/"))) browse(parent); else setNotice("Parent is outside the selected allowed root."); }}><ChevronRight size={13} className="rotate-180"/> Parent directory</button></div>}
                </div>
                <div className="min-w-0">
                  <div className="mb-2 flex items-center justify-between"><span className="text-[10px] font-bold tracking-widest text-slate-500">FILE EDITOR</span>{selectedPath && <span className="max-w-[65%] truncate text-[10px] text-slate-600">{selectedPath}</span>}</div>
                  <textarea className={field + " min-h-[340px] resize-y font-mono text-xs leading-6"} value={fileContent} onChange={e => setFileContent(e.target.value)} placeholder="Choose a file to view or edit its contents (200 KB limit)…"/>
                  <div className="mt-3 flex justify-end"><button className={primary} onClick={saveFile} disabled={!selectedPath || busy || !token}><Save size={15}/> Save file</button></div>
                </div>
              </div>
              {notice && <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 text-xs text-slate-400">{notice}</div>}
              <p className="mt-4 text-[11px] leading-5 text-slate-600">Only the folder configured in HOST_FILES_DIR is mounted. Set it to a dedicated working folder for safer access.</p>
            </div>}

            {page === "Security" && <div className={panel + " p-5 sm:p-6"}><SectionTitle icon={ShieldCheck} title="Security boundaries" detail="Local-first access with explicit permissions."/><div className="grid gap-3 sm:grid-cols-2">{[{title:"Isolated execution",desc:"Bash, Python and Node run inside a restricted container.",icon:Terminal},{title:"No Docker socket",desc:"The model cannot control the Docker daemon.",icon:LockKeyhole},{title:"Mounted host files",desc:"Only the folder you bind-mount at /host is exposed to file operations.",icon:Folder},{title:"Visible writes",desc:"Saving a host file requires an explicit confirmation.",icon:Check}].map(({title,desc,icon:Icon})=><div key={title} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4"><Icon size={17} className="mb-3 text-cyan-300"/><div className="text-sm font-semibold text-slate-200">{title}</div><p className="mt-1 text-xs leading-5 text-slate-500">{desc}</p></div>)}</div></div>}
            <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-700"><span>CRADDLE · LOCAL INTELLIGENCE</span><span>Private by default <span className="px-1">·</span> You stay in control</span></footer>
          </div></div>
        </main>
      </div>
    </div>
  );
}
