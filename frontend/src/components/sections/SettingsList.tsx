import { CaretRightIcon } from '@phosphor-icons/react'
import { Switch } from '@/components/ui/switch'

export type Setting =
	| {
			kind: 'toggle'
			label: string
			description?: string
			on: boolean
			disabled?: boolean
			onChange?: (on: boolean) => void
	  }
	| {
			kind: 'value'
			label: string
			description?: string
			value: string
			onClick?: () => void
	  }

/** Grouped settings rows: toggles act immediately; values open a picker. */
export function SettingsList({
	label,
	rows,
}: {
	label?: string
	rows: Setting[]
}) {
	return (
		<section className="flex flex-col gap-2">
			{label && (
				<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
					{label}
				</h2>
			)}
			<ul className="divide-y divide-border/60 rounded-3xl bg-muted/60">
				{rows.map((r) => (
					<li key={r.label}>
						<div className="flex items-center gap-3 px-4 py-3.5">
							<span className="min-w-0 flex-1">
								<span className="block font-medium text-sm">{r.label}</span>
								{r.description && (
									<span className="block text-muted-foreground text-xs">
										{r.description}
									</span>
								)}
							</span>
							{r.kind === 'toggle' ? (
								r.onChange ? (
									<Switch
										checked={r.on}
										disabled={r.disabled}
										onCheckedChange={r.onChange}
										aria-label={r.label}
									/>
								) : (
									<Switch
										defaultChecked={r.on}
										disabled={r.disabled}
										aria-label={r.label}
									/>
								)
							) : (
								<span className="flex items-center gap-1 text-muted-foreground text-sm">
									{r.value}
									<CaretRightIcon className="size-4" />
								</span>
							)}
						</div>
					</li>
				))}
			</ul>
		</section>
	)
}
