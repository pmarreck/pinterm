// The README is a fixed-size terminal with a virtual clock. The Roc module
// owns every rule, including input decoding, plunger power and scoring.
import { loadGame, keyEventBytes, FLAG_RESIZED } from "./pinterm-core.js";
import { openTerminal } from "./terminal.js";
import { createAudio } from "./audio.js";

const byId = id => document.getElementById(id);
const board = byId("board");
const table = byId("table");
const desktop = matchMedia("(min-width: 801px) and (not (pointer: coarse))");
const audio = createAudio();
const cols = 56, rows = 40, seed = 7;
const eventLog = [];
const input = new Uint8Array(8192);
let length = 0, generation = 0, frame, running, paused, sound = false;
const held = new Set();

function focusBoard() {
	if (desktop.matches) board.focus({ preventScroll: true });
}

function queue(key, type = "down") {
	const bytes = keyEventBytes(key, type);
	if (bytes && length + bytes.length <= input.length) {
		input.set(bytes, length);
		length += bytes.length;
	}
}

function setPaused(value) {
	paused = value;
	byId("pause").textContent = value ? "Resume" : "Pause";
	byId("pause").setAttribute("aria-pressed", String(value));
}

function mute() {
	sound = false;
	audio.disable();
	byId("sound").textContent = "Sound off";
	byId("sound").setAttribute("aria-pressed", "false");
}

async function toggleSound() {
	if (sound) return mute();
	const request = generation;
	sound = true;
	try {
		await audio.enable();
		if (request !== generation || !sound) return;
		byId("sound").textContent = "Sound on";
		byId("sound").setAttribute("aria-pressed", "true");
	} catch {
		if (request !== generation || !sound) return;
		mute();
		byId("sound").textContent = "No audio";
	}
}

function fail() {
	cancelAnimationFrame(frame);
	mute();
	byId("screen").hidden = true;
	byId("fallback").hidden = false;
	byId("status").textContent = "Live game unavailable. Here’s a frame from the terminal build.";
}

async function play() {
	const response = await fetch("./pinterm.wasm");
	if (!response.ok) throw Error("Missing game");
	const wasm = await response.arrayBuffer();
	const { term } = await openTerminal(byId("terminal"), { cols, rows, fontSize: 16 });
	let game, last, elapsed, resized;
	function tick(now) {
		try {
			if (!paused) {
				elapsed += Math.min(100, now - last);
				const out = game.frame(elapsed * 1000, cols, rows, resized, input.subarray(0, length));
				resized = length = 0;
				term.write(out.bytes);
				if (sound) audio.playSamples(out.samples);
				if (out.log) {
					eventLog.push(...out.log.trim().split("\n"));
					if (eventLog.length > 128) eventLog.splice(0, eventLog.length - 128);
				}
			}
			last = now;
			frame = requestAnimationFrame(tick);
		} catch { fail(); }
	}

	async function reset() {
		const request = ++generation;
		cancelAnimationFrame(frame);
		running = false;
		held.clear();
		mute();
		setPaused(false);
		try {
			const fresh = await loadGame(wasm, { cols, rows, seed, sound: true });
			if (request !== generation) return;
			game = fresh;
			length = elapsed = eventLog.length = 0;
			resized = FLAG_RESIZED;
			for (let i = 0; i < table.selectedIndex; i++) queue("]");
			queue("Enter");
			queue(" ", "up"); // indicate exact key releases before the first pull
			last = performance.now();
			running = true;
			tick(last);
		} catch { fail(); }
	}

	function changeTable(delta) {
		table.selectedIndex = (table.selectedIndex + delta + table.length) % table.length;
		reset();
	}

	function down(key) {
		if (!running) return;
		if (key === "m") return toggleSound();
		if (key === "p") return setPaused(!paused);
		if (key === "n") return reset();
		if (key === "[") return changeTable(-1);
		if (key === "]") return changeTable(1);
		if (paused || held.has(key)) return;
		held.add(key);
		queue(key);
	}
	function up(key) {
		if (held.delete(key)) queue(key, "up");
	}
	const keys = new Set(["z", "/", " ", "t", "p", "m", "n", "[", "]", "h", "?", "Enter",
		"ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
	for (const type of ["keydown", "keyup"]) board.addEventListener(type, e => {
		const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
		if (e.ctrlKey || e.altKey || e.metaKey || !keys.has(key)) return;
		e.preventDefault();
		if (type === "keyup") up(key);
		else if (!e.repeat) down(key);
	});
	board.addEventListener("blur", () => { for (const key of held) up(key); });
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) setPaused(true);
	});
	for (const button of document.querySelectorAll("[data-key]")) {
		const key = button.dataset.key;
		button.onpointerdown = e => {
			if (e.button !== 0) return;
			e.preventDefault();
			button.setPointerCapture(e.pointerId);
			down(key);
			focusBoard();
		};
		button.onlostpointercapture = () => up(key);
		button.onclick = e => {
			if (e.detail === 0) { down(key); up(key); }
		};
	}
	for (const [id, action] of [["pause", () => down("p")], ["sound", toggleSound], ["reset", reset]]) {
		byId(id).onclick = () => { action(); focusBoard(); };
	}
	table.onchange = () => { reset(); focusBoard(); };
	byId("screen").hidden = false;
	byId("fallback").hidden = true;
	await reset();
	window.pinterm = { seed, eventLog };
	if (!location.hash && document.activeElement === document.body) focusBoard();
}

play().catch(fail);
