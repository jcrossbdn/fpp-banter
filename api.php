<?php
/*
 * Banter API - /api/plugin/fpp-banter/...
 *
 * FPP includes this file on every /api request, so it only declares
 * functions (all prefixed fppbanter_) and has no other side effects.
 */
require_once __DIR__ . '/lib/FppBanterStore.php';

function getEndpointsfppbanter()
{
    return array(
        // Called by FPP's Dynamic playlist entry (Source Type: URL). Picks and records one item.
        array('method' => 'GET', 'endpoint' => 'next/:list', 'callback' => 'fppbanter_next'),

        array('method' => 'GET', 'endpoint' => 'lists', 'callback' => 'fppbanter_getLists'),
        array('method' => 'POST', 'endpoint' => 'lists', 'callback' => 'fppbanter_saveLists'),
        array('method' => 'GET', 'endpoint' => 'listNames', 'callback' => 'fppbanter_listNames'),
        array('method' => 'POST', 'endpoint' => 'shuffle', 'callback' => 'fppbanter_resetShuffle'),

        array('method' => 'GET', 'endpoint' => 'stats', 'callback' => 'fppbanter_stats'),
        array('method' => 'GET', 'endpoint' => 'history', 'callback' => 'fppbanter_history'),
        array('method' => 'POST', 'endpoint' => 'stats/reset', 'callback' => 'fppbanter_resetStats'),
    );
}

function fppbanter_body()
{
    $raw = file_get_contents('php://input');
    $data = json_decode((string) $raw, true);
    return is_array($data) ? $data : array();
}

function fppbanter_error($code, $msg)
{
    http_response_code($code);
    return json(array('status' => 'error', 'message' => $msg));
}

// GET /api/plugin/fpp-banter/next/:list[?via=command]
// Returns {"playlistEntries":[...]} for FPP's Dynamic playlist entry.
function fppbanter_next()
{
    $listName = (string) params('list');
    if (strpos($listName, '%') !== false) {
        $listName = rawurldecode($listName); // list names never contain '%'
    }
    $via = (isset($_GET['via']) && $_GET['via'] === 'command') ? 'command' : 'playlist';
    $store = new FppBanterStore();
    $res = $store->pick($listName, $via);

    switch ($res['status']) {
        case 'ok':
            FppBanterStore::log('List "' . $res['list']['name'] . '" -> "' . $res['item']['label'] . '" (' . $via . (!empty($res['byQuota']) ? ', times-per-hour' : '') . ')');
            return json(array('playlistEntries' => $res['entries']));

        case 'unknown':
            // An empty list makes FPP raise its "no valid entries" warning, which
            // is what a typo in the list name deserves.
            FppBanterStore::log('No list named "' . $listName . '" - check the URL in the playlist');
            return json(array('playlistEntries' => array()));

        default:
            // A list switched off, emptied, or with nothing playable is skipped
            // quietly: a zero-length pause lets the playlist carry straight on.
            FppBanterStore::log('List "' . $res['list']['name'] . '" skipped (' . $res['status'] . ')');
            return json(array('playlistEntries' => array(
                array('type' => 'pause', 'enabled' => 1, 'playOnce' => 0, 'duration' => 0,
                    'note' => 'Banter: ' . $res['list']['name'] . ' has nothing to play'),
            )));
    }
}

function fppbanter_getLists()
{
    $store = new FppBanterStore();
    return json($store->getListsWithMeta());
}

function fppbanter_saveLists()
{
    $store = new FppBanterStore();
    $err = '';
    $doc = $store->saveLists(fppbanter_body(), $err);
    if ($doc === null) {
        return fppbanter_error(400, $err);
    }
    return json($store->getListsWithMeta());
}

// For the "Banter - Play Random" command's list picker.
function fppbanter_listNames()
{
    $store = new FppBanterStore();
    return json($store->listNames());
}

// POST body {"listId": "<id>"} or {} for every list.
function fppbanter_resetShuffle()
{
    $body = fppbanter_body();
    $listId = isset($body['listId']) && is_string($body['listId']) ? $body['listId'] : null;
    $store = new FppBanterStore();
    if (!$store->resetShuffle($listId)) {
        return fppbanter_error(500, 'Could not save the shuffle state.');
    }
    return json(array('status' => 'ok'));
}

// GET ?days=N (0 = all time) [&list=<listId>]
function fppbanter_stats()
{
    $store = new FppBanterStore();
    $listId = (isset($_GET['list']) && is_string($_GET['list']) && $_GET['list'] !== '') ? $_GET['list'] : null;
    return json($store->stats(isset($_GET['days']) ? (int) $_GET['days'] : 30, $listId));
}

// GET ?days=N - raw play rows, for the CSV export.
function fppbanter_history()
{
    $store = new FppBanterStore();
    $days = isset($_GET['days']) ? (int) $_GET['days'] : 0;
    return json($store->readHistory(FppBanterStore::sinceForDays($days)));
}

// POST body {"listId": "<id>"} or {} to clear all history.
function fppbanter_resetStats()
{
    $body = fppbanter_body();
    $listId = isset($body['listId']) && is_string($body['listId']) ? $body['listId'] : null;
    $store = new FppBanterStore();
    if (!$store->resetStats($listId)) {
        return fppbanter_error(500, 'Could not clear the play history.');
    }
    FppBanterStore::log('Play history cleared' . ($listId ? ' for list ' . $listId : ''));
    return json(array('status' => 'ok'));
}
