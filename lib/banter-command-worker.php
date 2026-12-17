<?php
/*
 * Background worker for the "Banter - Play Random" command.
 *
 * Writes the one-step "Banter-Command" playlist (a Dynamic URL entry pointing
 * at this plugin's next/<list> endpoint) through FPP's playlist API, then asks
 * FPP to insert it. The pick itself happens when FPP plays that entry, exactly
 * as it does for a Dynamic entry in a normal playlist.
 *
 * Output goes to plugin-fpp-banter.log (the launcher redirects stdout).
 */
if (PHP_SAPI !== 'cli') {
    exit(1);
}

const FPPBANTER_BASE = 'http://127.0.0.1';
const FPPBANTER_PLAYLIST = 'Banter-Command';

function fppbanter_cmdlog($msg)
{
    echo date('Y-m-d H:i:s') . ' [command] ' . $msg . "\n";
}

function fppbanter_http($method, $path, $body = null)
{
    $opts = array('method' => $method, 'timeout' => 5, 'ignore_errors' => true);
    if ($body !== null) {
        $opts['header'] = "Content-Type: application/json\r\n";
        $opts['content'] = json_encode($body, JSON_UNESCAPED_SLASHES);
    }
    $resp = @file_get_contents(FPPBANTER_BASE . $path, false, stream_context_create(array('http' => $opts)));
    $code = 0;
    if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
        $code = (int) $m[1];
    }
    return array($code, $resp);
}

$wanted = trim((string) ($argv[1] ?? ''));
$when = (string) ($argv[2] ?? 'Immediately');

// Resolve the list name (case-insensitive) so a typo is reported here, plainly.
list($code, $resp) = fppbanter_http('GET', '/api/plugin/fpp-banter/listNames');
$names = json_decode((string) $resp, true);
if ($code !== 200 || !is_array($names)) {
    fppbanter_cmdlog('could not read the Banter lists from FPP (HTTP ' . $code . ')');
    exit(1);
}
$list = null;
foreach ($names as $n) {
    if (strcasecmp($n, $wanted) === 0) {
        $list = $n;
        break;
    }
}
if ($list === null) {
    fppbanter_cmdlog('no Banter list named "' . $wanted . '"');
    exit(1);
}

$playlist = array(
    'name' => FPPBANTER_PLAYLIST,
    'desc' => 'Created by the Banter plugin for its "Banter - Play Random" command. Rewritten each time the command runs; safe to ignore.',
    'version' => 3,
    'repeat' => 0,
    'loopCount' => 0,
    'empty' => false,
    'leadIn' => array(),
    'mainPlaylist' => array(array(
        'type' => 'dynamic',
        'enabled' => 1,
        'playOnce' => 0,
        'subType' => 'url',
        'url' => FPPBANTER_BASE . '/api/plugin/fpp-banter/next/' . rawurlencode($list) . '?via=command',
        'drainQueue' => 0,
        'note' => 'Banter: ' . $list,
    )),
    'leadOut' => array(),
);

// One command at a time, so two quick presses cannot swap lists under each other.
$mediaDir = (string) ($argv[3] ?? '');
if ($mediaDir === '' || !is_dir($mediaDir)) {
    $mediaDir = '/home/fpp/media';
}
$lock = @fopen($mediaDir . '/plugindata/fpp-banter/.command.lock', 'c');
if ($lock) {
    flock($lock, LOCK_EX);
}

list($code, $resp) = fppbanter_http('POST', '/api/playlist/' . rawurlencode(FPPBANTER_PLAYLIST), $playlist);
if ($code !== 200) {
    fppbanter_cmdlog('could not save the ' . FPPBANTER_PLAYLIST . ' playlist (HTTP ' . $code . '): ' . substr((string) $resp, 0, 200));
    exit(1);
}

if (strcasecmp($when, 'After Current Item') === 0) {
    $cmd = 'Insert Playlist After Current';
    $args = array(FPPBANTER_PLAYLIST, '-1', '-1', 'false');
} else {
    $cmd = 'Insert Playlist Immediate';
    $args = array(FPPBANTER_PLAYLIST, '0', '0', 'false');
}
list($code, $resp) = fppbanter_http('POST', '/api/command/' . rawurlencode($cmd), $args);
if ($code !== 200) {
    fppbanter_cmdlog($cmd . ' failed (HTTP ' . $code . '): ' . substr((string) $resp, 0, 200));
    exit(1);
}
fppbanter_cmdlog('queued a random item from "' . $list . '" (' . ($cmd === 'Insert Playlist Immediate' ? 'immediately' : 'after the current item') . ')');

if ($lock) {
    // Hold the lock briefly so FPP has taken the playlist before another run rewrites it.
    usleep(1500000);
    flock($lock, LOCK_UN);
    fclose($lock);
}
