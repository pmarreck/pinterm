// Shared read-only terminal. The caller owns input and the animation clock.
import { Ghostty, Terminal, FitAddon } from "./vendor/ghostty-web.js";
import { drawCellGlyph, GLYPHS, snapRect } from "./glyphs.js";

export async function openTerminal(container, options, signal) {
	const ghostty = await Ghostty.load("./vendor/ghostty-vt.wasm");
	if (signal.aborted) return;
	const term = new Terminal({
		ghostty,
		...options,
		fontFamily: "'DejaVu Sans Mono', 'Menlo', 'Consolas', ui-monospace, monospace",
		cursorBlink: false,
		disableStdin: true,
		scrollback: 0,
		theme: { background: "#07050e", foreground: "#c9c3e6" },
	});
	const fit = new FitAddon();
	term.loadAddon(fit);
	term.open(container);
	// Draw the playfield glyphs as shapes rather than font text, and snap every
	// filled rectangle (cell backgrounds, row clears) to device pixels so cells
	// tile without seams (see glyphs.js). While ghostty-web renders one of those
	// glyph cells its fillText is replaced by the procedural drawing, so colors,
	// faint and selection handling still come from ghostty-web itself.
	{
		const renderer = term.renderer, ctx = renderer.ctx;
		const fillRect = ctx.fillRect, fillText = ctx.fillText;
		ctx.fillRect = (x, y, w, h) => fillRect.apply(ctx, snapRect(x, y, w, h, renderer.devicePixelRatio));
		const renderCellText = renderer.renderCellText;
		const custom = new Set(GLYPHS);
		renderer.renderCellText = function (cell, col, row) {
			if (!custom.has(cell.codepoint) || cell.grapheme_len > 0) return renderCellText.call(this, cell, col, row);
			ctx.fillText = (...args) => drawCellGlyph(ctx, cell.codepoint, col, row, this.metrics, this.devicePixelRatio) || fillText.apply(ctx, args);
			try { return renderCellText.call(this, cell, col, row); } finally { ctx.fillText = fillText; }
		};
	}
	if (!options.cols) fit.fit();
	// Same terminal setup the native host sends: hide the cursor, no autowrap.
	term.write("\x1b[?25l\x1b[?7l");
	// ghostty-web makes its element contenteditable with a hidden textarea and
	// focuses it, which raises the on-screen keyboard on phones. The game reads
	// keys itself, so make those elements inert and never focusable.
	function disarmTextInput() {
		for (const el of [container, ...container.querySelectorAll("[contenteditable], textarea, input")]) {
			el.removeAttribute("contenteditable");
			el.setAttribute("tabindex", "-1");
			el.setAttribute("inputmode", "none");
			if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") el.readOnly = true;
			if (el === document.activeElement) el.blur();
		}
	}
	disarmTextInput();
	const observer = new MutationObserver(disarmTextInput);
	observer.observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ["contenteditable"] });
	return { term, fit, dispose() { observer.disconnect(); term.dispose(); } };
}
