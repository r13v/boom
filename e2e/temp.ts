import { mkdtempSync, readdirSync, rmSync } from "node:fs"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

/**
 * Temporary folders of one e2e process live in `boom-e2e-<pid>-*`, which the process removes when it exits. A process
 * killed without an `exit` event (SIGKILL, a crash of Node) leaves its folder; the next process removes it, because the
 * pid in the name is no longer alive.
 */
const ROOT_PATTERN = /^boom-e2e-(\d+)-/

let root: string | undefined

export async function tempDir(prefix: string) {
	root ??= createRoot()

	return mkdtemp(join(root, prefix))
}

function createRoot() {
	removeOrphanRoots()
	const created = mkdtempSync(join(tmpdir(), `boom-e2e-${process.pid}-`))
	process.on("exit", () => rmSync(created, { recursive: true, force: true }))

	return created
}

function removeOrphanRoots() {
	for (const name of readdirSync(tmpdir())) {
		const pid = Number(ROOT_PATTERN.exec(name)?.[1])
		if (!pid || isAlive(pid)) continue

		rmSync(join(tmpdir(), name), { recursive: true, force: true })
	}
}

function isAlive(pid: number) {
	try {
		process.kill(pid, 0)
		return true
	} catch (error) {
		// EPERM: the process exists but belongs to another user.
		return (error as NodeJS.ErrnoException).code === "EPERM"
	}
}
