import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { IS_WEB } from '../lib/platform.js'
import {
	type RecordContext,
	recordSend,
	restoreSends,
	settleSends,
	type UnfinishedInput,
	type UnfinishedSend,
} from '../lib/resumable-selection.js'

interface UnfinishedSendsStore {
	sends: UnfinishedSend[]
	add: (input: UnfinishedInput, ctx: RecordContext) => void
	remove: (id: string) => void
	settle: (sentPaths: string[], offeredToId: string | null) => void
}

export const useUnfinishedSendsStore = create<UnfinishedSendsStore>()(
	persist(
		(set) => ({
			sends: [],
			add: (input, ctx) =>
				set((state) => ({ sends: recordSend(state.sends, input, ctx) })),
			remove: (id) =>
				set((state) => ({ sends: state.sends.filter((s) => s.id !== id) })),
			settle: (sentPaths, offeredToId) =>
				set((state) => ({
					sends: settleSends(state.sends, sentPaths, offeredToId),
				})),
		}),
		{
			name: 'unfinished-sends',
			version: 1,
			merge: (persisted, current) => ({
				...current,
				sends: restoreSends(
					(persisted as Partial<UnfinishedSendsStore>)?.sends ?? [],
					{ isWeb: IS_WEB, now: Date.now() }
				),
			}),
		}
	)
)
