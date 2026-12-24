<?php

/**
 * Replay-lite support for the legacy PHP replay viewer pages.
 *
 * Configure `url` and `secret` in `config/replay-lite.inc.php`;
 * `secret` must match replay-lite's `secret.txt`.
 *
 * @license MIT
 */

function replay_lite_config() {
	$path = __DIR__ . '/../config/replay-lite.inc.php';
	if (!file_exists($path)) return null;
	$config_replay_lite = null;
	require $path;
	if (!is_array($config_replay_lite) || empty($config_replay_lite['url'])) return null;
	return $config_replay_lite;
}

function replay_lite_fetch($url, $secret = '') {
	$headers = $secret !== '' ? ['X-Replay-Lite-Secret: ' . $secret] : [];
	if (function_exists('curl_init')) {
		$ch = curl_init($url);
		curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
		curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
		curl_setopt($ch, CURLOPT_TIMEOUT, 10);
		if ($headers) curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
		$body = curl_exec($ch);
		$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
		curl_close($ch);
		if ($status !== 200) return null;
		return $body;
	}
	$options = ['http' => ['timeout' => 10]];
	if ($headers) $options['http']['header'] = implode("\r\n", $headers) . "\r\n";
	$body = @file_get_contents($url, false, stream_context_create($options));
	return $body === false ? null : $body;
}

function replay_lite_is_safe_inputlog($formatid) {
	return (
		str_ends_with($formatid, 'randombattle') ||
		str_ends_with($formatid, 'randomdoublesbattle') ||
		str_ends_with($formatid, 'challengecup') ||
		str_ends_with($formatid, 'challengecup1v1') ||
		str_ends_with($formatid, 'battlefactory') ||
		str_ends_with($formatid, 'bssfactory') ||
		str_ends_with($formatid, 'hackmonscup')
	);
}

/**
 * Fetches a replay from the configured replay-lite server.
 *
 * `$fullid` must include the `-{password}pw` suffix (if any).
 */
function replay_lite_get($fullid) {
	$config = replay_lite_config();
	if (!$config) return null;

	$url = rtrim($config['url'], '/') . '/view/' . rawurlencode($fullid);
	$body = replay_lite_fetch($url, $config['secret'] ?? '');
	if ($body === null) return null;
	$decoded = json_decode($body, true);
	$replay = $decoded['data'] ?? null;
	if (!is_array($replay)) return null;

	if (!isset($replay['players']) || !is_array($replay['players'])) {
		$players = $replay['players'] ?? '';
		$replay['players'] = is_string($players) && $players !== '' ? explode(',', $players) : [];
	}
	if (empty($replay['formatid'])) {
		$replay['formatid'] = '';
	}
	if (empty($replay['format'])) {
		if (!empty($replay['log']) && preg_match('/\n\|tier\|([^|]*)\n/', $replay['log'], $matches)) {
			$replay['format'] = $matches[1];
		} else {
			$replay['format'] = $replay['formatid'];
		}
	}
	if (!isset($replay['uploadtime'])) {
		$replay['uploadtime'] = 0;
	}
	if (!isset($replay['password'])) {
		$replay['password'] = null;
	}
	if (!isset($replay['private'])) {
		$replay['private'] = 0;
	}
	if ((int) $replay['private'] === 1 && empty($replay['password'])) {
		$replay['private'] = 2;
	}
	$replay['safe_inputlog'] = replay_lite_is_safe_inputlog($replay['formatid']);
	return $replay;
}
