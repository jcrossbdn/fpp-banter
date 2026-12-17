# Banter

Banter is an FPP plugin for the bits between the songs. You put your jokes, skits and other short pieces into named lists. A playlist then asks Banter for a list, for example *Jokes*. Banter picks a random item from that list and FPP plays it as the next step of the playlist, which then carries on with the next song.

- As many lists as you like, each with any number of items.
- An item can be a **sequence** (with or without its audio or video), a **media file** on its own, or a whole **FPP playlist** played as one bit.
- **No repeats until everything has played.** Each list is shuffled. Every item plays once before any item plays again, and a new shuffle never starts with the item that just played.
- **Every play is recorded**, so the Statistics tab can graph how often each list and each item ran, by day and by hour, and export it all as CSV.
- Works on FPP 10.0 and later. Banter runs on the player itself and sends nothing anywhere.

## Quick start

1. Open **Content Setup → Banter**.
2. Under **Your lists**, type a name such as `Jokes` and press **Add**.
3. In **Add an item**, choose the type, pick the file, and press **Add item**. Repeat for every joke.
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

Each item has a **name**, which defaults to the file name. You can rename it in the item table at any time. Its play history stays with the item, because history is kept by an internal id rather than by name.

### Turning things off

- Untick **On** next to an item to rest it without deleting it. It leaves the shuffle until you tick it again.
- Turn a whole list **Off** with the switch at the top of the list. A playlist that asks for a list that is off, or empty, just carries straight on to its next entry.

### Renaming a list

The playlist address contains the list's name. If you rename a list, copy the new address into every playlist that used the old one. Until you do, those playlists show FPP's *Dynamic playlist data contained no valid entries* warning and skip the entry.

## How the random pick works

Banter uses a *shuffle bag* for each list:

1. All the items that are turned on are shuffled into a random order.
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
| **Banter List** | the list to pick from (a drop-down of your lists) |
| **When** | **Immediately** pauses whatever is playing, plays the bit and then resumes. If nothing is playing, it just plays the bit. **After Current Item** waits for the current item to finish. |

To do this, the command saves a one-step playlist called **Banter-Command** and asks FPP to insert it. You'll see that playlist in your playlist list. It is rewritten every time the command runs, so leave it alone.

> **Inside a playlist, use a Dynamic entry, not this command.** FPP waits for a plugin command's script to finish while it holds the running playlist. The command therefore hands its work to the background and returns at once. That means the playlist moves on to its next song before the bit is inserted. The Dynamic entry has no such race, because the bit *is* the playlist's next step.

## Working with other plugins

With the Dynamic entry, Banter never pauses, stops, inserts or edits your playlist. FPP itself plays the chosen bit as the current step of the playlist that is already running. Anything that watches or controls playlists therefore sees one ordinary running playlist. That includes the scheduler, MultiSync remotes, request and voting plugins, and plugins that insert songs or jump around in a playlist. FPP's status shows the Dynamic entry, and the bit's note (for example *Banter: Jokes / Knock knock*) tells you what was chosen.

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
| The Dynamic entry is skipped with no warning | The list is turned off, empty, or every item in it is turned off. |
| FPP warns that the dynamic URL request failed or timed out | The web server didn't answer. Open the address in a browser on the same network, using the player's IP instead of `127.0.0.1`. It should show `{"playlistEntries":[...]}`. Note that each visit counts as a play. |
| The command does nothing | See **Status/Control → File Manager → Logs → plugin-fpp-banter.log**. Also, on FPP versions that can't load plugin commands live, restart FPPD once after installing. |
| A sequence plays without sound | Edit the item: it was added with *(none - lights only)*, or the media file named in the sequence isn't in the media folder. |

Banter writes one log, `plugin-fpp-banter.log`, in FPP's logs folder. It records each pick, each skipped item and any command errors.

## For developers: the API

Every route lives under `/api/plugin/fpp-banter/`.

| Method | Route | Purpose |
|--------|-------|---------|
| GET | `next/<list>` | Pick the next item of a list, record it, and return `{"playlistEntries":[...]}` for a Dynamic entry. Add `?via=command` to mark the play as coming from the command. |
| GET | `lists` | All lists, with play counts and shuffle progress |
| POST | `lists` | Replace all lists (JSON body `{"lists":[...]}`) |
| GET | `listNames` | List names, used by the command's drop-down |
| POST | `shuffle` | Start a new shuffle: `{"listId":"..."}`, or `{}` for every list |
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
