/** @jsx preact.h */
import preact from '../../play.pokemonshowdown.com/js/lib/preact';
import { StickyPaneRouter, StickyPanes } from '../../play.pokemonshowdown.com/src/sticky-panes.tsx';
import { Net } from '../../play.pokemonshowdown.com/src/utils.ts';
import { BattlePanel } from './replays-battle.tsx';
import { SearchPanel } from './replays-index.tsx';
declare const Config: any;

export interface ReplayFeatures {
	replayLite: boolean;
	canSearch: boolean;
	canEdit: boolean;
}

export const PSRouter = new class extends StickyPaneRouter {
	override readonly gap = 10;
	override hashRoutes = !!Net.defaultRoute;
	baseLoc = this.hashRoutes ? location.href.split('#')[0] + '#' : new URL('.', location.href).href;

	override route(url: URL) {
		if (this.hashRoutes && url.href + '#' === this.baseLoc) return { left: '' };
		if (!url.href.startsWith(this.baseLoc)) return null;
		const loc = url.href.slice(this.baseLoc.length);
		if (!loc || loc.startsWith('?')) return { left: loc };
		if (/[/.#]/.test(loc.split('?')[0])) return null;
		return { right: loc };
	}
	href(loc: string | null) {
		if (this.hashRoutes) return '#' + (loc || '');
		return loc?.startsWith('?') ? './' + loc : loc || '.';
	}
	replace(loc: string, options?: { openPane?: boolean }) {
		this.go(new URL(this.href(loc), location.href), 'replace', options);
	}
	override splitMinWidths(): [number, number] {
		return [320, 970];
	}
};

export class PSReplays extends preact.Component {
	subscription = PSRouter.subscribe(() => this.forceUpdate(PSRouter.applyScroll));
	static darkMode: 'dark' | 'light' | 'auto' = 'auto';
	user: { name: string, isLeader: boolean } | null = null;
	features: ReplayFeatures = { replayLite: false, canSearch: true, canEdit: true };
	static updateDarkMode() {
		let dark = this.darkMode === 'dark' ? 'dark' : '';
		if (this.darkMode === 'auto') {
			dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : '';
		}
		document.documentElement.className = dark;
	}
	override componentDidMount() {
		// load custom colors from loginserver
		Net(`https://${Config.routes.client}/config/colors.json`).get().then(response => {
			const data = JSON.parse(response);
			Object.assign(Config.customcolors, data);
		});
		if (!Net.defaultRoute) Net(`/api/replays/check-login`).get().then(result => {
			if (!result.startsWith(']')) return;
			const [name, isLeader] = result.slice(1).split(',');
			this.user = name ? { name, isLeader: !!isLeader } : null;
			this.forceUpdate();
		});
		Net(`/api/replays/features`).get().then(result => {
			let data: Partial<ReplayFeatures>;
			try {
				if (result.startsWith(']')) result = result.slice(1);
				data = JSON.parse(result);
			} catch {
				return;
			}
			if (!data || typeof data !== 'object') return;
			this.features = {
				replayLite: !!data.replayLite,
				canSearch: data.canSearch !== false,
				canEdit: data.canEdit !== false,
			};
			this.forceUpdate();
		}).catch(() => {});
	}
	override componentWillUnmount() {
		this.subscription.unsubscribe();
	}
	override render() {
		return <StickyPanes router={PSRouter}>
			{PSRouter.showingLeft() && <SearchPanel loc={PSRouter.leftLoc!} user={this.user} features={this.features} />}
			{PSRouter.showingRight() && <BattlePanel loc={PSRouter.rightLoc!} user={this.user} features={this.features} />}
		</StickyPanes>;
	}
}

PSRouter.start();
preact.render(<PSReplays />, PSRouter.main);

if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
	document.documentElement.className = 'dark';
}
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', event => {
	if (PSReplays.darkMode === 'auto') document.documentElement.className = event.matches ? "dark" : "";
});
