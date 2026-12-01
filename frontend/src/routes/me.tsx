import { useState } from 'react'
import { ScreenShell } from '@/components/layouts/ScreenShell'
import {
	AddContactSheet,
	useMyDevicesStore,
} from '@/components/sections/AddContactSheet'
import { ContactFace } from '@/components/sections/ContactFace'
import { ContactList } from '@/components/sections/ContactList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toastManager } from '@/components/ui/toast'
import { usePairing } from '@/hooks/usePairing'
import { useTranslation } from '@/i18n'
import { formatDeviceTypeLabel } from '@/lib/pairing-api'
import { presenceLabel, toContact } from './contacts'

/** My profile: name, photo, my devices, Add device. */
export function MePage({ onBack }: { onBack?: () => void } = {}) {
	const { t } = useTranslation()
	const pairing = usePairing()
	const myIds = useMyDevicesStore((s) => s.ids)
	const [adding, setAdding] = useState(false)
	const [editing, setEditing] = useState(false)
	const [name, setName] = useState('')
	const me = pairing.thisDevice
	const myName = me?.display_name ?? ''
	const mine = pairing.devices.filter((d) => myIds.includes(d.endpoint_id))

	// engine-gap: this is the device's display name; the engine has no person name or profile sync.
	const save = async () => {
		setEditing(false)
		if (!name.trim() || name === myName) return
		try {
			await pairing.renameThisDevice(name.trim())
		} catch {
			toastManager.add({ title: t('common:contacts.failed'), type: 'error' })
		}
	}

	return (
		<ScreenShell
			title={t('common:contacts.me')}
			back={onBack ?? true}
			nav="contacts"
			action={
				<Button size="lg" onClick={() => setAdding(true)}>
					{t('common:contacts.addDevice')}
				</Button>
			}
		>
			<div className="flex flex-col items-center gap-2 py-2">
				<ContactFace
					contact={{ name: myName || '?', presence: 'mine' }}
					size={88}
					showLabel={false}
				/>
				{editing ? (
					<form
						className="flex w-full gap-2"
						onSubmit={(e) => {
							e.preventDefault()
							void save()
						}}
					>
						<Input
							autoFocus
							className="rounded-full text-center"
							value={name}
							onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
								setName(e.target.value)
							}
							aria-label={t('common:contacts.yourName')}
						/>
						<Button type="submit" className="rounded-full">
							{t('common:contacts.save')}
						</Button>
					</form>
				) : (
					<>
						<div className="font-semibold text-lg">{myName}</div>
						<Button
							size="xs"
							variant="ghost"
							className="rounded-full"
							disabled={!me}
							onClick={() => {
								setName(myName)
								setEditing(true)
							}}
						>
							{t('common:contacts.editName')}
						</Button>
					</>
				)}
				{/* engine-gap: profile photo */}
				<Button size="xs" variant="ghost" className="rounded-full" disabled>
					{t('common:contacts.addPhotoSoon')}
				</Button>
				<p className="text-center text-muted-foreground text-xs">
					{t('common:contacts.onlyContactsSee')}
				</p>
			</div>
			<ContactList
				label={t('common:contacts.myDevices')}
				rows={[
					...(me
						? [
								{
									contact: {
										name: myName,
										device: formatDeviceTypeLabel(me.device_type),
										presence: 'mine' as const,
									},
									status: t('common:contacts.thisDevice'),
									tone: 'success' as const,
									trailing: <span />,
								},
							]
						: []),
					...mine.map((d) => ({
						contact: toContact(d),
						status:
							presenceLabel(d, t) +
							(d.trusted
								? ` · ${t('common:contacts.acceptsAutomatically')}`
								: ''),
					})),
				]}
			/>
			<AddContactSheet
				open={adding}
				onOpenChange={setAdding}
				pairing={pairing}
				mine
			/>
		</ScreenShell>
	)
}
