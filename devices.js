// Device APIs which need a synchronous trusted gesture, pointer capture,
// or a non-passive listener. Elm classifies touches and handles game keys.
import { createShakeDetector } from "./shake.js";

export function listen({guide,audio,report}) {
	const controller = new AbortController();
	const {signal} = controller;
	const on = (name,fn) => addEventListener(name,fn,{capture:true,signal});
	// Capturing blur on window also catches every control losing focus.
	// Only leaving the window should pause play. Elm releases board keys
	// separately when focus moves to a button, a field or a reference link.
	addEventListener("blur",() => report("blur"),{signal});
	document.addEventListener("visibilitychange",() => {
		if (document.hidden) report("blur");
	},{signal});
	on("pointerdown",e => {
		if (e.button === 0 && e.target.matches?.("button[data-key]:enabled")) e.target.setPointerCapture(e.pointerId);
	});

	// A port round trip can lose transient iOS activation. Prime only the
	// audio gesture Elm identifies on its controls. Elm confirms playback.
	function activate(event) {
		audio.resume();
		const target = event.target;
		const control = target.closest?.("[data-audio]");
		if (control && ((control.matches("button") && (event.type === "click" || event.type === "touchend")) ||
			(event.type === "keydown" && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey &&
				(event.key.toLowerCase() === control.dataset.audio || (control.dataset.audio === "*" && event.key !== "Tab"))))) {
			try { audio.enable().catch(() => {}); } catch { /* Reported via the audio port. */ }
		}
	}
	for (const name of ["click","keydown","touchend"]) on(name,activate);
	on("pointerup",audio.resume);
	if (guide) return controller;

	const shake = createShakeDetector();
	let permissionNeeded = typeof globalThis.DeviceMotionEvent?.requestPermission === "function";
	function motion() {
		if (!permissionNeeded) return;
		permissionNeeded = false;
		try {
			DeviceMotionEvent.requestPermission().then(state => {
				permissionNeeded = state !== "granted" && state !== "denied";
			}).catch(() => { permissionNeeded = true; });
		} catch { permissionNeeded = true; }
	}
	for (const name of ["touchend","pointerup","click","keydown"]) on(name,motion);
	on("devicemotion",e => {
		const user = e.acceleration?.x != null;
		const a = user ? e.acceleration : e.accelerationIncludingGravity;
		if (a && shake.sample({t:e.timeStamp,x:a.x,y:a.y,z:a.z,includesGravity:!user})) report("nudge");
	});

	for (const phase of ["start","move","end","cancel"]) {
		document.getElementById("touch").addEventListener("touch"+phase,event => {
			event.preventDefault();
			const points = Array.from(event.changedTouches,t => ({id:t.identifier,x:t.clientX,y:t.clientY}));
			report("touch",{phase,points});
		},{passive:false,signal});
	}
	return controller;
}
