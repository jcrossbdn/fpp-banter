<?php
/*
 * Banter data store: lists, shuffle-bag state and play history.
 *
 * Loaded by api.php, which FPP includes on EVERY /api request, so this file
 * only declares a class (prefixed, guarded) and has no side effects.
 *
 * Everything lives in <mediadir>/plugindata/fpp-banter/ (PLUGIN_GUIDELINES 3.5, 5):
 *   lists.json     the lists and their items
 *   state.json     per-list shuffle bag (what is left to play this cycle)
 *   history.jsonl  one line per play, used for the statistics page
 */

if (!class_exists('FppBanterStore')) {

class FppBanterStore
{
    const REPO = 'fpp-banter';
    const COMMAND_PLAYLIST = 'Banter-Command';
    const NAME_RE = '/^[A-Za-z0-9][A-Za-z0-9 _.\-]{0,39}$/';
    const MAX_LISTS = 100;
    const MAX_ITEMS = 500;
    // Entry types FPP's Dynamic playlist entry can play (PlaylistEntryDynamic::ReadFromString).
    const DYNAMIC_TYPES = array('both', 'command', 'media', 'pause', 'remap', 'script', 'sequence', 'url');

    private $dir;
    private $lockFh = null;

    public function __construct()
    {
        global $settings;
        $media = (isset($settings['mediaDirectory']) && $settings['mediaDirectory'] !== '')
            ? $settings['mediaDirectory'] : '/home/fpp/media';
        $this->dir = $media . '/plugindata/' . self::REPO;
        if (!is_dir($this->dir)) {
            @mkdir($this->dir, 0775, true);
        }
    }

    /* ------------------------------------------------------------------ */
    /* Logging: the one plugin log, opened per write (PLUGIN_GUIDELINES 1) */
    /* ------------------------------------------------------------------ */

    public static function log($msg)
    {
        global $settings;
        if (empty($settings['logDirectory'])) {
            return;
        }
        @file_put_contents(
            $settings['logDirectory'] . '/plugin-' . self::REPO . '.log',
            date('Y-m-d H:i:s') . ' [api] ' . $msg . "\n",
            FILE_APPEND | LOCK_EX
        );
    }

    /* ------------------------------------------------------------------ */
    /* File helpers                                                        */
    /* ------------------------------------------------------------------ */

    private function lock()
    {
        if ($this->lockFh) {
            return;
        }
        $fh = @fopen($this->dir . '/.lock', 'c');
        if ($fh) {
            flock($fh, LOCK_EX);
            $this->lockFh = $fh;
        }
    }

    private function unlock()
    {
        if ($this->lockFh) {
            flock($this->lockFh, LOCK_UN);
            fclose($this->lockFh);
            $this->lockFh = null;
        }
    }

    private function readJson($file, $default)
    {
        $path = $this->dir . '/' . $file;
        if (!is_file($path)) {
            return $default;
        }
        $data = json_decode((string) @file_get_contents($path), true);
        return is_array($data) ? $data : $default;
    }

    private function writeJson($file, $data)
    {
        $path = $this->dir . '/' . $file;
        $tmp = $path . '.tmp';
        $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($json === false || @file_put_contents($tmp, $json . "\n") === false) {
            return false;
        }
        return @rename($tmp, $path);
    }

    /* ------------------------------------------------------------------ */
    /* Show days and date windows                                          */
    /* ------------------------------------------------------------------ */

    const DEFAULT_NIGHT_ENDS_HOUR = 4;

    public static function defaultSettings()
    {
        return array('nightEndsHour' => self::DEFAULT_NIGHT_ENDS_HOUR);
    }

    /**
     * The calendar day a show night belongs to, as "MM-DD". Until
     * nightEndsHour (default 4 AM) a time still counts as the evening before,
     * so a Christmas Eve show that runs past midnight is still Dec 24.
     * PHP's time zone is FPP's own (config.php sets it from FPP's TimeZone).
     */
    public static function showDay($settings, $ts = null)
    {
        $hour = (int) ($settings['nightEndsHour'] ?? self::DEFAULT_NIGHT_ENDS_HOUR);
        $ts = ($ts === null) ? time() : $ts;
        return date('m-d', $ts - $hour * 3600);
    }

    /** "MM-DD" with a real month and day (Feb 29 allowed), or ''. */
    private static function cleanMonthDay($v)
    {
        if (!is_string($v) || !preg_match('/^(\d{2})-(\d{2})$/', $v, $m)) {
            return '';
        }
        $month = (int) $m[1];
        $day = (int) $m[2];
        return ($month >= 1 && $month <= 12 && checkdate($month, $day, 2024)) ? $v : '';
    }

    /** Whether an item may play on show day $md. A window may wrap the new year (Dec 26 - Jan 5). */
    public static function inSeason($item, $md)
    {
        if (empty($item['dates'])) {
            return true;
        }
        $from = $item['dates']['from'];
        $to = $item['dates']['to'];
        if ($from <= $to) {
            return $md >= $from && $md <= $to;
        }
        return $md >= $from || $md <= $to;
    }

    /** UTF-8 safe truncate; mbstring is not guaranteed on every image. */
    private static function cut($text, $max)
    {
        $text = (string) $text;
        if (function_exists('mb_substr')) {
            return mb_substr($text, 0, $max, 'UTF-8');
        }
        return preg_match('/^.{0,' . (int) $max . '}/us', $text, $m) ? $m[0] : substr($text, 0, $max);
    }

    private static function newId($prefix)
    {
        return $prefix . bin2hex(random_bytes(6));
    }

    private static function cleanId($id)
    {
        return (is_string($id) && preg_match('/^[a-z][a-z0-9]{3,31}$/', $id)) ? $id : '';
    }

    /** A bare file name: no path separators, NUL, or dot-dirs. */
    private static function cleanFile($name)
    {
        if (!is_string($name)) {
            return '';
        }
        $name = trim($name);
        if ($name === '' || $name === '.' || $name === '..' || strlen($name) > 255
            || strpbrk($name, "/\\\0") !== false) {
            return '';
        }
        return $name;
    }

    private static function cryptoShuffle(array $a)
    {
        for ($i = count($a) - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            $t = $a[$i];
            $a[$i] = $a[$j];
            $a[$j] = $t;
        }
        return $a;
    }

    /* ------------------------------------------------------------------ */
    /* Lists                                                               */
    /* ------------------------------------------------------------------ */

    public function getLists()
    {
        $doc = $this->readJson('lists.json', array('version' => 1, 'lists' => array()));
        if (!isset($doc['lists']) || !is_array($doc['lists'])) {
            $doc['lists'] = array();
        }
        $doc['settings'] = self::normalizeSettings($doc['settings'] ?? null);
        return $doc;
    }

    public function findList($doc, $nameOrId)
    {
        $key = strtolower(trim((string) $nameOrId));
        foreach ($doc['lists'] as $l) {
            if (strtolower($l['name']) === $key || $l['id'] === $nameOrId) {
                return $l;
            }
        }
        return null;
    }

    /**
     * Validate and normalise a lists document sent by the UI. Every value is
     * checked here, where it is used, not just in the browser (SELF_REVIEW 3).
     */
    public static function normalizeLists($in, &$err)
    {
        $err = '';
        if (!is_array($in) || !isset($in['lists']) || !is_array($in['lists'])) {
            $err = 'Expected an object with a "lists" array.';
            return null;
        }
        if (count($in['lists']) > self::MAX_LISTS) {
            $err = 'Too many lists (max ' . self::MAX_LISTS . ').';
            return null;
        }
        $out = array();
        $names = array();
        $ids = array();
        foreach ($in['lists'] as $l) {
            if (!is_array($l)) {
                continue;
            }
            $name = trim((string) ($l['name'] ?? ''));
            if (!preg_match(self::NAME_RE, $name)) {
                $err = 'List name "' . $name . '" is not allowed. Use 1-40 letters, numbers, spaces, dots, dashes or underscores, starting with a letter or number.';
                return null;
            }
            if (isset($names[strtolower($name)])) {
                $err = 'There are two lists named "' . $name . '".';
                return null;
            }
            $names[strtolower($name)] = true;

            $id = self::cleanId($l['id'] ?? '');
            if ($id === '' || isset($ids[$id])) {
                $id = self::newId('l');
            }
            $ids[$id] = true;

            $rawItems = (isset($l['items']) && is_array($l['items'])) ? $l['items'] : array();
            if (count($rawItems) > self::MAX_ITEMS) {
                $err = 'List "' . $name . '" has too many items (max ' . self::MAX_ITEMS . ').';
                return null;
            }
            $items = array();
            foreach ($rawItems as $it) {
                if (!is_array($it)) {
                    continue;
                }
                $item = self::normalizeItem($it, $ids, $err);
                if ($item === null) {
                    $err = 'List "' . $name . '": ' . $err;
                    return null;
                }
                $items[] = $item;
            }

            $out[] = array(
                'id' => $id,
                'name' => $name,
                'enabled' => !isset($l['enabled']) || (bool) $l['enabled'],
                'notes' => self::cut(trim((string) ($l['notes'] ?? '')), 300),
                'items' => $items,
            );
        }
        return array('version' => 1, 'settings' => self::normalizeSettings($in['settings'] ?? null), 'lists' => $out);
    }

    private static function normalizeSettings($in)
    {
        $s = self::defaultSettings();
        if (is_array($in) && isset($in['nightEndsHour'])) {
            $s['nightEndsHour'] = max(0, min(12, (int) $in['nightEndsHour']));
        }
        return $s;
    }

    private static function normalizeItem($it, &$ids, &$err)
    {
        $type = (string) ($it['type'] ?? '');
        $item = array('id' => '', 'type' => $type, 'label' => '', 'enabled' => !isset($it['enabled']) || (bool) $it['enabled']);

        if ($type === 'sequence') {
            $seq = self::cleanFile($it['sequenceName'] ?? '');
            if ($seq === '') {
                $err = 'a sequence item has no valid sequence file.';
                return null;
            }
            if (!preg_match('/\.(fseq|eseq)$/i', $seq)) {
                $seq .= '.fseq';
            }
            $item['sequenceName'] = $seq;
            $media = self::cleanFile($it['mediaName'] ?? '');
            $item['mediaName'] = $media;
            $default = preg_replace('/\.(fseq|eseq)$/i', '', $seq);
        } elseif ($type === 'media') {
            $media = self::cleanFile($it['mediaName'] ?? '');
            if ($media === '') {
                $err = 'a media item has no valid media file.';
                return null;
            }
            $item['mediaName'] = $media;
            $default = preg_replace('/\.[A-Za-z0-9]{2,5}$/', '', $media);
        } elseif ($type === 'playlist') {
            $pl = self::cleanFile($it['playlistName'] ?? '');
            if ($pl === '') {
                $err = 'a playlist item has no valid playlist name.';
                return null;
            }
            $item['playlistName'] = $pl;
            $default = $pl;
        } else {
            $err = 'unknown item type "' . $type . '".';
            return null;
        }

        $label = trim((string) ($it['label'] ?? ''));
        $item['label'] = self::cut($label !== '' ? $label : $default, 80);

        // Optional neighbour rules: only play right after / right before this sequence.
        foreach (array('after', 'before') as $rule) {
            $seq = self::cleanFile($it[$rule] ?? '');
            if ($seq !== '' && !preg_match('/\.(fseq|eseq)$/i', $seq)) {
                $seq .= '.fseq';
            }
            $item[$rule] = $seq;
        }

        // Optional yearly window: {"from": "MM-DD", "to": "MM-DD"} (both ends included).
        $item['dates'] = null;
        if (!empty($it['dates']) && is_array($it['dates'])) {
            $from = self::cleanMonthDay($it['dates']['from'] ?? '');
            $to = self::cleanMonthDay($it['dates']['to'] ?? '');
            if ($from === '' || $to === '') {
                $err = '"' . $item['label'] . '" has an invalid date window.';
                return null;
            }
            $item['dates'] = array('from' => $from, 'to' => $to);
        }

        $id = self::cleanId($it['id'] ?? '');
        if ($id === '' || isset($ids[$id])) {
            $id = self::newId('i');
        }
        $ids[$id] = true;
        $item['id'] = $id;
        return $item;
    }

    public function saveLists($in, &$err)
    {
        if (is_array($in) && !isset($in['settings'])) {
            $in['settings'] = $this->getLists()['settings'];
        }
        $doc = self::normalizeLists($in, $err);
        if ($doc === null) {
            return null;
        }
        $this->lock();
        try {
            if (!$this->writeJson('lists.json', $doc)) {
                $err = 'Could not write lists.json in ' . $this->dir;
                return null;
            }
            // Drop shuffle state for lists that no longer exist.
            $state = $this->readJson('state.json', array('bags' => array()));
            $keep = array();
            foreach ($doc['lists'] as $l) {
                $keep[$l['id']] = true;
            }
            foreach (array_keys($state['bags'] ?? array()) as $lid) {
                if (!isset($keep[$lid])) {
                    unset($state['bags'][$lid]);
                }
            }
            $this->writeJson('state.json', $state);
        } finally {
            $this->unlock();
        }
        return $doc;
    }

    /** Lists plus play counts and shuffle progress, for the editor. */
    public function getListsWithMeta()
    {
        $doc = $this->getLists();
        $state = $this->readJson('state.json', array('bags' => array()));
        $itemCounts = array();
        $itemLast = array();
        $listCounts = array();
        foreach ($this->readHistory(0) as $h) {
            $itemCounts[$h['i']] = ($itemCounts[$h['i']] ?? 0) + 1;
            $itemLast[$h['i']] = $h['t'];
            $listCounts[$h['l']] = ($listCounts[$h['l']] ?? 0) + 1;
        }
        $today = self::showDay($doc['settings']);
        $meta = array();
        $itemInSeason = array();
        foreach ($doc['lists'] as $l) {
            $bag = $state['bags'][$l['id']] ?? null;
            $enabledIds = array();
            foreach ($l['items'] as $it) {
                $itemInSeason[$it['id']] = self::inSeason($it, $today);
                if ($it['enabled'] && $itemInSeason[$it['id']]) {
                    $enabledIds[$it['id']] = true;
                }
            }
            $remaining = 0;
            if (is_array($bag)) {
                foreach ($bag['remaining'] ?? array() as $iid) {
                    if (isset($enabledIds[$iid])) {
                        $remaining++;
                    }
                }
                foreach (array_keys($enabledIds) as $iid) {
                    if (!in_array($iid, $bag['cycle'] ?? array(), true)) {
                        $remaining++;
                    }
                }
            }
            $meta[$l['id']] = array(
                'plays' => $listCounts[$l['id']] ?? 0,
                'remaining' => is_array($bag) ? $remaining : count($enabledIds),
                'cycleSize' => count($enabledIds),
                'lastItemId' => $bag['lastItemId'] ?? null,
                'lastAt' => $bag['lastAt'] ?? null,
            );
        }
        return array(
            'settings' => $doc['settings'],
            'today' => $today,
            'itemInSeason' => $itemInSeason,
            'lists' => $doc['lists'],
            'meta' => (object) $meta,
            'itemPlays' => $itemCounts,
            'itemLast' => $itemLast,
        );
    }

    public function listNames()
    {
        $names = array();
        foreach ($this->getLists()['lists'] as $l) {
            $names[] = $l['name'];
        }
        sort($names, SORT_NATURAL | SORT_FLAG_CASE);
        return $names;
    }

    public function resetShuffle($listId)
    {
        $this->lock();
        try {
            $state = $this->readJson('state.json', array('bags' => array()));
            if ($listId === null) {
                $state['bags'] = array();
            } else {
                unset($state['bags'][$listId]);
            }
            return $this->writeJson('state.json', $state);
        } finally {
            $this->unlock();
        }
    }

    /* ------------------------------------------------------------------ */
    /* "Only after / only before a sequence" rules                         */
    /* ------------------------------------------------------------------ */

    /** A sequence name in comparable form: lower case, no .fseq / .eseq. */
    public static function seqKey($name)
    {
        return strtolower(preg_replace('/\.(fseq|eseq)$/i', '', trim((string) $name)));
    }

    public static function hasRule($item)
    {
        return ($item['after'] ?? '') !== '' || ($item['before'] ?? '') !== '';
    }

    /** Does the item's rule hold here? Items with a rule never play when the spot is unknown. */
    public static function rulesMatch($item, $ctx)
    {
        if (!self::hasRule($item)) {
            return true;
        }
        if ($ctx === null) {
            return false;
        }
        if (($item['after'] ?? '') !== '' && self::seqKey($item['after']) !== $ctx['prev']) {
            return false;
        }
        if (($item['before'] ?? '') !== '' && self::seqKey($item['before']) !== $ctx['next']) {
            return false;
        }
        return true;
    }

    private static function fetchLocalJson($path)
    {
        $ctx = stream_context_create(array('http' => array('timeout' => 3, 'ignore_errors' => true)));
        $raw = @file_get_contents('http://127.0.0.1' . $path, false, $ctx);
        $data = is_string($raw) ? json_decode($raw, true) : null;
        return is_array($data) ? $data : null;
    }

    /**
     * The sequences on either side of the Dynamic entry FPP is starting right
     * now, in the order FPP really plays them (a shuffled playlist included).
     * Read from fppd's own API: /api/fppd/status for the position and
     * /api/fppd/playlist/config for the running playlist. fppd fetches a
     * Dynamic URL in the background, so asking it questions here is safe.
     *
     * Returns array('prev' => key|null, 'next' => key|null, 'playlist' => name),
     * or null when the spot can't be worked out.
     */
    public function playlistContext()
    {
        $status = self::fetchLocalJson('/api/fppd/status');
        $config = self::fetchLocalJson('/api/fppd/playlist/config');
        if (!$status || !$config || !isset($status['current_playlist']['index'])) {
            return null;
        }
        $flat = array();
        foreach (array('leadIn', 'mainPlaylist', 'leadOut') as $section) {
            foreach ((isset($config[$section]) && is_array($config[$section])) ? $config[$section] : array() as $e) {
                $flat[] = is_array($e) ? $e : array();
            }
        }
        $pos = (int) $status['current_playlist']['index'] - 1;
        if ($pos < 0 || $pos >= count($flat)) {
            return null;
        }
        $cur = $flat[$pos];
        if (($cur['type'] ?? '') !== 'dynamic'
            || (isset($cur['url']) && stripos((string) $cur['url'], 'fpp-banter') === false)) {
            return null;
        }
        $mainStart = isset($config['leadIn']) && is_array($config['leadIn']) ? count($config['leadIn']) : 0;
        $mainEnd = $mainStart + (isset($config['mainPlaylist']) && is_array($config['mainPlaylist']) ? count($config['mainPlaylist']) : 0) - 1;
        // A repeating, unshuffled playlist wraps round: the first song follows the last.
        $wraps = !empty($config['repeat']) && empty($config['random']) && $pos >= $mainStart && $pos <= $mainEnd;
        return array(
            'prev' => self::neighbour($flat, $pos, -1, $mainStart, $mainEnd, $wraps),
            'next' => self::neighbour($flat, $pos, 1, $mainStart, $mainEnd, $wraps),
            'playlist' => (string) ($config['name'] ?? ''),
        );
    }

    /**
     * Nearest sequence in one direction. Steps that aren't a show item
     * (pauses, commands, scripts, other Dynamic entries...) are looked past;
     * a media-only song or a sub-playlist ends the search with "no sequence".
     */
    private static function neighbour($flat, $pos, $dir, $mainStart, $mainEnd, $wraps)
    {
        $n = count($flat);
        $i = $pos;
        for ($steps = 1; $steps < $n; $steps++) {
            $i += $dir;
            if ($wraps) {
                if ($i > $mainEnd) {
                    $i = $mainStart;
                } elseif ($i < $mainStart) {
                    $i = $mainEnd;
                }
            }
            if ($i < 0 || $i >= $n || $i === $pos) {
                return null;
            }
            $e = $flat[$i];
            if (isset($e['enabled']) && !$e['enabled']) {
                continue;
            }
            $type = $e['type'] ?? '';
            if (($type === 'sequence' || $type === 'both') && !empty($e['sequenceName'])) {
                return self::seqKey($e['sequenceName']);
            }
            if ($type === 'media' || $type === 'playlist') {
                return null;
            }
        }
        return null;
    }

    /* ------------------------------------------------------------------ */
    /* Picking                                                             */
    /* ------------------------------------------------------------------ */

    /**
     * Pick the next item of a list (shuffle bag: every enabled item plays once
     * per cycle, and a new cycle never starts with the item that just played).
     *
     * Returns array('status' => ok|unknown|disabled|empty|unplayable, ...).
     */
    public function pick($listName, $via)
    {
        $this->lock();
        try {
            $doc = $this->getLists();
            $list = $this->findList($doc, $listName);
            if ($list === null) {
                return array('status' => 'unknown');
            }
            if (!$list['enabled']) {
                return array('status' => 'disabled', 'list' => $list);
            }
            $today = self::showDay($doc['settings']);
            $enabled = array();
            $anyOn = false;
            foreach ($list['items'] as $it) {
                if ($it['enabled']) {
                    $anyOn = true;
                    if (self::inSeason($it, $today)) {
                        $enabled[$it['id']] = $it;
                    }
                }
            }
            if (!count($enabled)) {
                return array('status' => $anyOn ? 'nothing in season today' : 'empty', 'list' => $list);
            }

            $state = $this->readJson('state.json', array('bags' => array()));
            $bag = $state['bags'][$list['id']] ?? array();
            $bag = $this->reconcileBag($bag, array_keys($enabled));

            // Only look at the running playlist when some item has a before/after rule.
            $ctx = null;
            foreach ($enabled as $it) {
                if (self::hasRule($it)) {
                    if ($via === 'playlist') {
                        $ctx = $this->playlistContext();
                        if ($ctx === null) {
                            self::log('List "' . $list['name'] . '": could not tell which sequences are either side, so items with before/after rules sit this one out');
                        }
                    }
                    break;
                }
            }

            $chosen = null;
            $entries = null;
            $failed = array();
            $freshCycle = false;
            $guard = 2 * count($enabled) + 2;
            while ($guard-- > 0) {
                if (!count($bag['remaining'])) {
                    $bag = $this->newCycle(array_keys($enabled), $bag['lastItemId'] ?? null);
                    $freshCycle = true;
                }
                $cands = array();
                foreach ($bag['remaining'] as $iid) {
                    if (!isset($failed[$iid]) && self::rulesMatch($enabled[$iid], $ctx)) {
                        $cands[] = $iid;
                    }
                }
                if (!count($cands)) {
                    // What's left this round only fits other spots: start a new round.
                    if ($freshCycle) {
                        break;
                    }
                    $bag = $this->newCycle(array_keys($enabled), $bag['lastItemId'] ?? null);
                    $freshCycle = true;
                    continue;
                }
                // A bit written for this exact spot (its rule matched) goes first.
                $pickId = null;
                foreach ($cands as $iid) {
                    if (self::hasRule($enabled[$iid])) {
                        $pickId = $iid;
                        break;
                    }
                }
                if ($pickId === null) {
                    $pickId = $cands[0];
                    if ($pickId === ($bag['lastItemId'] ?? null) && count($cands) > 1) {
                        $pickId = $cands[1];
                    }
                }
                $bag['remaining'] = array_values(array_diff($bag['remaining'], array($pickId)));
                $item = $enabled[$pickId];
                $entries = $this->buildEntries($list, $item, $via);
                if ($entries) {
                    $chosen = $item;
                    break;
                }
                $failed[$pickId] = true;
                self::log('List "' . $list['name'] . '": skipped "' . $item['label'] . '" (nothing playable in it)');
            }

            if ($chosen) {
                $now = time();
                $bag['lastItemId'] = $chosen['id'];
                $bag['lastAt'] = $now;
                $this->appendHistory(array(
                    't' => $now,
                    'l' => $list['id'],
                    'ln' => $list['name'],
                    'i' => $chosen['id'],
                    'in' => $chosen['label'],
                    'ty' => $chosen['type'],
                    'via' => $via,
                ));
            }
            $state['bags'][$list['id']] = $bag;
            $this->writeJson('state.json', $state);

            if (!$chosen) {
                return array('status' => count($failed) ? 'unplayable' : 'no item fits this spot', 'list' => $list);
            }
            return array('status' => 'ok', 'list' => $list, 'item' => $chosen, 'entries' => $entries);
        } finally {
            $this->unlock();
        }
    }

    /** Fold list edits into the current cycle: drop removed/disabled items, slot new ones in at random. */
    private function reconcileBag($bag, $enabledIds)
    {
        $valid = array_flip($enabledIds);
        $remaining = array();
        foreach (($bag['remaining'] ?? array()) as $iid) {
            if (isset($valid[$iid]) && !in_array($iid, $remaining, true)) {
                $remaining[] = $iid;
            }
        }
        $cycle = array();
        foreach (($bag['cycle'] ?? array()) as $iid) {
            if (isset($valid[$iid])) {
                $cycle[] = $iid;
            }
        }
        if (count($cycle)) {
            foreach ($enabledIds as $iid) {
                if (!in_array($iid, $cycle, true)) {
                    $cycle[] = $iid;
                    array_splice($remaining, random_int(0, count($remaining)), 0, array($iid));
                }
            }
        }
        return array(
            'remaining' => $remaining,
            'cycle' => $cycle,
            'lastItemId' => $bag['lastItemId'] ?? null,
            'lastAt' => $bag['lastAt'] ?? null,
        );
    }

    private function newCycle($enabledIds, $lastItemId)
    {
        $order = self::cryptoShuffle(array_values($enabledIds));
        if (count($order) > 1 && $order[0] === $lastItemId) {
            $swap = random_int(1, count($order) - 1);
            $order[0] = $order[$swap];
            $order[$swap] = $lastItemId;
        }
        return array('remaining' => $order, 'cycle' => $order, 'lastItemId' => $lastItemId, 'lastAt' => null);
    }

    /** FPP playlist entries for one item (the format a Dynamic entry expects). */
    public function buildEntries($list, $item, $via)
    {
        $note = 'Banter: ' . $list['name'] . ' / ' . $item['label'];
        if ($item['type'] === 'sequence') {
            if ($item['mediaName'] !== '') {
                return array(array('type' => 'both', 'enabled' => 1, 'playOnce' => 0,
                    'sequenceName' => $item['sequenceName'], 'mediaName' => $item['mediaName'], 'note' => $note));
            }
            return array(array('type' => 'sequence', 'enabled' => 1, 'playOnce' => 0,
                'sequenceName' => $item['sequenceName'], 'note' => $note));
        }
        if ($item['type'] === 'media') {
            return array(array('type' => 'media', 'enabled' => 1, 'playOnce' => 0,
                'mediaName' => $item['mediaName'], 'note' => $note));
        }
        if ($item['type'] === 'playlist') {
            return $this->playlistEntries($item['playlistName'], $note);
        }
        return null;
    }

    /**
     * The steps of an FPP playlist, read through FPP's API (PLUGIN_GUIDELINES 3.4),
     * with sub-playlists merged in. Steps a Dynamic entry cannot play (nested
     * playlists, other dynamic entries, images) and Banter's own command are
     * left out so a list can never call itself.
     */
    private function playlistEntries($playlistName, $note)
    {
        $url = 'http://127.0.0.1/api/playlist/' . rawurlencode($playlistName) . '?mergeSubs=1';
        $ctx = stream_context_create(array('http' => array('timeout' => 4, 'ignore_errors' => true)));
        $raw = @file_get_contents($url, false, $ctx);
        $pl = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($pl)) {
            self::log('Could not read playlist "' . $playlistName . '" from FPP');
            return null;
        }
        $entries = array();
        foreach (array('leadIn', 'mainPlaylist', 'leadOut') as $section) {
            if (empty($pl[$section]) || !is_array($pl[$section])) {
                continue;
            }
            foreach ($pl[$section] as $e) {
                if (!is_array($e) || !in_array($e['type'] ?? '', self::DYNAMIC_TYPES, true)) {
                    continue;
                }
                if (isset($e['enabled']) && !$e['enabled']) {
                    continue;
                }
                if (($e['type'] === 'command') && (stripos((string) ($e['command'] ?? ''), 'Banter') === 0)) {
                    continue;
                }
                unset($e['duration'], $e['playlistInfo']);
                if (empty($e['note'])) {
                    $e['note'] = $note;
                }
                $entries[] = $e;
            }
        }
        return count($entries) ? $entries : null;
    }

    /* ------------------------------------------------------------------ */
    /* History & statistics                                                */
    /* ------------------------------------------------------------------ */

    private function appendHistory($row)
    {
        @file_put_contents($this->dir . '/history.jsonl',
            json_encode($row, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX);
    }

    /** History rows newer than $since (unix time; 0 = all), oldest first. */
    public function readHistory($since)
    {
        $path = $this->dir . '/history.jsonl';
        $rows = array();
        if (!is_file($path)) {
            return $rows;
        }
        $fh = @fopen($path, 'r');
        if (!$fh) {
            return $rows;
        }
        while (($line = fgets($fh)) !== false) {
            $r = json_decode($line, true);
            if (!is_array($r) || !isset($r['t'], $r['l'], $r['i'])) {
                continue;
            }
            if ($r['t'] >= $since) {
                $rows[] = $r;
            }
        }
        fclose($fh);
        return $rows;
    }

    public static function sinceForDays($days)
    {
        $days = (int) $days;
        return $days > 0 ? strtotime('today -' . ($days - 1) . ' days') : 0;
    }

    public function stats($days, $listId = null)
    {
        $days = max(0, min(3660, (int) $days));
        $since = self::sinceForDays($days);
        $rows = $this->readHistory($since);
        if ($listId !== null && $listId !== '') {
            $rows = array_values(array_filter($rows, function ($r) use ($listId) { return $r['l'] === $listId; }));
        }
        $doc = $this->getLists();

        $listNames = array();
        $itemInfo = array();
        foreach ($doc['lists'] as $l) {
            $listNames[$l['id']] = $l['name'];
            foreach ($l['items'] as $it) {
                $itemInfo[$it['id']] = array('label' => $it['label'], 'type' => $it['type'], 'listId' => $l['id']);
            }
        }

        $perList = array();
        $perItem = array();
        $perDay = array();
        $perHour = array_fill(0, 24, 0);
        foreach ($rows as $r) {
            $lid = $r['l'];
            $iid = $r['i'];
            $day = date('Y-m-d', $r['t']);
            if (!isset($perList[$lid])) {
                $perList[$lid] = array('listId' => $lid, 'list' => $listNames[$lid] ?? ($r['ln'] ?? '?'),
                    'deleted' => !isset($listNames[$lid]), 'plays' => 0, 'lastPlayed' => 0);
            }
            $perList[$lid]['plays']++;
            $perList[$lid]['lastPlayed'] = $r['t'];

            if (!isset($perItem[$iid])) {
                $perItem[$iid] = array('itemId' => $iid, 'listId' => $lid,
                    'label' => $itemInfo[$iid]['label'] ?? ($r['in'] ?? '?'),
                    'type' => $itemInfo[$iid]['type'] ?? ($r['ty'] ?? ''),
                    'deleted' => !isset($itemInfo[$iid]), 'plays' => 0, 'lastPlayed' => 0);
            }
            $perItem[$iid]['plays']++;
            $perItem[$iid]['lastPlayed'] = $r['t'];

            $perDay[$day][$lid] = ($perDay[$day][$lid] ?? 0) + 1;
            $perHour[(int) date('G', $r['t'])]++;
        }

        // Continuous day axis, so quiet nights show as gaps rather than vanishing.
        $axis = array();
        $start = $since ?: (count($rows) ? strtotime(date('Y-m-d', $rows[0]['t'])) : strtotime('today'));
        $end = strtotime('today');
        for ($d = $start, $n = 0; $d <= $end && $n < 3700; $d = strtotime('+1 day', $d), $n++) {
            $key = date('Y-m-d', $d);
            $axis[] = array('date' => $key, 'counts' => (object) ($perDay[$key] ?? array()));
        }

        usort($perList, function ($a, $b) { return $b['plays'] - $a['plays']; });
        usort($perItem, function ($a, $b) { return $b['plays'] - $a['plays']; });

        return array(
            'days' => $days,
            'listId' => $listId,
            'since' => $since,
            'totalPlays' => count($rows),
            'perList' => array_values($perList),
            'perItem' => array_values($perItem),
            'perDay' => $axis,
            'perHour' => $perHour,
        );
    }

    public function resetStats($listId)
    {
        $this->lock();
        try {
            $path = $this->dir . '/history.jsonl';
            if ($listId === null) {
                return !is_file($path) || @unlink($path);
            }
            $keep = '';
            foreach ($this->readHistory(0) as $r) {
                if ($r['l'] !== $listId) {
                    $keep .= json_encode($r, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
                }
            }
            $tmp = $path . '.tmp';
            return @file_put_contents($tmp, $keep) !== false && @rename($tmp, $path);
        } finally {
            $this->unlock();
        }
    }
}

}
