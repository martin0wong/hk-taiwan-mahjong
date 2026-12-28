# 港式台牌

A private browser table for Hong Kong–style Taiwanese mahjong. Play solo against three bots or mix friends and bots at a four-seat table. English and Traditional Chinese. No accounts, matchmaking, ads or betting.

## Run locally

Use Node.js 26. The local Node server and game tests need no packages. The [Cloudflare Worker](cloudflare/README.md) has its own build tools.

```sh
npm start
npm test
```

Open [localhost:3000](http://localhost:3000). Create a room with a nickname. Share the room code with friends or use **Add bot** on each open seat. For local multiplayer, open the invite link in fresh tabs with distinct nicknames. Duplicating an existing tab may copy its seat. For separate devices on a trusted LAN, open the host computer's LAN address instead of localhost before creating the room.

The host rolls three dice once all four seats are filled. Count from the host as 1 to pick East, then assign South, West and North counterclockwise, and start the deal. Hover over a tile or slide a finger across your hand to highlight all matching discards in blue. This also works between turns and with a locked hand. Lifting your finger after a swipe keeps the tile in your hand. Click or tap once to discard. You can also focus a tile with Tab and press Enter or Space.

Draws and flower replacements happen automatically. Respond to any offered claims, including Pass. After a win or draw the host can deal again. Returning to the game tab or reconnecting to the network automatically updates the table using your existing seat. Refreshing the same tab also restores your seat. Leaving or removing a player cancels the current hand. Explicitly leaving as host transfers the role to another player.

Local rooms live in memory by default. Restarting the server clears them. `npm run dev` watches server files and restarts on changes. Rooms expire six hours after the last successful change.

## Opening exchange · 開局換牌

The host can set **Opening exchange** in the lobby or under **Scoring table · Advanced** between hands. The default is **Off**. After the opening flower decisions, the dice roll on the felt. Refreshing the page or using reduced motion goes straight to the result.

Select regular tiles from your 16, including mixed suits, winds and dragons. Flowers stay with you. Tap a selected tile to deselect it. **Confirm** locks your choices, even if you refresh. East draws tile 17 after the exchange finishes. Reopen your private exchange record under **Points · 拉數**.

### 1 die · 3 tiles · 單骰固定換三張

Everyone puts out three tiles face down. One red die determines how you receive three back.

| Roll | Receive |
| --- | --- |
| 1, 6 | Pick one tile from each of the three other players’ stacks, starting with the dealer. |
| 2, 4 | Take all three from 上家, the previous player. Your three go to 下家. |
| 3, 5 | Take all three from 下家, the next player. Your three go to 上家. |

On 1 or 6, the dealer picks first, then each seat in turn order. Choose one back in each named stack. Tap another back in the same stack to change your pick. A sole remaining tile is preselected. Press **Take tiles** to confirm all three. The next player picks from the remaining tiles. The other rolls exchange all four sets simultaneously.

### 3 dice · 3–6 tiles · 三骰換三至六張

Reroll **all three dice** if blue shows **1 or 2**, or if red and white add up to **5 or 9**. Use the final roll for both the number of tiles and the direction. Count yourself as 1 when finding the recipient.

| Red + white | Send to |
| --- | --- |
| 2, 6, 10 | 下家 · Right |
| 3, 7, 11 | 對家 · Across |
| 4, 8, 12 | 上家 · Left |
| 5, 9 | Reroll all three dice. |

On **blue 3 or 4**, everyone swaps that many tiles. After seeing the incoming tiles, the dealer can choose **Draw and play** or **Swap again**. A second swap uses the same count and direction. Everyone chooses afresh from their updated hand, including any tiles just received. The dealer draws tile 17 after the final swap. Both swaps are recorded privately under **Points · 拉數**.

On **blue 5 or 6**, everyone swaps that many tiles once. The fixed one-die mode also ends after one exchange.

See the [exchange rules](lib/exchange.js) and [tests for dice, privacy and turn order](test/exchange.test.js).

## Playing with bots

The host picks **Easy**, **Medium** or **Hard** separately for each bot. Use the × in the lobby to free a seat for a friend. Between hands, open **Bot difficulty** to adjust the levels while keeping the same players, scores and 拉數. Only humans can host.

Each bot sees its own hand and public information. All levels take wins. Difficulty controls the quality of discard choices, with targets near the 25th, 50th and 75th percentiles of estimated value among tiles that preserve hand progress. See [how bots rank discards](DESIGN.md#bot-decisions) for the assumptions.

Run `node scripts/benchmark-bots.js` for a local comparison over 96 hands. An optional argument sets the number of 24-hand batches. Each batch rotates the fourth seat's difficulty and carries pulls across eight hands per table. The report counts shared wins for every winner and includes outstanding pulls in points per hand. Results vary with the deals.

### Will a bot follow my discard?

On the second and third discards, a bot [ranks its choices](lib/bots.js#L142-L172) using hand progress, unseen tiles, difficulty and 拉數. If you discard 七萬, [`discardRisk`](lib/bots.js#L86-L100) gives 七萬 one quarter of its usual danger weight **against you**. It checks your whole river, including older discards.

After three consecutive matches, [all three bot levels](lib/bots.js#L193-L216) play the fourth copy if they can, to avoid the 5-point fee. Wins, flower decisions and locked 叮 draws take priority.

This [fixed-deal test](test/bots.test.js#L197-L221) gives the Hard bot in South the same opening hand, including 三萬 and 七萬, in all three cases.

| East discards | South draws | South discards |
| --- | --- | --- |
| 七萬 | 東 | 七萬 |
| 三萬 | 東 | 三萬 |
| 七萬 | 六萬 | 一筒, keeping 六萬 and 七萬 together |

Run `node --test --test-name-pattern="follow a discard" test/bots.test.js` to replay these choices.

To check [blue discard highlights](public/app.js#L270-L275), hover over any tile you hold that appears in a river. The order of play makes no difference. After 叮, [automatic discards](lib/game.js#L202-L206) follow the player's own draw. Each discard goes through the usual [claim checks](lib/game.js#L159-L178).

## 追牌 and the jackpot

Four players in turn discard the same face. The opener sets the base. A **追** badge marks a held copy that continues the chase at its current value. **追×2** marks the fresh draw that doubles it. If you hold and draw the same face, the copy you click determines the amount.

| Opening tile | All follows held | 1 fresh follow | 2 fresh follows | 3 fresh follows |
| --- | ---: | ---: | ---: | ---: |
| 1, 9, wind or dragon | 5 | 10 | 20 | 40 |
| Suited 2–8 | 15 | 30 | 60 | 120 |

- **Four matches** — The opener pays the full amount into the jackpot. If East opens 七萬, South plays a held 七萬 and West and North each discard a freshly drawn 七萬, East deposits **60** (15 × 2 × 2).
- **Three matches, then a different discard** — The fourth player deposits the **current stake**, even if they held a matching tile. If East opens 七萬, South follows from hand and West follows with a fresh draw, North pays **30** for breaking the chase. North's different discard starts a new chase. Breaking a shorter run costs nothing.
- **Interruptions** — A chow, pung or kong breaks the run. Passing keeps it live. Flowers never count, but the ordinary replacement counts as a fresh draw. If the hand ends before the fourth discard, nobody pays for that run.

The payer's balance drops as soon as the fourth discard lands. Draws, discard wins (including multiple winners), robbed kongs and flower steals carry the jackpot forward. The next **自摸** collects it all, including any deposits from that hand.

**暗槓** collects 5 points from each opponent immediately, for 15 total. Flower payments depend on which set that player reveals first. A stolen flower does not trigger another collection. These immediate payments are separate from winning fan and 拉數.

| Sets revealed by the same player | Each opponent pays | Player collects |
| --- | ---: | ---: |
| 一台草 (梅蘭菊竹) only | 1 | 3 |
| 一台花 (春夏秋冬) only | 5 | 15 |
| 一台草 then 一台花 | 1 then 5 | 18 |
| 一台花 then 一台草 | 5 then 0 | 15 |

Signed amounts appear next to the paying seats and the recipient or jackpot. Open **Points · 拉數** for the individual transfers, current pool and balances.

See [chase tracking](lib/chase.js), [jackpot settlement](lib/score.js) and [the replay tests](test/chase.test.js). Run `node --test test/chase.test.js` to check all 34 faces and all eight combinations of held and fresh follows.

## At the table

On a phone, turn the device sideways for play and hand review. If rotation is locked, hold the top of your phone to the left. The lobby follows the device orientation.

Your hand runs along the near edge. A gap marks a fresh draw. Discards face the player who played them and form rows of six around the center. The lit wind marks the current turn and the number shows tiles left in the wall. Each seat shows its total if all pulls settled now. Screen readers can announce each concealed count.

The speaker button mutes the game on this device. After a refresh, tap the page to enable audio. Both interface languages use Cantonese calls for 上、碰、槓、叮、食糊、自摸 and 流局. Calls follow confirmed table changes, so a competing claim that loses priority stays silent.

[`table.mp3`](public/table.mp3) contains a synthesized tile click, seven calls generated offline with the [Canto-TTS Nano default voice](https://huggingface.co/typangaa/canto-tts-nano), and a turn chime. [`sounds.js`](public/sounds.js) plays individual clips locally. No voice service or microphone is needed.

## Hosting and branch checks

GitHub Actions checks branches and pull requests without deploying them. Workers Builds publishes reviewed changes from `main` to Cloudflare. See the [deployment guide](cloudflare/README.md) for the build settings, Upstash storage and rollback steps.

## Scope

See the [design and rule choices](DESIGN.md) for claim priority, deferred house rules, and hosting considerations. Wins include standard five-set hands plus a pair, seven pairs and a pung, thirteen orphans, and sixteen unconnected. If a player closes a tab without leaving, their seat stays occupied. The host can remove a missing guest. A lost host tab may require a fresh room.

## Ding and scoring

Gold dots mark possible Ding discards. Press **Ding · 叮** to highlight them and dim the rest of your hand. Hover, use Tab or slide a finger over a highlighted tile to see your waits above the hand. Only you can see the preview.

Each wait shows how many copies are unseen. Start with four and subtract your hand, all discards and all sets visible to you. For example, if you hold one Red Dragon and two have been discarded, one is unseen. Another player could be holding it.

Click or tap a highlighted tile once to discard and declare. **Cancel 叮** or Escape returns to normal play. Outside Ding mode a gold-marked tile discards normally.

Your 叮 discard lies sideways in the river. If someone takes it for 上、碰 or 槓, your next discard that stays in the river lies sideways instead. The 叮 badge stays beside your name. Only the original discard counts as the declaration in scoring and history.

After declaring, hover over the gold **!** on the right of your hand or focus it with Tab. Click or tap to keep the panel open. Tap again, tap elsewhere or press Escape to close it. Only you see your waits. The counts below each tile update as play continues. A dimmed tile with **×0** means all four copies are visible.

After Ding, the table automatically discards non-winning draws, including ordinary replacement tiles. A winning draw waits for you to choose **Win** or discard that tile to pass. Flower decisions and opportunities to win on another player's discard still wait for your response.

- **一發** lasts through the next three opponents' discards and your first draw. Any chow, pung, kong or your next discard ends it, including an automatic discard.
- **食聽牌** scores 5 for each player who wins on the discard used to declare 叮. Later discards from the same player do not qualify.
- **聽牌自摸** scores 10 by default and includes 自摸 and 聽牌. If the hand earns **門前清自摸**, it scores that award plus **聽牌** instead, for 15 by default. 天聽 and 地聽 have separate rules.
- **缺五** requires a hand free of fives, winds and dragons, including any melds.
- **缺一門** requires exactly two of 萬、筒、索 and no winds or dragons. The host can enable **缺一門 · Allow winds and dragons** in Advanced.
- A winning discard opens the chow it completes for **明 / 暗** scoring. Other sets keep their own status and the hand can still score **門前清**.
- **相逢** counts each matching pair of chows across two suits. For example, two 123萬 and one 123筒 give two matches. If the discard completes one 123萬, one match scores 明 and the other 暗. Three matching suits score **三相逢**.
- **老少上** counts every 123–789 pairing in the same suit. Two 123索 and one 789索 score twice. Each pair uses its own 明 or 暗 tier. **清龍** reserves one 123、456、789 in its suit before pairing any remaining chows.
- **十六不搭** excludes **七門齊** for both ordinary and wide waits. Individual flowers still score.
- All **步高** patterns require consecutive starting ranks. For example, 234索、345萬、456筒 qualifies for 三色三步高. Within each of 一色 and 三色, count every distinct combination at the longest qualifying length. Two 123萬 chows with 234索 and 345筒 give two 三色三步高, each scored as 明 or 暗 according to the chows it uses.

The [default fan table](SCORING.md) lists 109 scoring entries in Chinese and English, with 160 individually editable values. In the lobby or between hands, the host can open **Scoring table · Advanced**, turn on **Custom values**, search by Chinese or English name and save changes. Zero is allowed. Switching off custom scoring keeps the edits available. **Reset defaults** followed by **Save** removes them. Settings apply to the whole room starting with the next deal.

Each payer owes the base plus the fan breakdown. A shared discard or robbed kong can earn each winner 10 fan for 一炮雙響 or 20 for 一炮三響. Pulls are calculated separately for each winner against the same previous ledger.

Flowers normally replace automatically. When a seven-to-one split is possible, the drawer gets a private choice. **Hide · 相公** keeps the flower concealed and prevents winning or claiming for the rest of the hand. A flower steal requires a replacement from the tail to reach 17 tiles. No replacement means a draw. The host can disable **一搶七** in the scoring table independently of custom values.

Use **Points · 拉數** to view each pending balance and the totals if everyone settled now. Redealing keeps the four players’ points. Leaving or removing a player resets all points for the group.

## Rounds and dealer repeats · 連莊

The header starts at **East 1** (東一局). A draw or a win that includes the dealer keeps the round and adds one repeat for the next hand. Otherwise the next player deals and the repeat count resets. After East 4 comes South 1, then West and North in the same order. The table continues at East 1 after North 4. 正風 follows the displayed wind. 正位 follows the player's seat relative to the dealer.

For **連幾拉幾**, each 台 is 5 points. The dealer base is `5 × (1 + 2 × repeats)` before fan and 拉數. Payments between two non-dealers always start at 5. Immediate payments for 暗槓, flowers and 追牌 stay fixed.

| Dealer repeats | Base when the dealer wins or pays | Base between non-dealers |
| --- | ---: | ---: |
| 0 | 5 | 5 |
| 1 | 15 | 5 |
| 2 | 25 | 5 |
| 3 | 35 | 5 |

For example, with two repeats and a non-dealer's 10-fan self-draw, the dealer owes 35 and the other two opponents owe 15 each before outstanding pulls. The [round and settlement tests](test/rounds.test.js) cover draws, shared wins, reversals and the third-pull cutoff.

## Review a hand

**Summary** opens over the finished table. Use **View table** to inspect the rivers and **Show summary** to return. **Discards** shows the play order, including 叮 declarations and tiles taken for 上、碰、槓 or a win. Switching views keeps your draft. Hands that started before discard tracking was available omit the **Discards** tab.

For house rules, use **Review awards** beside the winner's points. Counted fan appear first. Search the flat **Category · Fan** list in either language, then use the count buttons or enter a number. Only the host can apply changes before settlement. **Use automatic** restores the original counts. **Other fan** is a separate adjustment.

**End tally now · 埋單結清** closes the room after any win or draw. All open pulls settle in full. If a jackpot remains, the host can split it among all four players or award it to the lowest scorer. Tied lowest scorers share the award. Leftover whole points go to lower scores first, with ties broken in turn order starting at the dealer.

Everyone returns to the lobby with just the final scores and any jackpot shares. The room code stops accepting players. A disconnected player can still retrieve the final scores with their existing seat until expiry.

### Report an automatic scoring error

Anyone seated can choose **Report incorrect** for a winner, correct the counts and select **Prepare GitHub draft**. The host can uncheck **Apply to this hand** to leave the table score alone. The draft always compares against the original automatic result, even after a host edit. Regular score edits stay in the room.

Choose **Review draft on GitHub** to open the prefilled issue. Sign in to your own GitHub account, check the details and submit there. The issue becomes public under your GitHub username when you submit. The game only prepares drafts and needs no GitHub credentials.

The [report builder](lib/report.js) includes the selected winning hand, public calls, flowers, discard order, scoring settings and both fan lists. It excludes in-game names, room codes, seat tokens, other hands, private exchanges and wall order.

## Code guide

- `lib/game.js` handles deals, legal moves, claims and filtered table views.
- `lib/rooms.js` handles membership, host controls and rematches.
- `lib/bots.js` chooses moves from a filtered table view, the current ledger and the room's fan prices.
- `public/fan.js` supplies the shared catalog. `lib/hands.js` enumerates legal shapes, `lib/patterns.js` selects awards and `lib/score.js` computes settled totals and outstanding pulls.
- `lib/store.js` conditionally writes each room to memory or Redis.
- `cloudflare/worker.js` handles the production room API. `server.js` serves the same commands and static files locally on Node.
- `public/` contains the web app and local artwork.
- `test/game.test.js` checks hand logic, tile conservation and four-player HTTP play.
