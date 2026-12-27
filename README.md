# Banter

Banter is an FPP plugin for the bits between the songs. You put your jokes, skits and other short pieces into named lists. A playlist then asks Banter for a list, for example *Jokes*. Banter picks a random item from that list and FPP plays it as the next step of the playlist, which then carries on with the next song.

- As many lists as you like, each with any number of items.
- An item can be a **sequence** (with or without its audio or video), a **media file** on its own, or a whole **FPP playlist** played as one bit.
- **Date windows.** An item can be limited to an occasion (Before Christmas, Christmas Eve, Christmas Day, Boxing Day, After Christmas, After Boxing Day, Before New Year's, New Year's Eve, New Year's Day, After New Year's) or to dates of your own, every year.
- **Before / after rules.** An item can be set to play only right after, or only right before, a chosen sequence, so a bit that sets up *Jingle Bells* only plays in front of it.
- **Import by pattern.** Add many sequences at once with wildcards such as `Joke*` or `Countdown ??`.
- **Shuffle or in order.** Each list either shuffles (every item plays once before any item plays again, and a new shuffle never starts with the item that just played) or plays its items in order, top to bottom.
- **Times per hour.** Make sure a bit, like "tune your radio to 88.1", plays at least a set number of times an hour, evenly spaced.
- **Built for big lists.** A sortable, filterable table with bulk actions copes with hundreds of items.
- **Every play is recorded**, so the Statistics tab can graph how often each list and each item ran, by day and by hour, and export it all as CSV.
- Works on FPP 10.0 and later. Banter runs on the player itself and sends nothing anywhere.

## Quick start

1. Open **Content Setup → Banter**.
2. Under **Your lists**, type a name such as `Jokes` and press **Add**. A list name can use letters, numbers, dashes, underscores and dots, but no spaces, so its playlist address never needs `%20`-style escaping. A space you type becomes a dash (`Kid Jokes` becomes `Kid-Jokes`).
3. Press **Add an item**, choose the type, pick the file, and press **Add item**. Or press **Import sequences by name** to add many at once.
4. Press **Copy** next to the list's playlist address. It looks like this:

       http://127.0.0.1/api/plugin/fpp-banter/next/Jokes

5. Open your show playlist in the playlist editor. Wherever you want a joke, add an entry of type **Dynamic**, set **Source Type** to **URL**, and paste the address into **URL**.
6. Save the playlist and play it. Each time it reaches that entry, Banter hands it a different joke.

A typical show playlist looks like this:

| # | Entry | What it does |
|---|-------|--------------|
| 1 | Sequence + media: *Song A* | a song |
| 2 | Dynamic (URL) `.../next/Jokes` | a random joke |
| 3 | Sequence + media: *Song B* | a song |
| 4 | Dynamic (URL) `.../next/Skits` | a random skit |
| 5 | Sequence + media: *Song C* | a song |

## Lists and items

### Item types

| Type | What plays | Notes |
|------|-----------|-------|
| **Sequence (with its media)** | the `.fseq` and the audio or video you choose | When you pick a sequence, Banter fills in the media file named in the sequence's header. Choose *(none - lights only)* for a sequence with no audio. |
| **Media only** | an audio or video file | For voice-overs or clips that have no lights. |
| **Playlist** | every step of an FPP playlist, in order | For bits that need several steps. Sub-playlists are merged in. Steps a Dynamic entry can't play (images, nested Dynamic entries, another Banter command) are skipped. |

Each item has a **name**, which defaults to the file name. You can rename it with **Edit** at any time. Its play history stays with the item, because history is kept by an internal id rather than by name.

### The items table

Every item in a list is one row of the table. The table scrolls on its own, and its header stays in view.

