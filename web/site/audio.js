import { SAMPLE_RATE } from "./pinterm-core.js";

// Schedule frames on one timeline. Call enable from a user gesture.
export function createAudio() {
	let audio = null;
	let audioTime = 0;
	// @big_o {"function":"audio::playSamples","id":"pcm","n":"samples","work":"sample writes","model":"O(n)"}
	function playSamples(samples) {
		if (!audio || audio.state !== "running" || samples.length === 0) return;
		const buffer = audio.createBuffer(1, samples.length, SAMPLE_RATE);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < samples.length; i++) data[i] = samples[i] / 32768;
		const source = audio.createBufferSource();
		source.buffer = buffer;
		source.connect(audio.destination);
		const lead = 0.04;
		if (audioTime < audio.currentTime + 0.005 || audioTime > audio.currentTime + 0.25) audioTime = audio.currentTime + lead;
		source.start(audioTime);
		audioTime += buffer.duration;
	}
	function enable() {
		audio ??= new (globalThis.AudioContext ?? globalThis.webkitAudioContext)();
		return audio.resume();
	}
	function disable() {
		const old = audio;
		audio = null;
		audioTime = 0;
		old?.close().catch(() => {});
	}
	return { enable, disable, playSamples, resume() {
		if (audio && audio.state !== "running") audio.resume().catch(() => {});
	} };
}
