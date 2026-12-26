const assert = require('assert').strict;
const { describe, it } = require('node:test');

window = global;
// battle-dex's bundle expects the global Pokemon class from battle.js
window.Pokemon = class Pokemon {};

require('../play.pokemonshowdown.com/js/battle-dex.js');
window.BattlePokedex = require('../play.pokemonshowdown.com/data/pokedex.js').BattlePokedex;
window.BattleTeambuilderTable = require('../play.pokemonshowdown.com/data/teambuilder-tables.js').BattleTeambuilderTable;

const RESOURCE_PREFIX = 'https://play.pokemonshowdown.com/';

describe('Polished Crystal mod data', () => {
	const dex = Dex.mod('polishedcrystal');

	it('uses gen 9 mechanics with gen 2 graphics', () => {
		assert.equal(dex.gen, 9);
		assert.equal(dex.graphicsGen, 2);
	});

	it('exposes the disabled Tera setting', () => {
		assert.equal(dex.disableTeraTypes, true);
		assert.equal(Dex.disableTeraTypes, false);
		assert.equal(Dex.mod('gen9').disableTeraTypes, false);
	});

	it('exposes the maximum IV setting', () => {
		assert.equal(dex.maxIV, 15);
		assert.equal(Dex.maxIV, 31);
		assert.equal(Dex.mod('gen9').maxIV, 31);
		const config = window.BattleTeambuilderTable.polishedcrystal.teambuilderConfig;
		assert.equal(config.maxIV, 15);
		assert.equal(config.useDVs, undefined);
	});

	it('loads allowlists of only explicitly defined mod data', () => {
		const table = window.BattleTeambuilderTable.polishedcrystal;
		assert.equal(typeof dex.allowedSpecies, 'object');
		assert.equal(typeof dex.allowedItems, 'object');
		assert.equal(typeof dex.allowedMoves, 'object');
		assert.equal(Dex.allowedSpecies, null);
		assert.equal(Dex.allowedItems, null);
		assert.equal(Dex.allowedMoves, null);

		assert.deepEqual(Object.keys(dex.allowedSpecies).sort(), [...table.allowedSpecies].sort());
		assert.deepEqual(Object.keys(dex.allowedItems).sort(), [...table.allowedItems].sort());
		assert.deepEqual(Object.keys(dex.allowedMoves).sort(), [...table.allowedMoves].sort());

		assert.ok(dex.allowedSpecies.arbok);
		assert.ok(dex.allowedSpecies.arbokkanto);
		assert.ok(!dex.allowedSpecies.treecko);

		assert.ok(dex.allowedItems.leftovers);
		assert.ok(dex.allowedItems.armorsuit);
		assert.ok(!dex.allowedItems.potion);

		assert.ok(dex.allowedMoves.tackle);
		assert.ok(dex.allowedMoves.hiddenpowerfairy);
		assert.ok(dex.allowedMoves.highjumpkick);
		assert.ok(!dex.allowedMoves.accelerock);
		assert.ok(!dex.allowedMoves.teatime);
	});

	it('filters generated teambuilder tiers, items, and learnsets', () => {
		const table = window.BattleTeambuilderTable.polishedcrystal;
		assert.ok(table.tiers.includes('arbok'));
		assert.ok(!table.tiers.includes('treecko'));
		assert.ok(table.items.includes('leftovers'));
		assert.ok(!table.items.includes('potion'));

		const learnset = table.learnsets.arbok;
		assert.ok(learnset);
		assert.ok(Object.keys(learnset).length > 0);
		for (const moveid of Object.keys(learnset)) {
			assert.ok(dex.allowedMoves[moveid], `learnset contains disallowed move ${moveid}`);
		}
	});

	it('resolves cosmetic formes with inherited base data', () => {
		const arbokKanto = dex.species.get('Arbok-Kanto');
		assert.equal(arbokKanto.exists, true);
		assert.equal(arbokKanto.isCosmeticForme, true);
		assert.equal(arbokKanto.baseSpecies, 'Arbok');
		assert.equal(arbokKanto.forme, 'Kanto');
		assert.equal(arbokKanto.spriteid, 'arbok-kanto');
		assert.equal(arbokKanto.tier, 'OU');
		assert.deepEqual(arbokKanto.types, ['Poison']);
		assert.equal(arbokKanto.baseStats.atk, 95);
		assert.deepEqual(arbokKanto.abilities, { 0: 'Intimidate', 1: 'Shed Skin', H: 'Unnerve' });

		const pichu = dex.species.get('pichuspikyeared');
		assert.equal(pichu.exists, true);
		assert.equal(pichu.isCosmeticForme, true);
		assert.equal(pichu.forme, 'Spiky-eared');
		assert.equal(pichu.tier, 'LC');
		assert.equal(pichu.isNonstandard, null);
	});

	it('resolves new non-cosmetic formes', () => {
		const mewtwo = dex.species.get('Mewtwo-Armored');
		assert.equal(mewtwo.exists, true);
		assert.equal(mewtwo.baseSpecies, 'Mewtwo');
		assert.equal(mewtwo.forme, 'Armored');
		assert.equal(mewtwo.spriteid, 'mewtwo-armored');
		assert.equal(mewtwo.tier, 'Uber');
		assert.deepEqual(mewtwo.types, ['Psychic', 'Steel']);
	});

	it('uses client-hosted mod sprites for battle sprites', () => {
		const sprite = Dex.getSpriteData('Arbok-Kanto', true, { gen: 2, dex });
		assert.equal(sprite.url, 'sprites/polishedcrystal/front/arbokkanto.png');
		assert.equal(sprite.gen, 2);
		assert.equal(sprite.w, 192);
		assert.equal(sprite.h, 192);

		const shiny = Dex.getSpriteData('Arbok-Kanto', true, { gen: 2, dex, shiny: true });
		assert.equal(shiny.url, 'sprites/polishedcrystal/front-shiny/arbokkanto.png');

		const back = Dex.getSpriteData('Arbok-Kanto', false, { gen: 2, dex });
		assert.equal(back.url, 'sprites/polishedcrystal/back/arbokkanto.png');

		const officialForme = Dex.getSpriteData('Arcanine-Hisui', true, { gen: 2, dex });
		assert.equal(officialForme.url, 'sprites/polishedcrystal/front/arcanine-hisui.png');
	});

	it('falls back to official sprites for species without mod sprites', () => {
		const fallbackName = ['Darmanitan', 'Toxapex'].find(name => {
			const species = dex.species.get(name);
			return species.exists && !dex.sprites.front[species.spriteid] && !dex.sprites.front[species.id];
		});
		assert.ok(fallbackName, 'expected at least one species without mod sprites');
		const sprite = Dex.getSpriteData(fallbackName, true, { gen: 2, dex });
		assert.equal(sprite.url, `${RESOURCE_PREFIX}sprites/gen5/${fallbackName.toLowerCase()}.png`);
	});

	it('uses mod icons with fallback to the official icon sheet', () => {
		const arbokIcon = Dex.getPokemonIcon('Arbok-Kanto', false, dex);
		assert.equal(arbokIcon, 'background:transparent url(sprites/polishedcrystal/icons/arbokkanto.png) no-repeat scroll 0px 0px');

		const mewtwoIcon = Dex.getPokemonIcon({ species: 'Mewtwo-Armored' }, false, dex);
		assert.equal(mewtwoIcon, 'background:transparent url(sprites/polishedcrystal/icons/mewtwoarmored.png) no-repeat scroll 0px 0px');

		const sheetIcon = Dex.getPokemonIcon('Abra', false, dex);
		assert.match(sheetIcon, /sprites\/pokemonicons-sheet\.png/);
		assert.ok(sheetIcon.includes(RESOURCE_PREFIX));
	});

	it('uses mod sprites in the teambuilder', () => {
		const data = Dex.getTeambuilderSpriteData({ species: 'Arbok-Kanto' }, dex);
		assert.equal(data.spriteid, 'arbokkanto');
		assert.equal(data.spriteDir, 'sprites/polishedcrystal/front');
		assert.equal(data.pixelated, true);
		assert.equal(data.local, true);

		const normal = Dex.getTeambuilderSprite({ species: 'Arbok-Kanto' }, dex);
		assert.equal(normal, 'background-image:url(sprites/polishedcrystal/front/arbokkanto.png);background-position:10px 5px;background-repeat:no-repeat;');

		const shiny = Dex.getTeambuilderSprite({ species: 'Arbok-Kanto', shiny: true }, dex);
		assert.equal(shiny, 'background-image:url(sprites/polishedcrystal/front-shiny/arbokkanto.png);background-position:10px 5px;background-repeat:no-repeat;');

		const fallbackName = ['Darmanitan', 'Toxapex'].find(name => {
			const species = dex.species.get(name);
			return species.exists && !dex.sprites.front[species.spriteid] && !dex.sprites.front[species.id];
		});
		assert.ok(fallbackName);
		const official = Dex.getTeambuilderSprite({ species: fallbackName }, dex);
		assert.equal(official, `background-image:url(${RESOURCE_PREFIX}sprites/gen5/${fallbackName.toLowerCase()}.png);background-position:10px 5px;background-repeat:no-repeat;`);
	});

	it('keeps official sprites for other mods and base Dex', () => {
		const base = Dex.getSpriteData('Arbok', true, { gen: 9 });
		assert.equal(base.url, `${RESOURCE_PREFIX}sprites/gen5/arbok.png`);
		const gen2 = Dex.forGen(2);
		const gen2Sprite = Dex.getSpriteData('Arbok', true, { gen: 2, dex: gen2 });
		assert.equal(gen2Sprite.url, `${RESOURCE_PREFIX}sprites/gen2/arbok.png`);
		assert.equal(gen2.graphicsGen, 2);
	});
});

