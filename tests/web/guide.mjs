import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";

// Drive the public document with real keyboard and touch input. Instrument
// browser APIs before import so even a read of existing scores is observable.
export async function checkGuide({ base, send, evalPage, key, waitFor, waitForEvent, problems, outPath }) {
	const url = base + "README.html";
	await send("Page.addScriptToEvaluateOnNewDocument", { source: `
		window.audioStarts = window.audible = window.storageReads = 0;
		Object.defineProperty(window, "localStorage", {get() { storageReads++; throw Error("storage"); }});
		window.AudioContext = class extends AudioContext {
			constructor(...args) { super(...args); audioStarts++; }
			createBufferSource() {
				const node = super.createBufferSource(), start = node.start.bind(node);
				node.start = (...args) => {
					if (node.buffer.getChannelData(0).some(v => v !== 0)) audible++;
					return start(...args);
				};
				return node;
			}
		};
	` });
	const load = async (suffix = "") => {
		await send("Page.navigate", { url: url + suffix });
		assert(await waitFor(`location.href === ${JSON.stringify(url + suffix)} && document.querySelector("#cabinet") && document.readyState === "complete"`, 15000), "missing cabinet");
	};
	const shot = async name => {
		if (outPath) writeFileSync(outPath + name + ".png", Buffer.from((await send("Page.captureScreenshot")).data, "base64"));
	};
	const press = async (k, code) => { await key(k, code, "down"); await key(k, code, "up"); };
	const ready = async () => {
		assert(await waitFor('window.pinterm && document.querySelector("#terminal canvas") && document.querySelector("#fallback").hidden', 15000), "failed to load game");
		assert(await waitForEvent(/event start/));
		assert.equal(await evalPage("audioStarts + storageReads"), 0);
		assert(await evalPage("document.documentElement.scrollWidth <= innerWidth"));
	};
	await load();
	await ready();
	await shot("desktop");
	assert.equal(await evalPage("document.activeElement.id"), "board");
	assert.equal(await evalPage('JSON.parse(document.querySelector("#frontmatter").textContent).schema'), 1);
	assert.equal(await evalPage('document.querySelectorAll("#frontmatter").length'), 1);
	await press(" ", "Space");
	assert(await waitForEvent(/event launch/));
	await press("z", "KeyZ");
	assert(await waitForEvent(/event flip side=left/));
	assert.equal(await evalPage("audioStarts"), 0);
	await press("m", "KeyM");
	assert(await waitFor('document.querySelector("#sound").getAttribute("aria-pressed")==="true"', 5000));
	await press("/", "Slash");
	assert(await waitForEvent(/event flip side=right/));
	assert(await waitFor("audible > 0 && audioStarts === 1", 5000), "expected nonzero PCM");
	await press("m", "KeyM");
	assert(await waitFor('document.querySelector("#sound").getAttribute("aria-pressed")==="false"', 5000));
	await press("p", "KeyP");
	assert(await waitFor('document.querySelector("#pause").getAttribute("aria-pressed")==="true"', 5000));
	await evalPage('document.querySelector("#reset").click()');
	assert(await waitFor('window.pinterm.eventLog.some(l=>l.includes("event start")) && !window.pinterm.eventLog.some(l=>l.includes("event launch"))', 5000));
	assert.equal(await evalPage('document.querySelector("#pause").getAttribute("aria-pressed")'), "false");
	for (const name of ["ORBITAL", "IRON HORSE", "GRAVEYARD", "CLOCKWORK", "NEON CLASSIC"]) {
		assert(await waitFor('document.activeElement.id==="board"', 5000));
		await press("]", "BracketRight");
		assert(await waitForEvent(new RegExp("event start .*table=" + name)), name);
	}
	assert.equal(await evalPage("storageReads"), 0);
	await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
	await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 760, deviceScaleFactor: 2, mobile: true });
	await load("?mobile");
	await ready();
	await shot("phone");
	assert.equal(await evalPage('document.activeElement.tagName'), "BODY");
	const tap = async id => {
		const {x,y,bottom} = await evalPage(`(() => {const r=document.getElementById("${id}").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,bottom:r.bottom}})()`);
		assert(y>0 && bottom <= 760, id + " out of reach");
		await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{x,y}] });
		await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	};
	await tap("launch");
	assert(await waitForEvent(/event launch/));
	await tap("left");
	assert(await waitForEvent(/event flip side=left/));
	await tap("right");
	assert(await waitForEvent(/event flip side=right/));
	assert.equal(await evalPage("audioStarts + storageReads"), 0);
	await tap("reset");
	assert(await waitFor('window.pinterm.eventLog.some(l=>l.includes("event start")) && !window.pinterm.eventLog.some(l=>l.includes("event launch"))', 5000));
	assert.deepEqual(problems(), []);
	await send("Network.enable");
	await send("Network.setBlockedURLs", { urls: ["*pinterm.wasm*"] });
	await send("Network.setCacheDisabled", { cacheDisabled: true });
	await load("?offline");
	assert(await waitFor('document.querySelector("#fallback")?.innerText.includes("unavailable")', 5000));
	await shot("fallback");
	assert(await evalPage('document.querySelector("#fallback img").naturalWidth > 0 && document.body.innerText.includes("nix run github:pmarreck/pinterm")'));
	assert.deepEqual(problems(), []);
	await send("Network.setBlockedURLs", { urls: ["*guide.js*"] });
	await load("?static#native");
	assert(await evalPage('!window.pinterm && document.querySelector("#screen").hidden && document.querySelector("#fallback img").naturalWidth > 0 && document.querySelector("#rules").innerText.includes("Rules")'));
	assert(await evalPage('document.querySelectorAll("img").length > 0 && [...document.images].every(img=>img.naturalWidth>0)'));
	assert(await evalPage('[...document.querySelectorAll(`a[href^="#"]`)].every(a=>document.getElementById(a.hash.slice(1)))'));
	assert(await evalPage('getComputedStyle(document.querySelector("summary")).cursor === "pointer"'));
	console.log("README keyboard, sound, reset, table, touch, storage and fallback passed");
}
