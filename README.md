# Inkling

**A wallet for people who can't read.** A mother makes one drawing for her daughter: a face, a flower, whatever she likes. When her daughter pays, it lights up. A stranger's message or payment leaves it dark.

**Try it:** [live page], a one-minute demo in your browser. It runs on Stellar's test network: no real money, nothing to install. **Watch it:** [the whole story in 93 seconds][video].

![A mother makes a drawing for her daughter. The daughter taps it to send $5, and it lights up on her mother's phone. A stranger copies the payment: it stays dark. A thief with the mother's phone can only pay her grocer.](docs/inkling.webp)

- **A fake payment leaves it dark.** Of 1,000 people asked at markets in Kenya in 2025, 70% had met a fraud attempt within a year. The most common trick: [asking them to reverse a payment nobody made][ipa].
- **Same app, same address, same $5.** [Her daughter's][lit] lit the drawing. [A stranger's copy][copy] didn't: the address carries a one-time stamp, and her daughter had used it.
- **It works from a real wallet.** $5 from Varial's phone app, the Stellar Development Foundation's [own wallet][sdf], lit it too.
- **Steal her phone, and all you can do with her money is pay her grocer,** up to [$20 a week][over]. Her phone can only pay people on her list, and here that's one person. We tried to [pay ourselves][thief]: refused. So were [163 other calls](scripts/doors.mjs) we asked the network about.
- **Who it's for:** people who get money from their family or from an aid program. UNDP [piloted Stellar payments][undp] in The Gambia, where about 4 in 10 adults [can't read][gambia], and asks: "What literacy can we assume?" We paid a wallet opened from the code of the platform it used: with a stamp, it [lit up][sdplit]. The platform can't make stamps [yet](#who-its-for).
- **Check it all with one command:** `node scripts/scene.mjs` plays the whole story on the test network in about a minute and prints the transaction of each payment and refusal.

## How to run

