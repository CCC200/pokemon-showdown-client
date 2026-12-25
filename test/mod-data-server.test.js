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
	});
}
