import { ScreenShell } from '@/components/layouts/ScreenShell'
import { useReceiverContext } from '@/components/receiver/ReceiverProvider'
import { ReceiveSaveLocationPicker } from '@/components/receiver/ReceiveSaveLocationPicker'
import { type Contact, ContactFace } from '@/components/sections/ContactFace'
import { RecipientProgress } from '@/components/sections/RecipientProgress'
import { StatusNotice } from '@/components/sections/StatusNotice'
import { Button } from '@/components/ui/button'
import {
	Drawer,
	DrawerDescription,
	DrawerFooter,
	DrawerHeader,
	DrawerPopup,
	DrawerTitle,
} from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { useTranslation } from '@/i18n'
import { IS_IOS, IS_WEB } from '@/lib/platform'
import { formatFileSize } from '@/lib/utils'

export function ReceivePage() {
	const { t } = useTranslation()
	const r = useReceiverContext()
	// engine-gap: a ticket receive carries no sender identity, so the face is generic.
	const sender: Contact = { name: t('common:receiveScreen.sender') }

	// Receive outcomes arrive through `alertDialog`, including which files were
	// renamed after the user chose keep both. The choice itself is asked before
	// writing by ReceiveConflictSheet (mounted in ReceiverProvider).
	const notice = (
		<Drawer
			open={r.alertDialog.isOpen}
			onOpenChange={(open) => {
				if (!open) r.closeAlert()
			}}
		>
			<DrawerPopup showBar>
				<DrawerHeader>
					<DrawerTitle>{r.alertDialog.title}</DrawerTitle>
					<DrawerDescription className="whitespace-pre-line">
						{r.alertDialog.description}
					</DrawerDescription>
				</DrawerHeader>
				<DrawerFooter className="*:rounded-full">
					<Button size="lg" onClick={r.closeAlert}>
						{t('common:ok')}
					</Button>
				</DrawerFooter>
			</DrawerPopup>
		</Drawer>
	)

	if (!r.isReceiving) {
		return (
			<ScreenShell
				title={t('common:receiveScreen.title')}
				nav="receive"
				action={
					<Button
						size="lg"
						disabled={!r.ticket.trim()}
						onClick={() => void r.handleReceive()}
					>
						{t('common:receiveScreen.receive')}
					</Button>
				}
			>
				{IS_IOS && (
					<StatusNotice tone="info" title={t('common:receiveScreen.iosTitle')}>
						{t('common:receiveScreen.iosBody')}
					</StatusNotice>
				)}
				<Input
					className="rounded-full"
					value={r.ticket}
					onValueChange={(value) => r.handleTicketChange(value)}
					placeholder={t('common:receiveScreen.placeholder')}
					aria-label={t('common:receiveScreen.linkLabel')}
				/>
				<ReceiveSaveLocationPicker
					savePath={r.savePath}
					onBrowseFolder={r.handleBrowseFolder}
				/>
				{notice}
			</ScreenShell>
		)
	}

	if (r.isCompleted && r.transferMetadata) {
		const m = r.transferMetadata
		const stopped = !!m.wasStopped
		return (
			<ScreenShell
				title={t(
					stopped
						? 'common:receiveScreen.stopped'
						: 'common:receiveScreen.received'
				)}
				nav="receive"
				action={
					<>
						<Button
							size="lg"
							variant="secondary"
							onClick={() => void r.resetForNewTransfer()}
						>
							{t('common:receiveScreen.done')}
						</Button>
						{!IS_WEB && !stopped && (
							<Button
								size="lg"
								disabled={r.isExportPending}
								onClick={() => void r.handleOpenFolder()}
							>
								{t('common:receiveScreen.showInFolder')}
							</Button>
						)}
					</>
				}
			>
				<div className="flex justify-center py-4">
					<ContactFace
						contact={sender}
						size={80}
						progress={100}
						tone={stopped ? 'warning' : 'success'}
						showLabel={false}
					/>
				</div>
				<p className="text-center text-sm">
					{m.fileName} · {formatFileSize(m.fileSize)}
					{m.downloadPath && ` · ${m.downloadPath}`}
				</p>
				{notice}
			</ScreenShell>
		)
	}

	const p = r.transferProgress
	const current = p?.currentFileName ?? r.fileNames[0]
	return (
		<ScreenShell
			title={t('common:receiveScreen.receiving')}
			nav="receive"
			action={
				<Button
					size="lg"
					variant="ghost"
					onClick={() => void r.resetForNewTransfer()}
				>
					{t('common:cancel')}
				</Button>
			}
		>
			<RecipientProgress
				recipients={[
					{
						contact: sender,
						value: p?.percentage ?? 0,
						status: p
							? [
									current,
									`${formatFileSize(p.speedBps)}/s`,
									p.etaSeconds != null && `~${Math.ceil(p.etaSeconds)} s`,
								]
									.filter(Boolean)
									.join(' · ')
							: t('common:receiver.connectingToSender'),
					},
				]}
			/>
			{notice}
		</ScreenShell>
	)
}
