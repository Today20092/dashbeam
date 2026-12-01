import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ScreenShell } from '@/components/layouts/ScreenShell'
import { ContactList, type ContactRow } from '@/components/sections/ContactList'
import { StatusNotice } from '@/components/sections/StatusNotice'
import { useSenderContext } from '@/components/sender/SenderProvider'
import { Button } from '@/components/ui/button'
import {
	Drawer,
	DrawerDescription,
	DrawerFooter,
	DrawerHeader,
	DrawerPopup,
	DrawerTitle,
} from '@/components/ui/drawer'
import { useTranslation } from '@/i18n'
import { formatDeviceTypeLabel, isPairedDeviceActive } from '@/lib/pairing-api'
import { IS_WEB } from '@/lib/platform'
import { needsConfirm, type UnfinishedSend } from '@/lib/resumable-selection'
import { getPathBaseName } from '@/lib/selection-summary'
import { usePairingDataStore } from '@/store/pairing-data-store'
import { useUnfinishedSendsStore } from '@/store/unfinished-sends-store'

/**
 * Sends waiting for a device (queued) and sends that stopped (paused, failed).
 * Queued ones go out by themselves once both devices are online (see
 * useOutboxRunner); after a week they wait for "still send?". Files moved or
 * deleted since queueing are reported here instead of being sent.
 */
export function OutboxPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const { resumeSend } = useSenderContext()
	const sends = useUnfinishedSendsStore((s) => s.sends)
	const { add, remove, confirm } = useUnfinishedSendsStore.getState()
	const devices = usePairingDataStore((s) => s.devices)
	const [openId, setOpenId] = useState<string | null>(null)
	const now = Date.now()

	const deviceOf = (send: UnfinishedSend) =>
		devices.find((d) => d.endpoint_id === send.endpointId)
	const isOnline = (send: UnfinishedSend) => {
		const d = deviceOf(send)
		return !!d && d.online && isPairedDeviceActive(d)
	}
	const what = (send: UnfinishedSend) =>
		send.paths.length === 1
			? getPathBaseName(send.paths[0] ?? '')
			: t('common:sendScreen.items', { count: send.paths.length })
	const statusOf = (send: UnfinishedSend): [string, ContactRow['tone']] => {
		if (send.status === 'paused')
			return [t('common:sender.unfinished.paused'), 'warning']
		if (send.status === 'failed')
			return [t('common:sender.unfinished.failed'), 'error']
		if (send.missing) return [t('common:outboxScreen.missing'), 'error']
		if (needsConfirm(send, now))
			return [t('common:outboxScreen.stillSendQuestion'), 'warning']
		return isOnline(send)
			? [t('common:outboxScreen.sendingSoon'), 'muted']
			: [t('common:outboxScreen.waitingOnline'), 'muted']
	}

	const open = sends.find((s) => s.id === openId)
	const close = () => setOpenId(null)
	const resume = (send: UnfinishedSend) => {
		close()
		void resumeSend(send).then((offered) => offered && navigate('/'))
	}
	const queueAgain = (send: UnfinishedSend) => {
		close()
		add({ ...send, status: 'queued' }, { isWeb: IS_WEB, now: Date.now() })
	}

	const actions = (send: UnfinishedSend) => {
		if (send.status === 'queued') {
			if (send.missing)
				return (
					<Button
						size="lg"
						onClick={() => {
							confirm(send.id)
							close()
						}}
					>
						{t('common:outboxScreen.checkAgain')}
					</Button>
				)
			if (needsConfirm(send, now))
				return (
					<Button
						size="lg"
						onClick={() => {
							confirm(send.id)
							close()
						}}
					>
						{t('common:outboxScreen.stillSend')}
					</Button>
				)
			return null
		}
		// A stopped send to an offline device waits for it instead.
		if (send.endpointId && !isOnline(send))
			return (
				<Button size="lg" onClick={() => queueAgain(send)}>
					{t('common:outboxScreen.sendWhenOnline')}
				</Button>
			)
		return (
			<Button size="lg" onClick={() => resume(send)}>
				{send.status === 'paused'
					? t('common:sender.unfinished.resume')
					: t('common:sender.unfinished.sendAgain')}
			</Button>
		)
	}

	return (
		<ScreenShell title={t('common:outboxScreen.title')} back>
			{sends.length === 0 ? (
				<StatusNotice tone="info" title={t('common:outboxScreen.emptyTitle')}>
					{t('common:outboxScreen.emptyBody')}
				</StatusNotice>
			) : (
				<ContactList
					rows={sends.map((send) => {
						const [status, tone] = statusOf(send)
						const d = deviceOf(send)
						return {
							id: send.id,
							contact: {
								// engine-gap: contact photo/name; the device name stands in.
								name:
									d?.display_name ??
									send.deviceName ??
									t('common:sender.unfinished.noDevice'),
								device: d ? formatDeviceTypeLabel(d.device_type) : undefined,
								presence: d ? (d.online ? 'online' : 'offline') : undefined,
							},
							status: `${what(send)} · ${status}`,
							tone,
							onClick: () => setOpenId(send.id),
						}
					})}
				/>
			)}

			<Drawer open={!!open} onOpenChange={(o) => !o && close()}>
				<DrawerPopup showBar>
					{open && (
						<>
							<DrawerHeader>
								<DrawerTitle>{what(open)}</DrawerTitle>
								<DrawerDescription>
									{statusOf(open)[0]} ·{' '}
									{new Date(open.at).toLocaleString(undefined, {
										dateStyle: 'medium',
										timeStyle: 'short',
									})}
								</DrawerDescription>
							</DrawerHeader>
							<DrawerFooter className="*:rounded-full">
								{actions(open)}
								<Button
									size="lg"
									variant="secondary"
									onClick={() => {
										remove(open.id)
										close()
									}}
								>
									{t('common:sender.unfinished.discard')}
								</Button>
							</DrawerFooter>
						</>
					)}
				</DrawerPopup>
			</Drawer>
		</ScreenShell>
	)
}
