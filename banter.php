<?php
/*
 * Banter - main page (Content Setup menu). All behaviour is in js/banter.js,
 * which FPP's plugin.php loads automatically; styling is Bootstrap 5.3 plus a
 * few theme-aware rules in css/banter.css.
 */
?>
<div id="banterApp" class="banter container-fluid px-0">

    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div>
            <h2 class="mb-1">Banter</h2>
            <div class="text-body-secondary">Lists of jokes, skits and other between-song bits. A playlist asks for a list, and Banter hands it a random bit it hasn't played yet.</div>
        </div>
        <a class="btn btn-outline-secondary" href="plugin.php?plugin=fpp-banter&amp;page=help/banter.php">
            <i class="fas fa-circle-question"></i> Help
        </a>
    </div>

    <ul class="nav nav-tabs mb-3" role="tablist">
        <li class="nav-item" role="presentation">
            <button class="nav-link active" id="banterTabListsBtn" data-bs-toggle="tab" data-bs-target="#banterTabLists" type="button" role="tab" aria-controls="banterTabLists" aria-selected="true">
                <i class="fas fa-list"></i> Lists
            </button>
        </li>
        <li class="nav-item" role="presentation">
            <button class="nav-link" id="banterTabStatsBtn" data-bs-toggle="tab" data-bs-target="#banterTabStats" type="button" role="tab" aria-controls="banterTabStats" aria-selected="false">
                <i class="fas fa-chart-column"></i> Statistics
            </button>
        </li>
    </ul>

    <div class="tab-content">

        <!-- ============================== LISTS ============================== -->
        <div class="tab-pane fade show active" id="banterTabLists" role="tabpanel" aria-labelledby="banterTabListsBtn">
            <div class="row g-3">

                <div class="col-12 col-lg-4 col-xxl-3">
                    <div class="card h-100">
                        <div class="card-header fw-semibold">Your lists</div>
                        <div class="list-group list-group-flush" id="banterListNav" aria-label="Banter lists"></div>
                        <div class="card-body border-top">
                            <form id="banterNewListForm" class="d-flex gap-2" autocomplete="off">
                                <label class="visually-hidden" for="banterNewListName">New list name</label>
                                <input type="text" class="form-control" id="banterNewListName" maxlength="40" placeholder="New list, e.g. Kid-Jokes">
                                <button type="submit" class="btn btn-success text-nowrap"><i class="fas fa-plus"></i> Add</button>
                            </form>
                            <div class="form-text">Letters, numbers, dashes, underscores and dots: no spaces, so the list's playlist address needs no escaping. A space you type becomes a dash.</div>
                        </div>
                        <div class="card-body border-top">
                            <label class="form-label fw-semibold" for="banterNightEnds">A show night ends at</label>
                            <select class="form-select" id="banterNightEnds"></select>
                            <div class="form-text">For date windows: until this time, it still counts as the evening before. A Christmas Eve show running past midnight is still Dec 24. Today counts as <strong id="banterToday">-</strong>.</div>
                        </div>
                    </div>
                </div>

                <div class="col-12 col-lg-8 col-xxl-9">
                    <div id="banterEmpty" class="card">
                        <div class="card-body text-body-secondary">
                            Create a list on the left to get started, for example <em>Jokes</em> or <em>Skits</em>.
                        </div>
                    </div>

                    <div id="banterEditor" class="card d-none">
                        <div class="card-header">
                            <div class="d-flex flex-wrap align-items-center gap-2">
                                <label class="visually-hidden" for="banterListName">List name</label>
                                <input type="text" class="form-control form-control-lg flex-grow-1 banter-name-input" id="banterListName" maxlength="40">
                                <div class="form-check form-switch m-0">
                                    <input class="form-check-input" type="checkbox" role="switch" id="banterListEnabled">
                                    <label class="form-check-label" for="banterListEnabled">On</label>
                                </div>
                                <button type="button" class="btn btn-outline-danger" id="banterDeleteList"><i class="fas fa-trash"></i> Delete list</button>
                            </div>
                        </div>
                        <div class="card-body">

                            <div class="banter-callout rounded border p-3 mb-3">
                                <div class="fw-semibold mb-1"><i class="fas fa-link"></i> Play this list from a playlist</div>
                                <div class="small text-body-secondary mb-2">
                                    In the playlist editor add a <strong>Dynamic</strong> entry, set <strong>Source Type</strong> to <strong>URL</strong>, and paste this address:
                                </div>
                                <div class="input-group">
                                    <input type="text" class="form-control font-monospace" id="banterListUrl" readonly aria-label="Playlist URL for this list">
                                    <button type="button" class="btn btn-primary" id="banterCopyUrl"><i class="fas fa-copy"></i> Copy</button>
                                </div>
                                <div class="small text-body-secondary mt-2">
                                    Outside a playlist (schedule, button, event) use the command <strong>Banter - Play Random</strong>.
                                </div>
                            </div>

                            <div class="row g-2 align-items-end mb-3">
                                <div class="col-12 col-md-6">
                                    <label class="form-label mb-1" for="banterPlayMode">Play order</label>
                                    <select class="form-select" id="banterPlayMode">
                                        <option value="shuffle">Shuffle: random, no repeats until all have played</option>
                                        <option value="order">In order: top to bottom, then round again</option>
                                    </select>
                                </div>
                                <div class="col-12 col-md-6 d-flex flex-wrap align-items-center justify-content-md-end gap-2">
                                    <span id="banterShuffleInfo" class="small text-body-secondary"></span>
                                    <button type="button" class="btn btn-outline-secondary btn-sm" id="banterReshuffle"><i class="fas fa-shuffle"></i> Start a new shuffle</button>
                                </div>
                            </div>

                            <div class="d-flex flex-wrap gap-2 mb-2">
                                <button type="button" class="btn btn-success btn-sm" data-bs-toggle="collapse" data-bs-target="#banterAddWrap" aria-expanded="false" aria-controls="banterAddWrap"><i class="fas fa-plus"></i> Add an item</button>
                                <button type="button" class="btn btn-outline-success btn-sm" data-bs-toggle="collapse" data-bs-target="#banterImportWrap" aria-expanded="false" aria-controls="banterImportWrap"><i class="fas fa-file-import"></i> Import sequences by name</button>
                            </div>
                            <div class="collapse" id="banterAddWrap">
                                <form id="banterAddItemForm" class="border rounded p-3 mb-3" autocomplete="off">
                                    <div class="fw-semibold mb-2">Add an item</div>
                                    <div class="row g-2">
                                        <div class="col-12 col-md-5">
                                            <label class="form-label" for="banterItemType">Type</label>
                                            <select class="form-select" id="banterItemType">
                                                <option value="sequence">Sequence (with its media)</option>
                                                <option value="media">Media only (audio / video)</option>
                                                <option value="playlist">Playlist</option>
                                            </select>
                                        </div>
                                        <div class="col-12 col-md-7 banter-field" data-for="sequence">
                                            <label class="form-label" for="banterItemSequence">Sequence</label>
                                            <select class="form-select" id="banterItemSequence"></select>
                                        </div>
                                        <div class="col-12 col-md-7 banter-field" data-for="sequence media">
                                            <label class="form-label" for="banterItemMedia">Media <span class="banter-optional text-body-secondary small">(optional - filled in from the sequence when it names one)</span></label>
                                            <select class="form-select" id="banterItemMedia"></select>
                                        </div>
                                        <div class="col-12 col-md-7 banter-field" data-for="playlist">
                                            <label class="form-label" for="banterItemPlaylist">Playlist</label>
                                            <select class="form-select" id="banterItemPlaylist"></select>
                                            <div class="form-text">All of its steps play as one bit. Nested Dynamic entries inside it are skipped.</div>
                                        </div>
                                        <div class="col-12 col-md-7 offset-md-5">
                                            <div class="small fw-semibold mb-1">When and how often? <span class="fw-normal text-body-secondary">(optional)</span></div>
                                            <div id="banterItemRules"></div>
                                        </div>
                                        <div class="col-12 col-md-7 offset-md-5">
                                            <label class="form-label" for="banterItemLabel">Name <span class="text-body-secondary small">(optional)</span></label>
                                            <input type="text" class="form-control" id="banterItemLabel" maxlength="80" placeholder="Defaults to the file name">
                                        </div>
                                        <div class="col-12 text-end">
                                            <button type="submit" class="btn btn-success"><i class="fas fa-plus"></i> Add item</button>
                                        </div>
                                    </div>
                                </form>
                            </div>
                            <div class="collapse" id="banterImportWrap">
                                <form id="banterImportForm" class="border rounded p-3 mb-3" autocomplete="off">
                                    <div class="fw-semibold mb-2">Import sequences by name</div>
                                    <label class="form-label" for="banterImportPattern">Name pattern</label>
                                    <input type="text" class="form-control" id="banterImportPattern" placeholder="Joke*, *knock*, !*test*">
                                    <div class="form-text">
                                        <code>*</code> means any characters and <code>?</code> one character. Separate patterns with commas; start one with <code>!</code> to leave those out. A pattern without <code>*</code> or <code>?</code> matches anywhere in the name. Capitals don't matter.
                                    </div>
                                    <div class="d-flex flex-wrap gap-3 mt-2">
                                        <div class="form-check">
                                            <input class="form-check-input" type="checkbox" id="banterImportMedia" checked>
                                            <label class="form-check-label" for="banterImportMedia">Use each sequence's own media file</label>
                                        </div>
                                        <div class="form-check">
                                            <input class="form-check-input" type="checkbox" id="banterImportSkipExisting" checked>
                                            <label class="form-check-label" for="banterImportSkipExisting">Leave out sequences already in this list</label>
                                        </div>
                                    </div>
                                    <div class="small text-body-secondary mt-2" id="banterImportInfo" aria-live="polite"></div>
                                    <div class="form-check mt-1 d-none" id="banterImportAllWrap">
                                        <input class="form-check-input" type="checkbox" id="banterImportAll" checked>
                                        <label class="form-check-label small" for="banterImportAll">Select all</label>
                                    </div>
                                    <div class="banter-import-list border rounded p-2 mt-1 d-none" id="banterImportMatches"></div>
                                    <div class="text-end mt-2">
                                        <button type="submit" class="btn btn-success" id="banterImportGo" disabled>Import</button>
                                    </div>
                                </form>
                            </div>

                            <div id="banterNoItems" class="text-body-secondary my-3 d-none">No items yet. Use <strong>Add an item</strong> or <strong>Import sequences by name</strong>.</div>

                            <div id="banterItemsToolbar">
                                <div class="row g-2 align-items-center mb-2">
                                    <div class="col-12 col-md-5">
                                        <label class="visually-hidden" for="banterFilterText">Filter items</label>
                                        <input type="search" class="form-control form-control-sm" id="banterFilterText" placeholder="Filter by name or file">
                                    </div>
                                    <div class="col-6 col-md-3">
                                        <label class="visually-hidden" for="banterFilterType">Type</label>
                                        <select class="form-select form-select-sm" id="banterFilterType">
                                            <option value="">All types</option>
                                            <option value="sequence">Sequences</option>
                                            <option value="media">Media only</option>
                                            <option value="playlist">Playlists</option>
                                        </select>
                                    </div>
                                    <div class="col-6 col-md-3">
                                        <label class="visually-hidden" for="banterFilterState">Show</label>
                                        <select class="form-select form-select-sm" id="banterFilterState">
                                            <option value="">Everything</option>
                                            <option value="on">On</option>
                                            <option value="off">Off</option>
                                            <option value="today">Can play today</option>
                                            <option value="nottoday">Outside its dates today</option>
                                            <option value="rules">Has When rules</option>
                                            <option value="norules">No When rules</option>
                                            <option value="timed">Times per hour</option>
                                            <option value="never">Never played</option>
                                        </select>
                                    </div>
                                    <div class="col-12 col-md-1 text-md-end">
                                        <button type="button" class="btn btn-link btn-sm p-0" id="banterFilterClear">Clear</button>
                                    </div>
                                </div>

                                <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                                    <div class="small text-body-secondary">
                                        <span id="banterCount"></span>
                                        <span id="banterDragHint" class="d-none"> · to drag rows into a new order, sort by # with no filter</span>
                                    </div>
                                    <div id="banterBulk" class="d-none">
                                        <div class="d-flex flex-wrap align-items-center gap-1">
                                            <span id="banterBulkCount" class="small fw-semibold me-1"></span>
                                            <button type="button" class="btn btn-outline-secondary btn-sm" id="banterBulkOn">Turn on</button>
                                            <button type="button" class="btn btn-outline-secondary btn-sm" id="banterBulkOff">Turn off</button>
                                            <button type="button" class="btn btn-outline-secondary btn-sm" id="banterBulkWhenOpen">Set When…</button>
                                            <button type="button" class="btn btn-outline-danger btn-sm" id="banterBulkRemove">Remove</button>
                                            <button type="button" class="btn btn-link btn-sm" id="banterBulkClear">Clear selection</button>
                                        </div>
                                    </div>
                                </div>
                                <div id="banterBulkWhen" class="border rounded p-3 mb-2 d-none">
                                    <div class="small fw-semibold mb-1">When and how often should the selected items play? <span class="fw-normal text-body-secondary">(replaces their current rules; leave all unticked to clear them)</span></div>
                                    <div id="banterBulkWhenFields"></div>
                                    <div class="d-flex gap-2 mt-2">
                                        <button type="button" class="btn btn-primary btn-sm" id="banterBulkWhenApply">Apply to selected</button>
                                        <button type="button" class="btn btn-link btn-sm" id="banterBulkWhenCancel">Cancel</button>
                                    </div>
                                </div>
                            </div>

                            <div class="banter-table-wrap border rounded mb-3" id="banterTableWrap">
                                <table class="table table-sm table-hover align-middle mb-0 banter-items">
                                    <thead>
                                        <tr>
                                            <th scope="col" class="banter-col-check"><input class="form-check-input" type="checkbox" id="banterSelectAll" aria-label="Select all items shown"></th>
                                            <th scope="col" class="d-none d-sm-table-cell" data-sort="pos"><button type="button" class="btn btn-link btn-sm p-0 banter-sort">#<span class="banter-sort-ind"></span></button></th>
                                            <th scope="col" class="text-center" data-sort="on"><button type="button" class="btn btn-link btn-sm p-0 banter-sort">On<span class="banter-sort-ind"></span></button></th>
                                            <th scope="col" data-sort="name"><button type="button" class="btn btn-link btn-sm p-0 banter-sort">Name<span class="banter-sort-ind"></span></button></th>
                                            <th scope="col" class="d-none d-lg-table-cell" data-sort="type"><button type="button" class="btn btn-link btn-sm p-0 banter-sort">Type<span class="banter-sort-ind"></span></button></th>
                                            <th scope="col" class="d-none d-md-table-cell" data-sort="when"><button type="button" class="btn btn-link btn-sm p-0 banter-sort">When<span class="banter-sort-ind"></span></button></th>
                                            <th scope="col" class="text-end" data-sort="plays"><button type="button" class="btn btn-link btn-sm p-0 banter-sort">Plays<span class="banter-sort-ind"></span></button></th>
                                            <th scope="col" class="d-none d-md-table-cell" data-sort="last"><button type="button" class="btn btn-link btn-sm p-0 banter-sort">Last played<span class="banter-sort-ind"></span></button></th>
                                            <th scope="col"><span class="visually-hidden">Edit</span></th>
                                        </tr>
                                    </thead>
                                    <tbody id="banterItems"></tbody>
                                </table>
                            </div>




                            <label class="form-label" for="banterListNotes">Notes</label>
                            <textarea class="form-control" id="banterListNotes" rows="2" maxlength="300" placeholder="Anything you want to remember about this list"></textarea>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- ============================ STATISTICS =========================== -->
        <div class="tab-pane fade" id="banterTabStats" role="tabpanel" aria-labelledby="banterTabStatsBtn">

            <div class="d-flex flex-wrap align-items-end gap-2 mb-3">
                <div>
                    <label class="form-label mb-1" for="banterStatsRange">Period</label>
                    <select class="form-select" id="banterStatsRange">
                        <option value="7">Last 7 days</option>
                        <option value="30" selected>Last 30 days</option>
                        <option value="90">Last 90 days</option>
                        <option value="365">Last 12 months</option>
                        <option value="0">All time</option>
                    </select>
                </div>
                <div>
                    <label class="form-label mb-1" for="banterStatsList">List</label>
                    <select class="form-select" id="banterStatsList"></select>
                </div>
                <div class="ms-auto d-flex flex-wrap gap-2">
                    <button type="button" class="btn btn-outline-secondary" id="banterExportCsv"><i class="fas fa-file-csv"></i> Export CSV</button>
                    <button type="button" class="btn btn-outline-danger" id="banterClearHistory"><i class="fas fa-eraser"></i> Clear history</button>
                </div>
            </div>

            <div class="row g-3 mb-3" id="banterTiles">
                <div class="col-12 col-sm-4">
                    <div class="card h-100"><div class="card-body">
                        <div class="text-body-secondary small">Bits played</div>
                        <div class="banter-hero" id="banterTileTotal">0</div>
                    </div></div>
                </div>
                <div class="col-12 col-sm-4">
                    <div class="card h-100"><div class="card-body">
                        <div class="text-body-secondary small">Busiest list</div>
                        <div class="banter-tile-text" id="banterTileList">-</div>
                    </div></div>
                </div>
                <div class="col-12 col-sm-4">
                    <div class="card h-100"><div class="card-body">
                        <div class="text-body-secondary small">Most played bit</div>
                        <div class="banter-tile-text" id="banterTileItem">-</div>
                    </div></div>
                </div>
            </div>

            <div class="card mb-3">
                <div class="card-header fw-semibold">Plays per day</div>
                <div class="card-body">
                    <div class="banter-chart" id="banterChartDays" role="img" aria-label="Bar chart of plays per day"></div>
                </div>
            </div>

            <div class="card mb-3">
                <div class="card-header fw-semibold">Plays by hour of day</div>
                <div class="card-body">
                    <div class="banter-chart" id="banterChartHours" role="img" aria-label="Bar chart of plays by hour of day"></div>
                </div>
            </div>

            <div class="row g-3">
                <div class="col-12 col-xl-5">
                    <div class="card h-100">
                        <div class="card-header fw-semibold">By list</div>
                        <div class="table-responsive">
                            <table class="table table-sm align-middle mb-0">
                                <thead><tr><th scope="col">List</th><th scope="col" class="w-50">Plays</th><th scope="col" class="d-none d-sm-table-cell">Last played</th></tr></thead>
                                <tbody id="banterStatsLists"></tbody>
                            </table>
                        </div>
                    </div>
                </div>
                <div class="col-12 col-xl-7">
                    <div class="card h-100">
                        <div class="card-header fw-semibold">By item</div>
                        <div class="table-responsive">
                            <table class="table table-sm align-middle mb-0">
                                <thead><tr><th scope="col">Item</th><th scope="col" class="d-none d-sm-table-cell">List</th><th scope="col" class="w-50">Plays</th><th scope="col" class="d-none d-md-table-cell">Last played</th></tr></thead>
                                <tbody id="banterStatsItems"></tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <div class="banter-tooltip shadow-sm border rounded px-2 py-1 small d-none" id="banterTooltip" role="tooltip"></div>
</div>
