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
