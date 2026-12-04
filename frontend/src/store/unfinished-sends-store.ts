import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** A send that was paused or failed, kept so it can be offered again. */
export interface UnfinishedSend {
	id: string
	paths: string[]
	/** Paired device the send was offered to, if any. */
	endpointId: string | null
	deviceName: string | null
	status: 'paused' | 'failed'
	at: number
}

/** Matches the Android cache pruning in NativeUtils.kt, after which staged copies are gone. */
export const UNFINISHED_SEND_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_ENTRIES = 10

interface UnfinishedSendsStore {
	sends: UnfinishedSend[]
	add: (send: Omit<UnfinishedSend, 'id' | 'at'>) => void
	remove: (id: string) => void
}

const samePaths = (a: string[], b: string[]) =>
	a.length === b.length && a.every((path, i) => path === b[i])

export function pruneUnfinished(
	sends: UnfinishedSend[],
	now = Date.now()
): UnfinishedSend[] {
	return sends
		.filter((send) => now - send.at < UNFINISHED_SEND_MAX_AGE_MS)
		.slice(0, MAX_ENTRIES)
}

export const useUnfinishedSendsStore = create<UnfinishedSendsStore>()(
	persist(
		(set) => ({
			sends: [],
			add: (send) =>
				set((state) => {
					const now = Date.now()
					// Re-stopping the same selection replaces its entry instead of stacking.
					const rest = state.sends.filter(
						(s) => !samePaths(s.paths, send.paths)
					)
					return {
						sends: pruneUnfinished(
							[{ ...send, id: String(now), at: now }, ...rest],
							now
						),
					}
				}),
			remove: (id) =>
				set((state) => ({ sends: state.sends.filter((s) => s.id !== id) })),
		}),
		{
			name: 'unfinished-sends',
			version: 1,
			merge: (persisted, current) => ({
				...current,
				sends: pruneUnfinished(
					(persisted as Partial<UnfinishedSendsStore>)?.sends ?? []
				),
			}),
		}
	)
)
