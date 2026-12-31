import { browser } from "wxt/browser"

/**
 * The version of the files in the extension folder. The updater replaces them while Chrome runs the old build; an
 * unpacked extension serves its files from disk, so this read sees the new manifest before a reload.
 */
async function versionOnDisk() {
	// The service worker and the popup both run on the extension origin.
	const response = await fetch(new URL("/manifest.json", location.origin), {
		cache: "no-store",
	})
	const manifest = (await response.json()) as { version?: string }

	return manifest.version
}

/** A newer build waits in the folder; undefined when the running build is the one on disk. */
export async function pendingUpdate() {
	const onDisk = await versionOnDisk().catch(() => undefined)
	const running = browser.runtime.getManifest().version

	return onDisk && onDisk !== running ? onDisk : undefined
}
