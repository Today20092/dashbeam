import { LinkIcon, QrCodeIcon, WifiHighIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
	Drawer,
	DrawerFooter,
	DrawerHeader,
	DrawerPanel,
	DrawerPopup,
	DrawerTitle,
} from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { toastManager } from '@/components/ui/toast'
import type { usePairing } from '@/hooks/usePairing'
import { useTranslation } from '@/i18n'
import {
	acceptInviteLink,
	contactName,
	createInviteLink,
	formatDeviceTypeLabel,
	requestNearbyPair,
	setPairedRelationship,
} from '@/lib/pairing-api'
import { IS_MOBILE, IS_NEARBY_CAPABLE } from '@/lib/platform'
import { copyTextToClipboard } from '@/lib/utils'
import { startNearbyListeners, useNearbyStore } from '@/store/nearby-store'
import { useNearbyVerificationStore } from '@/store/nearby-verification-store'
import { ContactFace } from './ContactFace'
import { ContactList } from './ContactList'
import { NearbyFallback } from './NearbyFallback'
import { SettingsList } from './SettingsList'
import { ShareLink } from './ShareLink'
import { StatusNotice } from './StatusNotice'
import { Waiting } from './Waiting'

type Pairing = ReturnType<typeof usePairing>
type Tab = 'qr' | 'nearby' | 'link'

/** Add a contact (My QR / Nearby / Link) or, with `mine`, add one of my own devices. */
export function AddContactSheet({
	open,
	onOpenChange,
	pairing,
	mine = false,
}: {
	open: boolean
	onOpenChange: (open: boolean) => void
	pairing: Pairing
	mine?: boolean
}) {
	const { t } = useTranslation()
	const [tab, setTab] = useState<Tab>('qr')
	const [joinCode, setJoinCode] = useState('')
	const [added, setAdded] = useState<string | null>(null)
	const known = useRef<Set<string> | null>(null)
	const { devices, openHostPairing, trustDevice, hostExpiresIn, refreshDevices } =
		pairing

	// Joining needs the host window open; open it while the sheet is up.
	// biome-ignore lint/correctness/useExhaustiveDependencies: snapshot only when the sheet opens
	useEffect(() => {
		if (!open) {
			known.current = null
			setAdded(null)
			return
		}
		known.current = new Set(devices.map((d) => d.endpoint_id))
		if (hostExpiresIn == null)
			void openHostPairing().catch(() =>
				toastManager.add({
					title: t('common:settings.devices.pairFailed'),
					type: 'error',
				})
			)
	}, [open])

	// A device that appears while the sheet is open is the one just added.
	useEffect(() => {
		if (!known.current) return
		const fresh = devices.find((d) => !known.current?.has(d.endpoint_id))
		if (!fresh) return
		known.current.add(fresh.endpoint_id)
		setAdded(fresh.endpoint_id)
		if (mine) {
			void setPairedRelationship(fresh.endpoint_id, 'mine')
				.then(() => refreshDevices())
				.catch(() => {})
			void trustDevice(fresh.endpoint_id, true).catch(() => {})
		}
	}, [devices, mine, refreshDevices, trustDevice])

	const code = pairing.pairingCode ?? pairing.pairingTicket
	const addedDevice = devices.find((d) => d.endpoint_id === added)

	const copy = (text: string | null = code) => {
		if (!text) return
		void copyTextToClipboard(text).then(() =>
			toastManager.add({
				title: t('common:contacts.add.copied'),
				type: 'success',
			})
		)
	}

	const join = async () => {
		try {
			await pairing.join(joinCode)
			setJoinCode('')
		} catch {
			toastManager.add({
				title: t('common:settings.devices.pairFailed'),
				type: 'error',
			})
		}
	}

	const qr = (
		<>
			{code ? (
				// ShareLink's Copy button has no handler prop; catch its click here.
				<div
					onClick={(e) =>
						(e.target as HTMLElement).closest('button') ? copy(code) : undefined
					}
				>
					<ShareLink
						url={code}
						note={t(
							mine
								? 'common:contacts.add.deviceNote'
								: 'common:contacts.add.qrNote'
						)}
					/>
				</div>
			) : (
				<StatusNotice tone="warning" title={t('common:contacts.add.noCode')} />
			)}
			<form
				className="flex gap-2"
				onSubmit={(e) => {
					e.preventDefault()
					void join()
				}}
			>
				<Input
					className="rounded-full"
					value={joinCode}
					onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
						setJoinCode(e.target.value)
					}
					placeholder={t('common:contacts.add.pastePlaceholder')}
					aria-label={t('common:contacts.add.pastePlaceholder')}
				/>
				<Button
					type="submit"
					className="rounded-full"
					disabled={!joinCode.trim() || pairing.isJoining}
				>
					{t('common:contacts.add.join')}
				</Button>
			</form>
		</>
	)

	return (
		<Drawer open={open} onOpenChange={onOpenChange}>
			<DrawerPopup showBar>
				<DrawerHeader>
					<DrawerTitle>
						{addedDevice
							? t(
									mine
										? 'common:contacts.add.deviceAdded'
										: 'common:contacts.add.added',
									{ name: contactName(addedDevice) }
								)
							: t(
									mine
										? 'common:contacts.addDevice'
										: 'common:contacts.add.title'
								)}
					</DrawerTitle>
				</DrawerHeader>
				<DrawerPanel className="flex flex-col gap-4">
					{addedDevice ? (
						<>
							<div className="flex justify-center py-2">
								<ContactFace
									contact={{
										name: contactName(addedDevice),
										photo: addedDevice.photo ?? undefined,
										device: formatDeviceTypeLabel(addedDevice.device_type),
										presence: addedDevice.online ? 'online' : 'offline',
									}}
									size={80}
								/>
							</div>
							<SettingsList
								rows={[
									{
										kind: 'toggle',
										label: t('common:contacts.acceptWithoutAsking'),
										on: addedDevice.trusted,
										onChange: (on) =>
											void trustDevice(addedDevice.endpoint_id, on).catch(
												() => {}
											),
									},
								]}
							/>
						</>
					) : mine ? (
						qr
					) : (
						<>
							<AddTabs tab={tab} onChange={setTab} />
							{tab === 'qr' && qr}
							{tab === 'nearby' && (
								<NearbyTab
									onSent={() => onOpenChange(false)}
									onFallback={setTab}
								/>
							)}
							{tab === 'link' && (
								<LinkTab copy={copy} onSent={() => onOpenChange(false)} />
							)}
						</>
					)}
				</DrawerPanel>
				{addedDevice && (
					<DrawerFooter className="*:rounded-full">
						<Button size="lg" onClick={() => onOpenChange(false)}>
							{t('common:contacts.add.done')}
						</Button>
					</DrawerFooter>
				)}
			</DrawerPopup>
		</Drawer>
	)
}

