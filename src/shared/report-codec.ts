import { READABLE_SCHEMAS, type Report } from "./report.ts"

const FILE_PROBLEMS = {
	"not-report": "is not a boom report",
	newer: "needs a newer boom viewer",
	damaged: "is damaged: the manifest names another schema",
	schema: "has a report schema that this viewer does not read",
}

/** A file that the viewer cannot open; `problem` lets the viewer say why in its own language. */
export class ReportFileError extends Error {
	constructor(
		readonly problem: keyof typeof FILE_PROBLEMS,
		readonly fileName: string | undefined,
	) {
		super(`${fileName ?? "The file"} ${FILE_PROBLEMS[problem]}`)
	}
}

export function parseReport(json: string, fileName?: string): Report {
	const report: Report = JSON.parse(json)
	if (!READABLE_SCHEMAS.includes(report.schema))
		throw new ReportFileError("schema", fileName)

	return report
}
