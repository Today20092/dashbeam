import { useRef, useState } from 'react'
import { ScreenShell } from '@/components/layouts/ScreenShell'
import { AddContactSheet } from '@/components/sections/AddContactSheet'
import { ContactFace } from '@/components/sections/ContactFace'
import { ContactList } from '@/components/sections/ContactList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toastManager } from '@/components/ui/toast'
import { usePairing } from '@/hooks/usePairing'
import { useTranslation } from '@/i18n'
import {
	formatDeviceTypeLabel,
	isMyDevice,
	setProfile,
} from '@/lib/pairing-api'
import { toProfilePhoto } from '@/lib/profile-photo'
import { presenceLabel, toContact } from './contacts'

/** My profile: name, photo, my devices, Add device. */
export function MePage({ onBack }: { onBack?: () => void } = {}) {
	const { t } = useTranslation()
	const pairing = usePairing()
	const [adding, setAdding] = useState(false)
	const [editing, setEditing] = useState(false)
	const [name, setName] = useState('')
	const photoInput = useRef<HTMLInputElement>(null)
	const me = pairing.thisDevice
	// The person name syncs to own devices and shows to contacts.
	const myName = me?.profile_name?.trim() || me?.display_name || ''
	const myPhoto = me?.photo ?? undefined
	const mine = pairing.devices.filter(isMyDevice)

	const saveProfile = async (profileName: string, photo: string | null) => {
		try {
			await setProfile(profileName, photo)
			await pairing.refreshThisDevice()
		} catch {
			toastManager.add({ title: t('common:contacts.failed'), type: 'error' })
		}
	}

	const save = async () => {
		setEditing(false)
		if (!name.trim() || name === myName) return
		await saveProfile(name.trim(), me?.photo ?? null)
	}

	const pickPhoto = async (file: File | undefined) => {
		if (!file) return
		try {
			const photo = await toProfilePhoto(file)
			await saveProfile(me?.profile_name ?? '', photo)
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
					contact={{ name: myName || '?', photo: myPhoto, presence: 'mine' }}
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
				<input
					ref={photoInput}
					type="file"
					accept="image/*"
					hidden
					onChange={(e) => {
						void pickPhoto(e.target.files?.[0])
						e.target.value = ''
					}}
				/>
				<div className="flex gap-1">
					<Button
						size="xs"
						variant="ghost"
						className="rounded-full"
						disabled={!me}
						onClick={() => photoInput.current?.click()}
					>
						{t(
							myPhoto ? 'common:contacts.changePhoto' : 'common:contacts.addPhoto'
						)}
					</Button>
					{myPhoto && (
						<Button
							size="xs"
							variant="ghost"
							className="rounded-full"
							onClick={() => void saveProfile(me?.profile_name ?? '', null)}
						>
							{t('common:contacts.removePhoto')}
						</Button>
					)}
				</div>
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
										photo: myPhoto,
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
