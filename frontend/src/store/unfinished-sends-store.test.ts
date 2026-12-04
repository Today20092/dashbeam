import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
	pruneUnfinished,
	UNFINISHED_SEND_MAX_AGE_MS,
	type UnfinishedSend,
	useUnfinishedSendsStore,
} from './unfinished-sends-store.js'

const send = (id: string, at: number): UnfinishedSend => ({
	id,
	paths: [`/tmp/${id}`],
	endpointId: null,
	deviceName: null,
	status: 'paused',
	at,
})

test('prune drops sends past the cache lifetime and caps the list', () => {
	const now = 1_000_000_000_000
	const fresh = Array.from({ length: 12 }, (_, i) => send(String(i), now - i))
	const stale = send('old', now - UNFINISHED_SEND_MAX_AGE_MS)
	const kept = pruneUnfinished([...fresh, stale], now)
	assert.equal(kept.length, 10)
	assert.ok(!kept.some((s) => s.id === 'old'))
})

test('stopping the same selection again replaces its entry', () => {
	const { add } = useUnfinishedSendsStore.getState()
	const base = { endpointId: 'e1', deviceName: 'Desktop' } as const
	add({ ...base, paths: ['/a', '/b'], status: 'paused' })
	add({ ...base, paths: ['/a', '/b'], status: 'failed' })
	const { sends } = useUnfinishedSendsStore.getState()
	assert.equal(sends.length, 1)
	assert.equal(sends[0].status, 'failed')
})