The live page needs nothing. To run your own copy you need [Node.js](https://nodejs.org) 22.12 or newer (we used 24). No packages to install, no environment variables.

```sh
node server.mjs
```

Open the address it prints (http://localhost:4320). The page makes its own test accounts on Stellar's test network, so there is nothing to set up. Without a connection, http://localhost:4320/?sim plays the same story as practice and sends nothing, so it leaves out the buttons of steps 2, 4 and 5 below. On this copy Elif's own phone is a second window, not a code to scan: a real phone can't reach your localhost.

No browser at hand? `node scripts/scene.mjs` plays the same story in the terminal.

## How it works

**What's new here?** Since [November 23, 2026][bell], a contract wallet's `C…` address can carry a number, and then it starts with `W…`. Stellar added this so that one contract could [keep many balances apart][cap], with a fixed number for each. Inkling makes a new number for every payment, and the number says who paid.

**The stamp** is that number. When the mother finishes a drawing, her daughter Elif's phone gets it once, together with a secret: it scans a code on her mother's phone or opens a link. From the two it mixes a new stamp for each payment ([stamp.js](public/stamp.js)):

```
seal  = SHA-256(strokes ‖ 16 random bytes)
stamp = r ‖ HMAC-SHA-256(seal, "inkling:" ‖ r)[0..4]    r = 4 random bytes
```

**Who turns on the light?** The mother's phone, not a contract. It reads each payment from the public ledger and does the same math. A used stamp stays dark. So does a made-up one: it fits one time in 4 billion, and each try costs the stranger at least $0.50, because less never lights it. Whatever the light does, the money is hers.

**Can a stranger ever light it?** Not with a message, and not by copying a payment that already lit it. With $0.50 or more of their own money they can, in two cases: they have the invite link or her phone, or they use a stamp of Elif's that hasn't lit it yet, because her payment is still on its way, failed or was under $0.50. She keeps what they send.

**How long is it lit?** Until she puts her phone down (here: until the next scene) or more money comes. So an old light can't back up a new lie.

**Why a drawing, not a photo?** It's her own sign for Elif: a face, a flower, a bird, whatever she'll know again. In a [2009 study][doodles] of picture logins, people's own doodles worked better than their own photos. In [interviews][paper] with nine adults learning to read, doodles were one of the ways to tell contacts apart on paper. It also fits inside the invite link, so no server stores it (the link carries 90 points: a crowd of tiny faces would lose some). The light itself would work with a photo too: the secret does the checking. We haven't tested the two side by side.

**Why coins, not digits?** In a 2026 study in Sierra Leone with 34 women who couldn't read a four-digit number, 29 [couldn't read a two-digit one][digits] either. In its tests, [pictures of banknotes][notes] were easy to understand. So her phone shows a coin for each dollar, to the nearest one, up to 100. A real app would show her own country's money.

**Why not just call Elif?** When Elif picks up, that works. A liar counts on the times she doesn't. Her voice message can say she paid. It can't show that the money came, or which payment is hers. The light needs both: the money and Elif's stamp. Her phone could say so out loud, but then everyone near her hears that she has money.

**Why not a memo?** The mother can't write down 24 secret words, so her wallet is a contract. Stellar [refuses memos][memo] to contracts (`txSorobanInvalid`).

**Why not look at the sender?** Many people pay from Elif's app, all from one account. On mainnet, about 4 in 10 USDC payments of $1 or more came from wallets that paid ten or more addresses. We don't know who owns them (21 samples in December 2026, 32% to 61%: `node scripts/shared-senders.mjs`).

**Who can she pay?** That is up to the contract, not the phone. Her wallet is OpenZeppelin's smart account: her phone's key can only pay the people on her list, up to $20 a week. Someone new needs two other keys together: Elif's, and her lock, which a real app would keep behind her fingerprint.

**Then why the light?** The contract protects the money in her wallet. The light protects the cash in her hand: a stranger with a lie can still ask for that.

## Check it yourself

1. Play the [live page] as mother, daughter and stranger.
2. Press **"Be Elif on your own phone"** and scan the code (your own copy opens a window instead). Tap the drawing there: it lights up on your computer.
3. Press **"Steal her phone"**. Refused: [$5 to yourself][thief], [adding yourself to her list][join]. Paid: [the grocer][grocer].
4. Press **"Pay from any Stellar tool"** for an address, and send it test USDC ([20 free][faucet]), $0.50 or more, as we did from Varial's phone app and [Stellar Lab][tool]. No wallet? `node scripts/pay.mjs W…` opens an account the page has never seen, with free test money, and pays from there.
5. Press **"Save phone.json"** (her test phone: its key, its secret, no real money), then run these:

```sh
node scripts/verify.mjs ~/Downloads/phone.json   # which payments lit the drawing (the network remembers a week)
node scripts/rob.mjs ~/Downloads/phone.json      # 6 tries with her key; 32 functions 5 ways and 3 disguises (asked, not sent)
node scripts/payout.mjs                          # the payout test below
npm test                                         # 175 offline tests
npm run test:page                                # plays the page in your own Chrome, also with lost files and late money (about 2 minutes)
```

Compare `contract_muxed` in [Elif's payment][lit] and [the stranger's][copy]: they match.

## The code

No framework, no build step: the browser loads `public/` as it is.

- [`stamp.js`](public/stamp.js): the seal, the stamp, and how the mother's phone decides. Start here.
- [`chain.js`](public/chain.js): the test network, asked through two servers. In practice mode [`chain-sim.js`](public/chain-sim.js) takes its place and sends nothing.
- [`wallet.js`](public/wallet.js): her contract wallet, and who has to sign for what.
- [`invite.js`](public/invite.js): how the drawing and the secret get to Elif's phone.
- [`app.js`](public/app.js): the page, scene by scene. [`story/`](public/story) has a file for each part of it: the payments, the table, the thief, the way in from outside. [`style/`](public/style) has one for each part and each kind of screen.
- [`elif.js`](public/elif.js): the page on Elif's own phone.
- [`scripts/`](scripts): the same code, from a terminal.
- [`test/`](test): the tests, and a small Stellar in memory that can be slow, late or wrong.

## Who it's for

**Families,** like the one on the page: someone works away from home and sends money to someone who can't read.

**People paid by aid programs.** Two UNDP pilots, in The Gambia and in Haiti, [paid people][undp] through the Stellar Disbursement Platform.

Today the platform invites people [in writing][text]. The [contract wallets][embedded] it can open [take no memos][nomemo], and their page shows [one balance][page] under the organization's logo, whoever paid. With Inkling, people could draw a sign for whoever pays them: a daughter, a boss, an aid office.

**We tried it** with a wallet opened from the platform's 7.2.0 code. Our test account paid it $5 three times: without a stamp, [dark][sdpdark]; with a stamp, [lit][sdplit]; a copy of that, [dark][sdpcopy].

**What it would take:** the platform has to make the stamp and accept `W…` addresses, which it doesn't today. Its Go library can write them, but its payment function [takes only `C…`][go]. Then nobody would have to read the recipient a message.

## What we stand on

- `@stellar/stellar-sdk` 17.5.0, unchanged, in `public/vendor/`
- Stellar's test network, through two servers on [Stellar's list][servers]: its own and Gateway's. Every payment goes to both. Questions go to Gateway's if Stellar's says nothing for two seconds or falls behind
- OpenZeppelin Stellar Contracts: [her wallet][wallet], a smart account (0.8.0), with a [weekly limit][limit] (0.8.0), a [signature check][check] (0.7.2's SDK) and a [list of who she can pay][list] (example `recipient-guard-policy`, 0.9.0-rc.1)
- Elif's voice message: the author's own recording, not a generated voice

We wrote no contract: OpenZeppelin did, and all four were already on the test network. CODEPIN, another team in this hackathon, put the list there. We wrote no code before the event: our first line is from December 23, 2026.

## Limits

- No one who can't read has tried it yet.
- Tried with one real wallet, Varial. Any other must accept `W…` addresses.
- She needs a smartphone. In the Sierra Leone study, [few women had one][phones].
- Her phone shows only the last payment. A stranger's $0.50 turns off the light Elif turned on; a real app needs a list of past payments, in pictures.
- A thief can still pay her grocer, up to $20 a week. There is no button to cancel a stolen phone yet.
- The invite link is a key. Whoever has it (the browser's history keeps it), or the mother's phone, can light the drawing with their own money. Whoever changes it on its way can get Elif's money. Side by side, she scans a code instead.
- A stamp works until it lights the drawing. If a stranger uses it first, Elif's own payment stays dark, though the money arrives.
- The page believes the two servers it asks. One that lies could light the drawing without any money, hide payments, or call a payment sent, or her wallet open, when it isn't. Once a payment is on its way, it takes both to say that it didn't go through. Trying again could still pay twice: if both lie, if one calls a payment sent that wasn't, or if nobody could tell and an hour has passed.
- In this demo one browser tab holds both her lock and Elif's key, and loses them when it closes: the next visit is a new wallet and a new drawing. An old invite still pays the old one, and nobody can get the money out. A real app would keep the two on two phones, and hers would also remember the used stamps.
- Test network only. When it is reset, the payments linked here and every wallet are gone. New wallets open once the four contracts are back.
- The money app is our test account; the grocer's address has no owner. The list contract is unaudited.

## License

[MIT](LICENSE)

[live page]: https://mrvipek259-ui.github.io/inkling/
[video]: https://youtu.be/-2Ucqixe4lM
[ipa]: https://poverty-action.org/sites/default/files/2026-07/Kenya-2025-Financial-Consumer-Protection-Survey-FCPS.pdf#page=63
[lit]: https://horizon-testnet.stellar.org/transactions/a3806b7d87db22c6da5a48f0cc40299ea247ca9c3410497489c09e843c5a1e71/effects?order=desc&limit=1
[copy]: https://horizon-testnet.stellar.org/transactions/915e45837605433d0f29cfc34ae1865bc97808673b6f419bef3836512a558263/effects?order=desc&limit=1
[thief]: https://stellar.expert/explorer/testnet/tx/574a62e4ce8e2caa453b3d05b88948c80495092cb3f71b2e33e4550e47d47322
[over]: https://stellar.expert/explorer/testnet/tx/98fc8e03923335e9348ecc4053d84ae5b94b8244af034fb6705793d659123e39
[join]: https://stellar.expert/explorer/testnet/tx/b3ca4856078961e8203b6d50b4c4a9df656132899ae4aec875f0a1b9007dc740
[grocer]: https://stellar.expert/explorer/testnet/tx/3e96f18e7237cf94e03e992fe95c6d4ebd10a3a2239a482e5c2e4f286872d54c
[wallet]: https://stellar.expert/explorer/testnet/contract/CAA3Q5ULVSAMOKSP4PCRQO4X24DEOTIKF4XFZFCCUAUGAWMU74QXFJCT
[limit]: https://stellar.expert/explorer/testnet/contract/CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5
[check]: https://stellar.expert/explorer/testnet/contract/CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4
[list]: https://stellar.expert/explorer/testnet/contract/CALOASHIS6YLPDSCMUZHLEAD6O6HTKQL7Q5U337USGJCI3NKCJMMVFVQ
[sdf]: https://varialwallet.com
[tool]: https://horizon-testnet.stellar.org/transactions/cc545910811a84b72fa38e17b8758eacb7848a558478213d3077789c65744cb8/effects?order=desc&limit=1
[bell]: https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide
[cap]: https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md#simple-summary
[doodles]: https://www.passwordresearch.com/papers/paper293.html
[paper]: https://vbn.aau.dk/ws/files/309756266/TextIsNotTheEnemy_NUI_Workshop.pdf#page=3
[digits]: https://myoralvillage.org/wp-content/uploads/2026/10/20260922-Roadsigns-OIM-Taler-Stage-2r.pdf#page=18
[notes]: https://myoralvillage.org/wp-content/uploads/2026/10/20260922-Roadsigns-OIM-Taler-Stage-2r.pdf#page=42
[phones]: https://myoralvillage.org/wp-content/uploads/2026/10/20260922-Roadsigns-OIM-Taler-Stage-2r.pdf#page=35
[memo]: https://github.com/stellar/stellar-core/blob/dbe95a705e91ded13132961110e97e815443fc7b/src/transactions/TransactionFrame.cpp#L342
[faucet]: https://faucet.circle.com
[servers]: https://developers.stellar.org/docs/data/apis/rpc/providers
[undp]: https://web.archive.org/web/20260606170045/https://innovation.eurasia.undp.org/digital-payments-that-work-under-real-constraints/
[gambia]: https://api.worldbank.org/v2/country/GM/indicator/SE.ADT.LITR.ZS?format=json&date=2025
[embedded]: https://developers.stellar.org/docs/platforms/stellar-disbursement-platform/admin-guide/embedded-wallets
[text]: https://github.com/stellar/stellar-disbursement-platform-backend/blob/7.2.0/internal/data/organizations.go#L20
[page]: https://github.com/stellar/stellar-disbursement-platform-frontend/blob/7.2.0/src/pages/EmbeddedWalletHome.tsx#L448
[nomemo]: https://github.com/stellar/stellar-disbursement-platform-backend/blob/7.2.0/internal/transactionsubmission/payment_transaction_handler.go#L76-L79
[sdpdark]: https://horizon-testnet.stellar.org/transactions/b6884f92076537894ab96430aac3b9e311930fac28d19faebaff2169250a88e4/effects?order=desc&limit=1
[sdplit]: https://horizon-testnet.stellar.org/transactions/bcfd96d8e5f9d0f72938ee32cb855137e6dd83745c6cc7dd4fbe1e0aa78b9dbb/effects?order=desc&limit=1
[sdpcopy]: https://horizon-testnet.stellar.org/transactions/ca436d302033b51d8cd14acef427af060cbc70f964d0efd80fa1e2977605eab4/effects?order=desc&limit=1
[go]: https://github.com/stellar/go-stellar-sdk/blob/v0.9.0/txnbuild/invoke_host_function.go#L71
