import {
	FileIcon,
	FolderSimpleIcon,
	type Icon,
	ImageIcon,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ScreenShell } from '@/components/layouts/ScreenShell'
import { TextMorph } from '@/components/motion/text-morph'
import { type Contact, ContactFace } from '@/components/sections/ContactFace'
import { DropTarget } from '@/components/sections/DropTarget'
import { FaceRow } from '@/components/sections/FaceRow'
import {
	type Recipient,
	RecipientProgress,
} from '@/components/sections/RecipientProgress'
import { type Item, SelectionCard } from '@/components/sections/SelectionCard'
import { ShareLink } from '@/components/sections/ShareLink'
import { StatusNotice } from '@/components/sections/StatusNotice'
import { UndoSend } from '@/components/sections/UndoSend'
import { Button } from '@/components/ui/button'
import {
	Drawer,
	DrawerPanel,
	DrawerPopup,
	DrawerTitle,
} from '@/components/ui/drawer'
import { useDragDrop } from '@/hooks/useDragDrop'
import { useSelectionDetails } from '@/hooks/useSelectionDetails'
import { useSenderContext } from '@/components/sender/SenderProvider'
import { toastManager } from '@/components/ui/toast'
import { useTranslation } from '@/i18n'
import {
	contactName,
	formatDeviceTypeLabel,
	isMyDevice,
	isPairedDeviceActive,
	type PairedDevice,
} from '@/lib/pairing-api'
import {
	FIREWALL_HELP_URL,
	isStuckOnRelay,
	shouldShowFirewallHint,
} from '@/lib/firewall-hint'
import { openExternalUrl } from '@/lib/openExternalUrl'
import { IS_WEB, IS_WINDOWS } from '@/lib/platform'
import { useAppSettingStore } from '@/store/app-setting'
import { useNearbyStore } from '@/store/nearby-store'
import { buildReceiveLink } from '@/lib/receive-link'
import { getPathBaseName, totalSize } from '@/lib/selection-summary'
import type { PeerProgress } from '@/lib/transfer-events'
import { copyTextToClipboard, formatFileSize } from '@/lib/utils'
import { usePairingDataStore } from '@/store/pairing-data-store'
import { useSenderStore } from '@/store/sender-store'
import { useUnfinishedSendsStore } from '@/store/unfinished-sends-store'

const UNDO_SECONDS = 5

const toContact = (d: PairedDevice): Contact => ({
	name: contactName(d),
	photo: d.photo ?? undefined,
	device: formatDeviceTypeLabel(d.device_type),
	presence: isMyDevice(d) ? 'mine' : d.online ? 'online' : 'offline',
})

/** A recipient row that will not change any more. */
const isSettled = (peer: PeerProgress | undefined) =>
	peer !== undefined && peer.state !== 'sending'

