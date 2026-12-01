import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
	Drawer,
	DrawerFooter,
	DrawerHeader,
	DrawerPanel,
	DrawerPopup,
	DrawerTitle,
} from '@/components/ui/drawer'
import { toastManager } from '@/components/ui/toast'
import { useTranslation } from '@/i18n'
import { contactName, respondPairedInvite } from '@/lib/pairing-api'
import { IS_PAIRING_CAPABLE } from '@/lib/platform'
import { formatReceiveSavePath } from '@/lib/receive-save-path'
import { formatFileSize } from '@/lib/utils'
import { usePairedInviteStore } from '@/store/paired-invite-store'
import { usePairingDataStore } from '@/store/pairing-data-store'
import { useReceiverActionsStore } from '@/store/receiver-actions-store'
import { ContactFace } from './ContactFace'

/**
 * Accept prompt for a paired, not-auto-accepted sender. Trusted senders never
 * reach it: `DeviceNodeSync` routes them to the auto-accept queue instead.
 * Same accept/decline path as `PairedInviteDialog`, drawn as a sheet.
 */
export function IncomingRequestSheet() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const location = useLocation()
	const invite = usePairedInviteStore((s) => s.invite)
	const setInvite = usePairedInviteStore((s) => s.setInvite)
	const acceptPairedInvite = useReceiverActionsStore(
		(s) => s.acceptPairedInvite
	)
	const savePath = useReceiverActionsStore((s) => s.savePath)
	const sender = usePairingDataStore((s) =>
		s.devices.find(
			(d) =>
				d.endpoint_id.toLowerCase() ===
				invite?.remote_endpoint_id.toLowerCase()
		)
	)
	const senderName = sender ? contactName(sender) : (invite?.sender_name ?? '')

	const respond = async (accepted: boolean) => {
		const current = usePairedInviteStore.getState().invite
		if (!current) return
		if (accepted && !acceptPairedInvite) {
			toastManager.add({
				title: t('common:errors.receiveFailed'),
				description: t('common:receiver.openReceiveTabHint'),
				type: 'warning',
			})
			return
		}
		setInvite(null)
		void respondPairedInvite(current.remote_endpoint_id, accepted).catch(() => {
			// Best-effort notify; accept/decline UI already proceeded.
		})
		if (!accepted || !acceptPairedInvite) return
		if (location.pathname !== '/receive') navigate('/receive')
		try {
			await acceptPairedInvite(current)
		} catch {
			// The accept path surfaces its own errors.
		}
	}

	if (!IS_PAIRING_CAPABLE) return null

	return (
		<Drawer
			open={invite != null}
			onOpenChange={(open) => {
				if (!open) void respond(false)
			}}
		>
			<DrawerPopup showBar>
				<DrawerHeader>
					<DrawerTitle>
						{t('common:incomingRequest.title', { name: senderName })}
					</DrawerTitle>
				</DrawerHeader>
				<DrawerPanel>
					{invite && (
						<div className="flex items-center gap-3">
							<ContactFace
								contact={{
									name: senderName,
									photo: sender?.photo ?? undefined,
								}}
								size={56}
								showLabel={false}
							/>
							<div className="text-sm">
								<div className="font-medium">
									{t('common:incomingRequest.files', {
										count: invite.file_count,
									})}
								</div>
								<div className="text-muted-foreground">
									{invite.total_size > 0 &&
										`${formatFileSize(invite.total_size)} · `}
									{t('common:incomingRequest.savesTo', {
										path:
											formatReceiveSavePath(savePath) ||
											t('common:receiver.noFolderSelected'),
									})}
								</div>
							</div>
						</div>
					)}
				</DrawerPanel>
				<DrawerFooter className="flex-row *:flex-1 *:rounded-full">
					<Button size="lg" variant="secondary" onClick={() => respond(false)}>
						{t('common:receiver.declineInvite')}
					</Button>
					<Button size="lg" onClick={() => respond(true)}>
						{t('common:receiver.acceptInvite')}
					</Button>
				</DrawerFooter>
			</DrawerPopup>
		</Drawer>
	)
}
