const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const vm = require('vm');

window = global;
window.Pokemon = class Pokemon {};
require('../play.pokemonshowdown.com/js/battle-dex.js');
window.BattlePokedex = require('../play.pokemonshowdown.com/data/pokedex.js').BattlePokedex;
window.BattleTeambuilderTable = require('../play.pokemonshowdown.com/data/teambuilder-tables.js').BattleTeambuilderTable;
window.BattleMovedex = require('../play.pokemonshowdown.com/data/moves.js').BattleMovedex;
window.BattleItems = require('../play.pokemonshowdown.com/data/items.js').BattleItems;
window.BattleAbilities = require('../play.pokemonshowdown.com/data/abilities.js').BattleAbilities;
window.BattleLearnsets = require('../play.pokemonshowdown.com/data/learnsets.js').BattleLearnsets;
window.BattleAliases = require('../play.pokemonshowdown.com/data/aliases.js').BattleAliases;
const searchIndex = require('../play.pokemonshowdown.com/data/search-index.js');
window.BattleSearchIndex = searchIndex.BattleSearchIndex;
window.BattleSearchIndexOffset = searchIndex.BattleSearchIndexOffset;

const searchPath = path.resolve(__dirname, '../play.pokemonshowdown.com/js/battle-dex-search.js');
const DexSearch = vm.runInThisContext(
	`${fs.readFileSync(searchPath, 'utf8')}\nDexSearch;`,
	{ filename: searchPath }
);

const format = 'gen9polishedcrystalou';

describe('Polished Crystal teambuilder search', () => {
	it('filters inherited species and moves from text and default results', () => {
		const pokemonSearch = new DexSearch('pokemon', format);
		pokemonSearch.find('treecko');
		assert.ok(!pokemonSearch.results.some(([type, id]) => type === 'pokemon' && id === 'treecko'));
		pokemonSearch.find('arbok');
		assert.ok(pokemonSearch.results.some(([type, id]) => type === 'pokemon' && id === 'arbok'));
		pokemonSearch.find('');
		assert.ok(!pokemonSearch.results.some(([type, id]) => type === 'pokemon' && id === 'treecko'));

		const moveSearch = new DexSearch('move', format);
		moveSearch.find('accelerock');
		assert.ok(!moveSearch.results.some(([type, id]) => type === 'move' && id === 'accelerock'));
		moveSearch.find('highjumpkick');
		assert.ok(moveSearch.results.some(([type, id]) => type === 'move' && id === 'highjumpkick'));
		moveSearch.find('');
		assert.ok(!moveSearch.results.some(([type, id]) => type === 'move' && id === 'accelerock'));
		assert.ok(moveSearch.results.some(([type, id]) => type === 'move' && id === 'tackle'));
	});

	it('filters inherited items from text and default results', () => {
		const itemSearch = new DexSearch('item', format);
		itemSearch.find('potion');
		assert.ok(!itemSearch.results.some(([type, id]) => type === 'item' && id === 'potion'));
		itemSearch.find('leftovers');
		assert.ok(itemSearch.results.some(([type, id]) => type === 'item' && id === 'leftovers'));
		itemSearch.find('');
		assert.ok(!itemSearch.results.some(([type, id]) => type === 'item' && id === 'potion'));
		assert.ok(itemSearch.results.some(([type, id]) => type === 'item' && id === 'armorsuit'));
	});
});
