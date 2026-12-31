import "../../../viewer/styles.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { FormattedMessage } from "react-intl"
import { LocaleProvider } from "../../../viewer/i18n/locale.tsx"
import { PluginsManager } from "../../../viewer/plugins/plugins-manager.tsx"
import { RuntimePluginsProvider } from "../../../viewer/plugins/runtime-plugins.tsx"
import { extensionPluginStore, PLUGIN_FRAME_URL } from "../../plugin-pages.ts"

// The options page of the extension: the runtime plugins that boom injects into armed tabs and runs in the editor.
createRoot(document.getElementById("app") as HTMLElement).render(
	<StrictMode>
		<LocaleProvider>
			<RuntimePluginsProvider
				store={extensionPluginStore}
				frameUrl={PLUGIN_FRAME_URL}
			>
				<main className="plugins-page">
					<h1>
						<FormattedMessage id="plugins.title" />
					</h1>
					<PluginsManager />
				</main>
			</RuntimePluginsProvider>
		</LocaleProvider>
	</StrictMode>,
)