export function SendPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	// The app-wide sender: a second useSender() would subscribe to every event twice.
	const sender = useSenderContext()
	const {
		viewState,
		ticket,
		selectedPaths,
		pathType,
		isLoading,
		transferProgress,
		alertDialog,
		pairedInviteStatus,
		onInvitePairedDevice,
		handleFileSelect,
		handleFilesSelect,
		startSharing,
		stopSharing,
		closeAlert,
		resetForNewTransfer,
		resumeSend,
	} = sender
	const peerProgress = useSenderStore((s) => s.peerProgress)
	const unfinishedSends = useUnfinishedSendsStore((s) => s.sends)
	const addUnfinished = useUnfinishedSendsStore((s) => s.add)
	const drag = useDragDrop(handleFileSelect, handleFilesSelect)
	const { mimeTypes, sizes } = useSelectionDetails(selectedPaths)

	// Own devices first, then online contacts.
	const allDevices = usePairingDataStore((s) => s.devices)
	const devices = useMemo(
		() =>
			allDevices
				.filter(isPairedDeviceActive)
				.sort(
					(a, b) =>
						Number(isMyDevice(b)) - Number(isMyDevice(a)) ||
						Number(b.online) - Number(a.online)
				),
		[allDevices]
	)
	const byId = (id: string) => devices.find((d) => d.endpoint_id === id)

	// "Send to <contact>" arrives with that contact's endpoint id in route state.
	const sendTo = (useLocation().state as { sendTo?: string } | null)?.sendTo
	const [picked, setPicked] = useState<string[]>(() =>
		sendTo && selectedPaths.length ? [sendTo] : []
	)
	/** Who the current send goes to; null = not sending to contacts. */
	const [recipients, setRecipients] = useState<string[] | null>(null)
	const [results, setResults] = useState<Record<string, boolean>>({})
	const [linkOpen, setLinkOpen] = useState(false)
	const [faceFirst, setFaceFirst] = useState<string | null>(() =>
		sendTo && !selectedPaths.length ? sendTo : null
	)
	const [undo, setUndo] = useState<{ id: string; left: number } | null>(null)
	const invitedFor = useRef<string | null>(null)
	const firewallHintDismissed = useAppSettingStore(
		(s) => s.firewallHintDismissed
	)
	const dismissFirewallHint = useAppSettingStore(
		(s) => s.setFirewallHintDismissed
	)
	const nearbyDevices = useNearbyStore((s) => s.devices)
	const anyStuck =
		IS_WINDOWS &&
		!firewallHintDismissed &&
		Object.values(peerProgress).some((p) => isStuckOnRelay(p, Date.now()))
	// The Nearby list only stays live on the Devices screen; refresh it once a
	// recipient sticks to the relay so we can tell whether it is on this LAN.
	useEffect(() => {
		if (anyStuck) void useNearbyStore.getState().hydrate()
	}, [anyStuck])
	const showFirewallHint = shouldShowFirewallHint({
		isWindows: IS_WINDOWS,
		dismissed: firewallHintDismissed,
		nearbyIds: new Set(nearbyDevices.map((d) => d.endpointId)),
		peers: Object.values(peerProgress),
		now: Date.now(),
	})
	const unfinished = unfinishedSends.find((s) => s.status !== 'queued')

	// Invite every recipient once the share has a ticket. All calls start in the same
	// tick so the hook's one-invite-at-a-time guard (stale closure) lets each through.
	useEffect(() => {
		if (!ticket || !recipients || invitedFor.current === ticket) return
		invitedFor.current = ticket
		for (const id of recipients) {
			onInvitePairedDevice(id).then((ok) =>
				setResults((r) => ({ ...r, [id]: ok }))
			)
		}
	}, [ticket, recipients, onInvitePairedDevice])

	/** Offline devices go to the Outbox and are sent to once they are online. */
	const queue = (ids: string[]) => {
		for (const id of ids) {
			const name = byId(id)?.display_name ?? null
			addUnfinished(
				{
					paths: useSenderStore.getState().selectedPaths,
					endpointId: id,
					deviceName: name,
					status: 'queued',
				},
				{ isWeb: IS_WEB, now: Date.now() }
			)
			toastManager.add({
				title: t('common:sendScreen.queued', { name: name ?? id.slice(0, 8) }),
				type: 'info',
			})
		}
	}

	const send = async (picks: string[]) => {
		if (!picks.length || !selectedPaths.length) return
		const ids = picks.filter((id) => byId(id)?.online)
		queue(picks.filter((id) => !ids.includes(id)))
		if (!ids.length) {
			await finish()
			return
		}
		setResults({})
		useSenderStore.getState().clearPeerProgress()
		setRecipients(ids)
		if (!useSenderStore.getState().ticket) {
			await startSharing()
			if (!useSenderStore.getState().ticket) setRecipients(null)
		} else {
			invitedFor.current = null
		}
	}

	// Face-first: picking files after a face sends after a short Undo window.
	// biome-ignore lint/correctness/useExhaustiveDependencies: send reads fresh store state; re-running per render would reset the timer
	useEffect(() => {
		if (!undo) return
		if (undo.left <= 0) {
			setUndo(null)
			void send([undo.id])
			return
		}
		const timer = setTimeout(
			() => setUndo((u) => u && { ...u, left: u.left - 1 }),
			1000
		)
		return () => clearTimeout(timer)
	}, [undo])

	const pickFor = async (id: string, browse: () => Promise<void>) => {
		await browse()
		if (!useSenderStore.getState().selectedPaths.length) return
		setFaceFirst(null)
		setPicked([id])
		setUndo({ id, left: UNDO_SECONDS })
	}

	const onFace = (i: number) => {
		const d = devices[i]
		// Offline devices can be picked too: their send waits in the Outbox.
		if (!d || !isPairedDeviceActive(d)) return
		if (!selectedPaths.length) return setFaceFirst(d.endpoint_id)
		setPicked((p) =>
			p.includes(d.endpoint_id)
				? p.filter((x) => x !== d.endpoint_id)
				: [...p, d.endpoint_id]
		)
	}

	const finish = async () => {
		await resetForNewTransfer()
		setRecipients(null)
		setResults({})
		setPicked([])
		invitedFor.current = null
	}

	const cancel = async () => {
		await stopSharing()
		setRecipients(null)
		setResults({})
		invitedFor.current = null
	}

	const openLink = async () => {
		setLinkOpen(true)
		if (!useSenderStore.getState().ticket) await startSharing()
	}

	const contacts = devices.map(toContact)
	const selectedKeys = picked
		.map(byId)
		.filter((d): d is PairedDevice => !!d)
		.map((d) => toContact(d))
		.map((c) => c.name + (c.device ?? ''))
	const pct = Math.round(transferProgress?.percentage ?? 0)

	const shareError = alertDialog.isOpen && (
		<StatusNotice
			tone="error"
			title={alertDialog.title}
			action={
				<Button size="sm" variant="ghost" onClick={closeAlert}>
					OK
				</Button>
			}
		>
			{alertDialog.description}
		</StatusNotice>
	)

	// ---------- sending to contacts ----------
	if (recipients) {
		// A peer whose request ended short (a resume) reports no outcome; the
		// share completing settles it. A peer that never started stays waiting.
		const shareDone = viewState === 'SUCCESS'
		const resumedDone = (id: string) =>
			shareDone && peerProgress[id]?.state === 'sending'
		const rows: Recipient[] = recipients.map((id) => {
			const d = byId(id)
			const contact = d ? toContact(d) : { name: id.slice(0, 8) }
			const ok = results[id]
			const peer = peerProgress[id]
			const status = pairedInviteStatus[id]
			if (ok === false)
				return {
					contact,
					value: 0,
					status: t('common:sendScreen.failed'),
					tone: 'error',
				}
			if (peer?.state === 'declined')
				return {
					contact,
					value: 0,
					status: t('common:sendScreen.declined'),
					tone: 'error',
				}
			const value =
				peer && peer.total > 0 ? Math.round((peer.bytes / peer.total) * 100) : 0
			if (peer?.state === 'failed')
				return {
					contact,
					value,
					status: t('common:sendScreen.peerFailed'),
					tone: 'error',
				}
			if (peer?.state === 'completed' || resumedDone(id))
				return {
					contact,
					value: 100,
					status: t('common:sendScreen.delivered'),
					tone: 'success',
				}
			if (peer?.state === 'sending') {
				const speed = peer.speedBps
					? `${formatFileSize(peer.speedBps)}/s`
					: t('common:sendScreen.sending')
				const stuckOnRelay = isStuckOnRelay(peer, Date.now())
				const route =
					peer.route === 'local'
						? t('common:sendScreen.routeLocal')
						: peer.route === 'direct'
							? t('common:sendScreen.routeDirect')
							: stuckOnRelay
								? t('common:sendScreen.routeRelay')
								: null
				return {
					contact,
					value,
					status: route ? `${route} · ${speed}` : speed,
					hint: stuckOnRelay ? t('common:sendScreen.relayHint') : undefined,
				}
			}
			return {
				contact,
				value: 0,
				status:
					ok || status === 'sent'
						? t('common:sendScreen.waitingAccept')
						: t('common:sendScreen.asking'),
			}
		})
		const done = recipients.every(
			(id) =>
				results[id] === false || isSettled(peerProgress[id]) || resumedDone(id)
		)
		return (
			<ScreenShell
				title={t(done ? 'common:sendScreen.sent' : 'common:sendScreen.sending')}
				action={
					done ? (
						<Button size="lg" onClick={finish}>
							<TextMorph as="span">{t('common:sendScreen.sendMore')}</TextMorph>
						</Button>
					) : (
						<Button size="lg" variant="ghost" onClick={cancel}>
							{t('common:sendScreen.cancel')}
						</Button>
					)
				}
			>
				{shareError}
				<RecipientProgress recipients={rows} />
				{showFirewallHint && (
					<StatusNotice
						tone="info"
						title={t('common:sendScreen.firewallHintTitle')}
						action={
							<>
								<Button
									size="sm"
									variant="ghost"
									onClick={() => dismissFirewallHint(true)}
								>
									{t('common:sendScreen.firewallHintDismiss')}
								</Button>
								<Button
									size="sm"
									variant="ghost"
									onClick={() =>
										void openExternalUrl(FIREWALL_HELP_URL).catch(console.error)
									}
								>
									{t('common:sendScreen.firewallHintHelp')}
								</Button>
							</>
						}
					>
						{t('common:sendScreen.firewallHintBody')}
					</StatusNotice>
				)}
				{!done && (
					<p className="text-center text-muted-foreground text-xs">
						{t('common:sendScreen.keepsGoing')}
					</p>
				)}
			</ScreenShell>
		)
	}

	// ---------- someone is downloading from the link ----------
	if (viewState === 'TRANSPORTING' || viewState === 'SUCCESS') {
		const done = viewState === 'SUCCESS'
		return (
			<ScreenShell
				title={t('common:sendScreen.linkTitle')}
				action={
					<Button
						size="lg"
						variant={done ? 'default' : 'ghost'}
						onClick={finish}
					>
						{t(
							done
								? 'common:sendScreen.sendMore'
								: 'common:sendScreen.stopSharing'
						)}
					</Button>
				}
			>
				<RecipientProgress
					recipients={[
						{
							contact: { name: t('common:sendScreen.someoneWithLink') },
							value: done ? 100 : pct,
							status: done
								? t('common:sendScreen.delivered')
								: transferProgress?.speedBps
									? `${formatFileSize(transferProgress.speedBps)}/s`
									: t('common:sendScreen.sending'),
							tone: done ? 'success' : 'default',
						},
					]}
				/>
			</ScreenShell>
		)
	}

	// ---------- idle / picked ----------
	const hasFiles = selectedPaths.length > 0
	const first = picked.map(byId).find(Boolean)
	const items: Item[] = selectedPaths.map((p) => {
		const mime = mimeTypes[p] ?? ''
		const size = sizes[p]
		return {
			name: getPathBaseName(p),
			size: typeof size === 'number' ? formatFileSize(size) : '…',
			kind:
				selectedPaths.length === 1 && pathType === 'directory'
					? 'folder'
					: mime.startsWith('image/')
						? 'image'
						: mime.startsWith('video/')
							? 'video'
							: 'file',
		}
	})
	const total = totalSize(selectedPaths, sizes)
	const sendLabel = !first
		? t('common:sendScreen.pickWho')
		: picked.length > 1
			? t('common:sendScreen.sendToMany', {
					name: first.display_name,
					count: picked.length - 1,
				})
			: t('common:sendScreen.sendToOne', { name: first.display_name })
	const faceFirstDevice = faceFirst ? byId(faceFirst) : undefined
	const undoDevice = undo ? byId(undo.id) : undefined
	const pickers: [string, Icon, () => Promise<void>][] = [
		// engine-gap: no photo-library picker; Photos opens the file picker
		[t('common:sendScreen.photos'), ImageIcon, drag.browseFile],
		[t('common:sendScreen.files'), FileIcon, drag.browseFile],
		[t('common:sendScreen.folder'), FolderSimpleIcon, drag.browseFolder],
	]

	return (
		<>
			<ScreenShell
				title={t('common:sendScreen.title')}
				action={
					hasFiles && !undo ? (
						<>
							<Button size="lg" variant="ghost" onClick={openLink}>
								{t('common:sendScreen.shareLink')}
							</Button>
							<Button
								size="lg"
								disabled={!picked.length || isLoading}
								onClick={() => send(picked)}
							>
								<TextMorph as="span">{sendLabel}</TextMorph>
							</Button>
						</>
					) : undefined
				}
			>
				{shareError}
				{unfinished && (
					<StatusNotice
						tone="warning"
						title={t('common:sendScreen.unfinishedTitle')}
						action={
							<Button
								size="sm"
								variant="ghost"
								onClick={() => void resumeSend(unfinished)}
							>
								{t('common:sender.unfinished.resume')}
							</Button>
						}
					>
						{t('common:sendScreen.unfinishedBody', {
							name: getPathBaseName(unfinished.paths[0] ?? ''),
						})}
					</StatusNotice>
				)}
				{hasFiles && (
					<SelectionCard
						title={t('common:sendScreen.items', {
							count: selectedPaths.length,
						})}
						total={total ? formatFileSize(total) : '…'}
						items={items}
					/>
				)}
				{devices.length ? (
					<FaceRow
						label={t('common:sendScreen.sendTo')}
						contacts={contacts}
						selected={selectedKeys}
						add={t('common:sendScreen.add')}
						onSelect={onFace}
						onAdd={() => navigate('/settings/devices')}
					/>
				) : (
					<section className="flex flex-col items-center gap-3 py-6 text-center">
						<div className="flex -space-x-3">
							{['You', 'Phone', 'Friend'].map((name) => (
								<ContactFace
									key={name}
									contact={{ name }}
									size={56}
									showLabel={false}
								/>
							))}
						</div>
						<h2 className="font-semibold text-lg">
							{t('common:sendScreen.emptyTitle')}
						</h2>
						<p className="max-w-xs text-muted-foreground text-sm">
							{t('common:sendScreen.emptyBody')}
						</p>
						<Button
							className="rounded-full"
							onClick={() => navigate('/settings/devices')}
						>
							{t('common:sendScreen.addContact')}
						</Button>
					</section>
				)}
				<DropTarget
					compact={hasFiles || !devices.length}
					onFiles={hasFiles ? drag.addMoreFiles : drag.browseFile}
					onFolder={hasFiles ? drag.addMoreFolders : drag.browseFolder}
					dragProps={drag.dropzoneDragProps}
				/>
				{undo && undoDevice && (
					<div className="mt-auto">
						<UndoSend
							contact={toContact(undoDevice)}
							what={t('common:sendScreen.items', {
								count: selectedPaths.length,
							})}
							secondsLeft={undo.left}
							onUndo={() => setUndo(null)}
						/>
					</div>
				)}
			</ScreenShell>

			<Drawer
				open={!!faceFirstDevice}
				onOpenChange={(o) => !o && setFaceFirst(null)}
			>
				<DrawerPopup showBar>
					<DrawerPanel className="flex flex-col gap-4">
						<DrawerTitle>
							{faceFirstDevice &&
								t('common:sendScreen.sendToOne', {
									name: faceFirstDevice.display_name,
								})}
						</DrawerTitle>
						{faceFirstDevice && (
							<div className="flex justify-center">
								<ContactFace
									contact={toContact(faceFirstDevice)}
									size={64}
									selected
								/>
							</div>
						)}
						<div className="grid grid-cols-3 gap-2">
							{pickers.map(([label, PickerIcon, browse]) => (
								<button
									key={label}
									type="button"
									onClick={() => faceFirst && pickFor(faceFirst, browse)}
									className="flex flex-col items-center gap-1.5 rounded-3xl bg-muted/60 py-4 text-sm active:scale-95"
								>
									<PickerIcon weight="fill" className="size-6" />
									{label}
								</button>
							))}
						</div>
					</DrawerPanel>
				</DrawerPopup>
			</Drawer>

			<Drawer open={linkOpen} onOpenChange={setLinkOpen}>
				<DrawerPopup showBar>
					<DrawerPanel className="flex flex-col gap-4">
						<DrawerTitle>{t('common:sendScreen.shareLink')}</DrawerTitle>
						{shareError}
						{ticket && (
							<ShareLink
								url={buildReceiveLink(
									ticket,
									IS_WEB ? window.location.origin : undefined
								)}
								note={t('common:sendScreen.linkNote')}
							/>
						)}
						<div className="flex gap-2 *:flex-1 *:rounded-full">
							<Button
								size="lg"
								variant="secondary"
								onClick={async () => {
									setLinkOpen(false)
									await stopSharing()
								}}
							>
								{t('common:sendScreen.stop')}
							</Button>
							<Button
								size="lg"
								disabled={!ticket}
								onClick={() =>
									ticket &&
									copyTextToClipboard(
										buildReceiveLink(
											ticket,
											IS_WEB ? window.location.origin : undefined
										)
									)
								}
							>
								{t('common:sendScreen.copyLink')}
							</Button>
						</div>
					</DrawerPanel>
				</DrawerPopup>
			</Drawer>
		</>
	)
}
