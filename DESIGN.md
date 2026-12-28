# HK Taiwan Mahjong · first playable design

One private table for one to four friends. Share a room code in an existing group chat or fill empty seats with bots. No installation, accounts, matchmaking, spectators or money.

## Feasibility

This is a good fit for the web. A move changes a few kilobytes of state, and nobody needs a 60 Hz network feed. The tricky parts are keeping hands private, resolving conflicting claims and agreeing on house rules. The first test is whether four friends can play through a hand, refresh mid-turn and deal again without a moderator.

## Player journey

1. **Home.** Offer Create room and Join room in English and Traditional Chinese. Give visitors the rules before asking for a name. The visual theme pairs Victoria Harbour and Taipei with hand-carved tile artwork.
2. **Invite.** The host picks a nickname. Generate a random six-character code without ambiguous characters. A link pre-fills the same code. Opening a link never seats someone automatically. Show four named wind positions, free seats, a host marker and a copy action. The host starts the deal with four occupied seats.
3. **Play.** Rotate the view so the local hand is always at the bottom. Center the opposite seat label above its hand. Show opponents' concealed tiles as a row of backs. Give flowers, melds and discards visible ivory and jade edges. Highlight the current wind and latest discard. Highlight discards matching the inspected tile in all four rivers, including between turns. A swipe only previews tiles. A single click or tap discards. In Ding mode, highlight legal discards and show their waits and unseen counts above the hand on hover, focus or swipe. Only eligible players see claim choices. Do not require everyone to press Pass after each discard.
4. **Resolve.** Show the summary over the finished table. Reveal every winning hand and the source of the win, or announce a draw. Let players inspect the rivers and chronological discard history while editing a fan list. Keep the four players together for another hand. Let people leave explicitly. Refreshing in the same tab should resume a seat.

## First rules profile

