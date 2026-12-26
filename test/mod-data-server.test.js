const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');

const serverModules = {
	dex: path.resolve(__dirname, '../caches/pokemon-showdown/dist/sim/dex.js'),
	teamValidator: path.resolve(__dirname, '../caches/pokemon-showdown/dist/sim/team-validator.js'),
};
const skip = !fs.existsSync(serverModules.dex) || !fs.existsSync(serverModules.teamValidator);

if (skip) {
	describe('Polished Crystal server validation', { skip: 'server checkout not built' }, () => {
		it('is skipped', () => {});
	});
} else {
	const { Dex } = require(serverModules.dex);
	const { TeamValidator } = require(serverModules.teamValidator);
	Dex.includeData();
	const dex = Dex.mod('polishedcrystal');
	const validator = new TeamValidator(dex.formats.get('gen9polishedcrystalou'));
	const baseSet = () => ({
		name: '', species: 'Arbok', item: '', ability: 'Intimidate', moves: ['Tackle'],
		nature: 'Serious', evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
		ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
		level: 100,
	});
	const getProblems = set => validator.validateSet(set, {}) || [];

	describe('Polished Crystal server validation', () => {
		it('accepts explicitly defined species, items, and moves', () => {
			const problems = getProblems({ ...baseSet(), item: 'Leftovers' });
			assert.ok(!problems.some(problem => problem.includes('is not available') || problem.includes('is not an available')));
		});

		it('rejects inherited species, including battle-only formes', () => {
			assert.deepEqual(getProblems({ ...baseSet(), species: 'Treecko' }), [
				'The Pokemon "Treecko" is not available in this mod.',
			]);
			assert.deepEqual(getProblems({ ...baseSet(), species: 'Venusaur-Mega' }), [
				'The Pokemon "Venusaur-Mega" is not available in this mod.',
			]);
			assert.deepEqual(getProblems({ ...baseSet(), species: 'Rayquaza-Mega' }), [
				'The Pokemon "Rayquaza-Mega" is not available in this mod.',
			]);
		});

		it('rejects inherited items and moves', () => {
			assert.deepEqual(getProblems({ ...baseSet(), item: 'Ability Shield' }), [
				'"Ability Shield" is not an available item in this mod.',
			]);
			assert.deepEqual(getProblems({ ...baseSet(), moves: ['10,000,000 Volt Thunderbolt'] }), [
				'"10,000,000 Volt Thunderbolt" is not an available move in this mod.',
			]);
		});

		it('allows explicitly defined move aliases', () => {
			const problems = getProblems({ ...baseSet(), moves: ['High Jump Kick'] });
			assert.ok(!problems.some(problem => problem.includes('is not an available move')));
		});

		it('ignores Tera types when disabled', () => {
			const set = { ...baseSet(), teraType: 'Flying' };
			const problems = getProblems(set);
			assert.equal(set.teraType, undefined);
			assert.ok(!problems.some(problem => /terastal|tera type/i.test(problem)));
		});

		it('rejects IVs above the configured maximum', () => {
			const set = { ...baseSet(), ivs: { ...baseSet().ivs, atk: 16 } };
			assert.ok(getProblems(set).includes(
				"Arbok's Atk IV is above 15. Please set its value to 15 or lower."
			));

			const allowed = { ...baseSet(), ivs: { ...baseSet().ivs, atk: 15 } };
			assert.ok(!getProblems(allowed).some(problem => problem.includes('IV is above')));

			const defaulted = { ...baseSet() };
			delete defaulted.ivs;
			assert.ok(!getProblems(defaulted).some(problem => problem.includes('IV is above')));
		});

		it('exposes the maximum IV setting', () => {
			assert.equal(dex.maxIV, 15);
			assert.equal(Dex.mod('gen9').maxIV, 31);
		});

		it('disables Tera in battles without a Terastal Clause rule', () => {
			const common = require('../caches/pokemon-showdown/test/common');
			const battle = common.mod('polishedcrystal').createBattle(
				{ formatid: 'gen9polishedcrystalou' },
				[[{ ...baseSet(), item: 'Leftovers', teraType: 'Flying' }], [{ ...baseSet(), item: 'Leftovers' }]]
			);
			assert.equal(battle.ruleTable.has('terastalclause'), false);
			assert.equal(battle.ruleTable.has('megarayquazaclause'), false);
			const pokemon = battle.p1.pokemon[0];
			assert.equal(pokemon.canTerastallize, null);
			assert.equal(pokemon.teraType, 'Flying');
			const switchData = pokemon.getSwitchRequestData();
			assert.equal(switchData.teraType, undefined);
			assert.equal(switchData.terastallized, undefined);
			assert.equal(battle.actions.canTerastallize(pokemon), null);
			battle.actions.terastallize(pokemon);
			assert.equal(pokemon.terastallized, undefined);
			assert.equal(battle.p1.activeRequest.active[0].canTerastallize, undefined);
			assert.equal(battle.p1.activeRequest.side.pokemon[0].teraType, undefined);
		});

		const conversionBattle = () => {
			const common = require('../caches/pokemon-showdown/test/common');
			return common.mod('polishedcrystal').createBattle(
				{ formatid: 'gen9polishedcrystalou' },
				[
					[{ ...baseSet(), species: 'Arbok', moves: ['conversion', 'flamethrower', 'tackle'] }],
					[{ ...baseSet() }],
				]
			);
		};

		it('prompts mid-move for Conversion and changes type to the chosen move', () => {
			const battle = conversionBattle();
			battle.makeChoices('move conversion', 'move 1');
			assert.equal(battle.requestState, 'conversion');
			assert(battle.log.some(line => line.startsWith('|move|p1a') && line.includes('|Conversion|')));

			const request = battle.p1.activeRequest;
			assert.equal(request.conversion.index, 0);
			assert.deepEqual(
				request.conversion.moves.map(move => [move.id, move.type]),
				[['flamethrower', 'Fire'], ['tackle', 'Normal']]
			);
			assert.equal(battle.p2.activeRequest.wait, true);
			assert.equal(battle.p1.requestState, 'conversion');
			assert.equal(battle.p2.requestState, '');

			battle.choose('p1', 'move 1');
			assert.deepEqual(battle.p1.pokemon[0].types, ['Fire']);
			assert(battle.log.some(line => line.startsWith('|-start|p1a') && line.includes('|typechange|Fire')));
			assert.equal(battle.requestState, 'move');
			assert.equal(battle.p1.activeRequest.conversion, undefined);
		});

		it('fails Conversion when Conversion is the user\'s only move', () => {
			const common = require('../caches/pokemon-showdown/test/common');
			const battle = common.mod('polishedcrystal').createBattle(
				{ formatid: 'gen9polishedcrystalou' },
				[
					[{ ...baseSet(), species: 'Arbok', moves: ['conversion'] }],
					[{ ...baseSet() }],
				]
			);
			battle.makeChoices('move conversion', 'move 1');
			assert.equal(battle.requestState, 'move');
			assert(battle.log.some(line => line.startsWith('|-fail|p1a')));
			assert(!battle.log.some(line => line.includes('typechange')));
			assert.deepEqual(battle.p1.pokemon[0].types, ['Poison']);
		});

		it('auto-chooses the first other move for Conversion', () => {
			const battle = conversionBattle();
			battle.makeChoices('move conversion', 'move 1');
			assert.equal(battle.requestState, 'conversion');
			battle.makeChoices();
			assert.deepEqual(battle.p1.pokemon[0].types, ['Fire']);
		});

		it('serializes and restores a pending Conversion request', () => {
			const { State } = require('../caches/pokemon-showdown/dist/sim/state');
			const battle = conversionBattle();
			battle.makeChoices('move conversion', 'move 1');
			assert.equal(battle.requestState, 'conversion');

			const restored = State.deserializeBattle(JSON.stringify(battle.toJSON()));
			assert.equal(restored.requestState, 'conversion');
			assert.equal(restored.p1.requestState, 'conversion');
			assert.equal(restored.p1.activeRequest.conversion.index, 0);
			assert.deepEqual(
				restored.p1.activeRequest.conversion.moves.map(move => [move.id, move.type]),
				[['flamethrower', 'Fire'], ['tackle', 'Normal']]
			);
			restored.choose('p1', 'move 2');
			assert.deepEqual(restored.p1.pokemon[0].types, ['Normal']);
		});

		it('immediately copies Berserk Gene\'s Attack boost with Mirror Herb on switch-in', () => {
			const common = require('../caches/pokemon-showdown/test/common');
			const battle = common.mod('polishedcrystal').createBattle(
				{ formatid: 'gen9polishedcrystalou' },
				[
					[{ ...baseSet(), species: 'Snorlax', item: 'Mirror Herb', ability: 'Immunity', moves: ['sleeptalk'] }],
					[{ ...baseSet(), species: 'Tauros', item: 'Berserk Gene', ability: 'Anger Point', moves: ['sleeptalk'] }],
				]
			);
			const snorlax = battle.p1.active[0];
			const tauros = battle.p2.active[0];
			assert.equal(tauros.boosts.atk, 2);
			assert.equal(tauros.item, '');
			assert(tauros.volatiles.confusion);
			assert.equal(snorlax.boosts.atk, 2);
			assert.equal(snorlax.item, '');

			const berserkGeneIndex = battle.log.findIndex(
				line => line.startsWith('|-boost|p2a') && line.includes('Berserk Gene')
			);
			const mirrorHerbIndex = battle.log.findIndex(
				line => line.startsWith('|-enditem|p1a') && line.includes('Mirror Herb')
			);
			const firstTurnIndex = battle.log.indexOf('|turn|1');
			assert(berserkGeneIndex > -1 && berserkGeneIndex < mirrorHerbIndex);
			assert(mirrorHerbIndex < firstTurnIndex);
			battle.destroy();
		});

		it('immediately copies a Berserk Gene boost when the opponent switches in mid-battle', () => {
			const common = require('../caches/pokemon-showdown/test/common');
			const battle = common.mod('polishedcrystal').createBattle(
				{ formatid: 'gen9polishedcrystalou' },
				[
					[
						{ ...baseSet(), species: 'Snorlax', item: 'Mirror Herb', ability: 'Immunity', moves: ['sleeptalk'] },
						{ ...baseSet(), ability: 'Shed Skin' },
					],
					[
						{ ...baseSet() },
						{ ...baseSet(), species: 'Tauros', item: 'Berserk Gene', ability: 'Anger Point' },
					],
				]
			);
			const snorlax = battle.p1.active[0];
			assert.equal(snorlax.boosts.atk, -1);
			assert.equal(snorlax.item, 'mirrorherb');

			battle.makeChoices('move sleeptalk', 'switch 2');
			assert.equal(snorlax.boosts.atk, 1);
			assert.equal(snorlax.item, '');
			assert.equal(battle.p2.active[0].boosts.atk, 2);
			assert.equal(battle.p2.active[0].item, '');

			const switchIndex = battle.log.findIndex(line => line.startsWith('|switch|p2a: Tauros'));
			const mirrorHerbIndex = battle.log.findIndex(
				line => line.startsWith('|-enditem|p1a') && line.includes('Mirror Herb')
			);
			const moveIndex = battle.log.findIndex(line => line.startsWith('|move|p1a'));
			assert(switchIndex > -1 && switchIndex < mirrorHerbIndex);
			assert(mirrorHerbIndex < moveIndex);
			battle.destroy();
		});
	});
}
