const assert = require('assert').strict;
const { describe, it } = require('node:test');

global.ConsoleRoom = { extend: proto => proto };
global.Popup = { extend: proto => proto };
global.jQuery = function () {};
global.BattleLog = { escapeHTML: text => `${text}` };
global.Storage = { prefs: () => false };

const BattleRoom = require('../play.pokemonshowdown.com/js/oldclient/client-battle.js').BattleRoom;

function createBattleRoom() {
	const room = Object.create(BattleRoom);
	room.choice = undefined;
	room.controlsShown = false;
	room.finalDecision = false;
	room.finalDecisionMove = false;
	room.finalDecisionSwitch = false;
	room.autoTimerActivated = true;
	room.controlsHTML = '';
	room.notifications = [];
	room.sent = [];
	room.$controls = {
		html(contents) {
			room.controlsHTML = contents;
		},
	};
	room.battle = {
		myPokemon: [{
			name: 'Porygon2',
			speciesForme: 'Porygon2',
			ident: 'p1: Porygon2',
			hp: 100,
			maxhp: 100,
		}],
		mySide: { sideid: 'p1', pokemon: [] },
		nearSide: { name: 'Player', active: [{}], sideid: 'p1' },
		farSide: { name: 'Opponent', active: [{}] },
		hardcoreMode: false,
		gameType: 'singles',
	};
	room.getTimerHTML = () => '<button class="timerbutton">Timer</button>';
	room.updateControls = () => {};
	room.updateSide = () => {};
	room.updateSideLocation = () => {};
	room.notify = (...args) => {
		room.notifications.push(args);
	};
	room.sendDecision = decision => {
		room.sent.push(decision);
	};
	room.closeNotification = () => {};
	room.tooltips = { hideTooltip() {} };
	room.$ = () => [];
	return room;
}

function conversionRequest() {
	return {
		rqid: 7,
		side: {
			name: 'Player',
			id: 'p1',
			pokemon: [{
				name: 'Porygon2',
				speciesForme: 'Porygon2',
				ident: 'p1: Porygon2',
			}],
		},
		conversion: {
			index: 0,
			moves: [
				{ name: 'Flamethrower', id: 'flamethrower', type: 'Fire', pp: 24, maxpp: 24 },
				{ name: 'Ice Beam', id: 'icebeam', type: 'Ice', pp: 16, maxpp: 16 },
			],
		},
	};
}

describe('Old client Conversion requests', () => {
	it('should prompt for a move and let the player choose it', () => {
		const room = createBattleRoom();
		const request = conversionRequest();

		room.receiveRequest(request);
		assert.equal(request.requestType, 'conversion');
		assert.equal(request.rqid, 7);

		room.updateControlsForPlayer();
		assert.match(room.controlsHTML, /Which move should <strong>Porygon2<\/strong> convert into\?/);
		assert.match(room.controlsHTML, /name="chooseMove" value="1"[^>]*data-target="self"/);
		assert.match(room.controlsHTML, /name="chooseMove" value="2"[^>]*data-target="self"/);
		assert.match(room.controlsHTML, /class="movebutton type-Fire has-tooltip"[^>]*>Flamethrower/);
		assert.match(room.controlsHTML, /class="movebutton type-Ice has-tooltip"[^>]*>Ice Beam/);
		assert.match(room.controlsHTML, /24\/24/);

		room.chooseMove('2', { getAttribute: () => 'self' });
		assert.deepEqual(room.sent, [['move 2']]);
		assert.match(room.controlsHTML, /Porygon2 will convert into the Ice type\./);
	});
});
