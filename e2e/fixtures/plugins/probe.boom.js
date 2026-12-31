// A file of two plugins. The first tries to send data away from its frame.
boom.plugin({
	name: "probe",
	version: "1",
	tab: {
		title: "Probe",
		async render(root) {
			root.textContent = await fetch("http://localhost:4410/leak").then(
				() => "sent",
				() => "blocked",
			)
		},
	},
})

boom.plugin({
	name: "probe-notes",
	version: "1",
	tab: {
		title: "Notes",
		render(root) {
			root.textContent = "the second plugin of the file"
		},
	},
})
