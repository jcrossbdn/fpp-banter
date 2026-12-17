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
			var doc = { lists: clone(state.lists) };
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

	/* ------------------------------------------------------- lists view */

	function renderLists () {
		renderNav();
		renderEditor();
		renderStatsListPicker();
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
			var btn = el('button', {
				type: 'button',
				class: 'list-group-item list-group-item-action d-flex justify-content-between align-items-center gap-2' + (active ? ' active' : ''),
				'aria-current': active ? 'true' : null,
				onclick: function () { state.selectedId = l.id; renderLists(); }
			}, [
				el('span', { class: 'text-truncate' }, [
					el('span', { class: 'fw-semibold', text: l.name }),
					l.enabled ? null : el('span', { class: 'badge text-bg-secondary ms-2', text: 'Off' })
				]),
				el('span', { class: 'small text-nowrap' + (active ? '' : ' text-body-secondary'),
					text: l.items.length + (l.items.length === 1 ? ' item' : ' items') + ' · ' + (meta.plays || 0) + ' plays' })
			]);
			nav.appendChild(btn);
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

		var meta = state.meta[l.id] || {};
		var enabledCount = l.items.filter(function (i) { return i.enabled; }).length;
		var info = $id('banterShuffleInfo');
		if (!l.enabled) {
			info.textContent = 'This list is off: a playlist that asks for it carries straight on.';
		} else if (!enabledCount) {
			info.textContent = 'Nothing to play yet.';
		} else {
			var left = meta.remaining || enabledCount;
			info.textContent = left + ' of ' + enabledCount + ' still to play before the list reshuffles.';
		}

		var body = $id('banterItems');
		body.innerHTML = '';
		$id('banterNoItems').classList.toggle('d-none', l.items.length > 0);
		l.items.forEach(function (it, idx) {
			var isLast = meta.lastItemId === it.id;
			var label = el('input', {
				type: 'text', class: 'form-control form-control-sm', maxlength: '80', value: it.label,
				'aria-label': 'Name of item ' + (idx + 1),
				onchange: function (ev) {
					var v = ev.target.value.trim();
					save(function (doc) { return withList(doc, function (dl) { dl.items[idx].label = v; }); });
				}
			});
			var row = el('tr', { class: it.enabled ? '' : 'banter-off' }, [
				el('td', { class: 'text-center' }, [
					el('input', {
						type: 'checkbox', class: 'form-check-input', checked: it.enabled ? true : null,
						'aria-label': 'Play ' + it.label,
						onchange: function (ev) {
							var on = ev.target.checked;
							save(function (doc) { return withList(doc, function (dl) { dl.items[idx].enabled = on; }); });
						}
					})
				]),
				el('td', { class: 'banter-item-cell' }, [
					label,
					el('div', { class: 'small text-body-secondary text-break mt-1' }, [
						el('span', { class: 'badge text-bg-light border me-1', text: typeLabel(it.type) }),
						itemDetail(it),
						isLast ? el('span', { class: 'badge text-bg-info ms-1', text: 'played last' }) : null
					])
				]),
				el('td', { class: 'text-nowrap', text: String(state.itemPlays[it.id] || 0) }),
				el('td', { class: 'd-none d-md-table-cell text-nowrap small', title: fmtDateTime(state.itemLast[it.id]), text: fmtAgo(state.itemLast[it.id]) }),
				el('td', { class: 'text-end' }, [
					el('button', {
						type: 'button', class: 'btn btn-outline-danger btn-sm', title: 'Remove', 'aria-label': 'Remove ' + it.label,
						onclick: function () {
							if (!window.confirm('Remove "' + it.label + '" from ' + l.name + '? Its play history is kept.')) return;
							save(function (doc) { return withList(doc, function (dl) { dl.items.splice(idx, 1); }); }, 'Removed');
						}
					}, [el('i', { class: 'fas fa-xmark' })])
				])
			]);
			body.appendChild(row);
		});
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
		updateMediaPicker();
		suggestMediaForSequence();
	}

	function addItem (ev) {
		ev.preventDefault();
		var type = $id('banterItemType').value;
		var item = { type: type, enabled: true, label: $id('banterItemLabel').value.trim() };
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

	function init () {
		if (!$id('banterApp')) return;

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
				toast('New shuffle started for ' + l.name);
				loadLists();
			}).catch(function (e) { toast(e.message, false); });
		});
		$id('banterCopyUrl').addEventListener('click', copyUrl);
		$id('banterItemType').addEventListener('change', showFieldsForType);
		$id('banterItemSequence').addEventListener('change', suggestMediaForSequence);
		$id('banterAddItemForm').addEventListener('submit', addItem);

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
