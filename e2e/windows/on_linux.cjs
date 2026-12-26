// Tries first_journey.cjs on Linux before a round on GitHub's Windows machine, which takes 40 minutes: a wrong name of a
// command, a button or a place shows here in a minute. The page and R are real; the installer, the windows of Windows
// and the programs of Windows are only played, so this proves nothing about Windows.
//
// node e2e/windows/on_linux.cjs [SHOTS]      Needs R, vite, Playwright for Python and a debug build of preview_bridge.
// PYTHON: the Python with openpyxl, python-docx and playwright. CHROMIUM: the browser. As root it goes on as "nobody",
// because root may write in every folder.
const Module = require("node:module");
const real = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../..");
const [BRIDGE, UI] = [14895, 14896];
const python = process.env.PYTHON ?? "python3";
const driver = real.execFileSync(python, ["-c", "import os, playwright; print(os.path.join(os.path.dirname(playwright.__file__), 'driver', 'package'))"], { encoding: "utf8" }).trim();
const home = process.env.JOURNEY_HOME ?? fs.mkdtempSync(path.join(os.tmpdir(), "journey-"));
if (!process.env.JOURNEY_HOME) {
  const vite = real.spawn(path.join(ROOT, "node_modules/.bin/vite"), ["--port", String(UI), "--strictPort", "--host", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  const nobody = process.getuid() === 0 ? { uid: 65534, gid: 65534 } : {};
  if (nobody.uid) fs.chownSync(home, nobody.uid, nobody.gid);
  const run = real.spawnSync(process.execPath, [__filename, ...process.argv.slice(2)], { env: { ...process.env, JOURNEY_HOME: home }, stdio: "inherit", ...nobody });
  vite.kill();
  console.log(`Pictures: ${process.argv[2] ?? path.join(home, "pictures")}`);
  process.exit(run.status ?? 1);
}
process.env.HOME = home;
process.env.LOCALAPPDATA = path.join(home, "AppData", "Local");
const installed = path.join(process.env.LOCALAPPDATA, "Thesis Studio");
const made = (...parts) => {
  fs.mkdirSync(path.join(...parts), { recursive: true });
  return path.join(...parts);
};

/** The names that a file window waits for, in the order in which `hands` writes them. */
const written = [];
const waiting = [];
const write = (file) => {
  if (waiting.length) waiting.shift()(file);
  else written.push(file);
};

let bridge = null;
function start(env = {}) {
  if (bridge) return;
  let temporary = made(home, "temporary");
  if (env.TEMP) {
    // Windows gives R a short path without the space.
    temporary = path.join(home, "SHORT~1");
    fs.symlinkSync(env.TEMP, temporary);
  }
  const own = { TMPDIR: temporary, THESIS_STUDIO_BRIDGE_PORT: String(BRIDGE), THESIS_STUDIO_DB_PATH: path.join(home, "db.sqlite") };
  bridge = real.spawn(path.join(ROOT, "src-tauri/target/debug/preview_bridge"), { env: { ...process.env, ...own }, stdio: "ignore" });
}
const stop = () => {
  bridge?.kill();
  bridge = null;
};
process.on("exit", stop);

const ok = (stdout = "") => ({ status: 0, stdout, stderr: "" });
const hands = {
  wizard: () => {
    fs.writeFileSync(path.join(made(installed), "thesis-studio.exe"), "");
    fs.writeFileSync(path.join(made(home, "Desktop"), "Thesis Studio.lnk"), "");
    start();
  },
  file: (args) => write(args[args.indexOf("-Path") + 1]),
  message: () => "already open",
  shot: () => {},
};
const windows = {
  tasklist: () => (bridge ? "thesis-studio.exe" : ""),
  taskkill: stop,
  icacls: ([folder, what]) => fs.chmodSync(folder, what === "/deny" ? 0o555 : 0o755),
  pwsh: (args) => hands[args[args.indexOf("-Do") + 1]](args),
};
const child = {
  ...real,
  execFileSync: (program, ...rest) => real.execFileSync(program === "python" ? python : program, ...rest),
  spawnSync: (program, args) => ok(windows[program](args) ?? ""),
  spawn: (program, args, options = args) => {
    if (program !== "pwsh") {
      start(options.env);
      return { unref() {} };
    }
    // Linux lets an open file be replaced, so its folder is closed instead.
    const held = { ...process.env, FOLDER: path.dirname(options.env.HELD) };
    return real.spawn("bash", ["-c", `trap 'chmod 755 "$FOLDER"; exit' TERM; chmod 555 "$FOLDER"; echo open; while :; do sleep 0.1; done`], { ...options, env: held });
  },
};

/** The page as the other scripts draw it, except that its file windows wait for `hands`. */
const page = /WINDOW = """([\s\S]*?)"""/.exec(fs.readFileSync(path.join(ROOT, "e2e/two_languages.py"), "utf8"))[1]
  .replace(/window\.pick\.(save|open)/g, "await window.written()")
  .replace("return answer.data; }", `if (command === 'get_runtime_snapshot') answer.data.rscriptPath = ${JSON.stringify(path.join(installed, "r-runtime", "Rscript.exe"))}; return answer.data; }`);
const playwright = {
  chromium: {
    connectOverCDP: async () => {
      await fetch(`http://127.0.0.1:${BRIDGE}/health`);
      await fetch(`http://127.0.0.1:${UI}/`);
      const context = await require(driver).chromium.launchPersistentContext(path.join(home, "profile"), { executablePath: process.env.CHROMIUM, args: ["--no-sandbox"], viewport: { width: 1280, height: 800 } });
      await context.exposeFunction("written", () => new Promise((done) => (written.length ? done(written.shift()) : waiting.push(done))));
      await context.addInitScript(`(${page})(['http://127.0.0.1:${BRIDGE}'])`);
      await context.pages()[0].goto(`http://127.0.0.1:${UI}/?bridge=http://127.0.0.1:${BRIDGE}`, { timeout: 90000 });
      return { contexts: () => [context], close: () => context.close() };
    },
  },
};
const load = Module._load;
Module._load = function (name, ...rest) {
  return { "playwright-core": playwright, "node:child_process": child }[name] ?? load.call(this, name, ...rest);
};

const journey = path.join(__dirname, "first_journey.cjs");
let text = fs.readFileSync(journey, "utf8");
const commands = fs.readFileSync(path.join(ROOT, "src-tauri/src/lib.rs"), "utf8");
for (const [, name] of text.matchAll(/invoke\("(\w+)"/g)) if (!commands.includes(`fn ${name}(`)) throw new Error(`The app has no command ${name}`);
const without = (from, to) => {
  const [a, b] = [text.indexOf(from), text.indexOf(to)];
  if (a < 0 || b < a) throw new Error(`The journey has no "${from}" before "${to}"`);
  text = text.slice(0, a) + text.slice(b);
};
// Libraries that came with the app, a damaged R, WebView2 and removing the app are only on Windows.
without("  // 6. The libraries", "  // 7. The next day");
without("  // 11. An antivirus", "})().catch((e)");
text = text
  // The app writes its draft a moment later. Its own window waits for that when it closes, and this browser does not.
  .replaceAll("  await browser.close();", "  await sleep(3000);\n  await browser.close();")
  .replace("})().catch((e)", `  say("steps 1 to 5 and 7 to 10 passed");\n  process.exit(0);\n})().catch((e)`);
process.argv = [process.argv[0], journey, "setup.exe", process.argv[2] ?? path.join(home, "pictures")];
const run = new Module(journey, module);
run.filename = journey;
run.paths = Module._nodeModulePaths(__dirname);
run._compile(text, journey);
