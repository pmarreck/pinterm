// Build both the static example and the playable view from the GitHub copy.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import assert from "node:assert/strict";

const site = process.argv[2];
const read = path => readFileSync(path, "utf8");
const md = read("README.md");
const lead = md.split("\n\n")[2];
const [,alt,path] = md.match(/^\[!\[([^\]]+)\]\((docs\/terminal.png)\)\]/m);
const command = md.split("```sh\n")[1].split("\n```")[0];
const repo = "https://github.com/pmarreck/pinterm";
const url = "https://pmarreck.github.io/pinterm/";
const ref = read("docs/reference.md").replace(/^# .*\n/, "").replace("](../LICENSE)", "](" + repo + "/blob/yolo/LICENSE)");
const [intro, guide] = execFileSync("pandoc", ["-f", "gfm", "-t", "html5", "--wrap=none"], {
	input: lead + "\n\n<!--guide-->\n\n" + ref, encoding: "utf8",
}).split("<!--guide-->");
assert(guide && command && intro.includes("pinball"));
const data = {schema:1, kind:"guide", title:"pinterm", sources:["README.md","docs/reference.md"], demo:"pinterm.wasm"};
const pieces = {
	INTRO:intro, GUIDE:guide, COMMAND:command, ALT:alt, REPO:repo, URL:url,
	META:JSON.stringify(data).replaceAll("<", "\\u003c"),
	DESCRIPTION:lead.split(". ")[0] + ".",
};
for (const text of [command,alt,pieces.DESCRIPTION]) assert(!/[<>&"]/.test(text));
assert.equal(path, "docs/terminal.png");
const template = read("web/page.html");
for (const name of Object.keys(pieces)) assert(template.includes("@@" + name + "@@"), name);
writeFileSync(join(site,"README.html"), template.replace(/@@([A-Z]+)@@/g, (_,name) => {
	assert(Object.hasOwn(pieces,name), name);
	return pieces[name];
}));

// The standalone Pages flake uses exactly the project's pinned Nixpkgs.
const { nodes, root, version } = JSON.parse(read("flake.lock"));
const nixpkgs = nodes[nodes[root].inputs.nixpkgs];
const lock = { version, root:"root", nodes:{ root:{ inputs:{nixpkgs:"nixpkgs"} }, nixpkgs } };
writeFileSync(join(site,"flake.lock"), JSON.stringify(lock,null,2) + "\n");

// Keep the initial document useful when scripting or the Elm bundle is blocked.
// The runtime reads the same notices into its flags before taking over the mount.
function preview(title, description, route, prefix) {
	return `<link rel="icon" href="${prefix}icon.png">
<link rel="apple-touch-icon" href="${prefix}icon.png">
<link rel="canonical" href="${url}${route}">
<meta property="og:title" content="${title}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}${route}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${url}terminal.png">
<meta property="og:image:width" content="1232">
<meta property="og:image:height" content="992">
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${url}terminal.png">
<meta name="twitter:image:alt" content="${alt}">`;
}
const home = join(site,"index.html");
writeFileSync(home, read(home).replace("@@ALT@@",alt)
	.replace("@@PREVIEW@@",preview("pinterm · Full-screen pinball",pieces.DESCRIPTION,"","./")));

const notices = [
	["pinterm-MIT.txt","pinterm · MIT"],
	["ghostty-web-MIT.txt","ghostty-web · MIT"],
	["Roc-UPL.txt","Roc · UPL 1.0"],
	["elm-licenses.txt","Elm packages"],
].map(([file,title]) => {
	const body = read(join(site,"licenses",file)).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
	return `<details><summary>${title}</summary><a href="${file}">Plain text</a><pre>${body}</pre></details>`;
});
const about = "License notices for the pinball game, terminal emulator, compiler and Elm interface.";
writeFileSync(join(site,"licenses","index.html"),`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>pinterm · Licenses</title>
<meta name="description" content="${about}">
${preview("pinterm · Licenses",about,"licenses/","../")}
<style>
:root{color-scheme:dark}body{margin:0;background:#0e0c19;color:#fbf4dc;font:17px/1.55 system-ui,sans-serif}
main{width:min(94%,84ch);margin:5vh auto}h1{color:#ff659d}
main>div{display:grid;gap:16px;align-items:start;margin:2em 0}
details{background:#211d34;border:1px solid #544970;border-radius:12px;min-width:0}
summary{padding:18px;font-weight:700;border-radius:12px}summary,summary::marker,a{cursor:pointer}
a,details[open] summary{color:#67f5e1}summary:hover,a:hover{background:#393054;color:white}
details[open] summary{border-bottom:2px solid #67f5e1}details a{display:inline-block;margin:16px}
:focus-visible{outline:3px solid #ffcf70;outline-offset:2px}
pre{margin:0 16px 20px;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.55 ui-monospace,monospace;max-width:80ch}
@media(min-width:1500px){main{width:min(94%,1560px)}main>div{grid-template-columns:1fr 1fr}}
</style></head><body>
<div id="pin-app" data-page="licenses"><main><a href="../">← Play pinterm</a>
<h1>Licenses</h1><div>${notices.join("\n")}</div><a href="../README.html">Player guide →</a></main></div>
<script src="../elm.min.js"></script><script type="module" src="../app.js"></script>
</body></html>`);