function AddTabs({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
	const { t } = useTranslation()
	const tabs = [
		['qr', t('common:contacts.add.tabQr'), QrCodeIcon],
		['nearby', t('common:contacts.add.tabNearby'), WifiHighIcon],
		['link', t('common:contacts.add.tabLink'), LinkIcon],
	] as const
	return (
		<div className="flex gap-1 rounded-full bg-muted p-1">
			{tabs.map(([k, label, Icon]) => (
				<button
					key={k}
					type="button"
					aria-pressed={k === tab}
					onClick={() => onChange(k)}
					className="flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 text-muted-foreground text-sm aria-pressed:bg-background aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-sm"
				>
					<Icon className="size-4" />
					{label}
				</button>
			))}
		</div>
	)
}

/** One-time 10-minute invite links; both sides confirm before pairing. */
function LinkTab({
	copy,
	onSent,
}: {
	copy: (text: string) => void
	onSent: () => void
}) {
	const { t } = useTranslation()
	const [link, setLink] = useState<string | null>(null)
	const [paste, setPaste] = useState('')
	const [busy, setBusy] = useState(false)

	const create = async () => {
		setBusy(true)
		try {
			setLink(await createInviteLink())
		} catch {
			toastManager.add({ title: t('common:contacts.failed'), type: 'error' })
		} finally {
			setBusy(false)
		}
	}

	const accept = async () => {
		setBusy(true)
		try {
			if (!(await acceptInviteLink(paste.trim())))
				throw new Error(t('common:contacts.add.linkUnreachable'))
			toastManager.add({
				title: t('common:contacts.add.linkSent'),
				type: 'success',
			})
			setPaste('')
			onSent()
		} catch (error) {
			toastManager.add({
				title: t('common:contacts.add.linkFailed'),
				description: error instanceof Error ? error.message : String(error),
				type: 'error',
			})
		} finally {
			setBusy(false)
		}
	}

	return (
		<>
			{link ? (
				<div
					onClick={(e) =>
						(e.target as HTMLElement).closest('button') ? copy(link) : undefined
					}
				>
					<ShareLink url={link} note={t('common:contacts.add.linkNote')} />
				</div>
			) : (
				<Button
					className="rounded-full"
					disabled={busy}
					onClick={() => void create()}
				>
					{t('common:contacts.add.createLink')}
				</Button>
			)}
			<form
				className="flex gap-2"
				onSubmit={(e) => {
					e.preventDefault()
					void accept()
				}}
			>
				<Input
					className="rounded-full"
					value={paste}
					onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
						setPaste(e.target.value)
					}
					placeholder={t('common:contacts.add.pasteLink')}
					aria-label={t('common:contacts.add.pasteLink')}
				/>
				<Button
					type="submit"
					className="rounded-full"
					disabled={!paste.trim() || busy}
				>
					{t('common:contacts.add.join')}
				</Button>
			</form>
		</>
	)
}

