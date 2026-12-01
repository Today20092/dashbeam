import { ScreenShell } from '@/components/layouts/ScreenShell'
import { ContactList } from '@/components/sections/ContactList'
import { StatusNotice } from '@/components/sections/StatusNotice'
import { useTranslation } from '@/i18n'
import { resolvePeerLabel } from '@/lib/transfer-history'
import { useTransferRecords } from './history-v2'

/**
 * Sends that never finished, read from transfer history.
 * engine-gap: a persistent outbox that re-sends when the contact comes back,
 * 7-day expiry and moved-file detection. Until then these rows are a record,
 * not a queue: nothing here sends by itself, so the screen says so.
 */
export function OutboxPage() {
	const { t } = useTranslation()
	const { records, devices, isLoading } = useTransferRecords()
	const unfinished = records.filter(
		(r) =>
			r.direction === 'send' &&
			(r.status === 'interrupted' || r.status === 'failed')
	)

	return (
		<ScreenShell title={t('common:outboxScreen.title')} back>
			{!isLoading && unfinished.length === 0 ? (
				<StatusNotice tone="info" title={t('common:outboxScreen.emptyTitle')}>
					{t('common:outboxScreen.emptyBody')}
				</StatusNotice>
			) : (
				<>
					<ContactList
						rows={unfinished.map((r) => ({
							contact: {
								// engine-gap: contact photo/name; the device name stands in.
								name:
									resolvePeerLabel(r, devices) ??
									t('common:history.row.unknownDevice'),
								device: r.peer?.deviceType,
							},
							status: `${r.rootName || t('common:history.row.unknownItem')} · ${t(
								`common:history.status.${r.status}`
							)} · ${new Date(r.startedAt).toLocaleString(undefined, {
								dateStyle: 'medium',
								timeStyle: 'short',
							})}`,
							tone: r.status === 'failed' ? 'error' : 'warning',
							trailing: false,
						}))}
					/>
					<p className="text-center text-muted-foreground text-xs">
						{t('common:outboxScreen.notQueued')}
					</p>
				</>
			)}
		</ScreenShell>
	)
}
