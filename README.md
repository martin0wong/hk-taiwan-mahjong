# Jade Room · 港式台牌

A private browser table for four friends playing Hong Kong–style Taiwanese mahjong. English and Traditional Chinese. No accounts, matchmaking, ads or betting.

## Run locally

Use Node.js 26 to match Vercel. There are no packages to install.

```sh
npm start
npm test
```

Open [localhost:3000](http://localhost:3000). Create a room with a nickname. Share the room code or paste the invite link into **three fresh tabs** with distinct nicknames. Duplicating an existing tab may copy its seat. For separate devices on a trusted LAN, open the host computer's LAN address instead of localhost before creating the room.

The host can start with four occupied seats. Tap a tile to raise it, then tap it again to discard. Tapping another tile changes the selection. Draws and flower replacements happen automatically. Respond to any offered claims, including Pass. After a win or draw the host can deal again. Refresh in the same tab to recover a seat. Leaving or removing a player cancels the current hand. Explicitly leaving as host transfers the role to another player.

Local rooms live in memory by default. Restarting the server clears them. `npm run dev` watches server files and restarts on changes. Rooms expire six hours after the last successful change.

## At the table

Each opponent has a row of tile backs. The gap at one end marks a fresh draw. The center number shows tiles left in the wall. Screen readers can still announce each concealed count.

The speaker button mutes the game on this device. After a refresh, tap the page to enable audio. Both interface languages use Cantonese calls for 上、碰、槓、叮、食糊、自摸 and 流局. Calls follow confirmed table changes, so a competing claim that loses priority stays silent.

[`table.mp3`](public/table.mp3) contains a synthesized tile click, seven calls generated offline with the [Canto-TTS Nano default voice](https://huggingface.co/typangaa/canto-tts-nano), and a turn chime. [`sounds.js`](public/sounds.js) plays individual clips locally. No voice service or microphone is needed.

## Vercel Speed Insights

The game loads [Speed Insights](https://vercel.com/docs/speed-insights/quickstart) from Vercel on HTTPS. The local HTTP server skips it.

## Scope

See the [design and rule choices](DESIGN.md) for claim priority, deferred house rules, and hosting considerations. Wins include standard five-set hands plus a pair, seven pairs and a pung, thirteen orphans, and sixteen unconnected. If a player closes a tab without leaving, their seat stays occupied. The host can remove a missing guest. A lost host tab may require a fresh room.

## Ding and scoring

Select a gold-marked tile and press **Ding · 叮** to preview your waits privately. Confirm to discard it and lock your hand. A normal second tap still discards without declaring. Once locked, you can win or pass, and only the newly drawn tile can be discarded.

The [reference chart](scoring%20reference.jpg) supplies 109 scoring entries with 160 individually editable values. In the lobby or between hands, the host can open **Scoring table · Advanced**, turn on **Custom values**, search by Chinese or English name and save changes. Zero is allowed. Switching off custom scoring keeps the edits available. **Reset defaults** followed by **Save** removes them. Settings apply to the whole room starting with the next deal.

Each payer owes 5 base points plus the fan breakdown. A shared discard or robbed kong can earn each winner 10 fan for 一炮雙響 or 20 for 一炮三響. Open each winner’s **Score breakdown** to review awards or add extra fan. Pulls are calculated separately for each winner against the same previous ledger. See [SCORING.md](SCORING.md) for examples and the full chart.

Flowers normally replace automatically. When a seven-to-one split is possible, the drawer gets a private choice. **Hide · 相公** keeps the flower concealed and prevents winning or claiming for the rest of the hand. A flower steal requires a replacement from the tail to reach 17 tiles. No replacement means a draw. The host can disable **一搶七** in the scoring table independently of custom values.

Use **Points · 拉數** to view each pending balance and the totals if everyone settled now. Redealing keeps the four players’ points. Leaving or removing a player resets all points for the group.

- `lib/game.js` handles deals, legal moves, claims and filtered table views.
- `lib/rooms.js` handles membership, host controls and rematches.
- `public/fan.js` supplies the shared catalog. `lib/hands.js` enumerates legal shapes, `lib/patterns.js` selects awards and `lib/score.js` computes settled totals and outstanding pulls.
- `lib/store.js` conditionally writes each room to memory or Redis.
- `api/room.js` is the browser's single JSON endpoint.
- `public/` contains the web app and local artwork.
- `test/game.test.js` checks hand logic, tile conservation and four-player HTTP play.