const FIRST_SCAN_MS = 5000

function NearbyTab({
	onSent,
	onFallback,
}: {
	onSent: () => void
	onFallback: (tab: Tab) => void
}) {
	const { t } = useTranslation()
	const devices = useNearbyStore((s) => s.devices)
	const unavailableReason = useNearbyStore((s) => s.unavailableReason)
	const hydrate = useNearbyStore((s) => s.hydrate)
	const showVerification = useNearbyVerificationStore((s) => s.show)
	const [pending, setPending] = useState<string | null>(null)
	const [scanned, setScanned] = useState(false)

	useEffect(() => {
		if (!IS_NEARBY_CAPABLE) return
		let disposed = false
		let stop: (() => void) | undefined
		void hydrate()
		void startNearbyListeners().then((s) => {
			if (disposed) s()
			else stop = s
		})
		return () => {
			disposed = true
			stop?.()
		}
	}, [hydrate])

	// Hold the empty state through the first scan so it doesn't flash.
	useEffect(() => {
		const id = setTimeout(() => setScanned(true), FIRST_SCAN_MS)
		return () => clearTimeout(id)
	}, [])

	if (!IS_NEARBY_CAPABLE || unavailableReason || devices.length === 0) {
		const blocked = !IS_NEARBY_CAPABLE
			? t('common:contacts.add.nearbyNotSupported')
			: unavailableReason
				? t('common:contacts.add.nearbyBlocked')
				: undefined
		if (!blocked && !scanned)
			return <Waiting title={t('common:contacts.add.nearbyScanning')} />
		// Phones show a QR to the person beside them; desktops share a link.
		const qr = {
			label: t('common:contacts.add.showQr'),
			onClick: () => onFallback('qr'),
		}
		const link = {
			label: t('common:contacts.add.shareLink'),
			onClick: () => onFallback('link'),
		}
		return (
			<NearbyFallback
				blocked={blocked}
				details={unavailableReason}
				primary={IS_MOBILE ? qr : link}
				secondary={
					IS_MOBILE
						? link
						: { label: t('common:contacts.add.typeCode'), onClick: qr.onClick }
				}
			/>
		)
	}

	const add = async (endpointId: string, name: string) => {
		setPending(endpointId)
		try {
			if (!(await requestNearbyPair(endpointId))) throw new Error('undelivered')
			// Only show a code once the request actually reached them.
			showVerification({ endpointId, name })
			onSent()
		} catch {
			toastManager.add({
				title: t('common:settings.devices.nearby.inviteFailed'),
				type: 'error',
			})
		} finally {
			setPending(null)
		}
	}

	return (
		<>
			<ContactList
				rows={devices.map((d) => {
					const name =
						d.identified && d.displayName
							? d.displayName
							: `${d.endpointId.slice(0, 8)}…`
					return {
						contact: { name },
						status: t('common:contacts.add.onThisNetwork'),
						trailing: (
							<Button
								size="sm"
								className="rounded-full"
								disabled={pending != null}
								onClick={(e) => {
									e.stopPropagation()
									void add(d.endpointId, name)
								}}
							>
								{t('common:contacts.add.add')}
							</Button>
						),
					}
				})}
			/>
			<p className="text-muted-foreground text-xs">
				{t('common:contacts.add.nearbyNote')}
			</p>
		</>
	)
}
