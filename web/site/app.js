// One Browser.element entry for the game, the guide and the licenses.
// Leave the initial HTML in place if scripts are blocked.
const mount = document.getElementById("pin-app");
const query = new URLSearchParams(location.search);
const page = mount.dataset.page;
const flags = {
	mode: page === "game" && query.has("demo") ? "demo" : page,
	seed: query.get("seed"), table: query.get("table"),
	nonce: page === "guide" ? 7 : Math.floor(Math.random() * 2 ** 31),
	diagnostic: page === "game" && query.has("diag"),
	build: document.querySelector('meta[name="pinterm-build"]')?.content ?? "",
	width: innerWidth, height: innerHeight,
	alt: mount.querySelector("img")?.alt ?? "",
	notices: [...mount.querySelectorAll("details")].map(entry => ({
		title: entry.querySelector("summary").textContent,
		file: entry.querySelector("a").getAttribute("href"),
		body: entry.querySelector("pre").textContent,
	})),
};

if (globalThis.Elm?.Main) {
	const { ports } = Elm.Main.init({ node: mount, flags });
	if (page !== "licenses") {
		// Subscribe before starting the dynamic import. Its completion can race
		// the first port effect when HTTP caches are cold.
		const runtime = import("./engine.js").then(
			module => module.attach(ports.device.send, flags),
			() => null,
		);
		const receive = async command => {
			const engine = await runtime;
			if (engine) engine.receive(command);
			else if (command.kind === "load") ports.device.send({ id: command.id, kind: "error", reason: "Reload to fetch the game adapter." });
		};
		ports.effect.subscribe(receive);
		addEventListener("pagehide", async event => {
			if (!event.persisted) {
				ports.effect.unsubscribe(receive);
				(await runtime)?.dispose();
			}
		});
	}
}
