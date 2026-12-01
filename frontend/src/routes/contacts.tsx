import { useState } from 'react'
import { ScreenShell } from '@/components/layouts/ScreenShell'
import { AddContactSheet } from '@/components/sections/AddContactSheet'
import { type Contact, ContactFace } from '@/components/sections/ContactFace'
import { ContactList, type ContactRow } from '@/components/sections/ContactList'
import { SettingsList } from '@/components/sections/SettingsList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toastManager } from '@/components/ui/toast'
import { usePairing } from '@/hooks/usePairing'
import { useTranslation } from '@/i18n'
import {
	contactName,
	formatDeviceTypeLabel,
	isMyDevice,
	type PairedDevice,
	setPairedRelationship,
	sortPairedDevicesForList,
} from '@/lib/pairing-api'

type T = ReturnType<typeof useTranslation>['t']

export const toContact = (d: PairedDevice, mine = false): Contact => ({
	name: contactName(d),
	photo: d.photo ?? undefined,
	device: formatDeviceTypeLabel(d.device_type) || undefined,
	presence: mine ? 'mine' : d.online ? 'online' : 'offline',
})

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
/** "Online" or "Seen 2 hours ago"; last_seen_at may be seconds or ms. */
export function presenceLabel(d: PairedDevice, t: T): string {
	if (d.online) return t('common:contacts.online')
	if (!d.last_seen_at) return t('common:contacts.offline')
	const ms = d.last_seen_at < 1e12 ? d.last_seen_at * 1000 : d.last_seen_at
	const mins = Math.round((ms - Date.now()) / 60_000)
	const [v, u]: [number, Intl.RelativeTimeFormatUnit] =
		Math.abs(mins) < 60
			? [mins, 'minute']
			: Math.abs(mins) < 1440
				? [Math.round(mins / 60), 'hour']
				: [Math.round(mins / 1440), 'day']
	return t('common:contacts.seen', { when: rtf.format(v, u) })
}

export function ContactsPage({
	onOpenMe,
	onSend,
}: {
	/** Route to the Me page; the routing slice wires it. */
	onOpenMe?: () => void
	/** Start a send to a paired device; the routing slice wires it. */
	onSend?: (endpointId: string) => void
} = {}) {
	const { t } = useTranslation()
	const pairing = usePairing()
	const [openId, setOpenId] = useState<string | null>(null)
	const [adding, setAdding] = useState<null | 'contact' | 'device'>(null)

	const sorted = sortPairedDevicesForList(pairing.devices)
	const mine = sorted.filter(isMyDevice)
	const people = sorted.filter((d) => !isMyDevice(d))
	const open = pairing.devices.find((d) => d.endpoint_id === openId)
	const me = pairing.thisDevice
	const myName = me?.profile_name?.trim() || me?.display_name || ''
	const myPhoto = me?.photo ?? undefined

	const row = (d: PairedDevice, isMine: boolean): ContactRow => ({
		contact: toContact(d),
		status:
			presenceLabel(d, t) +
			(d.trusted ? ` · ${t('common:contacts.acceptsAutomatically')}` : ''),
		tone: d.online && !isMine ? 'success' : 'muted',
		onClick: () => setOpenId(d.endpoint_id),
	})

	const sheet = (
		<AddContactSheet
			open={adding != null}
			onOpenChange={(o) => !o && setAdding(null)}
			pairing={pairing}
			mine={adding === 'device'}
		/>
	)

	if (open)
		return (
			<ContactDetailPage
				device={open}
				pairing={pairing}
				onBack={() => setOpenId(null)}
				onSend={onSend}
			/>
		)

	if (pairing.hasHydrated && pairing.devices.length === 0)
		return (
			<ScreenShell
				title={t('common:contacts.title')}
				nav="contacts"
				action={
					<>
						<Button
							size="lg"
							variant="secondary"
							onClick={() => setAdding('device')}
						>
							{t('common:contacts.addMyDevice')}
						</Button>
						<Button size="lg" onClick={() => setAdding('contact')}>
							{t('common:contacts.add.title')}
						</Button>
					</>
				}
			>
				<section className="flex flex-col items-center gap-2 py-10 text-center">
					<ContactFace
						contact={{ name: myName || '?', photo: myPhoto, presence: 'mine' }}
						size={72}
						showLabel={false}
					/>
					<h2 className="font-semibold text-lg">
						{t('common:contacts.emptyTitle')}
					</h2>
					<p className="max-w-xs text-muted-foreground text-sm">
						{t('common:contacts.emptyBody')}
					</p>
				</section>
				{sheet}
			</ScreenShell>
		)

	return (
		<ScreenShell title={t('common:contacts.title')} nav="contacts">
			<button
				type="button"
				onClick={onOpenMe}
				className="-mx-2 flex items-center gap-3 rounded-2xl p-2 text-left hover:bg-muted/60"
			>
				<ContactFace
					contact={{ name: myName || '?', photo: myPhoto, presence: 'mine' }}
					size={52}
					showLabel={false}
				/>
				<span className="flex-1">
					<span className="block font-semibold">{myName}</span>
					<span className="block text-muted-foreground text-xs">
						{t('common:contacts.myProfile', { count: mine.length + 1 })}
					</span>
				</span>
			</button>
			{mine.length > 0 && (
				<ContactList
					label={t('common:contacts.myDevices')}
					rows={mine.map((d) => row(d, true))}
				/>
			)}
			<ContactList
				label={t('common:contacts.people')}
				action={
					<Button
						size="xs"
						variant="ghost"
						className="rounded-full"
						onClick={() => setAdding('contact')}
					>
						{t('common:contacts.addShort')}
					</Button>
				}
				rows={people.map((d) => row(d, false))}
			/>
			{sheet}
		</ScreenShell>
	)
}

