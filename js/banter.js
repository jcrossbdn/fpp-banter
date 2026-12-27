/*
 * Banter plugin UI. FPP's plugin.php loads every file in js/ on every page of
 * this plugin (the help page too), so nothing runs unless #banterApp exists.
 * Talks only to FPP's own API and this plugin's API, using relative URLs so
 * the page also works through FPP's /proxy/<ip>/ view.
 */
(function () {
	'use strict';

	var API = 'api/plugin/fpp-banter/';
	var PLAYLIST_URL_BASE = 'http://127.0.0.1/api/plugin/fpp-banter/next/';
	var COMMAND_PLAYLIST = 'Banter-Command';

	var state = {
		lists: [],
		meta: {},
		itemPlays: {},
		itemLast: {},
		itemInSeason: {},
		settings: { nightEndsHour: 4 },
		today: '',
		editOpenFor: null,
		selected: {},
		sort: { key: 'pos', dir: 1 },
		filter: { text: '', type: '', state: '' },
		selectedId: null,
		sequences: [],
		media: [],
		playlists: [],
		stats: null
	};
	var saveChain = Promise.resolve();

	/* ------------------------------------------------------------ helpers */

	function $id (id) {
		return document.getElementById(id);
	}

	function el (tag, attrs, children) {
		var e = document.createElement(tag);
		if (attrs) {
			Object.keys(attrs).forEach(function (k) {
				var v = attrs[k];
				if (v === null || v === undefined || v === false) return;
				if (k === 'text') e.textContent = v;
				else if (k === 'class') e.className = v;
				else if (k.indexOf('on') === 0 && typeof v === 'function') e.addEventListener(k.substring(2), v);
				else e.setAttribute(k, v === true ? '' : v);
			});
		}
		(children || []).forEach(function (c) {
			if (c === null || c === undefined) return;
			e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
		});
		return e;
	}

	var SVGNS = 'http://www.w3.org/2000/svg';
	function svg (tag, attrs) {
		var e = document.createElementNS(SVGNS, tag);
		Object.keys(attrs || {}).forEach(function (k) {
			if (k === 'text') e.textContent = attrs[k];
			else e.setAttribute(k, attrs[k]);
		});
		return e;
	}

	function toast (msg, ok) {
		if (window.jQuery && jQuery.jGrowl) {
			jQuery.jGrowl(msg, { themeState: ok === false ? 'danger' : 'success' });
		} else if (ok === false) {
			window.alert(msg);
		}
	}

	function api (method, path, body) {
		var opts = { method: method, headers: {} };
		if (body !== undefined) {
			opts.headers['Content-Type'] = 'application/json';
			opts.body = JSON.stringify(body);
		}
		return fetch(path, opts).then(function (r) {
			return r.text().then(function (t) {
				var data = null;
				try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
				if (!r.ok) {
					var msg = (data && (data.message || data.Message)) || ('HTTP ' + r.status);
					throw new Error(msg);
				}
				return data;
			});
		});
	}

	function clone (o) {
		return JSON.parse(JSON.stringify(o));
	}

	function fmtDateTime (ts) {
		if (!ts) return '';
		return new Date(ts * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
	}

	function fmtAgo (ts) {
		if (!ts) return 'never';
		var s = Math.max(0, Math.floor(Date.now() / 1000 - ts));
		if (s < 60) return 'just now';
		if (s < 3600) return Math.floor(s / 60) + ' min ago';
		if (s < 86400) return Math.floor(s / 3600) + ' h ago';
		var d = Math.floor(s / 86400);
		if (d < 60) return d + (d === 1 ? ' day ago' : ' days ago');
		return new Date(ts * 1000).toLocaleDateString();
	}

	function typeLabel (t) {
		return { sequence: 'Sequence', media: 'Media', playlist: 'Playlist' }[t] || t;
	}

	function itemDetail (it) {
		if (it.type === 'sequence') return it.sequenceName + (it.mediaName ? ' + ' + it.mediaName : ' (lights only)');
		if (it.type === 'media') return it.mediaName;
		if (it.type === 'playlist') return it.playlistName;
		return '';
	}

	function selectedList () {
		for (var i = 0; i < state.lists.length; i++) {
			if (state.lists[i].id === state.selectedId) return state.lists[i];
		}
		return null;
	}

	function playlistUrl (name) {
		return PLAYLIST_URL_BASE + encodeURIComponent(name);
	}

	/* ------------------------------------------------------- data access */

	function applyListsResponse (data) {
		state.lists = data.lists || [];
		state.meta = data.meta || {};
		state.itemPlays = data.itemPlays || {};
		state.itemLast = data.itemLast || {};
		state.itemInSeason = data.itemInSeason || {};
		state.settings = data.settings || state.settings;
		state.today = data.today || '';
		if (!selectedList()) state.selectedId = state.lists.length ? state.lists[0].id : null;
	}

	function loadLists () {
		return api('GET', API + 'lists').then(function (data) {
			applyListsResponse(data);
			renderLists();
		}).catch(function (e) {
			toast('Could not load Banter lists: ' + e.message, false);
		});
	}

	// Every edit saves the whole document; saves run one at a time.
	function save (mutate, okMsg) {
		saveChain = saveChain.then(function () {
			var doc = { settings: clone(state.settings), lists: clone(state.lists) };
			var result = mutate(doc);
			if (result === false) return null;
			return api('POST', API + 'lists', doc).then(function (data) {
				applyListsResponse(data);
				if (typeof result === 'string') {
					// mutate() returned the name of a list to select once it has an id
					state.lists.forEach(function (l) { if (l.name === result) state.selectedId = l.id; });
				}
				renderLists();
				if (okMsg) toast(okMsg);
			}).catch(function (e) {
				toast(e.message, false);
				return loadLists();
			});
		});
		return saveChain;
	}

	function withList (doc, fn) {
		for (var i = 0; i < doc.lists.length; i++) {
			if (doc.lists[i].id === state.selectedId) return fn(doc.lists[i], i);
		}
		return false;
	}

	function loadPickers () {
		var seq = api('GET', 'api/sequence').then(function (d) { state.sequences = (d || []).slice().sort(natural); }).catch(function () {});
		var med = api('GET', 'api/media').then(function (d) { state.media = (d || []).slice().sort(natural); }).catch(function () {});
		var pls = api('GET', 'api/playlists').then(function (d) {
			state.playlists = (d || []).filter(function (n) { return typeof n === 'string' && n !== COMMAND_PLAYLIST; }).sort(natural);
		}).catch(function () {});
		return Promise.all([seq, med, pls]).then(fillPickers);
	}

	function natural (a, b) {
		return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
	}

	function fillSelect (sel, values, emptyText) {
		var current = sel.value;
		sel.innerHTML = '';
		if (emptyText !== undefined) sel.appendChild(el('option', { value: '', text: emptyText }));
		values.forEach(function (v) { sel.appendChild(el('option', { value: v, text: v })); });
		if (current && values.indexOf(current) >= 0) sel.value = current;
	}

	function fillPickers () {
		fillSelect($id('banterItemSequence'), state.sequences, state.sequences.length ? undefined : '(no sequences found)');
		fillSelect($id('banterItemPlaylist'), state.playlists, state.playlists.length ? undefined : '(no playlists found)');
		updateMediaPicker();
		suggestMediaForSequence();
		if (addRules) buildAddRules();
		previewImport();
	}

	function updateMediaPicker () {
		var type = $id('banterItemType').value;
		fillSelect($id('banterItemMedia'), state.media,
			type === 'sequence' ? '(none - lights only)' : (state.media.length ? undefined : '(no media found)'));
	}

	// Pre-select the media file a sequence names in its header, when it has one.
	function suggestMediaForSequence () {
		var seq = $id('banterItemSequence').value;
		if (!seq || $id('banterItemType').value !== 'sequence') return;
		api('GET', 'api/sequence/' + encodeURIComponent(seq) + '/meta').then(function (meta) {
			var mf = findMediaName(meta);
			if (!mf) {
				$id('banterItemMedia').value = '';
				return;
			}
			var base = mf.split(/[\\/]/).pop();
			var sel = $id('banterItemMedia');
			if (state.media.indexOf(base) < 0) {
				sel.appendChild(el('option', { value: base, text: base + ' (not found in media folder)' }));
			}
			sel.value = base;
		}).catch(function () {});
	}

	function findMediaName (o, depth) {
		depth = depth || 0;
		if (!o || typeof o !== 'object' || depth > 4) return '';
		if (typeof o.mf === 'string' && o.mf) return o.mf;
		if (typeof o.MediaFile === 'string' && o.MediaFile) return o.MediaFile;
		var keys = Object.keys(o);
		for (var i = 0; i < keys.length; i++) {
			var r = findMediaName(o[keys[i]], depth + 1);
			if (r) return r;
		}
		return '';
	}

	/* ----------------------------------------------------- date windows */

	function monthName (m) {
		return new Date(2024, m - 1, 1).toLocaleDateString([], { month: 'short' });
	}

	function fmtMonthDay (md) {
		var p = md.split('-');
		return monthName(parseInt(p[0], 10)) + ' ' + parseInt(p[1], 10);
	}

	// Named occasions for "Only on certain dates" - the same table as
	// FppBanterStore::OCCASIONS, which decides the actual days.
	var OCCASIONS = [
		['beforeChristmas', 'Before Christmas', '07-01', '12-24', 'up to and including Dec 24'],
		['christmasEve', 'Christmas Eve', '12-24', '12-24', 'Dec 24'],
		['christmasDay', 'Christmas Day', '12-25', '12-25', 'Dec 25'],
		['boxingDay', 'Boxing Day', '12-26', '12-26', 'Dec 26'],
		['afterChristmas', 'After Christmas', '12-26', '06-30', 'from Dec 26'],
		['afterBoxingDay', 'After Boxing Day', '12-27', '06-30', 'from Dec 27'],
		['beforeNewYear', 'Before New Year\'s', '07-01', '12-31', 'up to and including Dec 31'],
		['newYearsEve', 'New Year\'s Eve', '12-31', '12-31', 'Dec 31'],
		['newYearsDay', 'New Year\'s Day', '01-01', '01-01', 'Jan 1'],
		['afterNewYear', 'After New Year\'s', '01-02', '06-30', 'from Jan 2']
	];

	// Days "Between two days" can start and end on (FppBanterStore::HOLIDAY_DAYS).
	var HOLIDAY_DAYS = [
		['christmasEve', 'Christmas Eve', '12-24'],
		['christmasDay', 'Christmas Day', '12-25'],
		['boxingDay', 'Boxing Day', '12-26'],
		['newYearsEve', 'New Year\'s Eve', '12-31'],
		['newYearsDay', 'New Year\'s Day', '01-01']
	];

	function holidayDay (key) {
		for (var i = 0; i < HOLIDAY_DAYS.length; i++) if (HOLIDAY_DAYS[i][0] === key) return HOLIDAY_DAYS[i];
		return null;
	}

	function occasion (key) {
		for (var i = 0; i < OCCASIONS.length; i++) if (OCCASIONS[i][0] === key) return OCCASIONS[i];
		return null;
	}

	function fmtWindow (d) {
		if (d.preset === 'between') {
			var a = holidayDay(d.fromDay);
			var b = holidayDay(d.toDay);
			if (a && b) return a[1] === b[1] ? a[1] : a[1] + ' – ' + b[1];
		}
		var o = d.preset ? occasion(d.preset) : null;
		if (o) return o[1];
		return d.from === d.to ? 'only ' + fmtMonthDay(d.from) : fmtMonthDay(d.from) + ' – ' + fmtMonthDay(d.to);
	}

	function pad2 (n) {
		return (n < 10 ? '0' : '') + n;
	}

	// Month + day selects for one end of a window, empty until chosen.
	// 2024 is a leap year, so Feb 29 is offered.
	function monthDayPicker (idBase, md, labelText) {
		var parts = md ? md.split('-') : ['', ''];
		var month = el('select', { class: 'form-select form-select-sm', id: idBase + 'M', 'aria-label': labelText + ' month' });
		var day = el('select', { class: 'form-select form-select-sm', id: idBase + 'D', 'aria-label': labelText + ' day' });
		month.appendChild(el('option', { value: '', text: 'Month' }));
		for (var m = 1; m <= 12; m++) month.appendChild(el('option', { value: pad2(m), text: monthName(m) }));
		month.value = parts[0];
		function fillDays (keep) {
			day.innerHTML = '';
			day.appendChild(el('option', { value: '', text: 'Day' }));
			if (!month.value) {
				day.disabled = true;
				return;
			}
			day.disabled = false;
			var max = new Date(2024, parseInt(month.value, 10), 0).getDate();
			for (var d = 1; d <= max; d++) day.appendChild(el('option', { value: pad2(d), text: String(d) }));
			day.value = (keep && parseInt(keep, 10) <= max) ? keep : (keep ? pad2(max) : '');
		}
		fillDays(parts[1]);
		month.addEventListener('change', function () { fillDays(day.value); });
		return {
			node: el('span', { class: 'd-inline-flex gap-1 banter-md' }, [month, day]),
			get: function () { return (month.value && day.value) ? month.value + '-' + day.value : ''; }
		};
	}

	function dateWindowPicker (idBase, dates) {
		var from = monthDayPicker(idBase + 'From', dates ? dates.from : '', 'From');
		var to = monthDayPicker(idBase + 'To', dates ? dates.to : '', 'To');
		return {
			node: el('div', { class: 'd-flex flex-wrap align-items-center gap-2' }, [
				el('span', { text: 'From' }), from.node, el('span', { text: 'to' }), to.node,
				el('span', { class: 'small text-body-secondary', text: '(both days included, every year)' })
			]),
			get: function () { return { from: from.get(), to: to.get() }; }
		};
	}

	function bareSeq (name) {
		return String(name || '').replace(/\.(fseq|eseq)$/i, '');
	}

	function sequenceRuleSelect (id, current, label) {
		var sel = el('select', { class: 'form-select form-select-sm', id: id, 'aria-label': label });
		sel.appendChild(el('option', { value: '', text: 'Choose a sequence…' }));
		var cur = bareSeq(current);
		var names = state.sequences.slice();
		if (cur && names.indexOf(cur) < 0) names.unshift(cur);
		names.forEach(function (n) {
			sel.appendChild(el('option', { value: n, text: n + (state.sequences.indexOf(n) < 0 ? ' (missing)' : '') }));
		});
		sel.value = cur;
		return sel;
	}

	// "When can it play?": three optional rules. Nothing shows until a rule is
	// ticked, and a ticked rule starts empty and must be filled in to save.
	function rulesFields (idBase, it) {
		it = it || {};
		function rule (key, labelText, body, on) {
			var box = el('input', { class: 'form-check-input', type: 'checkbox', id: idBase + key + 'On', checked: on ? true : null });
			var wrap = el('div', { class: 'ms-4 mt-1 mb-2' + (on ? '' : ' d-none') }, [body]);
			box.addEventListener('change', function () { wrap.classList.toggle('d-none', !box.checked); });
			return {
				box: box,
				node: el('div', {}, [
					el('div', { class: 'form-check' }, [box, el('label', { class: 'form-check-label', for: idBase + key + 'On', text: labelText })]),
					wrap
				])
			};
		}
		// Dates: pick a named occasion, or "Custom dates" for the month/day pickers.
		var picker = dateWindowPicker(idBase + 'Dates', (it.dates && !it.dates.preset) ? it.dates : null);
		function daySelect (id, label, value) {
			var sel = el('select', { class: 'form-select form-select-sm banter-occasion', id: id, 'aria-label': label });
			sel.appendChild(el('option', { value: '', text: 'Choose…' }));
			HOLIDAY_DAYS.forEach(function (h) { sel.appendChild(el('option', { value: h[0], text: h[1] + ' (' + fmtMonthDay(h[2]) + ')' })); });
			sel.value = value || '';
			return sel;
		}
		var isBetween = !!(it.dates && it.dates.preset === 'between');
		var fromDay = daySelect(idBase + 'FromDay', 'Between: first day', isBetween ? it.dates.fromDay : '');
		var toDay = daySelect(idBase + 'ToDay', 'Between: last day', isBetween ? it.dates.toDay : '');
		var betweenBox = el('div', { class: 'mt-2 d-flex flex-wrap align-items-center gap-2' + (isBetween ? '' : ' d-none') }, [
			el('span', { text: 'From' }), fromDay, el('span', { text: 'to' }), toDay,
			el('span', { class: 'small text-body-secondary', text: '(both days included)' })
		]);
		var occ = el('select', { class: 'form-select form-select-sm banter-occasion', id: idBase + 'Occasion', 'aria-label': 'Occasion' });
		occ.appendChild(el('option', { value: '', text: 'Choose…' }));
		OCCASIONS.forEach(function (o) { occ.appendChild(el('option', { value: o[0], text: o[1] + ' (' + o[4] + ')' })); });
		occ.appendChild(el('option', { value: 'between', text: 'Between two days…' }));
		occ.appendChild(el('option', { value: 'custom', text: 'Custom dates…' }));
		occ.value = !it.dates ? '' : (isBetween ? 'between' : (it.dates.preset && occasion(it.dates.preset) ? it.dates.preset : 'custom'));
		var customBox = el('div', { class: 'mt-2' + (occ.value === 'custom' ? '' : ' d-none') }, [picker.node]);
		occ.addEventListener('change', function () {
			customBox.classList.toggle('d-none', occ.value !== 'custom');
			betweenBox.classList.toggle('d-none', occ.value !== 'between');
		});
		var datesBody = el('div', {}, [occ, betweenBox, customBox]);
		var after = sequenceRuleSelect(idBase + 'After', it.after, 'Only right after this sequence');
		var before = sequenceRuleSelect(idBase + 'Before', it.before, 'Only right before this sequence');
		var rDates = rule('Dates', 'Only on certain dates', datesBody, !!it.dates);
		var rAfter = rule('After', 'Only right after a sequence', after, !!it.after);
		var rBefore = rule('Before', 'Only right before a sequence', before, !!it.before);
		var perHour = el('input', { type: 'number', class: 'form-control form-control-sm banter-perhour', id: idBase + 'PerHour',
			min: '1', max: '60', step: '1', inputmode: 'numeric', value: it.perHour ? String(it.perHour) : '', 'aria-label': 'Times per hour' });
		var rPerHour = rule('PerHour', 'Make sure it plays a number of times per hour', el('div', {}, [
			el('div', { class: 'd-flex align-items-center gap-2' }, [el('span', { text: 'At least' }), perHour, el('span', { text: 'times per hour' })]),
			el('div', { class: 'form-text', text: 'It plays on its own timer, about every 60 ÷ that number minutes, at the next Banter spot, instead of in the normal shuffle or order.' })
		]), !!it.perHour);
		return {
			node: el('div', { class: 'banter-rules' }, [rDates.node, rAfter.node, rBefore.node, rPerHour.node]),
			get: function () {
				var out = { dates: null, after: '', before: '', perHour: 0, error: '' };
				if (rDates.box.checked) {
					if (!occ.value) {
						out.error = 'Choose an occasion or Custom dates, or untick "Only on certain dates".';
					} else if (occ.value === 'between') {
						var a = holidayDay(fromDay.value);
						var b = holidayDay(toDay.value);
						if (!a || !b) out.error = 'Choose both days for "Between two days", or untick "Only on certain dates".';
						else out.dates = { preset: 'between', fromDay: a[0], toDay: b[0], from: a[2], to: b[2] };
					} else if (occ.value === 'custom') {
						var d = picker.get();
						if (!d.from || !d.to) out.error = 'Pick both dates, or untick "Only on certain dates".';
						else out.dates = d;
					} else {
						var o = occasion(occ.value);
						out.dates = { preset: o[0], from: o[2], to: o[3] };
					}
				}
				if (rAfter.box.checked) {
					if (!after.value) out.error = out.error || 'Choose the sequence it plays after, or untick that rule.';
					else out.after = after.value;
				}
				if (rBefore.box.checked) {
					if (!before.value) out.error = out.error || 'Choose the sequence it plays before, or untick that rule.';
					else out.before = before.value;
				}
				if (rPerHour.box.checked) {
					var n = perHour.value.trim();
					if (!/^\d+$/.test(n) || +n < 1 || +n > 60) out.error = out.error || 'Times per hour must be a whole number from 1 to 60, or untick that rule.';
					else out.perHour = +n;
				}
				return out;
			}
		};
	}

	function hasRules (it) {
		return !!(it.dates || it.after || it.before || it.perHour);
	}

	function renderSettings () {
		var sel = $id('banterNightEnds');
		if (!sel.options.length) {
			for (var h = 0; h <= 12; h++) {
				var lbl = h === 0 ? 'Midnight' : (h === 12 ? 'Noon' : new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' }));
				sel.appendChild(el('option', { value: String(h), text: lbl }));
			}
		}
		sel.value = String(state.settings.nightEndsHour);
		$id('banterToday').textContent = state.today ? fmtMonthDay(state.today) : '-';
	}

	/* ------------------------------------------------------- lists view */

	function renderLists () {
		renderSettings();
		renderNav();
		renderEditor();
		previewImport();
	}

	function renderNav () {
		var nav = $id('banterListNav');
		nav.innerHTML = '';
		if (!state.lists.length) {
			nav.appendChild(el('div', { class: 'list-group-item text-body-secondary', text: 'No lists yet.' }));
			return;
		}
		state.lists.forEach(function (l) {
			var meta = state.meta[l.id] || {};
			var active = l.id === state.selectedId;
			nav.appendChild(el('button', {
				type: 'button',
				class: 'list-group-item list-group-item-action d-flex justify-content-between align-items-center gap-2' + (active ? ' active' : ''),
				'aria-current': active ? 'true' : null,
				onclick: function () {
					if (state.selectedId !== l.id) {
						state.selected = {};
						state.editOpenFor = null;
					}
					state.selectedId = l.id;
					renderLists();
				}
			}, [
				el('span', { class: 'text-truncate' }, [
					el('span', { class: 'fw-semibold', text: l.name }),
					l.enabled ? null : el('span', { class: 'badge text-bg-secondary ms-2', text: 'Off' })
				]),
				el('span', { class: 'small text-nowrap' + (active ? '' : ' text-body-secondary'),
					text: l.items.length + (l.items.length === 1 ? ' item' : ' items') + ' · ' + (meta.plays || 0) + ' plays' })
			]));
		});
	}

	function canPlayToday (it) {
		return it.enabled && state.itemInSeason[it.id] !== false;
	}

	function renderPlayInfo (l) {
		var meta = state.meta[l.id] || {};
		var onCount = l.items.filter(function (i) { return i.enabled; }).length;
		var playable = l.items.filter(canPlayToday).length;
		var resting = onCount - playable;
		var order = l.playMode === 'order';
		var info = $id('banterShuffleInfo');
		var btn = $id('banterReshuffle');
		btn.lastChild.textContent = order ? ' Back to the top' : ' Start a new shuffle';
		$id('banterPlayMode').value = order ? 'order' : 'shuffle';
		var restNote = (resting ? ' ' + resting + (resting === 1 ? ' item is outside its dates' : ' items are outside their dates') + ' today.' : '') +
			(meta.timed ? ' ' + meta.timed + (meta.timed === 1 ? ' item plays' : ' items play') + ' on a times-per-hour timer.' : '');
		if (!l.enabled) {
			info.textContent = 'This list is off: a playlist that asks for it carries straight on.';
		} else if (!onCount) {
			info.textContent = 'Nothing to play yet.';
		} else if (!playable) {
			info.textContent = 'No item is within its dates today: a playlist that asks for this list carries straight on.';
		} else if (order) {
			var next = null;
			l.items.forEach(function (i) { if (i.id === meta.nextInOrder) next = i; });
			info.textContent = (next ? 'Next up: ' + next.label + '.' : '') + restNote;
		} else {
			var inRound = playable - (meta.timed || 0);
			var left = meta.remaining || inRound;
			info.textContent = left + ' of ' + inRound + ' still to play before the list reshuffles.' + restNote;
		}
	}

	/* ---- the items table: filter, sort, select, edit, reorder ---- */

	function itemWhenText (it) {
		var parts = [];
		if (it.dates) parts.push(fmtWindow(it.dates));
		if (it.after) parts.push('after ' + bareSeq(it.after));
		if (it.before) parts.push('before ' + bareSeq(it.before));
		if (it.perHour) parts.push(it.perHour + '× per hour');
		return parts.join(', ');
	}

	function rowsFor (l) {
		var f = state.filter;
		var text = f.text.trim().toLowerCase();
		var rows = l.items.map(function (it, idx) { return { it: it, idx: idx }; }).filter(function (r) {
			var it = r.it;
			if (f.type && it.type !== f.type) return false;
			if (text && (it.label + ' ' + itemDetail(it)).toLowerCase().indexOf(text) < 0) return false;
			switch (f.state) {
				case 'on': return it.enabled;
				case 'off': return !it.enabled;
				case 'today': return canPlayToday(it);
				case 'nottoday': return it.enabled && state.itemInSeason[it.id] === false;
				case 'rules': return hasRules(it);
				case 'norules': return !hasRules(it);
				case 'timed': return !!it.perHour;
				case 'never': return !state.itemPlays[it.id];
			}
			return true;
		});
		var key = state.sort.key;
		var dir = state.sort.dir;
		var val = function (r) {
			var it = r.it;
			switch (key) {
				case 'on': return it.enabled ? 1 : 0;
				case 'name': return it.label.toLowerCase();
				case 'type': return it.type;
				case 'when': return itemWhenText(it).toLowerCase() || '\uffff';
				case 'plays': return state.itemPlays[it.id] || 0;
				case 'last': return state.itemLast[it.id] || 0;
			}
			return r.idx;
		};
		rows.sort(function (a, b) {
			var x = val(a);
			var y = val(b);
			var c = (typeof x === 'string') ? x.localeCompare(y, undefined, { numeric: true }) : x - y;
			return (c || a.idx - b.idx) * dir;
		});
		return rows;
	}

	function canDrag () {
		return state.sort.key === 'pos' && state.sort.dir === 1 && !state.filter.text.trim() && !state.filter.type && !state.filter.state;
	}

	function renderSortHeaders () {
		document.querySelectorAll('#banterApp .banter-items th[data-sort]').forEach(function (th) {
			var k = th.getAttribute('data-sort');
			var on = state.sort.key === k;
			th.setAttribute('aria-sort', on ? (state.sort.dir === 1 ? 'ascending' : 'descending') : 'none');
			var ind = th.querySelector('.banter-sort-ind');
			if (ind) ind.textContent = on ? (state.sort.dir === 1 ? ' ▲' : ' ▼') : '';
		});
	}

	function renderEditor () {
		var l = selectedList();
		$id('banterEmpty').classList.toggle('d-none', !!l);
		$id('banterEditor').classList.toggle('d-none', !l);
		if (!l) return;

		var nameInput = $id('banterListName');
		if (document.activeElement !== nameInput) nameInput.value = l.name;
		$id('banterListEnabled').checked = !!l.enabled;
		var notes = $id('banterListNotes');
		if (document.activeElement !== notes) notes.value = l.notes || '';
		$id('banterListUrl').value = playlistUrl(l.name);
		renderPlayInfo(l);
		renderSortHeaders();

		// Drop selections of items that no longer exist.
		var ids = {};
		l.items.forEach(function (it) { ids[it.id] = true; });
		Object.keys(state.selected).forEach(function (k) { if (!ids[k]) delete state.selected[k]; });

		var rows = rowsFor(l);
		var drag = canDrag();
		var meta = state.meta[l.id] || {};
		var body = $id('banterItems');
		body.innerHTML = '';
		$id('banterNoItems').classList.toggle('d-none', l.items.length > 0);
		$id('banterTableWrap').classList.toggle('d-none', l.items.length === 0);
		$id('banterItemsToolbar').classList.toggle('d-none', l.items.length === 0);
		$id('banterCount').textContent = rows.length === l.items.length
			? l.items.length + (l.items.length === 1 ? ' item' : ' items')
			: 'Showing ' + rows.length + ' of ' + l.items.length + ' items';
		$id('banterDragHint').classList.toggle('d-none', drag || l.items.length < 2);

		rows.forEach(function (r) {
			var it = r.it;
			var idx = r.idx;
			var today = canPlayToday(it);
			var isLast = meta.lastItemId === it.id;
			var isNext = l.playMode === 'order' && meta.nextInOrder === it.id;
			var row = el('tr', { class: (today ? '' : 'banter-off') + (state.selected[it.id] ? ' table-active' : ''), 'data-id': it.id }, [
				el('td', {}, [el('input', {
					type: 'checkbox', class: 'form-check-input', checked: state.selected[it.id] ? true : null,
					'aria-label': 'Select ' + it.label,
					onchange: function (ev) {
						if (ev.target.checked) state.selected[it.id] = true; else delete state.selected[it.id];
						renderEditor();
					}
				})]),
				el('td', { class: 'text-nowrap text-body-secondary small d-none d-sm-table-cell' }, [
					drag ? el('span', { class: 'banter-grip me-1', 'aria-hidden': 'true', title: 'Drag to move', text: '⋮⋮' }) : null,
					String(idx + 1)
				]),
				el('td', { class: 'text-center' }, [el('div', { class: 'd-inline-flex m-0' }, [el('input', {
					type: 'checkbox', class: 'form-check-input m-0', checked: it.enabled ? true : null,
					'aria-label': 'Play ' + it.label,
					onchange: function (ev) {
						var on = ev.target.checked;
						save(function (doc) { return withList(doc, function (dl) { dl.items[idx].enabled = on; }); });
					}
				})])]),
				el('td', { class: 'banter-item-cell' }, [
					el('div', { class: 'fw-semibold text-break' }, [
						it.label,
						isNext ? el('span', { class: 'badge text-bg-primary ms-1', text: 'next' }) : null,
						isLast ? el('span', { class: 'badge text-bg-info ms-1', text: 'played last' }) : null
					]),
					el('div', { class: 'small text-body-secondary text-break' }, [itemDetail(it)]),
					// Type and When move under the name where their columns are hidden.
					el('div', { class: 'small d-lg-none' }, [
						el('span', { class: 'badge text-bg-light border me-1', text: typeLabel(it.type) }),
						el('span', { class: 'd-md-none' }, [itemWhenText(it)])
					])
				]),
				el('td', { class: 'd-none d-lg-table-cell' }, [el('span', { class: 'badge text-bg-light border', text: typeLabel(it.type) })]),
				el('td', { class: 'd-none d-md-table-cell small' }, [
					it.dates ? el('span', { class: 'badge border me-1 ' + (state.itemInSeason[it.id] !== false ? 'text-bg-light' : 'text-bg-warning'), text: fmtWindow(it.dates) }) : null,
					it.after ? el('span', { class: 'badge text-bg-light border me-1', text: 'after ' + bareSeq(it.after) }) : null,
					it.before ? el('span', { class: 'badge text-bg-light border me-1', text: 'before ' + bareSeq(it.before) }) : null,
					it.perHour ? el('span', { class: 'badge text-bg-light border', text: it.perHour + '× per hour' }) : null
				]),
				el('td', { class: 'text-end banter-num', text: String(state.itemPlays[it.id] || 0) }),
				el('td', { class: 'd-none d-md-table-cell text-nowrap small', title: fmtDateTime(state.itemLast[it.id]), text: fmtAgo(state.itemLast[it.id]) }),
				el('td', { class: 'text-end' }, [el('button', {
					type: 'button', class: 'btn btn-sm ' + (state.editOpenFor === it.id ? 'btn-secondary' : 'btn-outline-secondary'),
					'aria-expanded': state.editOpenFor === it.id ? 'true' : 'false', 'aria-label': 'Edit ' + it.label,
					onclick: function () { state.editOpenFor = state.editOpenFor === it.id ? null : it.id; renderEditor(); }
				}, [el('i', { class: 'fas fa-pen' }), el('span', { class: 'd-none d-sm-inline ms-1', text: 'Edit' })])])
			]);
			if (drag) wireDrag(row, it.id);
			body.appendChild(row);
			if (state.editOpenFor === it.id) body.appendChild(editRow(l, it, idx));
		});

		if (l.items.length && !rows.length) {
			body.appendChild(el('tr', {}, [el('td', { colspan: '9', class: 'text-body-secondary', text: 'No items match the filter.' })]));
		}

		// Select-all reflects the rows shown.
		var shownSel = rows.filter(function (r) { return state.selected[r.it.id]; }).length;
		var all = $id('banterSelectAll');
		all.checked = rows.length > 0 && shownSel === rows.length;
		all.indeterminate = shownSel > 0 && shownSel < rows.length;
		renderBulkBar();
	}

	function editRow (l, it, idx) {
		var name = el('input', { type: 'text', class: 'form-control form-control-sm', id: 'banterEditName', maxlength: '80', value: it.label });
		var pos = el('input', { type: 'number', class: 'form-control form-control-sm', id: 'banterEditPos', min: '1', max: String(l.items.length), value: String(idx + 1) });
		var rules = rulesFields('banterEdit' + it.id, it);
		var close = function () { state.editOpenFor = null; renderEditor(); };
		return el('tr', { class: 'banter-edit-row' }, [el('td', { colspan: '9' }, [
			el('div', { class: 'border rounded p-3' }, [
				el('div', { class: 'row g-2 mb-2' }, [
					el('div', { class: 'col-12 col-md-8' }, [el('label', { class: 'form-label small mb-1', for: 'banterEditName', text: 'Name' }), name]),
					el('div', { class: 'col-6 col-md-4' }, [el('label', { class: 'form-label small mb-1', for: 'banterEditPos', text: 'Position (1-' + l.items.length + ')' }), pos])
				]),
				el('div', { class: 'small text-body-secondary mb-2', text: typeLabel(it.type) + ': ' + itemDetail(it) }),
				el('div', { class: 'small fw-semibold mb-1' }, ['When and how often? ', el('span', { class: 'fw-normal text-body-secondary', text: '(leave all unticked for any time)' })]),
				rules.node,
				el('div', { class: 'd-flex flex-wrap gap-2 mt-2' }, [
					el('button', { type: 'button', class: 'btn btn-primary btn-sm', text: 'Save', onclick: function () {
						var r = rules.get();
						if (r.error) return toast(r.error, false);
						var label = name.value.trim();
						var to = Math.max(1, Math.min(l.items.length, parseInt(pos.value, 10) || idx + 1)) - 1;
						state.editOpenFor = null;
						save(function (doc) {
							return withList(doc, function (dl) {
								var item = dl.items[idx];
								item.label = label;
								item.dates = r.dates;
								item.after = r.after;
								item.before = r.before;
								item.perHour = r.perHour;
								if (to !== idx) {
									dl.items.splice(idx, 1);
									dl.items.splice(to, 0, item);
								}
							});
						}, 'Saved');
					} }),
					el('button', { type: 'button', class: 'btn btn-link btn-sm', text: 'Cancel', onclick: close }),
					el('button', { type: 'button', class: 'btn btn-outline-danger btn-sm ms-auto', text: 'Remove from list', onclick: function () {
						if (!window.confirm('Remove "' + it.label + '" from ' + l.name + '? Its play history is kept, and the file stays in FPP.')) return;
						state.editOpenFor = null;
						save(function (doc) { return withList(doc, function (dl) { dl.items.splice(idx, 1); }); }, 'Removed');
					} })
				])
			])
		])]);
	}

	// Drag a row onto another to move it there (only in # order with no filter).
	var dragId = null;
	function wireDrag (row, id) {
		row.setAttribute('draggable', 'true');
		row.addEventListener('dragstart', function (ev) {
			dragId = id;
			row.classList.add('banter-dragging');
			try { ev.dataTransfer.setData('text/plain', id); ev.dataTransfer.effectAllowed = 'move'; } catch (e) { /* older browsers */ }
		});
		row.addEventListener('dragend', function () {
			dragId = null;
			row.classList.remove('banter-dragging');
			document.querySelectorAll('#banterItems .banter-drop-before, #banterItems .banter-drop-after').forEach(function (r) {
				r.classList.remove('banter-drop-before', 'banter-drop-after');
			});
		});
		row.addEventListener('dragover', function (ev) {
			if (!dragId || dragId === id) return;
			ev.preventDefault();
			var rect = row.getBoundingClientRect();
			var after = ev.clientY > rect.top + rect.height / 2;
			row.classList.toggle('banter-drop-after', after);
			row.classList.toggle('banter-drop-before', !after);
		});
		row.addEventListener('dragleave', function () {
			row.classList.remove('banter-drop-before', 'banter-drop-after');
		});
		row.addEventListener('drop', function (ev) {
			ev.preventDefault();
			var from = dragId;
			var after = row.classList.contains('banter-drop-after');
			row.classList.remove('banter-drop-before', 'banter-drop-after');
			if (!from || from === id) return;
			save(function (doc) {
				return withList(doc, function (dl) {
					var a = -1;
					dl.items.forEach(function (x, i) { if (x.id === from) a = i; });
					if (a < 0) return;
					var moved = dl.items.splice(a, 1)[0];
					var b = -1;
					dl.items.forEach(function (x, i) { if (x.id === id) b = i; });
					dl.items.splice(after ? b + 1 : b, 0, moved);
				});
			});
		});
	}

	/* ---- bulk actions on selected items ---- */

	var bulkRules = null;
	function renderBulkBar () {
		var n = Object.keys(state.selected).length;
		$id('banterBulk').classList.toggle('d-none', n === 0);
		$id('banterBulkCount').textContent = n + ' selected';
		if (!n) {
			$id('banterBulkWhen').classList.add('d-none');
			bulkRules = null;
		}
	}

	function bulkApply (fn, msg) {
		var sel = state.selected;
		return save(function (doc) {
			return withList(doc, function (dl) { fn(dl, sel); });
		}, msg);
	}

	function openBulkWhen () {
		var box = $id('banterBulkWhenFields');
		box.innerHTML = '';
		bulkRules = rulesFields('banterBulk', null);
		box.appendChild(bulkRules.node);
		$id('banterBulkWhen').classList.remove('d-none');
	}

	function showFieldsForType () {
		var type = $id('banterItemType').value;
		document.querySelectorAll('#banterAddItemForm .banter-field').forEach(function (f) {
			var show = f.getAttribute('data-for').split(' ').indexOf(type) >= 0;
			f.classList.toggle('d-none', !show);
		});
		document.querySelectorAll('#banterAddItemForm .banter-optional').forEach(function (o) {
			o.classList.toggle('d-none', type !== 'sequence');
		});
		// With a sequence picked, Media sits under it; on its own it sits beside Type.
		var mediaField = $id('banterItemMedia').closest('.banter-field');
		if (mediaField) mediaField.classList.toggle('offset-md-5', type === 'sequence');
		updateMediaPicker();
		suggestMediaForSequence();
	}

	// The Add form's "When can it play?" fields; rebuilt when the sequence list arrives.
	var addRules = null;
	function buildAddRules () {
		var box = $id('banterItemRules');
		var keep = addRules ? addRules.get() : null;
		box.innerHTML = '';
		addRules = rulesFields('banterAdd', keep);
		box.appendChild(addRules.node);
	}

	function addItem (ev) {
		ev.preventDefault();
		var type = $id('banterItemType').value;
		var rules = addRules ? addRules.get() : { dates: null, after: '', before: '', perHour: 0, error: '' };
		if (rules.error) return toast(rules.error, false);
		var item = { type: type, enabled: true, label: $id('banterItemLabel').value.trim(),
			dates: rules.dates, after: rules.after, before: rules.before, perHour: rules.perHour };
		if (type === 'sequence') {
			item.sequenceName = $id('banterItemSequence').value;
			item.mediaName = $id('banterItemMedia').value;
			if (!item.sequenceName) return toast('Pick a sequence first.', false);
		} else if (type === 'media') {
			item.mediaName = $id('banterItemMedia').value;
			if (!item.mediaName) return toast('Pick a media file first.', false);
		} else {
			item.playlistName = $id('banterItemPlaylist').value;
			if (!item.playlistName) return toast('Pick a playlist first.', false);
		}
		save(function (doc) { return withList(doc, function (dl) { dl.items.push(item); }); }, 'Item added').then(function () {
			$id('banterItemLabel').value = '';
		});
	}

	/* --------------------------------------------------- pattern import */

	// Comma- or line-separated patterns. * = any characters, ? = one character,
	// a leading ! excludes. A pattern without * or ? matches anywhere in the name.
	function compilePatterns (text) {
		var inc = [];
		var exc = [];
		String(text || '').split(/[,\n]/).forEach(function (raw) {
			var p = raw.trim();
			if (!p) return;
			var neg = p.charAt(0) === '!';
			if (neg) p = p.substring(1).trim();
			if (!p) return;
			var wild = /[*?]/.test(p);
			var body = p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
			var re = new RegExp(wild ? '^' + body + '$' : body, 'i');
			(neg ? exc : inc).push(re);
		});
		return { inc: inc, exc: exc };
	}

	function matchPatterns (pats, name) {
		if (!pats.inc.length) return false;
		var bare = bareSeq(name);
		var hit = pats.inc.some(function (re) { return re.test(bare) || re.test(name); });
		return hit && !pats.exc.some(function (re) { return re.test(bare) || re.test(name); });
	}

	function existingSequences () {
		var l = selectedList();
		var set = {};
		(l ? l.items : []).forEach(function (it) {
			if (it.sequenceName) set[bareSeq(it.sequenceName).toLowerCase()] = true;
		});
		return set;
	}

	function previewImport () {
		var box = $id('banterImportMatches');
		if (!box) return;
		var pats = compilePatterns($id('banterImportPattern').value);
		var skip = $id('banterImportSkipExisting').checked;
		var have = existingSequences();
		box.innerHTML = '';
		var shown = 0;
		var already = 0;
		state.sequences.forEach(function (n, i) {
			if (!matchPatterns(pats, n)) return;
			var dup = !!have[n.toLowerCase()];
			if (dup) already++;
			if (dup && skip) return;
			shown++;
			var id = 'banterImp' + i;
			box.appendChild(el('div', { class: 'form-check' }, [
				el('input', { class: 'form-check-input', type: 'checkbox', id: id, value: n, checked: true, onchange: updateImportButton }),
				el('label', { class: 'form-check-label', for: id }, [n, dup ? el('span', { class: 'badge text-bg-secondary ms-1', text: 'already in list' }) : null])
			]));
		});
		var info = $id('banterImportInfo');
		if (!pats.inc.length) {
			info.textContent = 'Type a pattern to see which sequences match.';
		} else {
			info.textContent = shown + (shown === 1 ? ' sequence matches' : ' sequences match') +
				(skip && already ? ' (' + already + ' already in this list left out)' : '') + '.';
		}
		box.classList.toggle('d-none', shown === 0);
		$id('banterImportAllWrap').classList.toggle('d-none', shown < 2);
		$id('banterImportAll').checked = true;
		updateImportButton();
	}

	function selectedImports () {
		var names = [];
		document.querySelectorAll('#banterImportMatches input[type=checkbox]').forEach(function (c) {
			if (c.checked) names.push(c.value);
		});
		return names;
	}

	function updateImportButton () {
		var n = selectedImports().length;
		var btn = $id('banterImportGo');
		btn.disabled = n === 0;
		btn.textContent = n ? 'Import ' + n + (n === 1 ? ' sequence' : ' sequences') : 'Import';
	}

	// Look up each sequence's own media file, a few at a time.
	function mediaForSequences (names) {
		var out = {};
		var i = 0;
		function worker () {
			if (i >= names.length) return Promise.resolve();
			var n = names[i++];
			return api('GET', 'api/sequence/' + encodeURIComponent(n) + '/meta').then(function (meta) {
				var mf = findMediaName(meta);
				var base = mf ? mf.split(/[\\/]/).pop() : '';
				out[n] = (base && state.media.indexOf(base) >= 0) ? base : '';
			}, function () { out[n] = ''; }).then(worker);
		}
		var workers = [];
		for (var w = 0; w < Math.min(4, names.length); w++) workers.push(worker());
		return Promise.all(workers).then(function () { return out; });
	}

	function runImport (ev) {
		ev.preventDefault();
		var names = selectedImports();
		if (!names.length) return;
		var btn = $id('banterImportGo');
		btn.disabled = true;
		btn.textContent = 'Importing…';
		var useMedia = $id('banterImportMedia').checked;
		(useMedia ? mediaForSequences(names) : Promise.resolve({})).then(function (media) {
			var noMedia = 0;
			var items = names.map(function (n) {
				if (useMedia && !media[n]) noMedia++;
				return { type: 'sequence', enabled: true, label: '', sequenceName: n, mediaName: media[n] || '' };
			});
			var msg = 'Imported ' + items.length + (items.length === 1 ? ' sequence' : ' sequences') +
				(noMedia ? ' (' + noMedia + ' without a media file: lights only)' : '');
			return save(function (doc) { return withList(doc, function (dl) { Array.prototype.push.apply(dl.items, items); }); }, msg);
		}).then(function () {
			$id('banterImportPattern').value = '';
			previewImport();
		});
	}

	function copyUrl () {
		var input = $id('banterListUrl');
		var done = function () { toast('Copied. Paste it into a Dynamic entry (Source Type: URL).'); };
		if (navigator.clipboard && window.isSecureContext) {
			navigator.clipboard.writeText(input.value).then(done, legacy);
		} else {
			legacy();
		}
		function legacy () {
			input.focus();
			input.select();
			try {
				if (document.execCommand('copy')) return done();
			} catch (e) { /* fall through */ }
			toast('Select the address and copy it by hand.', false);
		}
	}

	/* ------------------------------------------------------- statistics */

	function renderStatsListPicker () {
		var sel = $id('banterStatsList');
		var current = sel.value;
		sel.innerHTML = '';
		sel.appendChild(el('option', { value: '', text: 'All lists' }));
		state.lists.forEach(function (l) { sel.appendChild(el('option', { value: l.id, text: l.name })); });
		sel.value = current;
		if (sel.value !== current) sel.value = '';
	}

	function loadStats () {
		var days = $id('banterStatsRange').value;
		var list = $id('banterStatsList').value;
		var url = API + 'stats?days=' + encodeURIComponent(days) + (list ? '&list=' + encodeURIComponent(list) : '');
		return api('GET', url).then(function (s) {
			state.stats = s;
			renderStats();
		}).catch(function (e) { toast('Could not load statistics: ' + e.message, false); });
	}

	function listName (id, fallback) {
		for (var i = 0; i < state.lists.length; i++) if (state.lists[i].id === id) return state.lists[i].name;
		return fallback || '(deleted list)';
	}

	function renderStats () {
		var s = state.stats;
		if (!s) return;
		$id('banterTileTotal').textContent = s.totalPlays.toLocaleString();
		$id('banterTileList').textContent = s.perList.length ? s.perList[0].list + ' (' + s.perList[0].plays + ')' : '-';
		$id('banterTileItem').textContent = s.perItem.length ? s.perItem[0].label + ' (' + s.perItem[0].plays + ')' : '-';

		var dayData = s.perDay.map(function (d) {
			var total = 0;
			var parts = [];
			Object.keys(d.counts).forEach(function (lid) {
				total += d.counts[lid];
				parts.push({ name: listName(lid), n: d.counts[lid] });
			});
			parts.sort(function (a, b) { return b.n - a.n; });
			var date = new Date(d.date + 'T12:00:00');
			return {
				value: total,
				short: date.toLocaleDateString([], { month: 'short', day: 'numeric' }),
				tipTitle: date.toLocaleDateString([], { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }),
				tipRows: parts.map(function (p) { return [p.name, p.n]; })
			};
		});
		barChart($id('banterChartDays'), dayData, 'plays');

		var hourData = s.perHour.map(function (n, h) {
			var d = new Date(2000, 0, 1, h);
			var lbl = d.toLocaleTimeString([], { hour: 'numeric' });
			return { value: n, short: lbl, tipTitle: lbl + ' - ' + new Date(2000, 0, 1, (h + 1) % 24).toLocaleTimeString([], { hour: 'numeric' }), tipRows: [] };
		});
		barChart($id('banterChartHours'), hourData, 'plays');

		var max = s.perList.reduce(function (m, r) { return Math.max(m, r.plays); }, 0);
		var lb = $id('banterStatsLists');
		lb.innerHTML = '';
		if (!s.perList.length) lb.appendChild(el('tr', {}, [el('td', { colspan: '3', class: 'text-body-secondary', text: 'No plays in this period.' })]));
		s.perList.forEach(function (r) {
			lb.appendChild(el('tr', {}, [
				el('td', {}, [r.list, r.deleted ? el('span', { class: 'badge text-bg-secondary ms-1', text: 'deleted' }) : null]),
				el('td', {}, [meterBar(r.plays, max)]),
				el('td', { class: 'd-none d-sm-table-cell small text-nowrap', title: fmtDateTime(r.lastPlayed), text: fmtAgo(r.lastPlayed) })
			]));
		});

		var imax = s.perItem.reduce(function (m, r) { return Math.max(m, r.plays); }, 0);
		var ib = $id('banterStatsItems');
		ib.innerHTML = '';
		if (!s.perItem.length) ib.appendChild(el('tr', {}, [el('td', { colspan: '4', class: 'text-body-secondary', text: 'No plays in this period.' })]));
		s.perItem.forEach(function (r) {
			ib.appendChild(el('tr', {}, [
				el('td', {}, [r.label, r.deleted ? el('span', { class: 'badge text-bg-secondary ms-1', text: 'removed' }) : null]),
				el('td', { class: 'd-none d-sm-table-cell small', text: listName(r.listId) }),
				el('td', {}, [meterBar(r.plays, imax)]),
				el('td', { class: 'd-none d-md-table-cell small text-nowrap', title: fmtDateTime(r.lastPlayed), text: fmtAgo(r.lastPlayed) })
			]));
		});
	}

	function meterBar (n, max) {
		var pct = max ? Math.max(2, Math.round(n / max * 100)) : 0;
		return el('div', { class: 'd-flex align-items-center gap-2' }, [
			el('div', { class: 'banter-meter flex-grow-1', 'aria-hidden': 'true' }, [
				el('div', { class: 'banter-meter-fill', style: 'width:' + pct + '%' })
			]),
			el('span', { class: 'banter-num', text: String(n) })
		]);
	}

	// Simple single-series bar chart drawn as SVG in the container's real
	// width (so text stays crisp), with a hover tooltip on every bar.
	// Whole-number axis: 4 steps of 1, 2, 5, 10, 20, 50 ...
	function niceMax (v) {
		var raw = Math.max(1, v / 4);
		var p = Math.pow(10, Math.floor(Math.log10(raw)));
		var steps = [1, 2, 5, 10];
		for (var i = 0; i < steps.length; i++) {
			if (steps[i] * p >= raw) return Math.max(1, Math.round(steps[i] * p)) * 4;
		}
		return 40 * p;
	}

	function barChart (container, data, unit) {
		container.innerHTML = '';
		var W = Math.max(280, container.clientWidth || 600);
		var H = 220;
		var m = { t: 10, r: 8, b: 28, l: 36 };
		var iw = W - m.l - m.r;
		var ih = H - m.t - m.b;
		var maxV = niceMax(data.reduce(function (a, d) { return Math.max(a, d.value); }, 0));
		var root = svg('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, class: 'banter-svg' });

		var ticks = 4;
		for (var t = 0; t <= ticks; t++) {
			var v = maxV / ticks * t;
			var y = m.t + ih - ih * t / ticks;
			root.appendChild(svg('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: t === 0 ? 'banter-axis' : 'banter-grid' }));
			root.appendChild(svg('text', { x: m.l - 6, y: y + 4, 'text-anchor': 'end', class: 'banter-tick', text: Math.round(v) }));
		}

		if (!data.length) {
			container.appendChild(root);
			return;
		}
		var slot = iw / data.length;
		var gap = Math.min(Math.max(2, slot * 0.25), 12);
		var bw = Math.max(1, slot - gap);
		var r = Math.min(4, bw / 2);
		var labelEvery = Math.max(1, Math.ceil(56 / slot));

		data.forEach(function (d, i) {
			var x = m.l + i * slot + gap / 2;
			var h = d.value ? Math.max(2, ih * d.value / maxV) : 0;
			var y0 = m.t + ih;
			var g = svg('g', { class: 'banter-barg' });
			if (h > 0) {
				var rr = Math.min(r, h);
				// rounded top, square base anchored on the axis
				var path = 'M' + x + ',' + y0 + 'V' + (y0 - h + rr) + 'Q' + x + ',' + (y0 - h) + ' ' + (x + rr) + ',' + (y0 - h) +
					'H' + (x + bw - rr) + 'Q' + (x + bw) + ',' + (y0 - h) + ' ' + (x + bw) + ',' + (y0 - h + rr) + 'V' + y0 + 'Z';
				g.appendChild(svg('path', { d: path, class: 'banter-bar' }));
			}
			// hit target: the whole column, bigger than the bar
			var hit = svg('rect', { x: m.l + i * slot, y: m.t, width: slot, height: ih, class: 'banter-hit' });
			hit.addEventListener('mouseenter', function (ev) { g.classList.add('hover'); showTip(ev, d, unit); });
			hit.addEventListener('mousemove', function (ev) { moveTip(ev); });
			hit.addEventListener('mouseleave', function () { g.classList.remove('hover'); hideTip(); });
			hit.addEventListener('click', function (ev) { showTip(ev, d, unit); });
			g.appendChild(hit);
			root.appendChild(g);
			if (i % labelEvery === 0) {
				root.appendChild(svg('text', { x: m.l + i * slot + slot / 2, y: H - 8, 'text-anchor': 'middle', class: 'banter-tick', text: d.short }));
			}
		});
		container.appendChild(root);
	}

	function showTip (ev, d, unit) {
		var tip = $id('banterTooltip');
		tip.innerHTML = '';
		tip.appendChild(el('div', { class: 'fw-semibold', text: d.tipTitle }));
		tip.appendChild(el('div', { text: d.value + ' ' + (d.value === 1 ? unit.replace(/s$/, '') : unit) }));
		(d.tipRows || []).slice(0, 8).forEach(function (r) {
			tip.appendChild(el('div', { class: 'd-flex justify-content-between gap-3 text-body-secondary' }, [
				el('span', { text: r[0] }), el('span', { class: 'banter-num', text: String(r[1]) })
			]));
		});
		tip.classList.remove('d-none');
		moveTip(ev);
	}

	function moveTip (ev) {
		var tip = $id('banterTooltip');
		var app = $id('banterApp').getBoundingClientRect();
		var x = ev.clientX - app.left + 14;
		var y = ev.clientY - app.top + 14;
		var maxX = app.width - tip.offsetWidth - 4;
		tip.style.left = Math.max(0, Math.min(x, maxX)) + 'px';
		tip.style.top = y + 'px';
	}

	function hideTip () {
		$id('banterTooltip').classList.add('d-none');
	}

	function exportCsv () {
		var days = $id('banterStatsRange').value;
		var list = $id('banterStatsList').value;
		api('GET', API + 'history?days=' + encodeURIComponent(days)).then(function (rows) {
			rows = (rows || []).filter(function (r) { return !list || r.l === list; });
			var q = function (v) { v = String(v === undefined || v === null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
			var pad = function (n) { return (n < 10 ? '0' : '') + n; };
			var lines = ['played_at,list,item,type,started_by'];
			rows.forEach(function (r) {
				var d = new Date(r.t * 1000);
				var stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
				lines.push([stamp, listName(r.l, r.ln), r.in, r.ty, r.via].map(q).join(','));
			});
			var blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });
			var a = el('a', { href: URL.createObjectURL(blob), download: 'banter-history.csv' });
			document.body.appendChild(a);
			a.click();
			setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
		}).catch(function (e) { toast('Export failed: ' + e.message, false); });
	}

	function clearHistory () {
		var list = $id('banterStatsList').value;
		var what = list ? 'the play history of "' + listName(list) + '"' : 'ALL Banter play history';
		if (!window.confirm('Delete ' + what + '? This cannot be undone. (Export a CSV first if you want a copy.)')) return;
		api('POST', API + 'stats/reset', list ? { listId: list } : {}).then(function () {
			toast('History cleared');
			loadStats();
			loadLists();
		}).catch(function (e) { toast(e.message, false); });
	}

	/* ------------------------------------------------------------ wiring */

	// List names are limited to URL-safe characters: spaces become dashes as you
	// type and anything else is dropped, keeping the cursor where it was.
	function urlSafeName (input) {
		input.addEventListener('input', function () {
			var v = input.value;
			var clean = v.replace(/\s/g, '-').replace(/[^A-Za-z0-9_.\-]/g, '').replace(/-{2,}/g, '-').substring(0, 40);
			if (clean === v) return;
			var pos = input.selectionStart - (v.length - clean.length);
			input.value = clean;
			try { input.setSelectionRange(Math.max(0, pos), Math.max(0, pos)); } catch (e) { /* not focused */ }
		});
	}

	function init () {
		if (!$id('banterApp')) return;
		urlSafeName($id('banterNewListName'));
		urlSafeName($id('banterListName'));

		$id('banterNewListForm').addEventListener('submit', function (ev) {
			ev.preventDefault();
			var name = $id('banterNewListName').value.trim();
			if (!name) return;
			save(function (doc) {
				doc.lists.push({ name: name, enabled: true, notes: '', items: [] });
				return name;
			}, 'List "' + name + '" created').then(function () { $id('banterNewListName').value = ''; });
		});

		$id('banterListName').addEventListener('change', function (ev) {
			var v = ev.target.value.trim();
			save(function (doc) { return withList(doc, function (dl) { dl.name = v; }); }, 'Renamed. Update the URL in any playlist that used the old name.');
		});
		$id('banterListEnabled').addEventListener('change', function (ev) {
			var on = ev.target.checked;
			save(function (doc) { return withList(doc, function (dl) { dl.enabled = on; }); });
		});
		$id('banterListNotes').addEventListener('change', function (ev) {
			var v = ev.target.value;
			save(function (doc) { return withList(doc, function (dl) { dl.notes = v; }); });
		});
		$id('banterDeleteList').addEventListener('click', function () {
			var l = selectedList();
			if (!l || !window.confirm('Delete the list "' + l.name + '"? Playlists that ask for it will skip it. Its play history is kept until you clear it.')) return;
			save(function (doc) { return withList(doc, function (dl, i) { doc.lists.splice(i, 1); }); }, 'List deleted');
		});
		$id('banterReshuffle').addEventListener('click', function () {
			var l = selectedList();
			if (!l) return;
			api('POST', API + 'shuffle', { listId: l.id }).then(function () {
				toast(l.playMode === 'order' ? l.name + ' starts from the top again' : 'New shuffle started for ' + l.name);
				loadLists();
			}).catch(function (e) { toast(e.message, false); });
		});
		$id('banterCopyUrl').addEventListener('click', copyUrl);
		$id('banterItemType').addEventListener('change', showFieldsForType);
		$id('banterItemSequence').addEventListener('change', suggestMediaForSequence);
		$id('banterAddItemForm').addEventListener('submit', addItem);
		buildAddRules();

		// "Add an item" / "Import sequences by name" panels: opened and closed here
		// rather than by Bootstrap's collapse, so a click always works. One at a time.
		var panels = [['banterAddToggle', 'banterAddWrap', 'banterItemType'], ['banterImportToggle', 'banterImportWrap', 'banterImportPattern']];
		panels.forEach(function (pnl) {
			$id(pnl[0]).addEventListener('click', function () {
				var opening = $id(pnl[1]).classList.contains('d-none');
				panels.forEach(function (other) {
					var show = opening && other === pnl;
					$id(other[1]).classList.toggle('d-none', !show);
					$id(other[0]).setAttribute('aria-expanded', show ? 'true' : 'false');
					$id(other[0]).classList.toggle('active', show);
				});
				if (opening) {
					try { $id(pnl[2]).focus({ preventScroll: true }); } catch (e) { $id(pnl[2]).focus(); }
				}
			});
		});

		// Play order
		$id('banterPlayMode').addEventListener('change', function (ev) {
			var mode = ev.target.value === 'order' ? 'order' : 'shuffle';
			save(function (doc) { return withList(doc, function (dl) { dl.playMode = mode; }); },
				mode === 'order' ? 'Plays in order, top to bottom' : 'Plays shuffled');
		});

		// Table: filters, sorting, selection, bulk actions
		try {
			var savedSort = JSON.parse(window.localStorage.getItem('fppBanterSort') || 'null');
			if (savedSort && savedSort.key && (savedSort.dir === 1 || savedSort.dir === -1)) state.sort = savedSort;
		} catch (e) { /* storage unavailable: default order */ }
		$id('banterFilterText').addEventListener('input', function (ev) { state.filter.text = ev.target.value; renderEditor(); });
		$id('banterFilterType').addEventListener('change', function (ev) { state.filter.type = ev.target.value; renderEditor(); });
		$id('banterFilterState').addEventListener('change', function (ev) { state.filter.state = ev.target.value; renderEditor(); });
		$id('banterFilterClear').addEventListener('click', function () {
			state.filter = { text: '', type: '', state: '' };
			$id('banterFilterText').value = '';
			$id('banterFilterType').value = '';
			$id('banterFilterState').value = '';
			renderEditor();
		});
		document.querySelectorAll('#banterApp .banter-items th[data-sort] button').forEach(function (b) {
			b.addEventListener('click', function () {
				var k = b.closest('th').getAttribute('data-sort');
				state.sort = { key: k, dir: (state.sort.key === k) ? -state.sort.dir : ((k === 'plays' || k === 'last') ? -1 : 1) };
				try { window.localStorage.setItem('fppBanterSort', JSON.stringify(state.sort)); } catch (e) { /* ignore */ }
				renderEditor();
			});
		});
		$id('banterSelectAll').addEventListener('change', function (ev) {
			var l = selectedList();
			if (!l) return;
			rowsFor(l).forEach(function (r) {
				if (ev.target.checked) state.selected[r.it.id] = true; else delete state.selected[r.it.id];
			});
			renderEditor();
		});
		$id('banterBulkOn').addEventListener('click', function () {
			bulkApply(function (dl, sel) { dl.items.forEach(function (it) { if (sel[it.id]) it.enabled = true; }); }, 'Turned on');
		});
		$id('banterBulkOff').addEventListener('click', function () {
			bulkApply(function (dl, sel) { dl.items.forEach(function (it) { if (sel[it.id]) it.enabled = false; }); }, 'Turned off');
		});
		$id('banterBulkWhenOpen').addEventListener('click', openBulkWhen);
		$id('banterBulkWhenCancel').addEventListener('click', function () { $id('banterBulkWhen').classList.add('d-none'); });
		$id('banterBulkWhenApply').addEventListener('click', function () {
			if (!bulkRules) return;
			var r = bulkRules.get();
			if (r.error) return toast(r.error, false);
			$id('banterBulkWhen').classList.add('d-none');
			bulkApply(function (dl, sel) {
				dl.items.forEach(function (it) {
					if (!sel[it.id]) return;
					it.dates = r.dates;
					it.after = r.after;
					it.before = r.before;
					it.perHour = r.perHour;
				});
			}, (r.dates || r.after || r.before || r.perHour) ? 'When rules set' : 'When rules cleared: they can play any time');
		});
		$id('banterBulkRemove').addEventListener('click', function () {
			var n = Object.keys(state.selected).length;
			if (!window.confirm('Remove ' + n + (n === 1 ? ' item' : ' items') + ' from this list? Their play history is kept, and the files stay in FPP.')) return;
			var sel = state.selected;
			state.selected = {};
			save(function (doc) {
				return withList(doc, function (dl) { dl.items = dl.items.filter(function (it) { return !sel[it.id]; }); });
			}, 'Removed');
		});
		$id('banterBulkClear').addEventListener('click', function () { state.selected = {}; renderEditor(); });
		$id('banterImportPattern').addEventListener('input', previewImport);
		$id('banterImportSkipExisting').addEventListener('change', previewImport);
		$id('banterImportAll').addEventListener('change', function (ev) {
			document.querySelectorAll('#banterImportMatches input[type=checkbox]').forEach(function (c) { c.checked = ev.target.checked; });
			updateImportButton();
		});
		$id('banterImportForm').addEventListener('submit', runImport);
		$id('banterNightEnds').addEventListener('change', function (ev) {
			var h = parseInt(ev.target.value, 10);
			save(function (doc) { doc.settings.nightEndsHour = h; }, 'Saved');
		});

		$id('banterTabStatsBtn').addEventListener('shown.bs.tab', loadStats);
		$id('banterStatsRange').addEventListener('change', loadStats);
		$id('banterStatsList').addEventListener('change', loadStats);
		$id('banterExportCsv').addEventListener('click', exportCsv);
		$id('banterClearHistory').addEventListener('click', clearHistory);

		var resizeTimer = null;
		window.addEventListener('resize', function () {
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(function () {
				if ($id('banterTabStats').classList.contains('active')) renderStats();
			}, 150);
		});

		showFieldsForType();
		loadLists();
		loadPickers();
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
	else init();
})();
