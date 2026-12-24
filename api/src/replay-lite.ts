/**
 * Client for the replay-lite replay backend.
 *
 * Replay-lite exposes authenticated endpoints for reading/listing/searching
 * replays and an upload endpoint used by the Pokemon Showdown server.
 *
 * @license MIT
 */
import { Config } from './config-loader.ts';
import { toID } from './utils.ts';

export interface ReplayLiteReplay {
	id: string;
	format: string;
	formatid: string;
	players: string[];
	log: string;
	inputlog: string | null;
	uploadtime: number;
	views: number;
	rating: number | null;
	private: number;
	password: string | null;
}

export interface ReplayLiteSummary {
	id: string;
	format: string;
	formatid: string;
	players: string[];
	uploadtime: number;
	views: number;
	rating: number | null;
	private: number;
	password: string | null;
}

export interface ReplayLiteSearchOptions {
	usernames?: string[];
	format?: string;
	page?: number;
	before?: number;
	byRating?: boolean;
	isPrivate?: boolean;
	contains?: string;
}

export interface ReplayLiteEditedReplay {
	id: string;
	private: number;
	password: string | null;
}

function normalizePlayers(players: any): string[] {
	if (Array.isArray(players)) return players.map(player => `${player}`);
	return `${players ?? ''}`.split(',').map(player => player.replace(/^!/, ''));
}

function normalizeRating(rating: any): number | null {
	if (rating === null || rating === undefined || rating === '') return null;
	const value = +rating;
	return isNaN(value) ? null : value;
}

export const ReplayLite = new class ReplayLiteT {
	get enabled() {
		return !!Config.replayLite?.url && !!Config.replayLite?.secret;
	}

	baseUrl() {
		const url = Config.replayLite?.url;
		if (!url) return null;
		return url.replace(/\/+$/, '');
	}

	authHeaders(): Record<string, string> {
		const secret = Config.replayLite?.secret;
		return secret ? { 'X-Replay-Lite-Secret': secret } : {};
	}

	/** Replay-lite keys replays by base id plus `-{password}pw` if private. */
	matchesFullid(replay: { id: string, password: string | null }, fullid: string) {
		const expected = replay.id + (replay.password ? `-${replay.password}pw` : '');
		return expected === fullid;
	}

	normalize(replay: any): ReplayLiteReplay {
		const normalized: ReplayLiteReplay = {
			...replay,
			id: `${replay?.id ?? ''}`,
			format: `${replay?.format ?? ''}`,
			formatid: `${replay?.formatid || toID(replay?.format || '')}`,
			players: normalizePlayers(replay?.players),
			log: `${replay?.log ?? ''}`,
			inputlog: replay?.inputlog ?? null,
			uploadtime: +replay?.uploadtime || 0,
			views: +replay?.views || 0,
			rating: normalizeRating(replay?.rating),
			private: +replay?.private || 0,
			password: replay?.password || null,
		};
		if (!normalized.password && normalized.private === 1) normalized.private = 2;
		return normalized;
	}

	normalizeSummary(replay: any): ReplayLiteSummary {
		const normalized: ReplayLiteSummary = {
			...replay,
			id: `${replay?.id ?? ''}`,
			format: `${replay?.format ?? ''}`,
			formatid: `${replay?.formatid || toID(replay?.format || '')}`,
			players: normalizePlayers(replay?.players),
			uploadtime: +replay?.uploadtime || 0,
			views: +replay?.views || 0,
			rating: normalizeRating(replay?.rating),
			private: +replay?.private || 0,
			password: replay?.password || null,
		};
		if (!normalized.password && normalized.private === 1) normalized.private = 2;
		return normalized;
	}

	private async request(path: string, init: RequestInit = {}) {
		const baseUrl = this.baseUrl();
		if (!baseUrl) throw new Error('Replay-lite is not configured.');
		const headers: Record<string, string> = {
			...this.authHeaders(),
			...(init.headers as Record<string, string> | undefined),
		};
		return fetch(`${baseUrl}${path}`, {
			...init,
			headers,
			signal: AbortSignal.timeout(10000),
		});
	}

	private async parseJson(response: Response) {
		if (!response.ok) throw new Error(`Replay-lite returned HTTP ${response.status}`);
		try {
			return await response.json();
		} catch {
			throw new Error(`Replay-lite returned invalid JSON`);
		}
	}

	async get(replayId: string): Promise<ReplayLiteReplay | null> {
		const response = await this.request(`/view/${encodeURIComponent(replayId)}`);
		if (response.status === 404) return null;
		const parsed = await this.parseJson(response) as { data?: unknown } | null;
		const replay = parsed?.data;
		if (!replay || typeof replay !== 'object') return null;
		return this.normalize(replay);
	}

	async incrementView(fullid: string): Promise<number | null> {
		const response = await this.request('/viewcount', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ replay_id: fullid }),
		});
		if (response.status === 404) return null;
		const parsed = await this.parseJson(response) as { views?: unknown } | null;
		return typeof parsed?.views === 'number' ? parsed.views : null;
	}

	private async getList(path: string): Promise<ReplayLiteSummary[]> {
		const response = await this.request(path);
		const parsed = await this.parseJson(response) as { data?: unknown } | null;
		if (!Array.isArray(parsed?.data)) return [];
		return parsed.data.map(item => this.normalizeSummary(item));
	}

	async recent(args?: { before?: number }): Promise<ReplayLiteSummary[]> {
		const query = new URLSearchParams();
		if (args?.before) query.set('before', `${args.before}`);
		const suffix = query.size ? `?${query.toString()}` : '';
		return this.getList(`/recent${suffix}`);
	}

	async fullSearch(term: string): Promise<ReplayLiteSummary[]> {
		return this.search({ contains: term });
	}

	async search(args: ReplayLiteSearchOptions): Promise<ReplayLiteSummary[]> {
		const query = new URLSearchParams();
		if (args.contains !== undefined) {
			query.set('contains', args.contains);
			return this.getList(`/search?${query.toString()}`);
		}
		if (args.usernames?.length) query.set('username', args.usernames.join(','));
		if (args.format) query.set('format', args.format);
		if (args.page) query.set('page', `${args.page}`);
		if (args.before) query.set('before', `${args.before}`);
		if (args.byRating) query.set('sort', 'rating');
		if (args.isPrivate) query.set('private', '1');
		const suffix = query.size ? `?${query.toString()}` : '';
		return this.getList(`/search${suffix}`);
	}

	async batch(ids: string[]): Promise<ReplayLiteReplay[]> {
		const response = await this.request(`/batch?ids=${encodeURIComponent(ids.join(','))}`);
		const parsed = await this.parseJson(response) as { data?: unknown } | null;
		if (!Array.isArray(parsed?.data)) return [];
		return parsed.data.map(item => this.normalize(item));
	}

	async edit(id: string, privateValue: number): Promise<ReplayLiteEditedReplay | null> {
		const response = await this.request('/edit', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ id, private: privateValue }),
		});
		if (response.status === 404) return null;
		const parsed = await this.parseJson(response) as { data?: any } | null;
		const data = parsed?.data;
		if (!data || typeof data !== 'object') return null;
		return {
			id: `${data.id ?? id}`,
			private: +data.private || 0,
			password: data.password || null,
		};
	}
};
