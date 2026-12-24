<?php

/**
 * Replay-lite config for the legacy PHP replay viewer pages
 * (`replay.pokemonshowdown.com/index.php` and `replay.log.php`).
 *
 * Copy this file to `config/replay-lite.inc.php`, then set `url` and `secret`
 * (`secret` must match replay-lite's `secret.txt`).
 *
 * Note: the API server is configured separately via `config/apiserver.mjs`.
 */
$config_replay_lite = [
	'url' => 'http://127.0.0.1:5000',
	'secret' => 'replace-with-replay-lite-secret',
];
