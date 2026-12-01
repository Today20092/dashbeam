import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
	type RecordContext,
	recordSend,
	restoreSends,
	resumeUnfinishedSend,
	settleSends,
	UNFINISHED_SEND_MAX_AGE_MS,
	type UnfinishedSend,
} from './resumable-selection.js'

const NOW = 1_000_000_000_000
const desktop: RecordContext = { isWeb: false, now: NOW }
const base = { endpointId: 'e1', deviceName: 'Desktop', status: 'paused' as const }

const send = (id: string, at: number): UnfinishedSend => ({
	id,
	paths: [`/tmp/${id}`],
	endpointId: null,
	deviceName: null,
	status: 'paused',
	at,
})

test('pruning drops sends past the cache lifetime and caps the list', () => {
	const fresh = Array.from({ length: 12 }, (_, i) => send(String(i), NOW - i))
	const stale = send('old', NOW - UNFINISHED_SEND_MAX_AGE_MS)
	const kept = recordSend([...fresh, stale], { ...base, paths: ['/new'] }, desktop)
	assert.equal(kept.length, 10)
	assert.ok(!kept.some((s) => s.id === 'old'))
})

test('recording the same selection again replaces its record but keeps the original age', () => {
	const first = recordSend([], { ...base, paths: ['/a', '/b'] }, desktop)
	const later = { isWeb: false, now: NOW + 60_000 }
	const again = recordSend(first, { ...base, paths: ['/b', '/a'], status: 'failed' }, later)
	assert.equal(again.length, 1)
	assert.equal(again[0].status, 'failed')
	assert.equal(again[0].at, NOW)
	assert.equal(again[0].id, first[0].id)
})

test('a record that has aged out is not revived by re-recording its selection', () => {
	const old = recordSend([], { ...base, paths: ['/a'] }, desktop)
	const much = { isWeb: false, now: NOW + UNFINISHED_SEND_MAX_AGE_MS }
	const again = recordSend(old, { ...base, paths: ['/a'] }, much)
	assert.equal(again.length, 1)
	assert.equal(again[0].at, much.now)
})

test('nothing is recorded on web or for an empty selection', () => {
	const web: RecordContext = { isWeb: true, now: NOW }
	assert.deepEqual(recordSend([], { ...base, paths: ['/a'] }, web), [])
	assert.deepEqual(recordSend([], { ...base, paths: [] }, desktop), [])
})

test('a finished send settles records for the same paths in any order', () => {
	const records = recordSend([], { ...base, endpointId: null, deviceName: null, paths: ['/a', '/b'] }, desktop)
	assert.deepEqual(settleSends(records, ['/b', '/a'], null), [])
	assert.equal(settleSends(records, ['/a'], null).length, 1)
})

test('a send to a different device leaves a record offered to another device', () => {
	const records = recordSend([], { ...base, paths: ['/a'] }, desktop)
	assert.equal(settleSends(records, ['/a'], 'e2').length, 1)
	assert.equal(settleSends(records, ['/a'], null).length, 1)
	assert.equal(settleSends(records, ['/a'], 'e1').length, 0)
})

test('settle removes only the records the finished send covers', () => {
	let records = recordSend([], { ...base, endpointId: null, paths: ['/a'] }, desktop)
	records = recordSend(records, { ...base, paths: ['/c'] }, desktop)
	assert.deepEqual(settleSends(records, ['/a'], null).map((s) => s.paths), [['/c']])
})

test('records loaded on web are dropped, since they can never be resumed', () => {
	const persisted = [send('1', NOW)]
	assert.deepEqual(restoreSends(persisted, { isWeb: true, now: NOW }), [])
	assert.equal(restoreSends(persisted, desktop).length, 1)
})

test('records loaded from storage are pruned by age', () => {
	const persisted = [send('old', NOW - UNFINISHED_SEND_MAX_AGE_MS), send('new', NOW)]
	assert.deepEqual(restoreSends(persisted, desktop).map((s) => s.id), ['new'])
})

test('resume offers the send when every file is still there', async () => {
	const offered: string[] = []
	let missing = 0
	const ok = await resumeUnfinishedSend(send('1', NOW), {
		checkPath: async () => undefined,
		offer: (s) => offered.push(s.id),
		reportMissing: () => missing++,
	})
	assert.equal(ok, true)
	assert.deepEqual(offered, ['1'])
	assert.equal(missing, 0)
})

test('resume does not start when a file is missing, and reports it', async () => {
	const checked: string[] = []
	const offered: string[] = []
	let missing = 0
	const record = { ...send('1', NOW), paths: ['/a', '/unplugged/b'] }
	const ok = await resumeUnfinishedSend(record, {
		checkPath: async (path) => {
			checked.push(path)
			if (path.startsWith('/unplugged')) throw new Error('not found')
		},
		offer: (s) => offered.push(s.id),
		reportMissing: () => missing++,
	})
	assert.equal(ok, false)
	assert.deepEqual(checked, ['/a', '/unplugged/b'])
	assert.deepEqual(offered, [])
	assert.equal(missing, 1)
})
