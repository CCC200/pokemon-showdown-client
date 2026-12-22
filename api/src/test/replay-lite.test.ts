/**
 * Tests for the replay-lite API backend.
 */
import { strict as assert } from 'node:assert';
import { suite, test, type TestContext } from './test-utils.ts';

import { Config } from '../config-loader.ts';
import { Server } from '../server.ts';

const baseReplay = {
	id: 'gen9ou-12345',
	format: '[Gen 9] OU',
	formatid: 'gen9ou',
	players: ['Annika', 'Mia'],
	log: '|j|Annika\n|j|Mia\n|tier|[Gen 9] OU\n|start',
	inputlog: '>start {}',
	uploadtime: 1700000000,
	views: 3,
	rating: 1500,
	private: 0,
	password: null,
};

function mockReplayLite(t: TestContext, response: () => Response) {
	const oldReplayLite = Config.replayLite;
	Config.replayLite = { url: 'http://replay-lite.test/' };
	t.after(() => { Config.replayLite = oldReplayLite; });

	const urls: string[] = [];
	t.mock.method(globalThis, 'fetch', (input: string | URL | Request) => {
		urls.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
		return Promise.resolve(response());
	});
	return urls;
}

function replayResponse(data: object | null, status = 200) {
	return new Response(data ? JSON.stringify({ data }) : '', {
		status,
		headers: { 'Content-Type': 'application/json' },
	});
}

void suite('Replay-lite replay backend', () => {
	const server = new Server(null);

	void test('replays/features reports replay-lite capabilities', async t => {
		const oldReplayLite = Config.replayLite;
		Config.replayLite = { url: 'http://replay-lite.test' };
		t.after(() => { Config.replayLite = oldReplayLite; });

		const { result } = await server.request('replays/features');
		assert.deepEqual(JSON.parse(result), {
			replayLite: true,
			canSearch: false,
			canEdit: false,
		});
	});

	void test('replays/get.json loads a replay from replay-lite', async t => {
		const urls = mockReplayLite(t, () => replayResponse(baseReplay));
		const { result, context } = await server.request('replays/get.json', { id: 'gen9ou-12345' });

		assert.deepEqual(urls, ['http://replay-lite.test/view/gen9ou-12345']);
		assert.equal(context.response.statusCode, 200);
		assert.equal(context.response.getHeader('Content-Type'), 'application/json');
		const replay = JSON.parse(result);
		assert.equal(replay.id, 'gen9ou-12345');
		assert.equal(replay.format, '[Gen 9] OU');
		assert.deepEqual(replay.players, ['Annika', 'Mia']);
		// inputlog is stripped for non-safe formats, matching the DB backend
		assert.equal(replay.inputlog, undefined);
	});

	void test('replays/get.json keeps inputlogs for safe formats', async t => {
		mockReplayLite(t, () => replayResponse({
			...baseReplay,
			id: 'gen9randombattle-12345',
			format: '[Gen 9] Random Battle',
			formatid: 'gen9randombattle',
		}));
		const { result } = await server.request('replays/get.json', { id: 'gen9randombattle-12345' });
		assert.equal(JSON.parse(result).inputlog, baseReplay.inputlog);
	});

	void test('replays/get.json fetches private replays by full id', async t => {
		const urls = mockReplayLite(t, () => replayResponse({
			...baseReplay,
			private: 1,
			password: 'hunter2',
		}));
		const { result } = await server.request('replays/get.json', { id: 'gen9ou-12345-hunter2pw' });

		assert.deepEqual(urls, ['http://replay-lite.test/view/gen9ou-12345-hunter2pw']);
		const replay = JSON.parse(result);
		assert.equal(replay.password, 'hunter2');
		assert.equal(replay.private, 1);
	});

	void test('replays/get.json returns 404 for missing replays', async t => {
		mockReplayLite(t, () => replayResponse(null, 404));
		const { result, context } = await server.request('replays/get.json', { id: 'missing' });
		assert.equal(context.response.statusCode, 404);
		assert.equal(result, '');
	});

	void test('replays/get.json rejects mismatched password suffixes', async t => {
		mockReplayLite(t, () => replayResponse(baseReplay));
		const { result, context } = await server.request('replays/get.json', { id: 'gen9ou-12345-wrongpw' });
		assert.equal(context.response.statusCode, 404);
		assert.equal(result, '');
	});

	void test('replays/get.log returns the replay log', async t => {
		mockReplayLite(t, () => replayResponse(baseReplay));
		const { result } = await server.request('replays/get.log', { id: 'gen9ou-12345' });
		assert.equal(result, baseReplay.log);
	});

	void test('replays/get.inputlog enforces inputlog visibility', async t => {
		mockReplayLite(t, () => replayResponse(baseReplay));
		const denied = await server.request('replays/get.inputlog', { id: 'gen9ou-12345' });
		assert.equal(denied.context.response.statusCode, 403);
		assert.match(denied.result, /access denied/);

		mockReplayLite(t, () => replayResponse({
			...baseReplay,
			id: 'gen9randombattle-12345',
			formatid: 'gen9randombattle',
		}));
		const allowed = await server.request('replays/get.inputlog', { id: 'gen9randombattle-12345' });
		assert.equal(allowed.context.response.statusCode, 200);
		assert.equal(allowed.result, baseReplay.inputlog);
	});

	void test('replays/get.inputlog?manage requires a leader', async t => {
		mockReplayLite(t, () => replayResponse(baseReplay));
		const { result } = await server.request('replays/get.inputlog', { id: 'gen9ou-12345', manage: '' });
		assert.equal(result.actionerror, 'Access denied: not logged in as an admin');
	});

	void test('unsupported replay actions report empty results or errors', async t => {
		const oldReplayLite = Config.replayLite;
		Config.replayLite = { url: 'http://replay-lite.test' };
		t.after(() => { Config.replayLite = oldReplayLite; });

		assert.deepEqual((await server.request('replays/recent')).result, []);
		assert.deepEqual((await server.request('replays/search', { format: 'gen9ou' })).result, []);
		assert.deepEqual((await server.request('replays/batch', { ids: 'gen9ou-12345' })).result, []);
		assert.equal((await server.request('replays/search.json', { format: 'gen9ou' })).result, '[]');
		const edit = await server.request('replays/edit', { id: 'gen9ou-12345', private: '0' });
		assert.match(edit.result.actionerror, /not available with the replay-lite backend/);
	});
});
