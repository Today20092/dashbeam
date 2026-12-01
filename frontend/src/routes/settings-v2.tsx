import type { ReactNode } from 'react'
import { ScreenShell } from '@/components/layouts/ScreenShell'
import { RelayStatusButton } from '@/components/RelayStatusButton'
import { AutoUpdate } from '@/components/settings/auto-update'
import { BroadcastSettings } from '@/components/settings/broadcast'
import { DebugMode } from '@/components/settings/debug-mode'
import { DiscoverabilitySetting } from '@/components/settings/discoverability'
import { LanguageSelect } from '@/components/settings/language-select/language-select'
import { Notifications } from '@/components/settings/notifications'
import {
	DiscoverySettings,
	RelayChangeGuard,
	RelaySettings,
} from '@/components/settings/relay'
import { SystemTray } from '@/components/settings/system-tray/system-tray'
import { ThemeSelectRadio } from '@/components/settings/theme-select-radio/theme-select-radio'
import { TransferHistorySettings } from '@/components/settings/transfer-history'
import {
	Frame,
	FrameDescription,
	FramePanel,
	FrameTitle,
} from '@/components/ui/frame'
import { useTranslation } from '@/i18n'
import { handleExternalLinkClick } from '@/lib/openExternalUrl'
import {
	IS_DESKTOP,
	IS_TAURI,
	IS_UPDATER_AVAILABLE,
	IS_WEB,
} from '@/lib/platform'
import {
	COMMUNITY_LINK,
	DONATE_LINK,
	DOWNLOAD_PAGE_LINK,
	GITHUB_REPO_LINK,
	VERSION_DISPLAY,
	WEBSITE_LINK,
} from '@/lib/version'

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

const LINKS = [
	...(IS_WEB ? [{ href: DOWNLOAD_PAGE_LINK, key: 'webPromo.download' }] : []),
	{ href: WEBSITE_LINK, key: 'webPromo.website' },
	{ href: GITHUB_REPO_LINK, key: 'webPromo.github' },
	{ href: COMMUNITY_LINK, key: 'webPromo.community' },
	{ href: DONATE_LINK, key: 'webPromo.buyMeACoffee' },
] as const

/** Version, relay status and project links: what the old footer carried. */
function About() {
	const { t } = useTranslation('common')
	return (
		<Frame>
			<FramePanel className="flex items-center justify-between gap-3">
				<FrameTitle>{t('settingsScreen.version')}</FrameTitle>
				<span className="text-muted-foreground text-sm tabular-nums">
					{VERSION_DISPLAY}
				</span>
			</FramePanel>
			<FramePanel className="flex items-center justify-between gap-3">
				<FrameTitle>{t('settingsScreen.relay')}</FrameTitle>
				<RelayStatusButton />
			</FramePanel>
			{IS_WEB && (
				<FramePanel>
					<FrameDescription>{t('webPromo.notice')}</FrameDescription>
				</FramePanel>
			)}
			<FramePanel>
				<nav
					aria-label={t('webPromo.linksLabel')}
					className="flex flex-wrap gap-x-4 gap-y-2 text-sm"
				>
					{LINKS.map(({ href, key }) => (
						<a
							key={href}
							href={href}
							onClick={(event) => handleExternalLinkClick(event, href)}
							target="_blank"
							rel="noopener noreferrer"
							className="text-muted-foreground underline decoration-muted-foreground/40 underline-offset-4 transition-colors hover:text-foreground"
						>
							{t(key)}
						</a>
					))}
				</nav>
			</FramePanel>
		</Frame>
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
			{(IS_DESKTOP || IS_TAURI || IS_UPDATER_AVAILABLE) && (
				<Group label={t('common:settingsScreen.app')}>
					{IS_DESKTOP && <SystemTray />}
					{IS_TAURI && <TransferHistorySettings />}
					{IS_UPDATER_AVAILABLE && <AutoUpdate />}
				</Group>
			)}
			<Group label={t('common:settings.navItems.network')}>
				<RelaySettings />
				<DiscoverySettings />
				<DebugMode />
			</Group>
			<Group label={t('common:settingsScreen.about')}>
				<About />
			</Group>
			{/* Warns about relay/discovery changes and pushes them to the device node on leaving. */}
			<RelayChangeGuard />
		</ScreenShell>
	)
}
