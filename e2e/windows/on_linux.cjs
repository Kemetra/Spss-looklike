// Tries first_journey.cjs and update_journey.cjs on Linux before a round on GitHub's Windows machine, which takes 40 minutes: a wrong name of a
// command, a button or a place shows here in a minute. The page and R are real; the installer, the windows of Windows
// and the programs of Windows are only played, so this proves nothing about Windows.
//
// node e2e/windows/on_linux.cjs [SHOTS]      Needs R, vite, Playwright for Python and a debug build of preview_bridge.
// OLDER: the folder of an older version with its own node_modules and debug build of preview_bridge. Without it, this
// version plays the older one too, which only shows that the steps still find their buttons.
// PYTHON: the Python with openpyxl, python-docx and playwright. CHROMIUM: the browser. As root it goes on as "nobody",
// because root may write in every folder.
const Module = require("node:module");
const real = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../..");
const OLDER = process.env.OLDER ? path.resolve(process.env.OLDER) : ROOT;
const [BRIDGE, UI] = [14895, 14896];
const OLDER_UI = 14897;
const python = process.env.PYTHON ?? "python3";
const driver = real.execFileSync(python, ["-c", "import os, playwright; print(os.path.join(os.path.dirname(playwright.__file__), 'driver', 'package'))"], { encoding: "utf8" }).trim();
const home = process.env.JOURNEY_HOME;
if (!home) {
  const pages = (root, port) => real.spawn(path.join(root, "node_modules/.bin/vite"), ["--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: root, stdio: "ignore" });
  const started = [pages(ROOT, UI), ...(OLDER === ROOT ? [] : [pages(OLDER, OLDER_UI)])];
  const nobody = process.getuid() === 0 ? { uid: 65534, gid: 65534 } : {};
  let code = 0;
  for (const journey of ["first_journey", "update_journey"]) {
    const own = fs.mkdtempSync(path.join(os.tmpdir(), "journey-"));
    const pictures = process.argv[2] ? path.resolve(process.argv[2], journey) : path.join(own, "pictures");
    fs.mkdirSync(pictures, { recursive: true });
    if (nobody.uid) for (const folder of [own, pictures]) fs.chownSync(folder, nobody.uid, nobody.gid);
    const run = real.spawnSync(process.execPath, [__filename, pictures], { env: { ...process.env, JOURNEY_HOME: own, JOURNEY: journey }, stdio: "inherit", ...nobody });
    console.log(`Pictures: ${pictures}`);
    code ||= run.status ?? 1;
  }
  for (const s of started) s.kill();
  process.exit(code);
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

/** The version that is installed. */
let root = ROOT;
let version = "new";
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
  bridge = real.spawn(path.join(root, "src-tauri/target/debug/preview_bridge"), { env: { ...process.env, ...own }, stdio: "ignore" });
}
const stop = () => {
  bridge?.kill();
  bridge = null;
};
process.on("exit", stop);

const ok = (stdout = "") => ({ status: 0, stdout, stderr: "" });
const hands = {
  wizard: (args) => {
    version = path.basename(args[args.indexOf("-Program") + 1]).startsWith("older") ? "older" : "new";
    root = version === "older" ? OLDER : ROOT;
    fs.writeFileSync(path.join(made(installed), "thesis-studio.exe"), "");
    fs.writeFileSync(path.join(made(home, "Desktop"), "Thesis Studio.lnk"), "");
    start();
  },
  file: (args) => write(args[args.indexOf("-Path") + 1]),
  message: () => "already open",
  version: () => version,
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
      // Both versions have one address, as in the real app, because the settings belong to it.
      if (root !== ROOT) {
        await context.route(`http://127.0.0.1:${UI}/**`, async (route) => route.fulfill({ response: await route.fetch({ url: route.request().url().replace(`:${UI}/`, `:${OLDER_UI}/`) }) }));
        // The browser cannot tell that such a page came from this computer, and asks before it may reach the bridge.
        await context.grantPermissions(["local-network-access"]);
      }
      await context.pages()[0].goto(`http://127.0.0.1:${UI}/?bridge=http://127.0.0.1:${BRIDGE}`, { timeout: 90000 });
      return { contexts: () => [context], close: () => context.close() };
    },
  },
};
const load = Module._load;
Module._load = function (name, ...rest) {
  return { "playwright-core": playwright, "node:child_process": child }[name] ?? load.call(this, name, ...rest);
};

const isFirst = process.env.JOURNEY === "first_journey";
const journey = path.join(__dirname, `${process.env.JOURNEY}.cjs`);
let text = fs.readFileSync(journey, "utf8");
const commands = fs.readFileSync(path.join(ROOT, "src-tauri/src/lib.rs"), "utf8");
for (const [, name] of text.matchAll(/invoke\("(\w+)"/g)) if (!commands.includes(`fn ${name}(`)) throw new Error(`The app has no command ${name}`);
const without = (from, to) => {
  const [a, b] = [text.indexOf(from), text.indexOf(to)];
  if (a < 0 || b < a) throw new Error(`The journey has no "${from}" before "${to}"`);
  text = text.slice(0, a) + text.slice(b);
};
/** Where the steps of a journey end. */
const END = "})().catch(";
// Libraries that came with the app, a damaged R, WebView2 and removing the app are only on Windows.
if (isFirst) {
  without("  // 6. The libraries", "  // 7. The next day");
  without("  // 11. An antivirus", END);
}
if (!text.includes(END)) throw new Error(`The journey has no "${END}"`);
text = text
  // The app writes its draft a moment later. Its own window waits for that when it closes, and this browser does not.
  .replaceAll("  await browser.close();", "  await sleep(3000);\n  await browser.close();")
  .replace(END, `  say("${isFirst ? "steps 1 to 5 and 7 to 10" : "all steps"} passed");\n  process.exit(0);\n${END}`);
process.argv = [process.argv[0], journey, ...(isFirst ? ["setup.exe"] : ["older-setup.exe", "setup.exe"]), process.argv[2]];
const run = new Module(journey, module);
run.filename = journey;
run.paths = Module._nodeModulePaths(__dirname);
run._compile(text, journey);
