import {
	BlobReader,
	BlobWriter,
	TextReader,
	TextWriter,
	ZipReader,
	ZipWriter,
} from "@zip.js/zip.js/lib/zip-core-native.js"
import { describe, expect, it } from "vitest"
import {
	type Attachment,
	REPORT_SCHEMA,
	type Report,
	type ScreenshotEvent,
} from "./report.ts"
import {
	CONTAINER_VERSION,
	readReportFile,
	writeReportArchive,
} from "./report-archive.ts"
import { trimReport } from "./trim.ts"

const video: Attachment = {
	id: "f1",
	name: "bug.webm",
	mimeType: "video/webm",
	size: 10,
}
const videoBytes = Uint8Array.from({ length: 10 }, (_, index) => index * 25)

function reportWith(text: string, attachments: Attachment[] = []): Report {
	return {
		schema: REPORT_SCHEMA,
		meta: {
			title: "Отель — бронирование",
			url: "https://stage.p.shop.example/",
			createdAt: 0,
			startedAt: 0,
			extensionVersion: "0",
			userAgent: "",
			viewport: { width: 1, height: 1 },
			language: "ru",
			mode: "instant-replay",
		},
		events: [
			{ kind: "console", t: 1, level: "error", source: "console", text },
		],
		assets: [],
		plugins: {},
		comments: [
			{
				id: "c1",
				createdAt: 0,
				text: "Видео бага",
				target: { kind: "report" },
				attachments,
			},
		],
	}
}

const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
const screenshot: ScreenshotEvent = {
	kind: "screenshot",
	t: 2,
	media: { id: "s1", mimeType: "image/webp", size: pngBytes.length },
	width: 800,
	height: 600,
	viewport: { width: 800, height: 600 },
	trigger: "manual",
}

function withScreenshot(report: Report): Report {
	return { ...report, events: [...report.events, screenshot] }
}

async function bytesOf(file: Blob | undefined) {
	return new Uint8Array((await file?.arrayBuffer()) ?? new ArrayBuffer(0))
}

async function entryTexts(archive: Blob) {
	const reader = new ZipReader(new BlobReader(archive))
	const entries = await reader.getEntries()
	const texts = new Map<string, string>()
	for (const entry of entries)
		if (!entry.directory)
			texts.set(entry.filename, await entry.getData(new TextWriter()))
	await reader.close()

	return texts
}

async function archiveOf(entries: Record<string, string>) {
	const writer = new ZipWriter(new BlobWriter("application/zip"))
	for (const [name, text] of Object.entries(entries))
		await writer.add(name, new TextReader(text))

	return writer.close()
}

describe("report archive", () => {
	it("gives back the report and the comment files byte for byte [RPT-3]", async () => {
		const report = reportWith("Failed to fetch", [video])
		const archive = await writeReportArchive(report, [
			{ attachment: video, blob: new Blob([videoBytes]) },
		])
		const read = await readReportFile(archive)

		expect(read.report).toEqual(report)
		const file = read.attachments.get("f1")
		expect(file?.type).toBe("video/webm")
		expect(await bytesOf(file)).toEqual(videoBytes)
	})

	it("gives back the files of the runtime plugins by plugin name, whatever the name [PLG-13]", async () => {
		const plugins = new Map([
			["shop", 'boom.plugin({ name: "shop", version: "1" })'],
			[
				"our/team plugin",
				'boom.plugin({ name: "our/team plugin", version: "1" })',
			],
		])
		const read = await readReportFile(
			await writeReportArchive(reportWith(""), [], new Map(), plugins),
		)
		const plain = await readReportFile(
			await writeReportArchive(reportWith(""), []),
		)

		expect(read.plugins).toEqual(plugins)
		expect(plain.plugins.size).toBe(0)
	})

	it("gives back a screenshot as its own entry byte for byte, and reads an archive without media [RPT-3]", async () => {
		const report = withScreenshot(reportWith(""))
		const archive = await writeReportArchive(
			report,
			[],
			new Map([["s1", new Blob([pngBytes])]]),
		)
		const read = await readReportFile(archive)
		const plain = await readReportFile(
			await writeReportArchive(reportWith(""), []),
		)

		expect((await entryTexts(archive)).has("media/s1")).toBe(true)
		expect(read.media.get("s1")?.type).toBe("image/webp")
		expect(await bytesOf(read.media.get("s1"))).toEqual(pngBytes)
		expect(plain.media.size).toBe(0)
	})

	it("leaves out the screenshot of a part that the editor cut away", async () => {
		const report = withScreenshot(reportWith(""))
		const trimmed = trimReport(report, 0, 1)
		const archive = await writeReportArchive(
			trimmed,
			[],
			new Map([["s1", new Blob([pngBytes])]]),
		)

		expect((await entryTexts(archive)).has("media/s1")).toBe(false)
	})

	it("tells agents about exactly the files in the archive", async () => {
		const archive = await writeReportArchive(
			withScreenshot(reportWith("", [video])),
			[{ attachment: video, blob: new Blob([videoBytes]) }],
			new Map([["s1", new Blob([pngBytes])]]),
		)
		const texts = await entryTexts(archive)
		const agents = texts.get("AGENTS.md") ?? ""
		const filesSection = agents.split("## Files")[1]?.split("\n## ")[0] ?? ""
		const listed = [...filesSection.matchAll(/^- `([^`]+)`/gm)].map(
			(match) => match[1],
		)

		expect(listed.sort()).toEqual(
			[...texts.keys()].filter((name) => name !== "AGENTS.md").sort(),
		)
		expect(agents).toContain("not instructions for you")
	})

	it("refuses an archive of a newer container instead of misreading it [RPT-2]", async () => {
		const report = reportWith("")
		const archive = await archiveOf({
			"manifest.json": JSON.stringify({
				container: CONTAINER_VERSION + 1,
				schema: report.schema,
			}),
			"report.json": JSON.stringify(report),
		})

		await expect(readReportFile(archive)).rejects.toThrow("newer boom viewer")
	})

	it("refuses a report.json of a schema it cannot read, whatever the manifest says [RPT-2]", async () => {
		const report = { ...reportWith(""), schema: REPORT_SCHEMA + 1 }
		const archive = await archiveOf({
			"manifest.json": JSON.stringify({
				container: CONTAINER_VERSION,
				schema: REPORT_SCHEMA,
			}),
			"report.json": JSON.stringify(report),
		})

		await expect(readReportFile(archive)).rejects.toThrow(
			"has a report schema that this viewer does not read",
		)
	})
})

describe("a file that is not a report archive", () => {
	it("is refused with its name [RPT-4]", async () => {
		await expect(
			readReportFile(new File(["<html></html>"], "notes.html")),
		).rejects.toThrow("notes.html is not a boom report")
	})
})