Use [港式台牌](https://mahjonglogbook.com/guides/hk-taiwanese-mahjong-rules/) as a reference. Tables vary. These are choices for a casual playtest.

- 144 tiles, including eight flowers and seasons. Four copies of each of 34 regular faces. Auto-replace flowers from the back. Deal 16 each and draw for East. In the lobby, seats have no fixed winds until the host rolls three dice. Count from the host as 1 to pick East, then assign South, West and North counterclockwise.
- If the host enables the [opening exchange](README.md#opening-exchange--開局換牌), pause before East draws tile 17. Show the same roll to everyone. Accept one private selection per seat against the same move number. Publish readiness only. The fourth confirmation transfers all four sets or opens the stack picks. An opening flower win skips the exchange.
- Fixed three-tile exchange rolls one red die. A 2 or 4 takes three from 上家 and a 3 or 5 takes three from 下家. On 1 or 6, the server removes three tiles from each hand. Start with East and give each player one turn to take a tile from each of the other three stacks. Send only the owners and remaining counts to clients. Validate all three positions together, then update the hand and advance the move number. East draws after the fourth turn.
- Three-dice exchange rerolls all three on blue 1 or 2 or a red and white total of 5 or 9. Blue 5 or 6 gives one swap. On blue 3 or 4, pause after the first swap for East to draw or call a second swap. Keep the original count and direction, start fresh selections on a new move number and draw exactly once after the last swap. Each player can see both of their own exchanges.
- Five sets and a pair. Allow sequences within one suit, triplets and kongs. On a discard, win beats pung or kong, which beats chow. Only the next player may chow. Wait for every possible win, including on an added kong. Score each winner independently using the shared tile. Resolve lower claims in seat order.
- No minimum points. Use the entire wall for the prototype. A draw or dealer win repeats the round. [Dealer bases](README.md#rounds-and-dealer-repeats--連莊) start at 5 and increase by 10 per repeat for payments involving the dealer. On rotation, reset the base and advance one hand. Four rotations advance the prevailing wind. No turn timer for friends.
- Pause automatic flower replacement for a potential seven-to-one split. The drawer can keep a dangerous flower hidden and forfeit winning this hand. A successful steal requires a replacement from the tail to reach 17 tiles. If none remains, the hand is a draw. The host can disable 一搶七 independently.
- A player may declare 叮 with a discard that leaves a standard or special wait. The table then discards non-winning draws automatically and pauses for wins and flower decisions. The player cannot meld or kong. Waits are private. Passing a win currently allows a later win. An added kong can be robbed for a win.
- For [追牌](https://hktwmjtgt.com/fan/chase), track four identical discards in seat order. The house base is 5 for terminals and honors or 15 for suited ranks 2–8. Only a follower discarding the fresh draw doubles it. The server checks the exact hand index before sorting, including for automatic 叮 discards. A chow, pung or kong clears the run.
- On four matches the opener deposits the final stake into the jackpot. A different fourth discard charges the fourth seat the current stake. During play only 自摸 pays out the jackpot.
- Closing the table settles all pulls first. The host distributes the remaining jackpot to everyone or the lowest scorers. Replace the playable room in one write with the final totals, shares and membership so returning seats can read the same result until expiry.
- A concealed kong or 一台花 (春夏秋冬) collects 5 from each other seat. 一台草 (梅蘭菊竹) collects 1 from each other seat only if the player has yet to complete 一台花. Completing 一台草 first still allows the later 一台花 payment. Record transfers on reveal and replay them against the previous ledger on refresh or correction. These payments leave winning fan and pairwise 拉數 untouched.
- The [fan table](SCORING.md) lists each scoring category and its default values. A deal snapshots the room’s values. The server scores all legal decompositions, prices the highest one and lets the host review counts before settlement. Corrections recompute [pairwise 拉數](lib/score.js) from the prior hand. Changing the group starts a fresh score.
- Keep house-rule adjustments private. Generate a [scoring draft](README.md#report-an-automatic-scoring-error) on the server and return it only to the requester. Players review and submit issues on GitHub under their own accounts.
- Confirm the reserve, passed-claim restrictions and stacking with the group.

## Bot decisions

The server gives a bot the same seat-specific view a human gets. It can see its own hand, public discards, exposed melds, flowers, declarations, remaining tile count, fan prices and open pulls. It cannot see the wall order or another player's concealed tiles. The game engine validates every bot action.

During the opening exchange, every level passes isolated tiles first. After each pick the bot checks the remaining pairs and nearby ranks in the same suit before choosing another tile. A bot dealer calls a second swap only when setting those tiles aside leaves its estimated distance to a win unchanged. When picking from face-down stacks, bots choose a random position in each stack using only public counts.

All levels accept wins, including shared wins, robbed kongs and flower steals. If revealing a flower gives another player 七搶一 and the bot cannot claim 一搶七, it hides the flower. Bots call chow or pung to reduce the estimated distance to a win and take kongs that preserve or improve that distance. They normally declare 叮 when they have a live wait.

After three matching discards, a bot completes 追牌 whenever it can legally discard the matching face. It still declares 叮 if that discard leaves a live wait. Earlier followers use the normal ranking below. When following with a choice of identical copies, a bot plays the fresh draw. The projected gain for a self-draw includes the current jackpot.

1. Count each distinct discard once. Keep live waits whenever possible. Otherwise keep the choices closest to completing five sets and a pair or seven pairs and a pung. The engine recognizes all special hands for waits and wins. The bot does not plan toward thirteen orphans or sixteen unconnected from a distance.
2. Before ready, count unseen draws that would improve the hand. Use a typical 20-point hand, discounted by distance, to estimate their value. When ready, project each live winning tile as a self-draw and as a discard from each opponent. Use the room's actual fan prices and the change in settled-now totals. Discount opponent discards to 40% because they can keep the tile.
3. Subtract estimated deal-in cost separately for each opponent. Readiness rises with 叮, exposed groups and a dwindling wall. A tile's visibility, potential runs and appearance in that player's discards affect the estimate. An old 21-point pull adds 11 points to the swing either way. A repeat carries 32 into the next debt, while a reversal settles only 10 of the old 21. Unrelated balances have no marginal cost when paid in full.
4. Sort by estimated value. Easy rounds down at the 25th percentile, Medium takes the median and Hard rounds up at the 75th percentile. Split an even median randomly and randomize tied choices. A forced discard is the same at every level.

These estimates rank immediate choices. They do not model a full match, simultaneous future winners or every possible future claim. Use the local benchmark to compare both win frequency and points per hand when tuning the weights.

## Architecture

A Cloudflare Worker serves the files in `public/` and handles `POST /api/room`. The local Node server uses the same game logic and keeps rooms in memory by default. In production, [Upstash Redis](https://upstash.com/docs/redis/features/restapi) stores each room for six hours after its last update. Each write checks the previous room value and replaces it in one atomic operation. If another move has already changed the room, the server retries against the latest state. A deal identifier and move number prevent stale discards. Responses contain only public state and the caller's private hand and legal choices. The invite code allows joining, never taking over a seat.

Clients normally poll every 1.25 seconds during play and every two seconds in the lobby or at the results screen. They resync when the tab regains focus or the device reconnects. Monitor latency and Redis command volume as traffic grows. If polling becomes too expensive, a private subscription could notify clients when to fetch a fresh seat-specific view.

The room record stores the deadline for a bot turn or a forced 叮 discard. After 800 ms, the next authenticated poll advances one visible move or collects bot responses to a shared discard. Only the drawing player receives a countdown for a human 叮 discard. Concurrent polls compete for one conditional write. Human choices remain pending until resolved by the normal claim rules. Automatic play pauses when nobody is polling and resumes on reconnect.

Before wider release, add request throttling, abuse controls, disconnected-seat recovery across devices, a host handoff on timeout and cleanup for deserted seats. Validate with four separate mobile clients over a high-latency network. Never log seat secrets, request bodies or the wall.

## Hosting and monetization

The game runs on `game.martin0wong.com` independently of the root site. See the [Cloudflare deployment guide](cloudflare/README.md) for build settings and Upstash credentials. To check a new deployment, create a room, join from a second browser and refresh both seats.

An ordinary subdomain shares the [parent domain's AdSense approval](https://support.google.com/adsense/thread/207159904/site-management-is-changing-in-adsense?hl=en). [Review covers the site](https://support.google.com/adsense/answer/7584263?hl=en). Check the actual rejection reason before resubmitting. Publish original public rules, sample hands, worked scoring examples and an interactive practice hand that one visitor can use without three friends. Link these from the main site. Approval is uncertain.

Keep gameplay ad-free initially. [Google recommends](https://support.google.com/adsense/answer/2768340?hl=en) removing content ads from gameplay pages or leaving at least 150 px between ads and the game. A 1,024 px table plus two 160 px rails, two 150 px gaps and two 24 px margins needs 1,692 px of viewport width. Prefer rails on wide public guide pages only. Omit them on smaller screens and avoid overlays or layout shifts.
