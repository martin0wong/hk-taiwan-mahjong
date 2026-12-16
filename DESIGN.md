# HK Taiwan Mahjong · first playable design

Four friends, four browsers, one private table. Someone shares a code in their existing group chat. No installation, accounts, matchmaking, spectators, money, or computer seats.

## Feasibility

This is a good fit for the web. A move changes a few kilobytes of state, and nobody needs a 60 Hz network feed. The tricky parts are keeping hands private, resolving conflicting claims and agreeing on house rules. The first test is whether four friends can play through a hand, refresh mid-turn and deal again without a moderator.

## Player journey

1. **Home.** Offer Create room and Join room in English and Traditional Chinese. Give visitors the rules before asking for a name. The visual theme pairs Victoria Harbour and Taipei with hand-carved tile artwork.
2. **Invite.** The host picks a nickname. Generate a random six-character code without ambiguous characters. A link pre-fills the same code. Opening a link never seats someone automatically. Show four named wind positions, free seats, a host marker and a copy action. The host starts the deal with four occupied seats.
3. **Play.** Rotate the view so the local hand is always at the bottom. Show opponents' concealed counts, flowers, melds and discards. Highlight the current wind and latest discard. Tap to raise a tile, then tap that same tile again to discard it. Tapping another tile changes the selection. Only eligible players see claim choices. Do not require everyone to press Pass after each discard.
4. **Resolve.** Reveal every winning hand and the source of the win, or announce a draw. Keep the four players together for another hand. Let people leave explicitly. Refreshing in the same tab should resume a seat.

## First rules profile

Use [港式台牌](https://mahjonglogbook.com/guides/hk-taiwanese-mahjong-rules/) as a reference. Tables vary. These are choices for a casual playtest.

- 144 tiles, including eight flowers and seasons. Four copies of each of 34 regular faces. Auto-replace flowers from the back. Deal 16 each and draw for East. Host starts East, then South, West and North in join order.
- Five sets and a pair. Allow sequences within one suit, triplets and kongs. On a discard, win beats pung or kong, which beats chow. Only the next player may chow. Wait for every possible win, including on an added kong. Score each winner independently using the shared tile. Resolve lower claims in seat order.
- No minimum points. Use the entire wall for the prototype. Retain East on a draw or if East is among the winners. Otherwise rotate. No turn timer for friends.
- Pause automatic flower replacement for a potential seven-to-one split. The drawer can keep a dangerous flower hidden and forfeit winning this hand. A successful steal requires a replacement from the tail to reach 17 tiles. If none remains, the hand is a draw. The host can disable 一搶七 independently.
- A player may declare 叮 with a discard that leaves a standard or special wait. The player then discards only new draws and cannot meld or kong. Waits are private. Passing a win currently allows a later win. An added kong can be robbed for a win.
- The [scoring review sheet](SCORING.md) documents special hands, the chart, assumptions and pairwise 拉數. A deal snapshots the room’s values. The server scores all legal decompositions, prices the highest one and lets the host review counts before settlement. Corrections recompute from the prior hand. Changing the group starts a fresh score.
- Confirm the reserve, passed-claim restrictions, stacking and dealer streaks with the group.

## Architecture

Serve static HTML, CSS, SVG and JavaScript with one Node endpoint. Use a memory store on one local process and a shared [Redis REST database](https://upstash.com/docs/redis/features/restapi) on Vercel. Each room has a short-lived record. Conditionally replace its previous value in a single atomic operation. Re-evaluate racing moves against the latest state. A deal identifier and move number prevent stale discards. Responses contain only public state and the caller's private hand and legal choices. The invite code allows joining, never taking over a seat.

Use periodic reads for the first playtest. At a two-second interval a full table would make 7,200 reads per hour before moves. Measure latency, command count and function usage before public launch. For larger traffic, send a room-changed signal over a private subscription, then fetch a seat-specific view. [Vercel WebSockets](https://vercel.com/changelog/websocket-support-is-now-in-public-beta) are another option with function lifetime and cross-instance coordination to handle. Always resync from storage on reconnect.

Before wider release, add request throttling, abuse controls, disconnected-seat recovery across devices, a host handoff on timeout and cleanup for deserted seats. Validate with four separate mobile clients over a high-latency network. Never log seat secrets, request bodies or the wall.

## Hosting and monetization

Use a separate Vercel project for this repo. Add `game.martin0wong.com` in project settings and use the [suggested CNAME](https://vercel.com/docs/domains/set-up-custom-domain) at the DNS provider. Keep the root site independent. Follow the [infrastructure handoff](INFRASTRUCTURE.md) for environment setup and preview checks.

An ordinary subdomain shares the [parent domain's AdSense approval](https://support.google.com/adsense/thread/207159904/site-management-is-changing-in-adsense?hl=en). [Review covers the site](https://support.google.com/adsense/answer/7584263?hl=en). Check the actual rejection reason before resubmitting. Publish original public rules, sample hands, worked scoring examples and an interactive practice hand that one visitor can use without three friends. Link these from the main site. Approval is uncertain.

Keep gameplay ad-free initially. [Google recommends](https://support.google.com/adsense/answer/2768340?hl=en) removing content ads from gameplay pages or leaving at least 150 px between ads and the game. A 1,024 px table plus two 160 px rails, two 150 px gaps and two 24 px margins needs 1,692 px of viewport width. Prefer rails on wide public guide pages only. Omit them on smaller screens and avoid overlays or layout shifts. An ad-supported deployment requires a [commercial Vercel plan](https://vercel.com/docs/limits/fair-use-guidelines).
