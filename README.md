# Jade Room · 港式台牌

A private browser table for Hong Kong–style Taiwanese mahjong. Play solo against three bots or mix friends and bots at a four-seat table. English and Traditional Chinese. No accounts, matchmaking, ads or betting.

## Run locally

Use Node.js 26 to match Vercel. There are no packages to install.

```sh
npm start
npm test
```

Open [localhost:3000](http://localhost:3000). Create a room with a nickname. Share the room code with friends or use **Add bot** on each open seat. For local multiplayer, open the invite link in fresh tabs with distinct nicknames. Duplicating an existing tab may copy its seat. For separate devices on a trusted LAN, open the host computer's LAN address instead of localhost before creating the room.

The host can start with four occupied seats. Hover over a tile or slide a finger across your hand to highlight all matching discards in blue. This also works between turns and with a locked hand. Lifting your finger after a swipe keeps the tile in your hand. Click or tap once to discard. You can also focus a tile with Tab and press Enter or Space.

Draws and flower replacements happen automatically. Respond to any offered claims, including Pass. After a win or draw the host can deal again. Refresh in the same tab to recover a seat. Leaving or removing a player cancels the current hand. Explicitly leaving as host transfers the role to another player.

Local rooms live in memory by default. Restarting the server clears them. `npm run dev` watches server files and restarts on changes. Rooms expire six hours after the last successful change.

## Playing with bots

The host picks **Easy**, **Medium** or **Hard** separately for each bot. Use the × in the lobby to free a seat for a friend. Between hands, open **Bot difficulty** to adjust the levels while keeping the same players, scores and 拉數. Only humans can host.

Each bot sees its own hand and public information. All levels take wins. Difficulty controls the quality of discard choices, with targets near the 25th, 50th and 75th percentiles of estimated value among tiles that preserve hand progress. See [how bots rank discards](DESIGN.md#bot-decisions) for the assumptions.

Run `node scripts/benchmark-bots.js` for a local comparison over 96 hands. An optional argument sets the number of 24-hand batches. Each batch rotates the fourth seat's difficulty and carries pulls across eight hands per table. The report counts shared wins for every winner and includes outstanding pulls in points per hand. Results vary with the deals.

## At the table

On a phone, turn the device sideways for play. If rotation is locked, hold the top of your phone to the left. The lobby and results follow the device orientation.

Your hand runs along the near edge. A gap marks a fresh draw. Discards face the player who played them and form rows of six around the center. The lit wind marks the current turn and the number shows tiles left in the wall. Each seat shows its total if all pulls settled now. Screen readers can announce each concealed count.

The speaker button mutes the game on this device. After a refresh, tap the page to enable audio. Both interface languages use Cantonese calls for 上、碰、槓、叮、食糊、自摸 and 流局. Calls follow confirmed table changes, so a competing claim that loses priority stays silent.

[`table.mp3`](public/table.mp3) contains a synthesized tile click, seven calls generated offline with the [Canto-TTS Nano default voice](https://huggingface.co/typangaa/canto-tts-nano), and a turn chime. [`sounds.js`](public/sounds.js) plays individual clips locally. No voice service or microphone is needed.

## Vercel Speed Insights

The game loads [Speed Insights](https://vercel.com/docs/speed-insights/quickstart) from Vercel on HTTPS. The local HTTP server skips it.

## Scope

See the [design and rule choices](DESIGN.md) for claim priority, deferred house rules, and hosting considerations. Wins include standard five-set hands plus a pair, seven pairs and a pung, thirteen orphans, and sixteen unconnected. If a player closes a tab without leaving, their seat stays occupied. The host can remove a missing guest. A lost host tab may require a fresh room.

## Ding and scoring

Gold dots mark possible Ding discards. Press **Ding · 叮** to highlight them and dim the rest of your hand. Hover, use Tab or slide a finger over a highlighted tile to see your waits above the hand. Only you can see the preview.

Each wait shows how many copies are unseen. Start with four and subtract your hand, all discards and all sets visible to you. For example, if you hold one Red Dragon and two have been discarded, one is unseen. Another player could be holding it.

Click or tap a highlighted tile once to discard and declare. **Cancel 叮** or Escape returns to normal play. Outside Ding mode a gold-marked tile discards normally.

After Ding, the table automatically discards non-winning draws, including ordinary replacement tiles. A winning draw waits for you to choose **Win** or discard that tile to pass. Flower decisions and opportunities to win on another player's discard still wait for your response.

The [default fan table](SCORING.md) lists 109 scoring entries in Chinese and English, with 160 individually editable values. In the lobby or between hands, the host can open **Scoring table · Advanced**, turn on **Custom values**, search by Chinese or English name and save changes. Zero is allowed. Switching off custom scoring keeps the edits available. **Reset defaults** followed by **Save** removes them. Settings apply to the whole room starting with the next deal.

Each payer owes 5 base points plus the fan breakdown. A shared discard or robbed kong can earn each winner 10 fan for 一炮雙響 or 20 for 一炮三響. Open each winner’s **Score breakdown** to review awards or add extra fan. Pulls are calculated separately for each winner against the same previous ledger.

Flowers normally replace automatically. When a seven-to-one split is possible, the drawer gets a private choice. **Hide · 相公** keeps the flower concealed and prevents winning or claiming for the rest of the hand. A flower steal requires a replacement from the tail to reach 17 tiles. No replacement means a draw. The host can disable **一搶七** in the scoring table independently of custom values.

Use **Points · 拉數** to view each pending balance and the totals if everyone settled now. Redealing keeps the four players’ points. Leaving or removing a player resets all points for the group.

- `lib/game.js` handles deals, legal moves, claims and filtered table views.
- `lib/rooms.js` handles membership, host controls and rematches.
- `lib/bots.js` chooses moves from a filtered table view, the current ledger and the room's fan prices.
- `public/fan.js` supplies the shared catalog. `lib/hands.js` enumerates legal shapes, `lib/patterns.js` selects awards and `lib/score.js` computes settled totals and outstanding pulls.
- `lib/store.js` conditionally writes each room to memory or Redis.
- `api/room.js` is the browser's single JSON endpoint.
- `public/` contains the web app and local artwork.
- `test/game.test.js` checks hand logic, tile conservation and four-player HTTP play.
