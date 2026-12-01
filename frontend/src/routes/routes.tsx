import { createBrowserRouter, useNavigate } from 'react-router-dom'
import { RootLayout } from '@/components/layouts/RootLayout'
import { getRouterBasename } from '@/lib/router-basename'
import { ContactsPage } from './contacts'
import { HistoryPage2 } from './history-v2'
import { MePage } from './me'
import { NotFoundPage } from './notfound'
import { OutboxPage } from './outbox'
import { ReceivePage } from './receive'
import { SendPage } from './send'
import { SettingsPage2 } from './settings-v2'

function ContactsRoute() {
	const navigate = useNavigate()
	// shortcut: Send to <contact> opens Send without preselecting them; pass the id via route state when SendPage reads it.
	return (
		<ContactsPage
			onOpenMe={() => navigate('/me')}
			onSend={() => navigate('/')}
		/>
	)
}

export const routers = createBrowserRouter(
	[
		{
			path: '/',
			Component: RootLayout,
			children: [
				{ index: true, Component: SendPage },
				{ path: '/receive', Component: ReceivePage },
				{ path: '/history', Component: HistoryPage2 },
				{ path: '/contacts', Component: ContactsRoute },
				{ path: '/me', Component: MePage },
				{ path: '/outbox', Component: OutboxPage },
				{ path: '/settings/*', Component: SettingsPage2 },
			],
		},
		// Dev-only UX prototype; dropped from production builds.
		...(import.meta.env.DEV || import.meta.env.VITE_UX_PROTOTYPE === '1'
			? [
					{
						path: '/__ux',
						lazy: async () => ({
							Component: (await import('@/ux-prototype/UxGallery')).default,
						}),
					},
				]
			: []),
		{ path: '*', Component: NotFoundPage },
	],
	{ basename: getRouterBasename() }
)
