// Headless-Chromium driver over the DevTools protocol (no npm dependencies):
// loads the built site, records console output and exceptions, sends real
// keyboard events, evaluates page state and captures screenshots.
// Usage: node browser.mjs SITE_DIR_OR_URL COMMAND...
//   check            play a scripted session; print JSON evidence
//   guide [PREFIX]   verify the interactive README and optionally save screenshots
//   pages [PREFIX]   check the three Elm routes, seed editor and recovery
//   shot OUT.png [N] capture a demo-mode screenshot after gameplay on table N
import { spawn } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, normalize } from "node:path";

const [siteDir, command, outPath] = process.argv.slice(2);
const types = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".txt": "text/plain", ".png": "image/png" };

function serve(root) {
	return new Promise((resolve) => {
		const server = createServer(async (req, res) => {
			const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
			const file = join(root, path.endsWith("/") ? path + "index.html" : path);
			try {
				const body = await readFile(file);
				res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
				res.end(body);
			} catch {
				res.writeHead(404);
				res.end();
			}
		});
		server.listen(0, "127.0.0.1", () => resolve(server));
	});
}

async function launch() {
	const profile = mkdtempSync(join(tmpdir(), "pinterm-chrome-"));
	const chrome = spawn(process.env.CHROMIUM ?? "chromium", [
		"--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--mute-audio",
		"--autoplay-policy=no-user-gesture-required", `--user-data-dir=${profile}`,
		"--remote-debugging-port=0", "--window-size=1400,900", "about:blank",
	], { stdio: ["ignore", "ignore", "pipe"] });
	const wsUrl = await new Promise((resolve, reject) => {
		let buf = "";
		chrome.stderr.on("data", (d) => {
			buf += d;
			const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
			if (m) resolve(m[1]);
		});
		chrome.on("exit", (code) => reject(new Error(`chromium exited ${code}`)));
	});
	const list = await (await fetch(wsUrl.replace("ws://", "http://").replace(/\/devtools\/browser\/.*/, "/json/list"))).json();
	const page = list.find((t) => t.type === "page");
	const ws = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise((r) => ws.addEventListener("open", r, { once: true }));
	let id = 0;
	const waiting = new Map();
	const events = [];
	ws.addEventListener("message", (m) => {
		const msg = JSON.parse(m.data);
		if (msg.id && waiting.has(msg.id)) {
			const { resolve, reject } = waiting.get(msg.id);
			waiting.delete(msg.id);
			msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
		} else if (msg.method) events.push(msg);
	});
	const send = (method, params = {}) => new Promise((resolve, reject) => {
		const n = ++id;
		waiting.set(n, { resolve, reject });
		ws.send(JSON.stringify({ id: n, method, params }));
	});
	return { chrome, send, events, close: () => { ws.close(); chrome.kill("SIGKILL"); } };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// SITE_DIR may also be a deployed URL (for verifying the live site).
const remote = /^https?:\/\//.test(siteDir);
const server = remote ? null : await serve(siteDir);
const base = remote ? siteDir.replace(/\/?$/, "/") : `http://127.0.0.1:${server.address().port}/`;
const b = await launch();
const { send, events } = b;
const evalPage = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
const problems = () => events.filter((e) => e.method === "Runtime.exceptionThrown" || (e.method === "Runtime.consoleAPICalled" && e.params.type === "error"))
	.map((e) => e.params.exceptionDetails?.exception?.description ?? e.params.exceptionDetails?.text ?? e.params.args?.map((a) => a.value ?? a.description).join(" "));

// Poll a page expression until truthy (bounded), rather than guessing delays.
async function waitFor(expr, ms) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await evalPage(expr)) return true;
		await sleep(25);
	}
	return false;
}

// Wait for a game event line matching `re` in the page's event log.
async function waitForEvent(re, ms = 10000) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		const lines = await evalPage("window.pinterm ? window.pinterm.eventLog : []");
		const hit = lines.find((l) => re.test(l));
		if (hit) return hit;
		await sleep(25);
	}
	return "";
}

async function key(k, code, type) {
	const text = k === "Enter" ? "\r" : k.length === 1 ? k : undefined;
	const codes = { Enter: 13, Space: 32, ArrowLeft: 37, ArrowRight: 39, Slash: 191, BracketRight: 221 };
	await send("Input.dispatchKeyEvent", { type: type === "down" ? (text ? "keyDown" : "rawKeyDown") : "keyUp", key: k, code, text: type === "down" ? text : undefined, windowsVirtualKeyCode: codes[code] ?? k.toUpperCase().charCodeAt(0) });
}

