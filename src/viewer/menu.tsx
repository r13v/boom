import { type ReactNode, useEffect, useRef, useState } from "react"

export type MenuItem =
	| {
			label: string
			/** One line under the label: what the item does. */
			hint?: string
			icon?: ReactNode
			onSelect: () => void
			disabled?: boolean
	  }
	| { label: string; hint?: string; checked: boolean; onToggle: () => void }

type Props = {
	label: string
	/** The accessible name when the visible label is not enough, such as two "More" buttons on one screen. */
	name?: string
	icon?: ReactNode
	items: MenuItem[]
	/** The side of the button that the list aligns to. */
	align?: "left" | "right"
	/** The list opens above the button, for controls at the bottom of the screen. */
	up?: boolean
	className?: string
}

/** A labeled button with a short list of actions or toggles: secondary features stay one click away, not in sight. */
export function Menu({
	label,
	name,
	icon,
	items,
	align = "right",
	up = false,
	className = "btn",
}: Props) {
	const [open, setOpen] = useState(false)
	const root = useRef<HTMLDivElement>(null)
	const trigger = useRef<HTMLButtonElement>(null)

	useEffect(() => {
		if (!open) return

		const onPointer = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) setOpen(false)
		}
		// The keys of a menu: arrows, Home and End move between the items; Escape gives the focus back to the button.
		// Keys outside the menu, such as in a field after Tab, are not the menu's.
		const onKey = (event: KeyboardEvent) => {
			if (!root.current?.contains(event.target as Node)) return

			const items = [
				...(root.current?.querySelectorAll<HTMLElement>(
					"[role^=menuitem]:not(:disabled)",
				) ?? []),
			]
			const index = items.indexOf(document.activeElement as HTMLElement)
			const step: Record<string, number | undefined> = {
				ArrowDown: index + 1,
				ArrowUp: index - 1,
				Home: 0,
				End: items.length - 1,
			}
			const next = step[event.key]
			if (event.key === "Escape") {
				event.stopPropagation()
				setOpen(false)
				trigger.current?.focus()
			} else if (next !== undefined && items.length > 0) {
				event.preventDefault()
				items.at(next % items.length)?.focus()
			}
		}
		// Tab out of the menu closes it and leaves the focus where Tab put it.
		const onFocus = (event: FocusEvent) => {
			if (!root.current?.contains(event.target as Node)) setOpen(false)
		}
		window.addEventListener("pointerdown", onPointer)
		window.addEventListener("keydown", onKey)
		window.addEventListener("focusin", onFocus)
		root.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus()

		return () => {
			window.removeEventListener("pointerdown", onPointer)
			window.removeEventListener("keydown", onKey)
			window.removeEventListener("focusin", onFocus)
		}
	}, [open])

	return (
		<div className="menu" ref={root}>
			<button
				ref={trigger}
				type="button"
				className={className}
				aria-haspopup="menu"
				aria-expanded={open}
				aria-label={name ?? label}
				onClick={() => setOpen(!open)}
			>
				{icon}
				<span>{label}</span>
			</button>
			{open && (
				<div
					className={["menu-list", align, up && "up"].filter(Boolean).join(" ")}
					role="menu"
				>
					{items.map((item) => (
						<MenuEntry
							key={item.label}
							item={item}
							close={() => setOpen(false)}
						/>
					))}
				</div>
			)}
		</div>
	)
}

function MenuEntry({ item, close }: { item: MenuItem; close: () => void }) {
	if ("checked" in item)
		return (
			<button
				type="button"
				role="menuitemcheckbox"
				aria-checked={item.checked}
				className="menu-item"
				onClick={item.onToggle}
			>
				<span className="menu-check" aria-hidden="true">
					{item.checked ? "✓" : ""}
				</span>
				<MenuText label={item.label} hint={item.hint} />
			</button>
		)

	return (
		<button
			type="button"
			role="menuitem"
			className="menu-item"
			disabled={item.disabled}
			onClick={() => {
				item.onSelect()
				close()
			}}
		>
			<span className="menu-check" aria-hidden="true">
				{item.icon}
			</span>
			<MenuText label={item.label} hint={item.hint} />
		</button>
	)
}

const MenuText = ({ label, hint }: { label: string; hint?: string }) => (
	<span className="menu-text">
		<span>{label}</span>
		{hint && <span className="menu-hint">{hint}</span>}
	</span>
)
