import { LinkIcon, QrCodeIcon, WifiHighIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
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
import { formatDeviceTypeLabel, requestNearbyPair } from '@/lib/pairing-api'
import { IS_NEARBY_CAPABLE } from '@/lib/platform'
import { copyTextToClipboard } from '@/lib/utils'
import { startNearbyListeners, useNearbyStore } from '@/store/nearby-store'
import { useNearbyVerificationStore } from '@/store/nearby-verification-store'
import { ContactFace } from './ContactFace'
import { ContactList } from './ContactList'
import { SettingsList } from './SettingsList'
import { ShareLink } from './ShareLink'
import { StatusNotice } from './StatusNotice'

// engine-gap: the engine has no mine-vs-contact relationship; this local list is UI-only.
export const useMyDevicesStore = create<{
	ids: string[]
	setMine: (id: string, mine: boolean) => void
}>()(
	persist(
		(set) => ({
			ids: [],
			setMine: (id, mine) =>
				set((s) => ({
					ids: mine
						? [...new Set([...s.ids, id])]
						: s.ids.filter((x) => x !== id),
				})),
		}),
		{ name: 'dashbeam-my-devices' }
	)
)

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
	const setMine = useMyDevicesStore((s) => s.setMine)
	const { devices, openHostPairing, trustDevice, hostExpiresIn } = pairing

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
			setMine(fresh.endpoint_id, true)
			void trustDevice(fresh.endpoint_id, true).catch(() => {})
		}
	}, [devices, mine, setMine, trustDevice])

	const code = pairing.pairingCode ?? pairing.pairingTicket
	const addedDevice = devices.find((d) => d.endpoint_id === added)

	const copy = () => {
		if (!code) return
		void copyTextToClipboard(code).then(() =>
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
						(e.target as HTMLElement).closest('button') ? copy() : undefined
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
									{ name: addedDevice.display_name }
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
										name: addedDevice.display_name,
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
								<NearbyTab onSent={() => onOpenChange(false)} />
							)}
							{tab === 'link' && (
								// engine-gap: one-time 10-minute link invites with mutual accept
								<StatusNotice
									tone="info"
									title={t('common:contacts.add.linkUnavailable')}
								>
									{t('common:contacts.add.linkUnavailableBody')}
								</StatusNotice>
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

function NearbyTab({ onSent }: { onSent: () => void }) {
	const { t } = useTranslation()
	const devices = useNearbyStore((s) => s.devices)
	const hydrate = useNearbyStore((s) => s.hydrate)
	const showVerification = useNearbyVerificationStore((s) => s.show)
	const [pending, setPending] = useState<string | null>(null)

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

	if (!IS_NEARBY_CAPABLE || devices.length === 0)
		return (
			<p className="py-6 text-center text-muted-foreground text-sm">
				{t('common:contacts.add.nearbyEmpty')}
			</p>
		)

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
