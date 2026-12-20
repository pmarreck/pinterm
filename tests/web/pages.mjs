import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";

// These tests run against the deployed folder too. Always use a fresh profile
// and keep synthetic seed edits and any written scores inside that profile.
export async function checkPages({base,send,evalPage,key,waitFor,waitForEvent,problems,outPath}) {
	const press = async (k,code) => { await key(k,code,"down"); await key(k,code,"up"); };
	const shot = async name => {
		if (outPath) writeFileSync(outPath+name+".png", Buffer.from((await send("Page.captureScreenshot")).data,"base64"));
	};
	const navigate = async (path, ready) => {
		const url = base+path;
		await send("Page.navigate",{url});
		assert(await waitFor('location.href === '+JSON.stringify(url)+' && document.readyState === "complete" && ('+ready+')',15000),path+" "+ready);
	};
	const size = async (width,height,scale=1) => {
		await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:scale,mobile:false});
	};
	const playing = 'window.pinterm?.eventLog.some(line => line.includes("event start")) && !document.querySelector("#screen")?.hidden';
	const mounted = 'typeof Elm?.Main?.init === "function" && !document.querySelector("#pin-app")';
	const scrollFits = 'document.documentElement.scrollWidth <= innerWidth';
	const pointer = async selector => {
		const result = await evalPage('(() => {const el = document.querySelector('+JSON.stringify(selector)+'); el.scrollIntoView({block:"center"}); const r=el.getBoundingClientRect();return [8,r.width/2,r.width-8].map(x=>getComputedStyle(document.elementFromPoint(r.left+x,r.top+r.height/2)).cursor)})()');
		assert.deepEqual(result,["pointer","pointer","pointer"],selector);
	};
	const png = 'Array.from(document.images).every(img=>img.naturalWidth>0)';
	const visible = 'document.activeElement.id === "board"';
	await size(1280,800);
	await navigate("README.html?probe=1",playing);
	assert(await evalPage(mounted));
	assert(await waitFor(visible,5000));
	assert(await evalPage('document.querySelector("#terminal").inert && !document.querySelector("[contenteditable]")'));
	// Prove the actual raster changes on play, not just a log or a still.
	const pixels = 'document.querySelector("#terminal canvas").toDataURL()';
	const start = await evalPage(pixels);
	assert(start?.length>1000);
	await press(" ","Space");
	assert(await waitForEvent(/event launch/));
	assert(await waitFor(pixels+' !== '+JSON.stringify(start),5000));
	await shot("laptop");
	for (const selector of ["#launch","#reset","#table",".seed summary","article summary"]) await pointer(selector);
	await evalPage('document.querySelector(".seed summary").focus()');
	await press("Enter","Enter");
	assert(await waitFor('document.querySelector(".seed").open',3000));
	// Moving away from the board releases held keys but must not pause the
	// animation. A captured blur used to halt the first frame after reset.
	await evalPage('document.querySelector("#board").focus()');
	await press("z","KeyZ");
	assert(await waitForEvent(/event flip side=left/));
	await evalPage('document.querySelector("#seed").select()');
	await evalPage('document.querySelector("#board").focus()');
	await press("/","Slash");
	assert(await waitForEvent(/event flip side=right/));
	await evalPage('window.dispatchEvent(new Event("blur"))');
	assert(await waitFor('document.querySelector("#pause").textContent==="Resume"',3000));
	await press("p","KeyP");
	assert(await waitFor('document.querySelector("#pause").textContent==="Pause"',3000));
	await evalPage('document.querySelector("#seed").select()');
	await send("Input.insertText",{text:"7x91"});
	assert(await waitFor('document.querySelector("form button").disabled && document.querySelector("form").innerText.includes("whole number")',3000));
	assert.equal(await evalPage("window.pinterm.seed"),7);
	await evalPage('document.querySelector("#seed").select()');
	await send("Input.insertText",{text:"7281"});
	await press("ArrowLeft","ArrowLeft");
	await send("Input.insertText",{text:"9"});
	assert.equal(await evalPage('document.querySelector("#seed").value'),"72891");
	assert.notEqual(await evalPage('getComputedStyle(document.querySelector("#seed")).caretColor'),"rgba(0, 0, 0, 0)");
	// Replaying with a new seed does not require another download.
	await send("Network.enable");
	await send("Network.setBlockedURLs",{urls:["*pinterm.wasm*"]});
	await press("Enter","Enter");
	assert(await waitFor('window.pinterm?.seed===72891 && '+playing,10000));
	await send("Network.setBlockedURLs",{urls:[]});
	const novel = await waitForEvent(/event start seed_state=\d+ table=NEON CLASSIC/);
	assert(novel, "missing custom seed result");
	console.log(novel);
	assert.equal(await evalPage("location.search"),"?probe=1&seed=72891&table=0");
	assert(await evalPage('document.querySelector(".note a").href.endsWith("?seed=72891&table=0")'));
	await evalPage('history.back()');
	assert(await waitFor('window.pinterm?.seed===7 && location.search==="?probe=1" && '+playing,10000));
	await evalPage('history.forward()');
	assert(await waitFor('window.pinterm?.seed===72891 && '+playing,10000));
	await navigate("README.html?seed=72891&table=4#native",playing);
	assert(await waitForEvent(/event start .*table=CLOCKWORK/));
	assert.notEqual(await evalPage("document.activeElement.id"),"board");
	await evalPage("window.oldDocument = true");
	await send("Page.reload");
	assert(await waitFor('!window.oldDocument && location.hash==="#native" && '+playing,15000));
	assert(await waitForEvent(/event start .*table=CLOCKWORK/));

	// Selection outside the inert renderer must survive a real scrolled drag.
	await evalPage('document.querySelector("#native code").scrollIntoView({block:"center"})');
	const drag = await evalPage('(() => {const r=document.querySelector("#native code").getBoundingClientRect();return {x:r.left,y:r.top+r.height/2,end:r.right,scroll:scrollY}})()');
	assert(drag.scroll>0);
	await send("Input.dispatchMouseEvent",{type:"mousePressed",x:drag.x,y:drag.y,button:"left",buttons:1,clickCount:1});
	await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:drag.end+1,y:drag.y,button:"left",buttons:1});
	await send("Input.dispatchMouseEvent",{type:"mouseReleased",x:drag.end+1,y:drag.y,button:"left"});
	assert.equal(await evalPage("getSelection().toString().trim()"),"nix run github:pmarreck/pinterm");
	assert.equal(await evalPage("scrollY"),drag.scroll);

	await navigate("README.html?seed=bad",'document.querySelector("#status")?.innerText.includes("whole number")');
	assert(await evalPage('!window.pinterm'));
	await evalPage('document.querySelector("#status button").click()');
	assert(await waitFor(playing,10000));
	assert.equal(await evalPage("window.pinterm.seed"),7);
	await send("Emulation.setPageScaleFactor",{pageScaleFactor:2});
	assert(await waitFor('visualViewport.scale === 2 && '+playing,3000));
	await send("Emulation.setPageScaleFactor",{pageScaleFactor:1});
	for(const [width,height,scale] of [[320,680,2],[640,400,2],[1440,900,1],[3440,1440,1]]) {
		await size(width,height,scale);
		assert(await waitFor(scrollFits,3000),"overflow "+width);
		assert(await evalPage('document.querySelector("#terminal canvas").getBoundingClientRect().width>100'));
		await evalPage("scrollTo(0,0)");
		if(width===3440) assert(await evalPage('document.querySelector("#guide").getBoundingClientRect().x>1900 && document.querySelector("#cabinet").offsetWidth>650'));
		if(width===320) assert(await evalPage('document.querySelector("#launch").getBoundingClientRect().bottom <= innerHeight'));
		await shot("guide-"+width);
	}
	await navigate("?demo&seed=11&table=2",mounted+" && window.pinterm");
	assert(await waitForEvent(/event start .*table=IRON HORSE/));
	assert(await waitForEvent(/event launch/));
	await shot("wide-game");
	await navigate("?seed=7",visible+' && !document.querySelector("#start").hidden');
	await press(" ","Space");
	assert(await waitFor('document.querySelector("#start").hidden',3000));
	await press("q","KeyQ");
	assert(await waitFor('document.querySelector("#start").innerText.includes("again")',5000));
	await press("Enter","Enter");
	assert(await waitFor('window.pinterm?.seed===8 && document.querySelector("#start").hidden',10000));
	await press(" ","Space");
	assert(await waitForEvent(/event start .*table=NEON CLASSIC/));

	await size(320,700,2);
	await navigate("licenses/",mounted);
	assert(await evalPage(scrollFits+' && document.querySelectorAll("details").length===4'));
	await pointer("summary");
	await evalPage('document.querySelector("summary").focus()');
	await press("Enter","Enter");
	assert(await waitFor('document.querySelector("details").open && document.querySelector("pre").innerText.includes("Permission is hereby granted")',3000));
	assert(await evalPage(scrollFits));
	await shot("notices");
	assert.deepEqual(problems(),[]);
	await send("Network.enable");
	await send("Network.setCacheDisabled",{cacheDisabled:true});
	await send("Network.setBlockedURLs",{urls:["*pinterm.wasm*"]});
	await navigate("?offline",'document.querySelector("#status")?.innerText.includes("unavailable")');
	assert(await evalPage(png));
	await send("Network.setBlockedURLs",{urls:[]});
	await evalPage('document.querySelector("#status button").click()');
	assert(await waitFor(visible+' && !document.querySelector("#start").hidden',15000));
	await send("Network.setBlockedURLs",{urls:["*.js*"]});
	for (const path of ["?static","README.html?static","licenses/?static"]) {
		await navigate(path,'document.getElementById("pin-app")');
		assert(await evalPage('!window.Elm && '+png+' && '+scrollFits),path);
		assert(await evalPage('document.querySelector("a[href]") !== null'));
	}
	assert.deepEqual(problems(),[]);
	console.log("Elm pages, seed, history, rendered play, responsive controls, licenses and recovery passed");
}
