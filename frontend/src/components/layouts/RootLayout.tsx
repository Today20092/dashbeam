import { useEffect } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { onShareReceived } from '@/plugins/nativeUtils'

import { AppFooter } from '../AppFooter'
import { TitleBar } from '../TitleBar'
import { useTranslation } from '@/i18n'
import { AppUpdater } from '../common/AppUpdater'
import { DeviceNodeSync } from '../pairing/DeviceNodeSync'
import { NearbyInviteDialog } from '../pairing/NearbyInviteDialog'
import { NearbyPairRequestDialog } from '../pairing/NearbyPairRequestDialog'
import { NearbyVerificationDialog } from '../pairing/NearbyVerificationDialog'
import { PairedInviteDialog } from '../pairing/PairedInviteDialog'
import { ReceiverProvider } from '../receiver/ReceiverProvider'
import { ContextMenuSync } from '../settings/system-tray/context-menu-toggle'
import { HAS_CONTEXT_MENU_PLATFORM } from '@/hooks/use-context-menu-support'
import { useIsWindowsPortable } from '@/hooks/use-windows-portable'
import { useAutostartFirstRun } from '../../hooks/useAutostartFirstRun'
import { useTrayLabels } from '../../hooks/useTrayLabels'
import {
	IS_ANDROID,
	IS_LINUX,
	IS_MACOS,
	IS_PAIRING_CAPABLE,
	IS_UPDATER_AVAILABLE,
	IS_WEB,
} from '@/lib/platform'

export function RootLayout() {
	const { t } = useTranslation('common')
	const { data: isWindowsPortable = false } = useIsWindowsPortable()
	useTrayLabels()
	useAutostartFirstRun()

	// A share arriving while another page (e.g. Settings) is open goes to the
	// Send screen, where DragDrop consumes it.
	const navigate = useNavigate()
	const { pathname } = useLocation()
	useEffect(() => {
		if (!IS_ANDROID || pathname === '/') return
		let unlisten: (() => void) | undefined
		let disposed = false
		void onShareReceived(() => navigate('/')).then((fn) => {
			if (disposed) fn()
			else unlisten = fn
		})
		return () => {
			disposed = true
			unlisten?.()
		}
	}, [navigate, pathname])

	return (
		<ReceiverProvider>
			{/* Mounts the periodic check as well as the banner, so this gate decides
			    whether the app checks for updates at all — Android included. */}
			{IS_UPDATER_AVAILABLE && !isWindowsPortable && <AppUpdater />}
			{HAS_CONTEXT_MENU_PLATFORM && <ContextMenuSync />}
			{IS_PAIRING_CAPABLE && <DeviceNodeSync />}
			{IS_PAIRING_CAPABLE && <PairedInviteDialog />}
			{IS_PAIRING_CAPABLE && <NearbyInviteDialog />}
			{IS_PAIRING_CAPABLE && <NearbyPairRequestDialog />}
			{IS_PAIRING_CAPABLE && <NearbyVerificationDialog />}
			<main
				className={
					IS_WEB
						? 'h-full flex flex-col relative glass-background select-none bg-background'
						: 'h-dvh min-h-screen flex flex-col relative glass-background select-none bg-background'
				}
			>
				{IS_LINUX && !IS_ANDROID && <TitleBar title={t('appTitle')} />}

				{IS_MACOS && (
					<div className="absolute w-full h-10 z-10" data-tauri-drag-region />
				)}
				<Outlet />
				<AppFooter />
			</main>
		</ReceiverProvider>
	)
}