describe('Polished Crystal Hidden Power', () => {
	const dex = Dex.mod('polishedcrystal');
	const maxDVs = { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 };

	it('exposes the DV Hidden Power setting', () => {
		assert.equal(dex.hiddenPowerDVs, true);
		assert.equal(Dex.hiddenPowerDVs, false);
		assert.equal(Dex.mod('gen9').hiddenPowerDVs, false);
		assert.equal(window.BattleTeambuilderTable.polishedcrystal.teambuilderConfig.hiddenPowerDVs, true);
	});

	it('derives the type from DV parity', () => {
		// b = %00fedcba (SpD, SpA, Spe, Def, Atk, HP); all six odd is Fairy
		assert.equal(dex.hiddenPowerTypeFromDVs(maxDVs), 'Fairy');
		assert.equal(dex.hiddenPowerTypeFromDVs({ ...maxDVs, hp: 0 }), 'Dark');
		assert.equal(dex.hiddenPowerTypeFromDVs({ ...maxDVs, atk: 0 }), 'Dark');
		assert.equal(dex.hiddenPowerTypeFromDVs({ ...maxDVs, def: 0 }), 'Dragon');
		assert.equal(dex.hiddenPowerTypeFromDVs({ ...maxDVs, spe: 0 }), 'Ice');
		assert.equal(dex.hiddenPowerTypeFromDVs({ ...maxDVs, spa: 0 }), 'Electric');
		assert.equal(dex.hiddenPowerTypeFromDVs({ ...maxDVs, spd: 0 }), 'Steel');
		assert.equal(dex.hiddenPowerTypeFromDVs({ ...maxDVs, atk: 0, spe: 0 }), 'Ice');
		assert.equal(dex.hiddenPowerTypeFromDVs({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }), 'Fighting');
	});

	it('treats a DV at the cap as either parity', () => {
		// maxed DVs can be Hyper Trained from any DV, which never changes the type
		for (const hpType of ['Fairy', 'Dark', 'Ice', 'Grass', 'Fighting']) {
			assert.ok(dex.hiddenPowerIVsMatch(hpType, maxDVs), hpType);
		}
		assert.equal(dex.hiddenPowerIVsMatch('Grass', { ...maxDVs, spe: 0 }), false);
		assert.equal(dex.hiddenPowerIVsMatch('Ice', { ...maxDVs, spe: 0 }), true);
		assert.equal(dex.hiddenPowerIVsMatch('Fairy', { ...maxDVs, atk: 0 }), false);
		assert.equal(dex.hiddenPowerIVsMatch('Ice', { ...maxDVs, atk: 0 }), true);
		assert.equal(dex.hiddenPowerIVsMatch('Dark', { ...maxDVs, hp: 13, atk: 13 }), false);
		assert.equal(dex.hiddenPowerIVsMatch('Dark', { ...maxDVs, hp: 13 }), true);
	});

	it('moves only the DVs a Hidden Power type needs', () => {
		assert.deepEqual(dex.hiddenPowerDVFix('Grass', maxDVs), maxDVs);
		assert.deepEqual(dex.hiddenPowerDVFix('Grass', { ...maxDVs, spe: 0 }), { ...maxDVs, spe: 1 });
		assert.deepEqual(dex.hiddenPowerDVFix('Ice', { ...maxDVs, spe: 1 }), { ...maxDVs, spe: 0 });
		assert.deepEqual(dex.hiddenPowerDVFix('Fairy', { ...maxDVs, atk: 0 }), { ...maxDVs, atk: 1 });
		assert.deepEqual(dex.hiddenPowerDVFix('Dark', { ...maxDVs, hp: 13, atk: 13 }), { ...maxDVs, hp: 12, atk: 13 });
	});

	it('picks low DVs that still give the type', () => {
		assert.deepEqual(dex.hiddenPowerDVSpread('Ice'), maxDVs);
		assert.deepEqual(dex.hiddenPowerDVSpread('Ice', true, true), { ...maxDVs, atk: 0, spe: 0 });
		assert.deepEqual(dex.hiddenPowerDVSpread('Grass', true, true), { ...maxDVs, atk: 0, spe: 1 });
		assert.deepEqual(dex.hiddenPowerDVSpread('Fairy', true, true), { ...maxDVs, atk: 1, spe: 1 });
	});
});
