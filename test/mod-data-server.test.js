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
	});
}
