import { useTranslation } from '../../i18n/react-i18next-compat'
import type { UnfinishedSend } from '../../lib/resumable-selection'
import { useUnfinishedSendsStore } from '../../store/unfinished-sends-store'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'

interface UnfinishedSendsProps {
	onResume: (send: UnfinishedSend) => void
}

/** Paused and failed sends, each one tap from being offered again. */
export function UnfinishedSends({ onResume }: UnfinishedSendsProps) {
	const { t } = useTranslation()
	const sends = useUnfinishedSendsStore((s) => s.sends)
	const remove = useUnfinishedSendsStore((s) => s.remove)

	if (!sends.length) return null

	return (
		<section aria-labelledby="unfinished-sends-title" className="space-y-2">
			<div>
				<h3 id="unfinished-sends-title" className="text-sm font-medium">
					{t('common:sender.unfinished.title')}
				</h3>
				<p className="text-xs text-muted-foreground">
					{t('common:sender.unfinished.resumeHint')}
				</p>
			</div>
			<ul className="divide-y rounded-lg border">
				{sends.map((send) => (
					<li key={send.id} className="flex items-center gap-3 p-3">
						<div className="min-w-0 flex-1">
							<div className="flex items-center gap-2">
								<span className="truncate text-sm font-medium">
									{t('common:sender.itemCount', { count: send.paths.length })}
								</span>
								<Badge
									variant={send.status === 'failed' ? 'destructive' : 'outline'}
								>
									{t(`common:sender.unfinished.${send.status}`)}
								</Badge>
							</div>
							<p className="truncate text-xs text-muted-foreground">
								{send.deviceName
									? t('common:sender.unfinished.toDevice', {
											name: send.deviceName,
										})
									: t('common:sender.unfinished.noDevice')}
							</p>
						</div>
						<Button size="sm" onClick={() => onResume(send)}>
							{send.status === 'paused'
								? t('common:sender.unfinished.resume')
								: t('common:sender.unfinished.sendAgain')}
						</Button>
						<Button size="sm" variant="ghost" onClick={() => remove(send.id)}>
							{t('common:sender.unfinished.discard')}
						</Button>
					</li>
				))}
			</ul>
		</section>
	)
}