- **Sort:** click a column heading (#, On, Name, Type, When, Plays, Last played). Click it again to reverse the order. The arrow shows which column the table is sorted by.
- **Filter:** type in **Filter by name or file**, pick a type, or choose what to show: on, off, can play today, outside its dates today, has When rules, no When rules, or never played. **Clear** resets the filters.
- **Edit:** the **Edit** button opens a panel under the row for the item's name, its position in the list and its When rules. **Remove from list** is there too.
- **Select several:** tick the boxes on the left (the box in the heading ticks every row shown), then **Turn on**, **Turn off**, **Set When…** or **Remove** them all at once. For example, filter on `countdown`, tick the heading box and set a date window for all of them.
- **Reorder:** with the table sorted by **#** and no filter, drag a row to a new place. Or type a new **Position** in Edit, which also works on a phone.

### Play order

Each list has a **Play order**:

- **Shuffle** picks at random, and no item repeats until every item has played (see *How the random pick works* below).
- **In order** plays the items top to bottom, as in the **#** column, and then starts again at the top. The table marks the item that plays **next**, and **Back to the top** restarts from item 1. Items that can't play at that moment are passed over: items that are off, outside their dates, or whose before/after rule doesn't fit the spot. The next request carries on after the item that played.

### Turning things off

- Untick **On** next to an item to rest it without deleting it. It sits out until you tick it again.
- Turn a whole list off by unticking **On** at the top of the list. A playlist that asks for a list that is off, or empty, just carries straight on to its next entry.

### Importing many sequences at once

Under **Import sequences by name**, type a pattern. The sequences that match are listed as you type, each with a tick box, so you can untick any you don't want before pressing **Import**.

| Pattern | Matches |
|---------|---------|
| `Joke*` | every sequence whose name starts with "Joke" |
| `*knock*` | every sequence with "knock" anywhere in its name |
| `Countdown ??` | "Countdown" followed by exactly two characters (`Countdown 01`, `Countdown 10`) |
| `Joke*, Skit*` | either pattern (separate patterns with commas) |
| `Joke*, !*test*` | starts with "Joke", but leave out anything with "test" in it |
| `bells` | with no `*` or `?`, matches anywhere in the name |

`*` means any characters and `?` means exactly one character. Capitals don't matter. With **Use each sequence's own media file** ticked, Banter gives each imported sequence the audio named in its header, if that file is in your media folder; otherwise it imports the sequence as lights only and tells you how many. **Leave out sequences already in this list** stops duplicates.

### Choosing when an item can play

Open an item's **Edit** panel and tick any of these rules under **When can it play?**. The same choices are in **Add an item**, and **Set When…** applies them to every selected item at once. Nothing is set until you tick a rule. A ticked rule starts empty and has to be filled in before it saves. Leave every rule unticked and the item can play any time. The rules show as tags in the **When** column.

- **Only on certain dates:** a yearly window (see below).
- **Only right after:** the item only plays when this sequence is the one just before Banter's spot in the playlist.
- **Only right before:** the item only plays when this sequence is the one just after Banter's spot.

- **Make sure it plays a number of times per hour:** see below.

You can combine them. An item set to *after Jingle Bells* and *before Silent Night* only plays in a gap between those two songs.

#### How before and after are worked out

When a playlist reaches Banter's Dynamic entry, Banter asks FPP which entry is playing and reads the playlist exactly as FPP is running it. That includes the shuffled order of a playlist set to play in random order. It then looks for the nearest sequence on each side:

- Pauses, commands, scripts and other Dynamic entries in between are looked past, so *Jingle Bells → pause → Banter* still counts as "after Jingle Bells". Two Banter entries side by side both see the song beyond them.
- A media-only song or a sub-playlist in between counts as "no sequence", so the rule doesn't match.
- In a repeating playlist that isn't shuffled, the first song follows the last, so a Banter entry at the very start is "after" the last song of the playlist.

**Bits written for the spot go first** (in a shuffled list). When an item's before/after rule matches the spot, Banter plays it ahead of the list's ordinary items. It still plays only once per shuffle round. Items whose rule doesn't match stay waiting in the round for a spot that fits. Once nothing left in the round fits, a new round starts.

Rules only apply inside playlists. The **Banter - Play Random** command has no songs around it, so it only picks items without before/after rules. The same happens if Banter can't work out the spot, for example a Dynamic entry inside a sub-playlist, and the log notes it.

### Making sure an item plays a number of times per hour

Tick **Make sure it plays a number of times per hour** and enter a whole number from 1 to 60. Use it for bits the audience must hear regularly: the radio frequency, a sponsor, a donation reminder.

- The item plays on its own timer: about every 60 ÷ *N* minutes (3 per hour is about every 20 minutes). Once that much time has nearly passed since it last played (90% of it, so a Banter spot that comes a little early still counts), it goes first at the next Banter spot for its list.
- It is kept out of the list's normal shuffle or order, so it doesn't also come round at random in between.
- If several timed items are due at once, the most overdue goes first. The others follow at the next spots.
- Its other rules still apply: dates, and before/after, which a timed item waits for.
- Banter can only play when a playlist reaches a Banter entry (or the command runs). With fewer Banter spots in an hour than *N*, the item plays at every spot it can. For a reliable 3 per hour, have a Banter entry at least every 10 minutes or so.
- In a list made only of timed items, a spot where none is due plays the one closest to due, so the spot isn't empty.
- On the first spot of the night a timed item is due straight away.

The **Show** filter has a **Times per hour** option to list these items, and the line above the table says how many items in the list are on a timer.

### Playing items only on certain dates

In an item's **Edit** panel (or **Add an item**, or bulk **Set When…**), tick **Only on certain dates** and choose from the list:

| Choice | Plays on |
|--------|----------|
| Before Christmas | up to and including Dec 24 |
| Christmas Eve | Dec 24 only |
| Christmas Day | Dec 25 only |
| Boxing Day | Dec 26 only |
| After Christmas | from Dec 26 |
| After Boxing Day | from Dec 27 |
| Before New Year's | up to and including Dec 31 |
| New Year's Eve | Dec 31 only |
| New Year's Day | Jan 1 only |
| After New Year's | from Jan 2 |
| Between two days… | from one holiday to another, both included: pick each end from Christmas Eve, Christmas Day, Boxing Day, New Year's Eve and New Year's Day (for example *Christmas Eve – New Year's Day*, or *Boxing Day – New Year's Eve*) |
| Custom dates… | a **From** and **To** month and day of your own (both included) |

"Before" stops the day before the holiday, and "after" starts the day after it, so *Before Christmas* includes Christmas Eve and *After Christmas* includes Boxing Day. The open ends meet in mid-year: "before" counts from July 1 and "after" runs until June 30, so they cover any show season. Every choice repeats every year. The **When** column shows the occasion's name, or the custom dates.

**Set it once.** Every choice is stored as month and day, and Christmas and New Year's are on the same dates every year, so your lists keep working next season without any changes.

For example, use **Custom dates** Dec 20 to Dec 20 for "5 sleeps until Christmas", or Dec 1 to Dec 24 for the season without Christmas itself.

A window can run across New Year (Dec 26 to Jan 5 works). The **When** column shows each window, highlighted when the item is outside it today. Items outside their dates sit out of the shuffle. They join the current shuffle on the first night their window opens, and drop out again when it closes. If no item in a list is within its dates, a playlist that asks for that list carries straight on to its next entry.

**When a night ends.** Shows often run past midnight. Under **A show night ends at** (below your lists) you choose when the calendar day changes for Banter. The default is 4 AM, so a Christmas Eve show that runs until 12:30 AM still counts as Dec 24, and the "1 sleep" bit can still play. Set it to **Midnight** to follow the clock exactly. The page shows which day Banter counts today as. Dates follow the time zone set in FPP.

### Renaming a list

Lists made with an earlier version of Banter whose names had spaces are renamed with dashes, and their old addresses (with `%20`) keep working.

The playlist address contains the list's name. If you rename a list, copy the new address into every playlist that used the old one. Until you do, those playlists show FPP's *Dynamic playlist data contained no valid entries* warning and skip the entry.

## How the random pick works

For lists set to **Shuffle**, Banter uses a *shuffle bag*:

1. All the items that are turned on, and within their dates, are shuffled into a random order.
2. Each request takes the next item from that order.
3. When every item has played, the list is reshuffled. If the first item of the new order is the one that just played, it is swapped with another item, so the same bit never plays twice in a row.

Items you add part-way through a shuffle are slotted in at a random point of the current one. Items you remove or turn off are taken out of it. The list page shows how many items are still to play, and **Start a new shuffle** throws the current order away.

If an item can't be played, Banter skips to the next one in the order and notes it in the log. That happens when a playlist item turns out to have no playable steps.

## Using the command

Banter also adds an FPP command, **Banter - Play Random**, for times when no playlist is involved:

- a **schedule** entry or a **Command Preset**,
- a **GPIO** button or an **event**,
- **MQTT**, or any HTTP call to `/api/command`.

| Argument | Meaning |
|----------|---------|
| **Banter List** | the list to pick from (a drop-down of your lists). A list set to **In order** plays its next item, despite the command's name. |
| **When** | **Immediately** pauses whatever is playing, plays the bit and then resumes. If nothing is playing, it just plays the bit. **After Current Item** waits for the current item to finish. |

To do this, the command saves a one-step playlist called **Banter-Command** and asks FPP to insert it. You'll see that playlist in your playlist list. It is rewritten every time the command runs, so leave it alone.

> **Inside a playlist, use a Dynamic entry, not this command.** FPP waits for a plugin command's script to finish while it holds the running playlist. The command therefore hands its work to the background and returns at once. That means the playlist moves on to its next song before the bit is inserted. The Dynamic entry has no such race, because the bit *is* the playlist's next step.

## Working with other plugins

With the Dynamic entry, Banter never pauses, stops, inserts or edits your playlist. To check before/after rules, it only reads FPP's status. FPP itself plays the chosen bit as the current step of the playlist that is already running. Anything that watches or controls playlists therefore sees one ordinary running playlist. That includes the scheduler, MultiSync remotes, request and voting plugins, and plugins that insert songs or jump around in a playlist. FPP's status shows the Dynamic entry, and the bit's note (for example *Banter: Jokes / Knock knock*) tells you what was chosen.

The command uses FPP's standard **Insert Playlist Immediate** and **Insert Playlist After Current**. Plugins that handle inserted playlists handle it like any other insert.

## Statistics

The **Statistics** tab shows, for the period and list you choose:

- the number of bits played, the busiest list and the most played bit,
- a bar chart of **plays per day** (hover over a bar to see the split by list),
- a bar chart of **plays by hour of day**, to see when in the night your bits run,
- tables of plays **by list** and **by item**, with when each last played.

A play is counted when Banter hands an item to FPP. **Export CSV** downloads every play in the period, with the time, list, item, type and whether it came from a playlist or the command. **Clear history** deletes the history for the selected list, or for every list. Clearing cannot be undone, so export first if you want a copy.

Deleted lists and removed items stay in the statistics, marked *deleted* or *removed*, until you clear their history.

## Troubleshooting

| Symptom | What to check |
|---------|---------------|
| FPP warns *Dynamic playlist data contained no valid entries* | The list name in the URL doesn't match a Banter list. Copy the address again from the Banter page. |
| The Dynamic entry is skipped with no warning | The list is turned off, empty, every item in it is turned off, or no item is within its dates tonight. The log says which. |
| An item with a before/after rule never plays | Check the playlist: the chosen sequence must be the nearest sequence on that side of the Banter entry. A media-only song in between breaks the link. Rules are ignored by the command. The log says when Banter couldn't work out the spot. |
| A dated item plays on the wrong night | Check the time zone set in FPP's settings, and the **A show night ends at** setting. |
| FPP warns that the dynamic URL request failed or timed out | The web server didn't answer. Open the address in a browser on the same network, using the player's IP instead of `127.0.0.1`. It should show `{"playlistEntries":[...]}`. Note that each visit counts as a play. |
| The command does nothing | See **Status/Control → File Manager → Logs → plugin-fpp-banter.log**. Also, on FPP versions that can't load plugin commands live, restart FPPD once after installing. |
| A sequence plays without sound | Edit the item: it was added with *(none - lights only)*, or the media file named in the sequence isn't in the media folder. |

Banter writes one log, `plugin-fpp-banter.log`, in FPP's logs folder. It records each pick, each skipped item and any command errors.

## For developers: the API

Every route lives under `/api/plugin/fpp-banter/`.

| Method | Route | Purpose |
|--------|-------|---------|
| GET | `next/<list>` | Pick the next item of a list, record it, and return `{"playlistEntries":[...]}` for a Dynamic entry. Add `?via=command` to mark the play as coming from the command. |
| GET | `lists` | All lists, with play counts, shuffle progress and the next in-order item |
| POST | `lists` | Replace all lists (JSON body `{"lists":[...]}`) |
| GET | `listNames` | List names, used by the command's drop-down |
| POST | `shuffle` | Start a new shuffle, or go back to the top of an in-order list: `{"listId":"..."}`, or `{}` for every list |
| GET | `stats?days=30&list=<listId>` | Aggregated statistics (`days=0` means all time) |
| GET | `history?days=0` | Raw play history |
| POST | `stats/reset` | Clear history: `{"listId":"..."}`, or `{}` for everything |

Like FPP's own API, these routes have no login. Anyone who can reach the player can use them.

## Data, privacy and uninstalling

Banter keeps its data in `media/plugindata/fpp-banter/`:

- `lists.json` holds your lists,
- `state.json` holds the current shuffle of each list,
- `history.jsonl` holds one line per play.

Nothing leaves the player. **Reinstall** (FPP 10.4 and later) keeps all of this. **Uninstall** deletes it, together with the *Banter-Command* playlist.

## Credits

Help pages are rendered with [Parsedown](https://parsedown.org) by Emanuil Rusev (MIT licence, see `help/Parsedown-LICENSE.txt`). The help page approach follows the fpp-after-hours plugin by Jason Cross.
