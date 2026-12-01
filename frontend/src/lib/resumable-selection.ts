/**
 * Rules for unfinished sends: a paused or failed send the user can Resume.
 * Plain state transitions with injected inputs (clock, web flag, path check),
 * so they run under node:test. The zustand store only holds and persists the
 * records these functions return.
 */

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

export type UnfinishedInput = Omit<UnfinishedSend, 'id' | 'at'>

export interface RecordContext {
	/** Web file handles vanish on reload, so nothing is recorded or kept there. */
	isWeb: boolean
	now: number
}

/** Must match FILE_CACHE_MAX_AGE_MS in NativeUtils.kt: Android deletes staged copies after this. */
export const UNFINISHED_SEND_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_ENTRIES = 10

const samePaths = (a: string[], b: string[]) => {
	const set = new Set(a)
	return set.size === new Set(b).size && b.every((path) => set.has(path))
}

/** A finished send of `sentPaths` settles this record; a device's record only if that device was offered it. */
const isSettledBy = (
	send: UnfinishedSend,
	sentPaths: string[],
	offeredToId: string | null
): boolean => {
	if (!samePaths(send.paths, sentPaths)) return false
	return !send.endpointId || offeredToId === send.endpointId
}

const pruneSends = (sends: UnfinishedSend[], now: number): UnfinishedSend[] =>
	sends
		.filter((send) => now - send.at < UNFINISHED_SEND_MAX_AGE_MS)
		.slice(0, MAX_ENTRIES)

/**
 * Records a stopped or failed send. Re-stopping the same selection replaces its
 * record but keeps the original `at`, so the record cannot outlive Android's copy.
 */
export function recordSend(
	sends: UnfinishedSend[],
	input: UnfinishedInput,
	ctx: RecordContext
): UnfinishedSend[] {
	if (ctx.isWeb || input.paths.length === 0) return sends
	const live = pruneSends(sends, ctx.now)
	const previous = live.find((s) => samePaths(s.paths, input.paths))
	const rest = live.filter((s) => !samePaths(s.paths, input.paths))
	return pruneSends(
		[
			{
				...input,
				id: previous?.id ?? String(ctx.now),
				at: previous?.at ?? ctx.now,
			},
			...rest,
		],
		ctx.now
	)
}

/** A finished send removes the records it covers. */
export function settleSends(
	sends: UnfinishedSend[],
	sentPaths: string[],
	offeredToId: string | null
): UnfinishedSend[] {
	return sends.filter((s) => !isSettledBy(s, sentPaths, offeredToId))
}

/** Records loaded from storage: none on web, where they can never be resumed. */
export function restoreSends(
	persisted: UnfinishedSend[],
	ctx: RecordContext
): UnfinishedSend[] {
	return ctx.isWeb ? [] : pruneSends(persisted, ctx.now)
}

export interface ResumeDeps {
	/** Rejects when the path no longer exists. */
	checkPath(path: string): Promise<unknown>
	/** Offers the send again; the caller starts it. */
	offer(send: UnfinishedSend): void
	/** Tells the user the files are gone. The record is kept, so it can still be discarded. */
	reportMissing(): void
}

/**
 * Offers a send again only if every file is still there. Missing files leave the
 * record in place (a removable drive may just be unplugged) and delete nothing.
 */
export async function resumeUnfinishedSend(
	send: UnfinishedSend,
	deps: ResumeDeps
): Promise<boolean> {
	const present = await Promise.all(
		send.paths.map((path) => deps.checkPath(path).then(() => true, () => false))
	)
	if (!present.every(Boolean)) {
		deps.reportMissing()
		return false
	}
	deps.offer(send)
	return true
}
