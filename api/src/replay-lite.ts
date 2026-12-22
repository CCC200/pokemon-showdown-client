/**
 * Client for the replay-lite replay backend.
 *
 * Replay-lite exposes:
 *   `GET /view/<replay_id>` -> `{"data": replay}`
 *   `POST /upload` (server-only; the Pokemon Showdown server handles uploads)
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

export const ReplayLite = new class ReplayLiteT {
	get enabled() {
		return !!Config.replayLite?.url;
	}

	baseUrl() {
		const url = Config.replayLite?.url;
		if (!url) return null;
		return url.replace(/\/+$/, '');
	}

	/** Replay-lite keys replays by `id` plus `-{password}pw` if private. */
	matchesFullid(replay: ReplayLiteReplay, fullid: string) {
		const expected = replay.id + (replay.password ? `-${replay.password}pw` : '');
		return expected === fullid;
	}

	normalize(replay: any): ReplayLiteReplay {
		const players = Array.isArray(replay?.players) ?
			replay.players.map((player: any) => `${player}`) :
			`${replay?.players ?? ''}`.split(',').map((player: string) => player.replace(/^!/, ''));
		const rating = replay?.rating === null || replay?.rating === undefined || replay?.rating === '' ?
			null : +replay.rating;
		const normalized: ReplayLiteReplay = {
			...replay,
			id: `${replay?.id ?? ''}`,
			format: `${replay?.format ?? ''}`,
			formatid: `${replay?.formatid || toID(replay?.format || '')}`,
			players,
			log: `${replay?.log ?? ''}`,
			inputlog: replay?.inputlog ?? null,
			uploadtime: +replay?.uploadtime || 0,
			views: +replay?.views || 0,
			rating: rating !== null && !isNaN(rating) ? rating : null,
			private: +replay?.private || 0,
			password: replay?.password ?? null,
		};
		if (!normalized.password && normalized.private === 1) normalized.private = 2;
		return normalized;
	}

	async get(replayId: string): Promise<ReplayLiteReplay | null> {
		const baseUrl = this.baseUrl();
		if (!baseUrl) return null;

		const response = await fetch(`${baseUrl}/view/${encodeURIComponent(replayId)}`, {
			signal: AbortSignal.timeout(10000),
		});
		if (response.status === 404) return null;
		if (!response.ok) {
			throw new Error(`Replay-lite returned HTTP ${response.status}`);
		}
		const parsed = await response.json() as { data?: unknown } | null;
		const replay = parsed?.data;
		if (!replay || typeof replay !== 'object') return null;
		return this.normalize(replay);
	}
};