export function ContactDetailPage({
	device,
	pairing,
	onBack,
	onSend,
}: {
	device: PairedDevice
	pairing: ReturnType<typeof usePairing>
	onBack: () => void
	onSend?: (endpointId: string) => void
}) {
	const { t } = useTranslation()
	const isMine = isMyDevice(device)
	const name_ = contactName(device)
	const setMine = (mine: boolean) =>
		void setPairedRelationship(device.endpoint_id, mine ? 'mine' : 'contact')
			.then(() => pairing.refreshDevices())
			.catch(fail)
	const [editing, setEditing] = useState(false)
	const [name, setName] = useState(device.display_name)
	const [removing, setRemoving] = useState(false)
	const fail = () =>
		toastManager.add({ title: t('common:contacts.failed'), type: 'error' })

	const saveName = async () => {
		setEditing(false)
		if (!name.trim() || name === device.display_name) return
		// The engine's local rename is the "name on this device".
		await pairing.renameDevice(device.endpoint_id, name.trim()).catch(fail)
	}

	const remove = async () => {
		setRemoving(true)
		try {
			await pairing.forget(device.endpoint_id)
			onBack()
		} catch {
			fail()
			setRemoving(false)
		}
	}

	return (
		<ScreenShell
			title={`${name_} · ${formatDeviceTypeLabel(device.device_type)}`}
			back={onBack}
			nav="contacts"
			action={
				onSend && (
					<Button size="lg" onClick={() => onSend(device.endpoint_id)}>
						{t('common:contacts.sendTo', { name: name_ })}
					</Button>
				)
			}
		>
			<div className="flex flex-col items-center gap-1 py-2">
				<ContactFace contact={toContact(device)} size={88} showLabel={false} />
				<div className="font-semibold text-lg">{name_}</div>
				<div className="text-muted-foreground text-xs">
					{presenceLabel(device, t)}
					{device.added_via === 'link' &&
						` · ${t('common:contacts.addedByLink')}`}
				</div>
				{device.pairing_status === 'unpaired-remotely' && (
					<div className="text-center text-muted-foreground text-xs">
						{t('common:contacts.notAccepting', { name: name_ })}
					</div>
				)}
			</div>
			{editing ? (
				<form
					className="flex gap-2"
					onSubmit={(e) => {
						e.preventDefault()
						void saveName()
					}}
				>
					<Input
						autoFocus
						className="rounded-full"
						value={name}
						onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
							setName(e.target.value)
						}
						aria-label={t('common:contacts.nameOnDevice')}
					/>
					<Button type="submit" className="rounded-full">
						{t('common:contacts.save')}
					</Button>
				</form>
			) : null}
			<SettingsList
				rows={[
					{
						kind: 'value',
						label: t('common:contacts.nameOnDevice'),
						value: device.display_name,
						onClick: () => setEditing(true),
					},
					{
						kind: 'value',
						label: t('common:contacts.photo'),
						value: t(
							device.photo
								? 'common:contacts.photoFromContact'
								: 'common:contacts.initials'
						),
					},
					{
						kind: 'toggle',
						label: t('common:contacts.acceptWithoutAsking'),
						on: device.trusted,
						onChange: (on) =>
							void pairing.trustDevice(device.endpoint_id, on).catch(fail),
					},
					{
						kind: 'toggle',
						label: t('common:contacts.isMyDevice'),
						description: t('common:contacts.isMyDeviceHint'),
						on: isMine,
						onChange: (on) => setMine(on),
					},
				]}
			/>
			<Button
				variant="ghost"
				className="self-center rounded-full text-destructive-foreground"
				disabled={removing}
				onClick={() => void remove()}
			>
				{t('common:contacts.remove')}
			</Button>
		</ScreenShell>
	)
}
