import type { ReactNode } from 'react'
import { ScreenShell } from '@/components/layouts/ScreenShell'
import { AutoUpdate } from '@/components/settings/auto-update'
import { BroadcastSettings } from '@/components/settings/broadcast'
import { DebugMode } from '@/components/settings/debug-mode'
import { DiscoverabilitySetting } from '@/components/settings/discoverability'
import { LanguageSelect } from '@/components/settings/language-select/language-select'
import { Notifications } from '@/components/settings/notifications'
import { DiscoverySettings, RelaySettings } from '@/components/settings/relay'
import { RelayStatusSettings } from '@/components/settings/relay-status'
import { SystemTray } from '@/components/settings/system-tray/system-tray'
import { ThemeSelectRadio } from '@/components/settings/theme-select-radio/theme-select-radio'
import { TransferHistorySettings } from '@/components/settings/transfer-history'
import { useTranslation } from '@/i18n'
import { IS_DESKTOP, IS_TAURI, IS_UPDATER_AVAILABLE } from '@/lib/platform'

function Group({ label, children }: { label: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-2">
			<h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
				{label}
			</h2>
			{children}
		</section>
	)
}

/** One settings page, frequent first. Each control keeps its own settings logic. */
export function SettingsPage2() {
	const { t } = useTranslation()
	return (
		<ScreenShell title={t('common:settingsScreen.title')} nav="settings">
			<Group label={t('common:settingsScreen.receiving')}>
				<DiscoverabilitySetting />
				<BroadcastSettings />
				{IS_TAURI && <Notifications />}
			</Group>
			<Group label={t('common:settings.navItems.appearance')}>
				<ThemeSelectRadio />
				<LanguageSelect />
			</Group>
			<Group label={t('common:settingsScreen.app')}>
				{IS_DESKTOP && <SystemTray />}
				{IS_TAURI && <TransferHistorySettings />}
				{IS_UPDATER_AVAILABLE && <AutoUpdate />}
			</Group>
			<Group label={t('common:settings.navItems.network')}>
				<RelayStatusSettings />
				<RelaySettings />
				<DiscoverySettings />
				<DebugMode />
			</Group>
		</ScreenShell>
	)
}
