/**
 * Tests for the replay-lite API backend.
 */
import { strict as assert } from 'node:assert';
import * as bcrypt from 'bcrypt';
import { suite, test, type TestContext } from './test-utils.ts';

import { Config } from '../config-loader.ts';
import { ReplayLite } from '../replay-lite.ts';
import { Server } from '../server.ts';
import * as tables from '../tables.ts';
import { time, toID } from '../utils.ts';

const SECRET = 'test-secret';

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

interface RecordedRequest {
	url: string;
	method: string;
	headers: Headers;
	body: any;
}

const mockStates = new WeakMap<TestContext, {
	requests: RecordedRequest[],
	handler: (request: RecordedRequest) => Response,
}>();

function mockReplayLite(t: TestContext, handler: (request: RecordedRequest) => Response) {
	const existing = mockStates.get(t);
	if (existing) {
		existing.handler = handler;
		return existing.requests;
	}
	const oldReplayLite = Config.replayLite;
	Config.replayLite = { url: 'http://replay-lite.test/', secret: SECRET };
	t.after(() => {
		Config.replayLite = oldReplayLite;
		mockStates.delete(t);
	});

	const state = {
		requests: [] as RecordedRequest[],
		handler,
	};
	mockStates.set(t, state);
	t.mock.method(globalThis, 'fetch', (input: string | URL | Request, init?: RequestInit) => {
		const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
		let body: any;
		if (typeof init?.body === 'string') {
			try {
				body = JSON.parse(init.body);
			} catch {
				body = init.body;
			}
		}
		const request: RecordedRequest = {
			url,
			method: init?.method || 'GET',
			headers: new Headers(init?.headers),
			body,
		};
		state.requests.push(request);
		return Promise.resolve(state.handler(request));
	});
	return state.requests;
}

function jsonResponse(data: unknown, status = 200) {
	return new Response(JSON.stringify(data), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});
}

function replayResponse(data: object | null, status = 200) {
	if (status === 404 || !data) return new Response('', { status });
	return jsonResponse({ data }, status);
}

function listResponse(data: object[]) {
	return jsonResponse({ data });
}

async function createSessionCookie(username: string, group: number) {
	const userid = toID(username);
	await tables.users.insert({ userid, username, group });
	const now = time();
	const { insertId } = await tables.sessions.insert({
		userid,
		sid: await bcrypt.hash('secret', 4),
		time: now,
		timeout: now + 3600,
		ip: '127.0.0.1',
	});
	return `sid=${encodeURIComponent(`${username},${insertId},secret`)}`;
}

