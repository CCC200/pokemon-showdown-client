<?php

/**
 * Replay-lite config for the legacy PHP replay viewer pages
 * (`replay.pokemonshowdown.com/index.php` and `replay.log.php`).
 *
 * Copy this file to `config/replay-lite.inc.php` and set `url` to the base
 * URL of your replay-lite server.
 *
 * Note: the API server is configured separately via `config/apiserver.mjs`.
 */
$config_replay_lite = [
	'url' => 'http://127.0.0.1:5000',
];