try {
	await send("Runtime.enable");
	await send("Page.enable");
	if (command === "guide") {
		const { checkGuide } = await import("./guide.mjs");
		await checkGuide({base, send, evalPage, key, waitFor, waitForEvent, problems, outPath});
	} else if (command === "pages") {
		const { checkPages } = await import("./pages.mjs");
		await checkPages({base, send, evalPage, key, waitFor, waitForEvent, problems, outPath});
	} else if (command === "shot") {
		await send("Page.navigate", { url: `${base}?demo&seed=7&table=${process.argv[5] ?? 0}` });
		// Capture shortly after a launch so a ball is in play.
		await waitForEvent(/event launch/, 20000);
		await sleep(1200);
		const shot = await send("Page.captureScreenshot", { format: "png" });
		writeFileSync(outPath, Buffer.from(shot.data, "base64"));
		console.log(JSON.stringify({ problems: problems(), lastEvent: await evalPage("document.body.dataset.lastEvent ?? null") }));
	} else if (command === "touch") {
		// Phone-sized viewport with touch emulation and real touch events.
		const W = 820, H = 1180;
		await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
		await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: true });
		await send("Page.navigate", { url: `${base}?seed=7&diag` });
		await waitFor('window.pinterm && !document.getElementById("start").hidden && document.activeElement.id === "board"', 20000);
		const touchAt = (type, points) => send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i })) });
		const tap = async (x, y) => { await touchAt("touchStart", [[x, y]]); await touchAt("touchEnd", []); };
		const swipe = async (x, y0, y1) => {
			await touchAt("touchStart", [[x, y0]]);
			for (let i = 1; i <= 8; i++) {
				await touchAt("touchMove", [[x, y0 + ((y1 - y0) * i) / 8]]);
				await sleep(16);
			}
			await touchAt("touchEnd", []);
		};
		const sideways = async (x0, x1, y) => {
			await touchAt("touchStart", [[x0, y]]);
			for (let i = 1; i <= 8; i++) {
				await touchAt("touchMove", [[x0 + ((x1 - x0) * i) / 8, y]]);
				await sleep(16);
			}
			await touchAt("touchEnd", []);
		};
		await tap(W / 2, H / 2); // dismiss the start overlay
		const overlayGone = await waitFor("document.getElementById('start').hidden", 5000);
		await sideways(W * 0.7, W * 0.3, H * 0.3); // swipe left: next table
		const switched = await waitForEvent(/event table index=1/);
		await waitFor("(document.getElementById('diag')?.textContent ?? '').includes('gesture swipe')", 5000);
		const diag = await evalPage("document.getElementById('diag')?.textContent ?? null");
		await swipe(W / 2, H * 0.2, H * 0.3); // a plunger press starts the game
		const started = await waitForEvent(/event start/);
		await sleep(1200); // let that short pull's delayed release land first
		await swipe(W / 2, H * 0.15, H * 0.6); // full-length stroke
		const launched = await waitForEvent(/event launch/);
		await tap(40, H - 60);
		const left = await waitForEvent(/event flip side=left/);
		await tap(W - 40, H - 60);
		const right = await waitForEvent(/event flip side=right/);
		if (outPath) writeFileSync(outPath, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
		// A firm device bump (as the accelerometer reports it) nudges the table.
		await evalPage(`window.dispatchEvent(new DeviceMotionEvent("devicemotion", {
			acceleration: { x: 11, y: 2, z: 0 }, accelerationIncludingGravity: { x: 11, y: 2, z: 9.8 }, interval: 16 })); true`);
		const nudged = await waitForEvent(/event nudge/);
		const focus = await evalPage("document.activeElement ? document.activeElement.tagName + (document.activeElement.isContentEditable ? ':editable' : '') : 'none'");
		const editable = await evalPage("document.querySelectorAll('[contenteditable]').length");
		console.log(JSON.stringify({ overlayGone, switched, diag, started, launched, left, right, nudged, focus, editable, problems: problems() }));
	} else if (command === "check") {
		// Count what reaches the font: the playfield glyphs must be drawn as
		// shapes (never fillText), while ordinary text still uses the font.
		await send("Page.addScriptToEvaluateOnNewDocument", { source: `{
			const shapes = new Set([0x2580, 0x2584, 0x2588, 0x25cf, 0x1cdaa, 0x1cd6e]);
			window.__fillText = { shapes: 0, other: 0 };
			const real = CanvasRenderingContext2D.prototype.fillText;
			CanvasRenderingContext2D.prototype.fillText = function (s, ...rest) {
				if (shapes.has(String(s).codePointAt(0))) window.__fillText.shapes++; else if (String(s).trim()) window.__fillText.other++;
				return real.call(this, s, ...rest);
			};
		}` });
		await send("Page.navigate", { url: `${base}?seed=7` });
		await waitFor('window.pinterm && !document.getElementById("start").hidden && document.activeElement.id === "board"', 20000);
		const overlayBefore = await evalPage("document.getElementById('start').hidden");
		await key(" ", "Space", "down"); // dismiss start overlay
		await key(" ", "Space", "up");
		await waitFor("document.getElementById('start').hidden", 5000);
		await key("]", "BracketRight", "down"); // next table, between games
		await key("]", "BracketRight", "up");
		const switched = await waitForEvent(/event table index=1/);
		await key(" ", "Space", "down"); // start the game
		await key(" ", "Space", "up");
		const started = await waitForEvent(/event start/);
		await key(" ", "Space", "down"); // pull plunger, release later -> exact power
		await sleep(400);
		await key(" ", "Space", "up");
		const launched = await waitForEvent(/event launch/);
		await key("z", "KeyZ", "down");
		const flipped = await waitForEvent(/event flip side=left/);
		await key("z", "KeyZ", "up");
		const diag = await evalPage("document.getElementById('diag')?.textContent ?? null");
		const audio = await evalPage("(() => { try { return typeof AudioContext } catch { return 'none' } })()");
		const fillText = await evalPage("window.__fillText");
		console.log(JSON.stringify({ overlayBefore, switched, diag, started, launched, flipped, audio, fillText, problems: problems() }));
	}
} finally {
	b.close();
	server?.close();
}
