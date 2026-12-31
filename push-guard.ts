/**
 * Stops a push when the history has a commit of another author or a word that must stay private.
 * Reads the untracked `.push-guard.json`: `{ "emails": ["me@example.com"], "words": ["secret-host"] }`.
 * A checkout without that file has nothing to guard.
 */
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"

const CONFIG = ".push-guard.json"

function git(...args: string[]) {
	return execFileSync("git", args, {
		encoding: "utf8",
		maxBuffer: 1 << 28,
	})
}

if (existsSync(CONFIG)) {
	const { emails, words }: { emails: string[]; words: string[] } = JSON.parse(
		readFileSync(CONFIG, "utf8"),
	)
	const problems: string[] = []
	for (const line of git("log", "--format=%h %ae %ce").split("\n")) {
		const [commit, ...people] = line.split(" ")
		if (people.some((email) => !emails.includes(email))) {
			problems.push(`commit ${commit}: ${people.join(", ")}`)
		}
	}
	const pattern = words.flatMap((word) => ["-e", word])
	// `git grep` and `git log --grep` treat each word as a basic regular expression, without case.
	for (const commit of git("rev-list", "HEAD").split("\n").filter(Boolean)) {
		try {
			problems.push(git("grep", "-n", "-i", "-I", ...pattern, commit).trim())
		} catch (error) {
			// Exit status 1 means that no line matched.
			if ((error as { status?: number }).status !== 1) throw error
		}
	}
	const messages = git(
		"log",
		"-i",
		"--format=%h %s",
		...words.map((word) => `--grep=${word}`),
	).trim()
	if (messages) problems.push(messages)
	if (problems.length) {
		console.error(`push-guard:\n${problems.join("\n")}`)
		process.exit(1)
	}
}