void suite('Replay-lite replay backend', () => {
	const server = new Server(null);

	void test('replays/features reports capabilities without replay-lite', async t => {
		const oldReplayLite = Config.replayLite;
		t.after(() => { Config.replayLite = oldReplayLite; });

		Config.replayLite = null;
		const response = await server.request('replays/features');
		assert.deepEqual(JSON.parse(response.result), {
			replayLite: false,
			canSearch: true,
			canEdit: true,
		});
		assert.equal(response.context.response.getHeader('Access-Control-Allow-Origin'), '*');
		assert.equal(response.context.response.getHeader('Content-Type'), 'application/json');
	});

	void test('replays/features reports replay-lite capabilities', async t => {
		const oldReplayLite = Config.replayLite;
		t.after(() => { Config.replayLite = oldReplayLite; });

		Config.replayLite = { url: 'http://replay-lite.test', secret: SECRET };
		const response = await server.request('replays/features');
		assert.deepEqual(JSON.parse(response.result), {
			replayLite: true,
			canSearch: true,
			canEdit: true,
		});
	});

	void test('replays/get.json loads a replay from replay-lite', async t => {
		const requests = mockReplayLite(t, () => replayResponse(baseReplay));
		const { result, context } = await server.request('replays/get.json', { id: 'gen9ou-12345' });

		assert.deepEqual(requests.map(request => request.url), ['http://replay-lite.test/view/gen9ou-12345']);
		assert.equal(requests[0].headers.get('x-replay-lite-secret'), SECRET);
		assert.equal(context.response.statusCode, 200);
		assert.equal(context.response.getHeader('Content-Type'), 'application/json');
		assert.equal(context.response.getHeader('Access-Control-Allow-Origin'), '*');
		const replay = JSON.parse(result);
		assert.equal(replay.id, 'gen9ou-12345');
		assert.equal(replay.format, '[Gen 9] OU');
		assert.deepEqual(replay.players, ['Annika', 'Mia']);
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
		const requests = mockReplayLite(t, () => replayResponse({
			...baseReplay,
			private: 1,
			password: 'hunter2',
		}));
		const { result } = await server.request('replays/get.json', { id: 'gen9ou-12345-hunter2pw' });

		assert.deepEqual(requests.map(request => request.url), ['http://replay-lite.test/view/gen9ou-12345-hunter2pw']);
		const replay = JSON.parse(result);
		assert.equal(replay.password, 'hunter2');
		assert.equal(replay.private, 1);
	});

	void test('replays/get.json normalizes missing optional fields', async t => {
		mockReplayLite(t, () => replayResponse({
			id: 'gen9ou-normalize',
			format: '[Gen 9] OU',
			players: '!Annika,Mia',
			log: '|start',
			rating: '',
			private: 1,
			password: '',
		}));
		const { result, context } = await server.request('replays/get.json', { id: 'gen9ou-normalize' });
		assert.equal(context.response.statusCode, 200);
		const replay = JSON.parse(result);
		assert.deepEqual(replay.players, ['Annika', 'Mia']);
		assert.equal(replay.formatid, 'gen9ou');
		assert.equal(replay.rating, null);
		assert.equal(replay.views, 0);
		assert.equal(replay.private, 2);
		assert.equal(replay.password, null);
	});

	void test('replays/get.json returns 404 for missing or malformed ids', async t => {
		const requests = mockReplayLite(t, () => replayResponse(null, 404));
		for (const params of [{ id: 'missing' }, {}]) {
			const { result, context } = await server.request('replays/get.json', params);
			assert.equal(context.response.statusCode, 404);
			assert.equal(result, '');
			assert.equal(context.response.getHeader('Access-Control-Allow-Origin'), '*');
		}
		assert.equal(requests.length, 1);
	});

	void test('replays/get.json rejects mismatched password suffixes', async t => {
		mockReplayLite(t, () => replayResponse(baseReplay));
		const { result, context } = await server.request('replays/get.json', { id: 'gen9ou-12345-wrongpw' });
		assert.equal(context.response.statusCode, 404);
		assert.equal(result, '');
	});

	void test('replays/get.json increments views when countview is passed', async t => {
		const requests = mockReplayLite(t, request => {
			if (request.url.endsWith('/viewcount')) return jsonResponse({ views: 4 });
			return replayResponse(baseReplay);
		});
		const { result, context } = await server.request('replays/get.json', { id: 'gen9ou-12345', countview: '' });
		assert.equal(context.response.statusCode, 200);
		assert.equal(JSON.parse(result).views, 3);
		assert.equal(requests.length, 2);
		assert.equal(requests[1].url, 'http://replay-lite.test/viewcount');
		assert.equal(requests[1].method, 'POST');
		assert.equal(requests[1].headers.get('x-replay-lite-secret'), SECRET);
		assert.equal(requests[1].headers.get('content-type'), 'application/json');
		assert.deepEqual(requests[1].body, { replay_id: 'gen9ou-12345' });
	});

	void test('replays/get.json?manage requires a leader and disables CORS', async t => {
		mockReplayLite(t, () => replayResponse(baseReplay));
		const denied = await server.request('replays/get.json', { id: 'gen9ou-12345', manage: '' });
		assert.equal(denied.result.actionerror, 'Access denied: not logged in as an admin');
		assert.equal(denied.context.response.getHeader('Access-Control-Allow-Origin'), undefined);

		const cookie = await createSessionCookie('ManageLeader', 2);
		const allowed = await server.request('replays/get.json', { id: 'gen9ou-12345', manage: '' }, { cookie });
		assert.equal(allowed.context.response.getHeader('Access-Control-Allow-Origin'), undefined);
		assert.equal(JSON.parse(allowed.result).inputlog, baseReplay.inputlog);
	});

	void test('replays/get.json propagates upstream failures', async t => {
		mockReplayLite(t, () => jsonResponse({ error: 'boom' }, 500));
		await assert.rejects(
			() => server.request('replays/get.json', { id: 'gen9ou-12345' }),
			/Internal Server Error/
		);
	});

	void test('replays/get.log returns the replay log and handles errors', async t => {
		mockReplayLite(t, () => replayResponse(baseReplay));
		const ok = await server.request('replays/get.log', { id: 'gen9ou-12345' });
		assert.equal(ok.result, baseReplay.log);
		assert.equal(ok.context.response.getHeader('Access-Control-Allow-Origin'), '*');

		mockReplayLite(t, () => replayResponse(null, 404));
		const missing = await server.request('replays/get.log', { id: 'missing' });
		assert.equal(missing.context.response.statusCode, 404);
		assert.equal(missing.result, '');
		assert.equal(missing.context.response.getHeader('Access-Control-Allow-Origin'), '*');

		mockReplayLite(t, () => replayResponse(baseReplay));
		const mismatch = await server.request('replays/get.log', { id: 'gen9ou-12345-wrongpw' });
		assert.equal(mismatch.context.response.statusCode, 404);
		assert.equal(mismatch.result, '');

		const empty = await server.request('replays/get.log', {});
		assert.equal(empty.context.response.statusCode, 404);
	});

	void test('replays/get.inputlog enforces inputlog visibility', async t => {
		mockReplayLite(t, () => replayResponse(baseReplay));
		const denied = await server.request('replays/get.inputlog', { id: 'gen9ou-12345' });
		assert.equal(denied.context.response.statusCode, 403);
		assert.match(denied.result, /access denied/);
		assert.equal(denied.context.response.getHeader('Access-Control-Allow-Origin'), '*');

		mockReplayLite(t, () => replayResponse({
			...baseReplay,
			id: 'gen9randombattle-12345',
			formatid: 'gen9randombattle',
		}));
		const allowed = await server.request('replays/get.inputlog', { id: 'gen9randombattle-12345' });
		assert.equal(allowed.context.response.statusCode, 200);
		assert.equal(allowed.result, baseReplay.inputlog);
	});

	void test('replays/get.inputlog handles missing inputlogs, ids and passwords', async t => {
		mockReplayLite(t, () => replayResponse({ ...baseReplay, inputlog: null }));
		const absent = await server.request('replays/get.inputlog', { id: 'gen9ou-12345' });
		assert.equal(absent.context.response.statusCode, 410);
		assert.equal(absent.result, '[inputlog not found]');

		mockReplayLite(t, () => replayResponse(null, 404));
		const missing = await server.request('replays/get.inputlog', { id: 'missing' });
		assert.equal(missing.context.response.statusCode, 404);

		mockReplayLite(t, () => replayResponse(baseReplay));
		const mismatch = await server.request('replays/get.inputlog', { id: 'gen9ou-12345-wrongpw' });
		assert.equal(mismatch.context.response.statusCode, 404);
	});

	void test('replays/get.inputlog?manage requires a leader', async t => {
		mockReplayLite(t, () => replayResponse(baseReplay));
		const denied = await server.request('replays/get.inputlog', { id: 'gen9ou-12345', manage: '' });
		assert.equal(denied.result.actionerror, 'Access denied: not logged in as an admin');
		assert.equal(denied.context.response.getHeader('Access-Control-Allow-Origin'), undefined);

		const cookie = await createSessionCookie('InputlogLeader', 2);
		const allowed = await server.request('replays/get.inputlog', {
			id: 'gen9ou-12345', manage: '',
		}, { cookie });
		assert.equal(allowed.result, baseReplay.inputlog);
		assert.equal(allowed.context.response.getHeader('Access-Control-Allow-Origin'), undefined);
	});

	void test('replays/recent delegates to replay-lite', async t => {
		const requests = mockReplayLite(t, () => listResponse([{
			id: 'gen9ou-12345',
			format: '[Gen 9] OU',
			formatid: 'gen9ou',
			players: ['Annika', 'Mia'],
			uploadtime: 1700000000,
			rating: 1500,
			private: 0,
		}]));
		const { result, context } = await server.request('replays/recent', { before: '1700000000' });
		assert.deepEqual(requests.map(request => request.url), ['http://replay-lite.test/recent?before=1700000000']);
		assert.equal(context.response.getHeader('Access-Control-Allow-Origin'), '*');
		assert.equal(result[0].id, 'gen9ou-12345');
		assert.deepEqual(result[0].players, ['Annika', 'Mia']);
		assert.equal(result[0].password, null);
	});

	void test('replays/search validates queries and delegates to replay-lite', async t => {
		mockReplayLite(t, () => listResponse([{
			id: 'gen9ou-12345',
			format: '[Gen 9] OU',
			formatid: 'gen9ou',
			players: 'Annika,Mia',
			uploadtime: 1700000000,
			rating: 1500,
			private: 0,
		}]));
		for (const [params, error] of [
			[{ sort: 'bad' }, /Sort must be/],
			[{ page: '0' }, /Invalid page number/],
			[{ username: 'a,b,c' }, /Limit 2 usernames/],
			[{ page: '1', before: '100' }, /Cannot set both/],
			[{ contains: 'foo', format: 'gen9ou' }, /Contains can't be combined/],
		] as const) {
			const result = await server.request('replays/search', params);
			assert.match(result.result.actionerror, error);
		}

		const { result, context } = await server.request('replays/search', {
			format: 'gen9ou', username: 'Annika, Mia', page: '2', sort: 'rating',
		});
		assert.equal(context.response.getHeader('Access-Control-Allow-Origin'), '*');
		assert.equal(result[0].id, 'gen9ou-12345');
		assert.deepEqual(result[0].players, ['Annika', 'Mia']);
		assert.equal(result[0].password, null);
	});

	void test('replays/search forwards query parameters to replay-lite', async t => {
		const requests = mockReplayLite(t, () => listResponse([]));
		await server.request('replays/search', {
			format: 'gen9ou', username: 'Annika, Mia', page: '2', sort: 'rating',
		});
		const url = new URL(requests[0].url);
		assert.equal(url.pathname, '/search');
		assert.equal(url.searchParams.get('username'), 'annika,mia');
		assert.equal(url.searchParams.get('format'), 'gen9ou');
		assert.equal(url.searchParams.get('page'), '2');
		assert.equal(url.searchParams.get('sort'), 'rating');
		assert.equal(requests[0].headers.get('x-replay-lite-secret'), SECRET);
	});

	void test('replays/search supports full-log search', async t => {
		const requests = mockReplayLite(t, () => listResponse([{
			id: 'gen9ou-12345',
			format: '[Gen 9] OU',
			players: ['Annika', 'Mia'],
			uploadtime: 1700000000,
			rating: 1500,
			private: 0,
		}]));
		const { result, context } = await server.request('replays/search', { contains: 'Special Move' });
		assert.equal(context.response.getHeader('Access-Control-Allow-Origin'), '*');
		assert.equal(result[0].id, 'gen9ou-12345');
		assert.equal(new URL(requests[0].url).searchParams.get('contains'), 'Special Move');
	});

	void test('replays/search.json delegates and sets JSON content type', async t => {
		mockReplayLite(t, () => listResponse([{
			id: 'gen9ou-12345',
			format: '[Gen 9] OU',
			players: ['Annika', 'Mia'],
			uploadtime: 1700000000,
			rating: 1500,
			private: 0,
		}]));
		const { result, context } = await server.request('replays/search.json', {
			format: 'gen9ou', username: 'Annika',
		});
		assert.equal(context.response.getHeader('Content-Type'), 'application/json');
		assert.equal(context.response.getHeader('Access-Control-Allow-Origin'), '*');
		const parsed = JSON.parse(result);
		assert.equal(parsed[0].id, 'gen9ou-12345');
	});

	void test('replays/search.json supports full-log search', async t => {
		const requests = mockReplayLite(t, () => listResponse([{
			id: 'gen9ou-12345',
			format: '[Gen 9] OU',
			players: ['Annika', 'Mia'],
			uploadtime: 1700000000,
			rating: 1500,
			private: 0,
		}]));
		const { result } = await server.request('replays/search.json', { contains: 'Special Move' });
		assert.equal(JSON.parse(result)[0].id, 'gen9ou-12345');
		assert.equal(new URL(requests[0].url).searchParams.get('contains'), 'Special Move');
	});

	void test('replays/searchprivate requires login and ownership', async t => {
		mockReplayLite(t, () => listResponse([{
			id: 'gen9ou-12345',
			format: '[Gen 9] OU',
			players: ['Owner', 'Mia'],
			uploadtime: 1700000000,
			rating: 1500,
			private: 1,
			password: 'hunter2',
		}]));
		const denied = await server.request('replays/searchprivate', { username: 'Owner' });
		assert.equal(denied.result.actionerror, 'Access denied: You must be logged in.');

		const otherCookie = await createSessionCookie('OtherUser', 1);
		const forbidden = await server.request('replays/searchprivate', {
			username: 'Owner',
		}, { cookie: otherCookie });
		assert.match(forbidden.result.actionerror, /logged in as a username you're searching for/);

		const ownerCookie = await createSessionCookie('Owner', 1);
		const allowed = await server.request('replays/searchprivate', {
			username: 'Owner', format: 'gen9ou', sort: 'rating',
		}, { cookie: ownerCookie });
		assert.equal(allowed.result[0].id, 'gen9ou-12345');
		assert.equal(allowed.result[0].password, 'hunter2');
	});

	void test('replays/searchprivate forwards private flag', async t => {
		const requests = mockReplayLite(t, () => listResponse([]));
		const ownerCookie = await createSessionCookie('PrivateSearchOwner', 1);
		await server.request('replays/searchprivate', {
			username: 'privatesearchowner', format: 'gen9ou',
		}, { cookie: ownerCookie });
		const url = new URL(requests[0].url);
		assert.equal(url.searchParams.get('private'), '1');
		assert.equal(url.searchParams.get('username'), 'privatesearchowner');
		assert.equal(url.searchParams.get('format'), 'gen9ou');
	});

	void test('replays/batch validates ids and delegates to replay-lite', async t => {
		const requests = mockReplayLite(t, () => jsonResponse({
			data: [{ ...baseReplay }],
		}));
		const missing = await server.request('replays/batch', {});
		assert.equal(missing.result.actionerror, 'Invalid batch replay request, must provide ids');
		const tooMany = await server.request('replays/batch', {
			ids: Array.from({ length: 52 }, (_, i) => `id-${i}`).join(','),
		});
		assert.match(tooMany.result.actionerror, /Limit 51 IDs/);

		const { result } = await server.request('replays/batch', { ids: 'gen9ou-12345,missing' });
		assert.equal(requests.length, 1);
		assert.match(requests[0].url, /^http:\/\/replay-lite\.test\/batch\?ids=gen9ou-12345%2Cmissing$/);
		assert.equal(requests[0].headers.get('x-replay-lite-secret'), SECRET);
		assert.equal(result[0].id, 'gen9ou-12345');
		assert.equal(result[0].log, baseReplay.log);
	});

	void test('replays/edit requires a leader and validates parameters', async t => {
		const requests = mockReplayLite(t, () => jsonResponse({
			data: { id: 'gen9ou-12345', private: 1, password: 'newpw' },
		}));
		const denied = await server.request('replays/edit', { id: 'gen9ou-12345', private: '1' });
		assert.equal(denied.result.actionerror, 'Access denied.');
		assert.equal(requests.length, 0);

		const cookie = await createSessionCookie('LeaderEdit', 2);
		for (const [params, error] of [
			[{ id: 'bad id', private: '1' }, /Invalid replay ID/],
			[{ private: '1' }, /No replay ID was provided/],
			[{ id: 'gen9ou-12345', private: '9' }, /Invalid private value/],
		] as const) {
			const result = await server.request('replays/edit', params, { cookie });
			assert.match(result.result.actionerror, error);
		}
		assert.equal(requests.length, 0);

		const { result } = await server.request('replays/edit', {
			id: 'GEN9OU-12345', private: '1',
		}, { cookie });
		assert.deepEqual(result, { password: 'newpw' });
		assert.equal(requests.length, 1);
		assert.equal(requests[0].method, 'POST');
		assert.equal(requests[0].url, 'http://replay-lite.test/edit');
		assert.equal(requests[0].headers.get('x-replay-lite-secret'), SECRET);
		assert.deepEqual(requests[0].body, { id: 'gen9ou-12345', private: 1 });
	});

	void test('replays/edit reports missing replays', async t => {
		mockReplayLite(t, () => new Response('', { status: 404 }));
		const cookie = await createSessionCookie('LeaderEditMissing', 2);
		const result = await server.request('replays/edit', {
			id: 'gen9ou-missing', private: '0',
		}, { cookie });
		assert.equal(result.result.actionerror, 'Replay gen9ou-missing not found.');
	});

	void test('ReplayLite helpers normalize config and replay fields', () => {
		const oldReplayLite = Config.replayLite;
		try {
			Config.replayLite = { url: 'http://replay-lite.test///', secret: 'abc' };
			assert.equal(ReplayLite.enabled, true);
			assert.equal(ReplayLite.baseUrl(), 'http://replay-lite.test');
			assert.deepEqual(ReplayLite.authHeaders(), { 'X-Replay-Lite-Secret': 'abc' });
			assert.equal(ReplayLite.matchesFullid({ id: 'x', password: null }, 'x'), true);
			assert.equal(ReplayLite.matchesFullid({ id: 'x', password: 'pw1' }, 'x-pw1pw'), true);
			assert.equal(ReplayLite.matchesFullid({ id: 'x', password: 'pw1' }, 'x'), false);

			const replay = ReplayLite.normalize({
				id: 123,
				format: '[Gen 9] OU',
				players: '!Annika,Mia',
				rating: '',
				private: 1,
				password: '',
			});
			assert.equal(replay.id, '123');
			assert.equal(replay.formatid, 'gen9ou');
			assert.deepEqual(replay.players, ['Annika', 'Mia']);
			assert.equal(replay.rating, null);
			assert.equal(replay.private, 2);
			assert.equal(replay.password, null);
			assert.equal(replay.log, '');
			assert.equal(replay.inputlog, null);

			const summary = ReplayLite.normalizeSummary({
				id: 'gen9ou-1', format: '[Gen 9] OU', players: ['Annika', 'Mia'], private: 1,
			});
			assert.equal(summary.private, 2);
			assert.equal(summary.password, null);

			Config.replayLite = { url: 'http://replay-lite.test', secret: '' };
			assert.equal(ReplayLite.enabled, false);
			Config.replayLite = null;
			assert.equal(ReplayLite.enabled, false);
		} finally {
			Config.replayLite = oldReplayLite;
		}
	});

	void test('ReplayLite.get handles failures and invalid JSON', async t => {
		mockReplayLite(t, () => jsonResponse({ error: 'boom' }, 500));
		await assert.rejects(() => ReplayLite.get('gen9ou-12345'), /HTTP 500/);

		mockReplayLite(t, () => new Response('not json', { status: 200 }));
		await assert.rejects(() => ReplayLite.get('gen9ou-12345'), /invalid JSON/);

		mockReplayLite(t, () => new Response('', { status: 404 }));
		assert.equal(await ReplayLite.get('gen9ou-12345'), null);
	});
});
