import type {
	EnvironmentFacts,
	Moment,
	ReportReader,
} from "../shared/plugin.ts"
import type { PluginData } from "../shared/plugin-data.ts"
import type { ReportMeta } from "../shared/report.ts"

/** The first message to the frame, on its window; every later message goes through the port that comes with it. */
export type FrameStart = { boom: "plugin"; source: string }

type ReaderMethod = Exclude<keyof ReportReader, "meta">

/**
 * What the host asks of the frame. `describe` runs the file and names its plugins; the other calls need it done
 * and go to the plugin `plugin` of the file.
 */
export type FrameCall =
	| { call: "describe" }
	| { call: "environment"; plugin: string; meta: ReportMeta; moment: Moment }
	| { call: "render"; plugin: string; meta: ReportMeta; moment: Moment }

export type FrameCallResult = {
	describe: PluginData[]
	environment: Partial<EnvironmentFacts>
	render: undefined
}

/** A request of either side; `id` is unique per sender. */
type FrameRequest =
	| ({ id: number } & FrameCall)
	/** The frame reads the report of the host call `of`. */
	| { id: number; read: ReaderMethod; of: number; args: unknown[] }

export type FrameReply = { reply: number; value?: unknown; error?: string }

export type FrameMessage = FrameRequest | FrameReply
