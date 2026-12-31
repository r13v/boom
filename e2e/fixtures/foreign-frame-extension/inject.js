// The frame appears a moment after load, like a password manager menu next to a field.
setTimeout(() => {
	const frame = document.createElement("iframe")
	frame.id = "foreign-frame"
	frame.src = chrome.runtime.getURL("menu.html")
	frame.style.cssText =
		"position:fixed;right:0;bottom:0;width:120px;height:60px;border:0"
	document.documentElement.append(frame)
}, 300)
