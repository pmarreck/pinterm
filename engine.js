// Browser APIs and the binary WASM ABI only. Elm supplies the game clock,
// key transitions, permission policy, request generation and display state.
import { loadGame, keyEventBytes, FLAG_RESIZED } from "./pinterm-core.js";
import { openTerminal } from "./terminal.js";
import { createScoreStore } from "./score-storage.js";
import { createAudio } from "./audio.js";
import { listen } from "./devices.js";

function fontSize() {
	const columns = innerHeight > innerWidth ? 56 : 100;
	return Math.max(8, Math.floor(Math.min(innerWidth / (columns * 0.62), innerHeight / (42 * 1.22))));
}

function input(keys) {
	if (!Array.isArray(keys) || keys.length > 260) throw Error("Invalid input packet.");
	const chunks = [];
	let length = 0;
	for (const label of keys) {
		const match = /^(.{1,12}):(up|down)$/.exec(label);
		if (!match) throw Error("Invalid key event.");
		const [,key,phase] = match;
		const bytes = key === "Ctrl-C" ? keyEventBytes("c",phase,{ctrl:true}) : keyEventBytes(key,phase);
		if (bytes) { chunks.push(bytes); length += bytes.length; }
	}
	const buffer = new Uint8Array(length);
	let offset = 0;
	for (const chunk of chunks) { buffer.set(chunk,offset); offset += chunk.length; }
	return buffer;
}

export function attach(send, flags) {
	const guide = flags.mode === "guide";
	const audio = createAudio();
	const eventLog = [];
	let id = 0, game, bytes, display, store, previous, controller, stopped = false;
	const report = (kind, fields = {}) => {
		if (!stopped) send({ id, kind, ...fields });
	};
	const error = reason => report("error", { reason });
	const devices = listen({ guide, audio, report });
	// Browser fragment navigation may also emit popstate. It must not
	// restart an active table when navigating the reference.
	let search = location.search;
	addEventListener("popstate", () => {
		if (location.search === search) return;
		search = location.search;
		const params = new URLSearchParams(search);
		report("history",{seed:params.get("seed"),table:params.get("table")});
	}, {signal:devices.signal});
	const resize = () => {
		if (!guide && display) {
			display.term.options.fontSize = fontSize();
			display.fit.fit();
		}
	};
	window.addEventListener("resize", resize);

	function stop() {
		controller?.abort();
		audio.disable();
		game = null;
		previous = null;
		eventLog.length = 0;
		delete window.pinterm;
	}

	function focus() {
		requestAnimationFrame(() => {
			if (stopped || !game) return;
			const active = document.activeElement;
			if (guide && (!matchMedia("(min-width:801px) and (not (pointer:coarse))").matches ||
				(location.hash && active === document.body))) return;
			if (active === document.body || active.closest("#cabinet, #start")) {
				document.getElementById("board")?.focus({preventScroll:true});
			}
		});
	}

	async function load(command) {
		const { seed,table,history:action,save } = command;
		if (!Number.isSafeInteger(seed) || seed < 0 || !Number.isInteger(table) || table < 0 || table > 4 ||
			guide !== command.guide || save !== (flags.mode === "game") ||
			!["keep","push","replace"].includes(action)) throw Error("Invalid game parameters.");
		if (action !== "keep") {
			const url = new URL(location.href);
			url.searchParams.set("seed",seed);
			url.searchParams.set("table",table);
			if (url.href !== location.href) {
				if (action === "push") history.pushState(null,"",url);
				else history.replaceState(null,"",url);
				search = location.search;
			}
		}
		controller = new AbortController();
		const { signal } = controller;
		const timer = setTimeout(() => {
			if (id === command.id && !game) error("The game download timed out.");
		}, 30000);
		try {
			if (!bytes) {
				const response = await fetch("./pinterm.wasm",{signal});
				if (!response.ok) throw Error("Missing game.");
				const loaded = await response.arrayBuffer();
				if (signal.aborted) return;
				bytes = loaded;
			}
			if (!display) {
				const target = document.getElementById("terminal");
				const opened = await openTerminal(target, guide ? {cols:56,rows:40,fontSize:16} : {fontSize:fontSize()}, signal);
				if (signal.aborted) { opened?.dispose(); return; }
				display = opened;
			}
			const {cols,rows} = display.term;
			const fresh = await loadGame(bytes,{cols,rows,seed,sound:true});
			if (signal.aborted) return;
			let storage = null;
			if (save) {
				try { storage = localStorage; } catch { /* Storage may be denied. */ }
			}
			store = createScoreStore(storage);
			if (save && fresh.load(store.read()) === "damaged") store.quarantine();
			game = fresh;
			window.pinterm = { seed, eventLog };
			report("ready");
		} finally {
			clearTimeout(timer);
		}
	}

	function frame({time,keys,audible}) {
		if (!game) return;
		if (!Number.isFinite(time) || time < 0 || typeof audible !== "boolean") throw Error("Invalid frame.");
		const {cols,rows} = display.term;
		const resized = previous?.cols !== cols || previous?.rows !== rows;
		previous = {cols,rows};
		const result = game.frame(time * 1000,cols,rows,resized ? FLAG_RESIZED : 0,input(keys));
		display.term.write(result.bytes);
		if (audible) audio.playSamples(result.samples);
		if (result.save.length) store.write(result.save);
		if (result.log) {
			eventLog.push(...result.log.trim().split("\n"));
			const bound = guide ? 128 : 2000;
			if (eventLog.length > bound) eventLog.splice(0,eventLog.length-bound);
			document.body.dataset.lastEvent = eventLog.at(-1);
			if (flags.diagnostic) report("log",{line:eventLog.at(-1)});
		}
		if (result.quit) report("quit");
	}

	function receive(command) {
		if (stopped) return;
		if (!Number.isSafeInteger(command?.id)) return error("Invalid game request.");
		if (command.id < id) return;
		if (command.kind === "stop" || command.kind === "load") {
			id = command.id;
			stop();
			if (command.kind === "load") load(command).catch(() => {
				if (command.id === id) {
					bytes = null;
					error("Could not start the table. Check the game download and WebAssembly support.");
				}
			});
			return;
		}
		if (command.id !== id) return;
		try {
			switch (command.kind) {
				case "focus": focus(); break;
				case "frame": frame(command); break;
				case "audio": {
					const {enabled,token} = command;
					if (!Number.isSafeInteger(token) || typeof enabled !== "boolean") throw Error("Invalid audio request.");
					if (enabled) {
						const reply = ok => {
							if (command.id === id) report("audio",{token,enabled:ok});
						};
						Promise.resolve().then(audio.enable).then(() => reply(true),() => reply(false));
					} else audio.disable();
					focus();
					break;
				}
				default: throw Error("Unknown request.");
			}
		} catch { error("The table stopped. Start a fresh game to recover."); }
	}

	return { receive, dispose() {
		stopped = true;
		stop();
		devices.abort();
		window.removeEventListener("resize", resize);
		display?.dispose();
	} };
}
