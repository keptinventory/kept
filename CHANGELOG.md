# Changelog

Kept's releases, newest first. Written by `scripts/changelog.mjs` from the commits' conventional
subjects when a release is cut (`scripts/release.sh`).

## 1.14.18 (2026-12-31)

### Highlights

- **Click a row to select it.** With Select on, a click or a tap anywhere on a thing's row ticks it, not only its checkbox (#846). In a location, a place or a box, Shift-click ticks every row from the last one. Cmd-click or Ctrl-click still opens the thing in a new tab.
  <!-- whats-new ![things](select-rows.mp4) -->
- **Choose several options from a list.** A custom field of the kind Several choices is now a drop-down: typing finds an option, it stays open while you choose, and each choice has its own remove button (#820). Rooms and furniture can fill in such a field too, and amounts as well (#830, #862). A template holds choices and dates (#873).
  <!-- whats-new ![things](several-choices.mp4) -->
- **Easier to move, name and correct.** Moving a thing shows rooms, spots and boxes under the place they are in, and each match says where it is (#844). In the Inbox, a draft's photo is large while you name it (#840). A type's page in Account settings lists the things that use it (#842). Any reading can be edited, the first one included (#859). The icon picker has about 350 more icons (#848), and search finds any part of a Chinese name (#861).
- **Fixes, and two things to check after updating.** Apprise now sends only to services with an address of their own, like Discord, Slack or Pushover. If anyone uses it for email or for their own Gotify, ntfy or Matrix, an instance admin has to turn on Allow private addresses in Admin → Settings, or those reminders stop. An `https://` link from Discord or Slack has to be added again as `discord://…` or `slack://…`. And a public shared list saved with a very short search can show a few more things than before, so have a look at yours. Fixed: a code scanned without a name waits in the Inbox instead of being lost (#883). A pick list keeps a name you typed in full (#867), and on a phone it stays open when you put the keyboard away (#835). Going back from a form with changes and choosing Stay keeps them (#860), and a Save that is refused goes to the field that needs you (#866). Closing a window leaves the page where it was (#821, #828). A link to a section of a thing opens there (#864). Print pending labels leaves out labels that are done or turned off, and has Dismiss (#725). The setup page no longer stops on an error once the account is made (#890), and a path in `KEPT_PUBLIC_URL` no longer breaks signing in (#891).

### Features

- **inbox:** show a draft's photo large while naming it (#841, closes #840) (77b891f)
- **web:** the place picker shows the location's tree (#845, closes #844) (7367236)
- **web:** a type's page lists its things (#843, closes #842) (075cf14)
- **labels:** the pending labels banner keeps its size and can be dismissed (#833, closes #725, reported by @ITensEI) (2849fce)
- **web:** with Select on, a click on a row ticks the thing (#847, closes #846) (cc4cecf)

### Fixes

- **notify:** Apprise takes only services with an address of their own (#889) (79328e3)
- **server:** a place's amount follows the money setting after its kind changes (#884) (841a46c)
- **server:** a path in the public address no longer breaks sign-in (#891) (3985bc4)
- **web:** creating the first account signs in once (#890) (1a854b6)
- **web:** pick lists keep what you typed, section links open their section, and readings can be edited (#879, closes #864, #868, #871, #874) (1b42583)
- **capture:** a scanned code without a name waits in the Inbox (#886, closes #883, reported by @hanklords) (b116598)
- **web:** a pick list on a phone takes a choice typed in full (#877, closes #867, reported by @ibrahimroshdy) (c655643)
- **search:** any part of a Chinese name finds the thing (#881, closes #861) (db00d33)
- a place's fields and a template's fields take the kinds a thing's form does (#880, closes #862, #873) (ab494e4)
- a first fill in gallons, a refused Save goes to its field, and other small fixes (#876, closes #865, #866, #869, #872) (1cb6989)
- **web:** Stay keeps unsaved changes after Back, and a window leaves the page where it is (#875, closes #860, #863) (234b56a)
- **web:** a pick list on a phone stays above the keyboard, and open after it (#836, closes #835) (76a0c61)
- **web:** links to a section of the page work in Try Kept (#857) (7c2c4db)
- **web:** closing a window no longer scrolls to a section tapped earlier (#837, closes #828, reported by @ibrahimroshdy) (7456bf3)
- **web:** moving a thing to Trash always opens the place it was in (#852, closes #827, reported by @ibrahimroshdy) (d01897a)
- **image:** name the web app's packages in the third-party notices (#854) (90682d7)
- **web:** finish Select on photos and a tag's page, and a place's Several choices (#855) (759fbe5)
- **web:** offer Several choices fields in a place's form (#831, closes #830, reported by @ibrahimroshdy) (39969a7)
- **web:** an update keeps the language in use for when it takes over (#801) (a637d2a)
- **web:** Back never reopens a closed window, and a thing's section pills stay in view (#824, closes #821, #822, reported by @ITensEI) (558db74)
- **web:** a Several choices field is a drop-down of its options (#825, closes #820, reported by @ITensEI) (ff82bd2)
- **labels:** a thing with a claimed label leaves "Print pending labels" (#814) (3248057)

### Documentation

- a type's things, the Move list, a draft's photo and Dismiss (#858) (a4ca0e6)
- a claimed label leaves Print pending labels, in every language (#816) (ef3ae0f)
- **release:** the 1.14.17 record (#817) (f2de429)

### Contributors

@drdixit, @Freak4365, @ibrahimroshdy, @jessejamesjohnston, @nabeelbaghoor, @swayamDev, @valentindotxyz

## 1.14.17 (2026-12-24)

### Highlights

- **An icon for each place.** A room, a piece of furniture, a shelf or a drawer can have an icon of its own: on its page, choose Rename, then Change icon (#790). It shows in the place tree, lists, search and history. The assistant and connected AI apps can set it too, and a place of a kind you made shows that kind's icon everywhere.
  <!-- whats-new ![places](place-icon.mp4) -->
- **Take a photo from a thing's page.** On a phone or a tablet, a thing's page has Take a photo beside Add a photo, and it opens the camera (#724). And with AI connected, a captured photo's type is now chosen from your own types and the built-in ones, so it no longer stays empty because the AI put it in other words (#785).
- **Add a new shop as you type.** Type a shop that isn't in your list and choose Add, as with a brand. If you leave the box without adding it, the name stays and the box says it isn't saved yet. A new thing keeps its purchase date and shop when you leave the price empty, and a price starts with the location's currency (#800).
  <!-- whats-new ![things](new-shop.mp4) -->
- **Smaller things and fixes.** Moving several things at once offers every box, one inside another too, and searching by name finds any box however many a location has. The Shop and Brand lists close once you pick, and emptying the box takes the choice away. A box with no name reads Untitled, not Unplaced. A shop recognised on a receipt can be cleared. The assistant's card always shows the box you chose under Where. The assistant understands a request for another icon in Arabic and Ukrainian. Help no longer shows a finished chapter as not done while it opens. When two people add compartments to one place at once, the second is told it already has them. Email-in checks the sender before it reads an email's files, and skips an email whose HTML is too deep to read. A passkey that doesn't check who holds it, by Face ID, a fingerprint or a PIN, no longer signs you in. Dates in the Try Kept sample home move with today.

### Features

- **web:** take a photo from a thing's page, and say which box on the assistant's card (#811, closes #724, reported by @PatrickDelancy) (2ecb457)
- **web:** add a new shop from the Shop box (#808) (1c3187f)
- **places:** AI apps can set a place's icon, and it shows everywhere (#798) (ee4ae31)
- **places:** an icon for each place (#791, closes #790) (35a196a)

### Fixes

- keep a shop or brand typed in a form, name untitled boxes, and smaller fixes before 1.14.17 (#810) (f06fd00)
- **mail-in:** turn an email's HTML into text only after its sender is known, with a size limit (#809) (66187f6)
- **web:** the sample TV and fire extinguisher never go stale (#807) (841b2d8)
- **web:** the shop and brand lists close once one is picked, and emptying the box clears it (#806) (a9a5e0b)
- **web:** adding a thing keeps its purchase date and shop without a price (#805) (86cb8e8)
- **web:** a new price starts with the location's currency (#804, closes #800, reported by @ericpritchett) (b073277)
- **web:** the sample car's dates move with today (#803) (01dc7e8)
- **move:** find any box by name, however many a location has (#802) (c9d1f8b)
- **mail-in:** limit how deeply an email's HTML may nest, and check the sender first (#799) (37dab10)
- **ai:** a photo's type is picked from the types you have (#794, closes #785, reported by @MrWhiteM) (ff34457)
- **web:** bulk Move offers every box, nested ones included (#789) (f231f2a)
- **help:** never show a finished chapter as not done while Help opens (#787) (ca55e67)
- **places:** say a place already has compartments when two people add them at once (#786) (f8d4c7e)

### Documentation

- **release:** the 1.14.16 record (#784) (6876c5f)

### Behind the scenes

- **release:** a release's Discord post shows its pictures and clips (#795) (f89e259)
- **release:** retry the chart push, and let a stopped release carry on (#783) (001d70d)

### Contributors

@ibrahimroshdy, @valentindotxyz

## 1.14.16 (2026-12-22)

### Highlights

- **Compartments for furniture you already have, and a new layout later.** A place you already have can take compartments from a template, and keeps its name, codes and contents (#436). Later, add or take out rows, columns, shelves or drawers, or turn shelves into drawers, with a preview first. Compartments that stay keep their codes and labels unless you renumber; what was in one that goes moves to the furniture or to a compartment you choose; one Undo puts it back (#744). A trashed place frees its codes, and its compartments', for something new at once; Restore and Undo take each back unless something else has it by then (#743).
  <!-- whats-new ![places](compartments.mp4) -->
- **Notes in Markdown.** A thing's notes show headings, lists, tables, links, bold and code, and the Notes field has Write and Preview. HTML stays text, a link says where it goes, and a picture in a note is never loaded (#613).
  <!-- whats-new ![notes](notes.webp) -->
- **Drag things onto a place, and floors in your order.** On a list, drag a thing onto a place or a box in the place tree to move it there; with Select on, every ticked thing goes. It is the same move as the picker, with Undo (#545). A location's floors keep the order you give them, by a drag or the up and down arrows, and the map stacks them that way (#694).
  <!-- whats-new ![things](drag.mp4) -->
- **Smaller things and fixes.** Kept speaks Polish, in the app, its e-mails and reports, and its docs (#726, #748). A fuel fill can be edited, not only removed (#740). With numbering on, own codes show the right next number (#761). The Admin tab with the instance settings is called Settings. "Print the place" can be turned off when printing, for a label with the name alone (#695). In AI apps, `log_fuel` takes the station, when the fill happened, a missed fill before it and a note, as the app's form does (#745, #746). Dates from another year show the year everywhere in the app. German calls a thing a Gegenstand everywhere (#698). A place that becomes a floor goes after the other floors (#734). Drafts from a connection keep their Inbox item through an export and import, stay off the agenda and Home's counts, and their card shows what Accept takes (#730). Every Home count leaves drafts out. A connected app can write notes as long as the app's, 5,000 characters. With a label webhook, a thing's label preview shows the place the webhook sends. Undoing a place's trash keeps the floors in order (#742). A list's search box keeps the keyboard while its results change, on a phone too (#729). Discarding the receipt of a purchase that is already confirmed says its photos stay, and closes the currency question from the same read (#728). Change the address of a saved Paperless, mailbox or AI connection, and Kept asks for its token, password or key again (#781). In the Home Assistant app, reports and other PDFs are made again, and a floor plan can be read from a PDF (#778). A drawer or shelf moved into other furniture no longer locks its layout; if a piece already says its compartments no longer fill its grid, move the one that doesn't belong out and back in (#756).

### Features

- **web:** a fuel fill can be edited (#760, closes #740) (055eead)
- **places:** add compartments to an existing place (#759) (089d1f8)
- **mcp:** log_fuel takes the station, the time of the fill and a missed fill (#747, closes #745, #746, reported by @Freak4365 and @DUC750) (9ebde66)
- **places:** change a piece of furniture's layout (#744) (f0b0e50)
- **web:** a thing's notes render Markdown, with a preview while editing (#737, closes #613) (b906970)
- reorder floors, and drag to reorder places (#713, closes #694, reported by @itsjakobx) (b899346)
- **web:** drag things onto a place in the tree (#701, closes #545, reported by @strausmann) (41e3d35)
- **web:** print labels without the place (#710, closes #695, reported by @itsjakobx) (0036bcb)

### Fixes

- **security:** ask for a saved secret again when its destination changes (#781) (ad6cf04)
- **ha:** PDFs work in the Home Assistant app (#779, closes #778, reported by @valentindotxyz) (602e644)
- release review for 1.14.16 (undo keeps a kept reading, layout undo frees codes, translated compartment errors) (#775) (bc38529)
- **i18n:** paths to Admin → Settings and the other admin tabs use the app's own words (#774) (7130e13)
- follow-ups to adding compartments and editing a fill (#764) (63046b0)
- **web:** the Admin tab with the instance settings is called Settings (#763) (bf16068)
- **codes:** the next number is the counter plus one (#762, closes #761, reported by @gereon) (ae4dff2)
- release review for 1.14.16 (a trashed compartment restores without landing on another, numbering after it, docs) (#756) (75dda89)
- **inbox:** discarding the receipt of a confirmed purchase says the photos stay and closes its currency question (#755, closes #728) (56e429c)
- **places:** a trashed place frees its codes; Restore takes them back (#743) (e6d5dd4)
- **web:** a list's search box keeps the keyboard as its results change (#729) (8b02f10)
- release review for 1.14.16 (a link names its real site, drafts out of every Home count, precache room) (#742) (8662eb4)
- drafts from a connection survive an export, stay off the agenda and Home counts, and show what Accept takes (#738, closes #730) (069e521)
- a place that becomes a floor at the top goes last, like a new floor (#736, closes #734) (35834a8)
- **i18n:** German calls a thing a Gegenstand everywhere (#698) (95a3222)

### Translations

- add Polish (pl) translation (#726) (7af05e1)

### Documentation

- Kept's docs in Polish (#748) (ede70b6)
- point to the private-addresses switch under Admin → Settings (#758) (40a97f4)
- **de:** align the webhooks page with the app's German wording (#757) (455d42a)
- the place and floor order uses arrows, not Move up and Move down buttons (#749) (d41fd6c)
- release review fixes for 1.14.16 (German Kiste, connected apps, label webhook, drafts in counts) (#741) (dad60a2)
- **release:** the 1.14.15 record (#733) (e6bcc00)

### Contributors

@cDurham, @Freak4365, @ibrahimroshdy, @JakubHAMx, @strausmann

## 1.14.15 (2026-12-12)

### Highlights

- **Reminders in Discord and Slack.** A Discord or Slack webhook is a reminder channel beside ntfy, Telegram and Apprise, in Settings, Me, Notifications. Reminders and the daily digest arrive with the same words as the email (#690).
  <!-- whats-new ![settings](channels.webp) -->
- **Admin alerts where each admin wants them.** An instance admin chooses where admin alerts go: email, push, ntfy, Telegram, Apprise, Discord or Slack. Email and push stay on until changed (#692).
- **An assistant's things wait in the Inbox.** An MCP connection can add things as drafts for someone to check. They wait in the Inbox, and stay off reminders and Home until accepted (#691).
- **Fixes.** AI work in progress is handed back when Kept stops, and picked up again (#689). A slow search-by-meaning job is no longer run twice at once (#718). Archived and custom fields keep their own names (#714). Four messages count and show numbers your way (#720). A receipt in the Inbox can be discarded, with D or its button, thanks to @cDurham (#706).

### Features

- admin alerts go to each admin's own channels (#692, closes #612) (707a545)
- **mcp:** add things as drafts for the Inbox (#691, closes #501) (d1a0e0a)
- reminders straight to a Discord or Slack webhook (#690, closes #611) (d62e1ab)

### Fixes

- docs in every language, channel count digits and pod stop time, from the 1.14.15 review (#731) (84249d3)
- **web:** four messages count and show numbers the reader's way (#720) (68f0dcd)
- AI jobs outlast their calls, and migrations stay in order (#718) (1daa1b9)
- **web:** archived and custom fields keep their own names (#714, closes #709) (ea74780)
- hand back in-flight AI work when Kept stops (#689, closes #688) (7117a96)
- a receipt in the Inbox can be discarded, with D or its button (#706) (effe8b3)

### Documentation

- **release:** the 1.14.14 record (#723) (00ffb2a)

### Contributors

@cDurham, @ibrahimroshdy

## 1.14.14 (2026-12-10)

### Highlights

- **Details show what's filled in.** A thing's Details list only the fields that have a value. An empty field leaves no row (Size stays for anyone who can add one), a line under the box says how many are still empty, and a thing with none filled in has no Details box (#685).
  <!-- whats-new ![things](details.webp) -->
- **How long Kept waits for the AI.** Each AI provider has its own wait, from 10 to 240 seconds (80 unless you change it), for a slow model on your own machine. A photo read that runs out says the provider took too long (#686).
  <!-- whats-new ![settings](ai-wait.webp) -->
- **Fixes.** The Inbox says when the AI found nothing in a photo, and a receipt's history names the right line (#680). The Batteries field reads Battery size (#708). The mail-in port reads your region's digits (#683). The Home Assistant app runs Postgres 18.7 (#717).

### Features

- a setting for how long Kept waits for the AI (#686, closes #610) (09e1438)
- **web:** Details shows only fields with a value (#685) (c3b24bd)

### Fixes

- **web:** the Batteries field reads Battery size (#708, closes #704) (ce3ee23)
- receipt line paths name the model's own line, and the Inbox says AI found nothing (#680) (f7e08cf)
- **web:** mail-in port reads the reader's digits (#683) (252931c)

### Documentation

- Details' filled-in fields in the README and features, and a link for the AI wait (#719) (6d4dad3)
- **release:** the 1.14.13 record (#705) (77b6bf3)

### Contributors

@ibrahimroshdy

## 1.14.13 (2026-12-10)

### Highlights

- **Print a label to a webhook.** A location can send a label's words to an address its owners or admins set, such as a small script that drives a label printer, instead of the browser's print dialog. The address and its secret are stored sealed, and only an explicit Print sends (#639, thanks @strausmann).
  <!-- whats-new ![labels](label.mp4) -->
- **Numbers read the way you write them.** Quantities, number fields, readings, schedules, exchange rates and AI prices and limits all read and show numbers in your region's format: 2,5 in German, Arabic digits in Arabic. A number that could mean two things is refused instead of guessed (#661, #662, thanks @canblmz1; #677, #679). Repeatable text fields keep spaces and commas while typing (#674).
  <!-- whats-new ![vehicles](numbers.mp4) -->
- **The thing page and the map.** A thing's name sits beside its photo, and its notes come first under Details (#676). The map has a dishwasher shape (#675).
  <!-- whats-new ![things](thing.webp) -->
- **Fixes.** The Home Assistant app starts with ssl on when the key is root's alone (#673). A place with a repeatable number field saves its Details again (#699). The AI model list keeps a model you typed (#678). The docs use the app's own words in every language (#693, #700).

### Features

- **label-webhook:** print a label to a webhook (#639) (a665f71)
- **web:** thing page shows the name beside the photo and notes above Details (#676, closes #670, #671) (0ed3949)
- **map:** a dishwasher shape of its own (#675, closes #648, reported by @nguyenhuutuananh) (2379852)

### Fixes

- **web:** a place with a repeatable number field saves its Details again (#699) (4b39e18)
- **ha:** Kept can read the TLS key with ssl on (#673, closes #667, reported by @charlesglenn) (636483f)
- **web:** readings, counts and templates read numbers in the reader's format (#679) (e819d62)
- **server:** the AI model list keeps a save's typed model and its listed time (#678) (d2cb70b)
- **web:** numbers read in the reader's own format (#677) (9aa2448)
- **web:** repeatable fields keep spaces and commas while typing (#674, closes #664, reported by @ITensEI) (262a857)
- **web:** each value of a repeatable number or url field is validated (#662) (088bcee)
- **web:** a comma that isn't grouping or a decimal comma makes the number invalid (#661) (ae5d244)

### Documentation

- the README tour shows the thing page as it looks now (#702) (a8d730c)
- what 1.14.13 changed, in every language, and the links translations missed (#700) (6a3e895)
- every language uses the app's own words (#693) (feeb82f)
- **release:** the 1.14.12 record (#668) (cd5b1d6)

### Contributors

@canblmz1, @ibrahimroshdy, @strausmann

## 1.14.12 (2026-12-08)

### Highlights

- **The name arrives on its own.** A thing's page shows its name and fields as soon as AI has read the photo, without a reload, and looks again when a provider's wait ends (#650).
- **AI settings save.** Loading the model list or testing the connection no longer counts as a change, so the open form saves instead of answering "This changed since you opened it" (#651).
- **A photo AI couldn't use says so.** When nothing in the model's answer could be used, the photo fails with that reason instead of passing as read. One thing keeps its name and details even when the model gives its box in the wrong units (#649).
- **Fixes and security updates.** In languages that write 2,5, the stock dialog no longer saves a quantity of 2,5 as 25. A broken invite or reset link shows "this link is incomplete" instead of an error page (#656), small AI calls are no longer recorded as free (#657), and glob, minimatch, cross-spawn and the docs' astro are on patched versions.

### Fixes

- the stock dialog keeps a decimal comma, so 2,5 no longer saves as 25 (#665) (2f1cc59)
- what the 1.14.12 final review found (#660) (0c05b67)
- an extraction that kept no object fails and says why (#659, closes #649, reported by @ITensEI) (435cbc4)
- **deps:** patched glob, minimatch, cross-spawn and astro (#658) (5e7d15c)
- **server:** a call's price-table cost rounds once, not per part (#657) (7c0b081)
- **web:** a malformed escape in a link's fragment reads as no token (#656) (c4d063f)
- the thing page follows naming until the name arrives (#654, closes #650, reported by @ITensEI) (35ae643)
- fetching the model list no longer bumps the provider's version (#655, closes #651, reported by @ITensEI) (a26fde2)

### Documentation

- **release:** the 1.14.11 record (#653) (f43f2e1)

### Contributors

@canblmz1, @ibrahimroshdy

## 1.14.11 (2026-12-05)

### Highlights

- **Step through a place.** Previous and next on a thing's page, also with `[` and `]`, and Save and next on the edit form, for going through a batch you just captured (#550).
  <!-- whats-new ![things](steps.mp4) -->
- **Move by scanning.** The move sheet scans the label of the place or box it goes to, and each field has a clear button to search again (#575). The installed app gets Scan and Scan session shortcuts on Android (#577).
  <!-- whats-new ![scan](move.mp4) -->
- **Tags as photos.** A tag's page shows its things as a grid of photo tiles in three sizes (#561).
- **More over MCP and tokens.** Create and change schedules, link things to each other, and set a rack unit while moving gear into a rack; every change is in the history and can be undone (#620, #631, #547).

### Features

- **mcp:** set the rack position when moving a thing into a rack (#644, closes #547, reported by @strausmann) (978319f)
- **mcp:** create and change schedules (#641, closes #620) (a3817c6)
- **web:** scan the target's label in the move sheet, and clear a picker to search anew (#645, closes #575, reported by @strausmann) (14ab9fc)
- **web:** home-screen shortcuts that open the scanner (#646, closes #577, reported by @strausmann) (2446986)
- **mcp:** link things to each other over MCP and with a write token (#642) (9332b2b)
- **web:** step to the previous and next thing in a place (#640, closes #550, reported by @strausmann) (382c651)
- **web:** a tag's page as a grid of photo tiles (#643, closes #561, reported by @FeelUsM) (cb5fe45)

### Fixes

- Undo for links and schedules everywhere, and wording from the 1.14.11 review (#647) (6e80a09)
- **i18n:** commas instead of middle dots (#636) (#636, closes #633) (adef9ef)
- **web:** brand logo tiles hold tall logos, and commas for two separators (#634) (#634) (526d09f)
- **web:** centre cropped photos (#632) (#632, closes #628, reported by @Heickl) (33083ad)

### Documentation

- **release:** the 1.14.10 record (#630) (711d8bb)

### Contributors

@ibrahimroshdy

## 1.14.10 (2026-12-02)

### Highlights

- **Kept's docs in Simplified Chinese.** Every user, admin and install page at keptinventory.info is now in Simplified Chinese too, so the docs speak every language the app does (#626).
- **Clearer words in Chinese and Spanish.** In Chinese, AI models read 模型, the Complete preset 完整模式, the home screen's Shortcuts 快捷方式, and Type the code 输入编码. In Spanish, the preset and a full kit read Completo and the schedule button Completar (#627).

### Fixes

- **i18n:** Chinese words for AI models, the Complete preset, Shortcuts and Type the code (#627) (2c57a46)

### Documentation

- Kept's docs in Simplified Chinese (#626) (c86e930)
- **release:** the 1.14.9 record (#625) (7915ba5)

### Contributors

@canblmz1, @ibrahimroshdy

## 1.14.9 (2026-12-02)

### Highlights

- **Simplified Chinese, and a region for dates and numbers.** Kept now speaks Simplified Chinese (thanks to X-T-E-R and huhubeibei), and Settings → Me → Display has a Region apart from the language, so English in Germany writes 10.11.2026 and 1.234,50 in the app, emails and PDFs (#562, #565, #500).
  <!-- whats-new ![settings](region.mp4) -->
- **Photos where you want them.** Drop photos and files onto a thing, choose its cover and the order, and give rooms, furniture and compartments a cover photo too (#504, #503, #435).
- **Does it fit here?** Sizes on things and places, and a plain answer when moving a thing ("Too wide by 4 cm"); racks get unit addresses like RACK1-U12, dragging gear, and furniture templates you can copy and manage over MCP (#484, #432).
  <!-- whats-new ![places](fit.mp4) -->
- **Labels on your own sheets, and backups from Admin.** Your own sheet templates, printer calibration with a test page, and a smaller QR code that holds the code alone; and backups set up and tested in Admin → Backups (#389, #564, #377).
  <!-- whats-new ![labels](labels.mp4) -->

### Features

- **backups:** set them up entirely from Admin (#616, closes #377) (a6f3eab)
- **racks:** unit addresses, dragging gear, and the rest of racks (#619, closes #484) (25c137b)
- **places:** does it fit here, with sizes on things and places (#618) (6ba5622)
- **templates:** furniture templates over MCP, copied, with a picture (#615, closes #432, reported by @strausmann) (c6038ac)
- **labels:** your own sheet templates and printer calibration (#614, closes #389, reported by @strausmann) (47c4478)
- **places:** a cover photo for rooms, furniture and compartments (#607, closes #435, reported by @strausmann) (11b1b1a)
- **locations:** an icon for each location (#609, closes #393) (c92ed47)
- **web:** What's new shows the version you came from, an overview and what you missed (#608) (b561c5f)
- **display:** a region for dates and numbers, apart from the language (#605, closes #500) (ec5aa1a)
- **web:** the Simplified Chinese catalogue (#565, closes #532) (72d379d)
- **imports:** remove the codes a Homebox import kept, in one go (#604, closes #507) (92436ee)
- **web:** the place tree keeps its place, and can stay beside the page (#599, closes #505, #574, reported by @strausmann) (041980e)
- **things:** choose the cover photo, remove and reorder photos (#598, closes #503) (dd7578a)
- **web:** choose which back camera Scan uses (#597, closes #516) (f4ad881)
- **web:** drop photos and files onto a thing to add them (#596, closes #504) (508f3c8)
- **map:** six requested shapes: guitar, aquarium, stick vacuum, kitchen island, oven, corner sofa (#595, closes #566, #567, #568, #569, #570, #571, reported by @kaibagley) (7633765)
- **labels:** a label's QR can hold the code alone (#564) (55e6478)

### Fixes

- the final review before the 1.14.9 tag (#621) (6108637)
- loose ends before the 1.14.9 tag (#617) (908db54)
- the 1.14.9 review (#606) (cc4adac)
- **auth:** confirming your email in your own session keeps your password (#600, closes #558, reported by @strausmann) (d997b89)
- **web:** a pick list opens when you click into it (#602, closes #549, reported by @strausmann) (19d9f13)
- **brands:** a brand's logo shows wherever the brand does (#603, closes #556, reported by @strausmann) (87dbb33)
- **things:** reorder a thing's photos past the fiftieth (#601) (0519600)
- **web:** the desktop Actions menu scrolls in a short window (#593, closes #591, reported by @strausmann) (f958260)

### Translations

- add Simplified Chinese (zh) translation (#562, closes #532, reported by @huhubeibei) (2aa1902)

### Documentation

- **release:** the 1.14.8 record (#588) (a21cba9)

### Behind the scenes

- **release:** the changelog lists contributors with commas (#589) (4b2a8b3)

### Contributors

@Brandon2255p, @canblmz1, @huhubeibei, @ibrahimroshdy, @X-T-E-R

## 1.14.8 (2026-11-25)

### Highlights

- **Turn Counts off.** A location that doesn't count can switch Counts off like Labels or Lending: its menus, reminders and planned counts step aside, box checks stay, and nothing is deleted (#506).
  <!-- whats-new ![scan](counts.mp4) -->
- **Two new map shapes.** A shelving unit you size by width, depth, height and shelves, and a water purifier (#485, #443).
  <!-- whats-new ![map](shapes.mp4) -->
- **More for personal tokens and MCP.** A token can read and add warranties, look up and add vendors and tags, and change a thing's lifecycle. Every change is in the history, and a new warranty or a lifecycle change can be undone (#522, #524, #526).
- **Fixes people ran into.** Backups to HTTPS storage such as S3 and R2 no longer hang (#573), taking units off a thing that was moved between locations now works (#583), a customised built-in type keeps its name (#546), and Move to Trash no longer disappears from the selection bar (#543).

### Features

- **counts:** a location can turn Counts off (#541, closes #506) (eb6aa69)
- **map:** a shelving unit sized by width, depth, height and shelves (#538, closes #485, reported by @erikosvaldsson) (b3916f4)
- **map:** a water purifier shape (#537, closes #443, reported by @nguyenhuutuananh) (95258d7)
- **tokens:** read and add a thing's warranties with a personal token (#524) (47c505f)
- **things:** set where a thing came from when it is created (#523) (1347bfe)
- **mcp:** change_lifecycle, and a thing's lifecycle route for write tokens (#526, closes #520) (4903bd2)
- **tokens:** look up and add vendors and tags with a personal token (#522) (7a36f27)

### Fixes

- the 1.14.8 final review (#586) (c0a205b)
- **things:** a split keeps its purchase after a move (#585, closes #583, reported by @HexagonDot) (0b41ff9)
- **image:** install ca-certificates so restic can reach HTTPS backup targets (#580, closes #573) (02dab10)
- **types:** a customised built-in type keeps its name (#560, closes #546, reported by @strausmann) (52a19f0)
- **updates:** never announce the version already running (#559, closes #552, reported by @strausmann) (6626581)
- **places:** the tree's header keeps the location's name in whole words (#539, closes #462, reported by @strausmann) (26e7315)
- **web:** Move to Trash never disappears from the selection bar (#544, closes #543) (702de99)
- **docker:** pin postgresql-common and postgresql-client-common at 294 (#542) (b91946b)
- **deps:** glob 14.0.2 and minimatch 11.0.1 for two moderate advisories (#536) (3e56a40)
- **audit:** brands from extraction and room capture are audited; the last hand-built imports actor; tokenId required (#534, closes #533, reported by @ibrahimroshdy) (9c13f72)
- **audit:** token-aware actors on the remaining registry paths, and an audited brand for MCP (#530) (ac34d19)
- **imports:** with money off, a purchase keeps its date and shop and the price stays in the notes (#528) (6e596ee)
- **mcp:** a purchase's new shop is a store, not a service centre (#529) (212a7d4)
- **imports:** Homebox purchases keep their date when there is no price (#527) (b1764a7)
- **mcp:** add_thing records a purchase with no price, as the form does (#525) (9a2c7d1)
- **tokens:** a new shop or person named over a token is created, not refused by row security (#521) (b9342c0)
- **imports:** a purchase date with no price still makes a purchase (#519) (6bb1efa)
- **mcp:** get_thing answers the serial and the shop (#518) (41c984a)

### Documentation

- what Draft means, and finishing a capture in the Inbox (#540, closes #508) (5332606)
- **release:** the 1.14.7 record (#517) (#517) (282f437)

### Contributors

@ibrahimroshdy, @jessejamesjohnston, @nchornii

## 1.14.7 (2026-11-10)

### Highlights

- **Home Assistant in one click.** Home Assistant finds Kept and asks; someone in Kept allows it with a code. No token to copy (#376).
- **Racks in rack units.** 19-inch and 10-inch racks, seen from the front or the rear, with gear placed at its unit (#373).
  <!-- whats-new ![places](rack.mp4) -->
- **Metric or imperial.** Choose once in Settings: map and furniture sizes, label sizes and fuel use follow it. Odometers count in km or mi, and Change unit relabels or converts the readings, with Undo (#385).
  <!-- whats-new ![settings](units.mp4) -->
- **PDFs in your language.** Reports, condition, vehicle and contents sheets, the readable copy and insurance claim packs, in each reader's language (#465). Claim pack wording reads differently from insurer to insurer: corrections are welcome in an issue.

### Other

- Home Assistant link: make the token when Home Assistant collects it (#512) (c405fdb)
- The footer shows only the version, linked to the source code (#514) (dc0a2f2)
- The version line has no space before its comma (#513) (ad10fad)
- Fixes from the 1.14.7 final review (#511) (209e975)
- Metric or imperial: one setting for sizes and fuel, and odometers in km or mi (#510, closes #385) (44a8ed0)
- Ukrainian: kWh reads кВт-год, not кВт, год (#509) (2bf31ce)
- Racks in rack units, and gear at its unit (#499, closes #373) (55c988e)
- Install pages in every language download the current release (#498) (267986b)
- Install page: pick how you run Kept, then follow its steps (#497, closes #492) (cc9feb6)
- PDF reports and claim packs in every language (#491, closes #465) (2d136ec)
- Scanner tries again after a failed start, and sheets stay above the keyboard (#490, closes #486, #487, reported by @strausmann) (a38d97d)
- Home Assistant: set up the integration from the app, no token to copy (#489) (0cb4faa)
- Lending: who had it, damaged on return, and who took it back (#483, closes #374) (ef0dbfb)
- Set a location's position, so Capture can suggest where you are (#481, closes #375) (ba66aab)
- Mail the owner when a backup code is used to sign in (#480, closes #419, reported by @strausmann) (e2cd8db)
- Sign-in from an extra address keeps where you were going and your invite (#479) (2276f6c)
- Money read by the reader's language, and the other language leftovers (#482, closes #474) (57d3b8e)
- Small fixes from the last review, and no middle dots in Kept's text (#478) (1770238)
- Trashing furniture takes its compartments with it (#477, closes #445, reported by @strausmann) (a4325a4)
- Docs site: choose a language on a phone from the home page (#476, closes #475) (fec7d7b)

### Documentation

- **release:** the 1.14.6 record (#473) (71669aa)

### Contributors

@ibrahimroshdy

## 1.14.6 (2026-11-07)

### Highlights

- **Kept in Spanish.** The app, emails, reminders and the docs (#460).
  <!-- whats-new ![settings](spanish.webp) -->
- **Docs in every language.** User, admin and install pages in Arabic, English, French, German, Italian, Spanish, Ukrainian and Vietnamese (#461).
- **Type to find your language.** In the app's picker and on the docs site (#450). Emails and reminders now follow the language you pick.
  <!-- whats-new ![settings](language-search.mp4) -->
- **Emails and the assistant in Ukrainian and Vietnamese too.** Reminders, push, built-in names, Try the map, shape search and the Home Assistant app's options follow. PDFs stay in English and Arabic for now.

### Other

- Final language fixes: alphabetical lists, decimal commas, Ukrainian plurals and the translated docs (#471) (29e92c0)
- The last language gaps: import words, Paperless, Homebox, and docs that named too few languages (#468) (fff36ff)
- Try the map, shape search and Home Assistant labels in every language (#466) (f7dfd48)
- Emails, reminders and the assistant's replies in Vietnamese, Ukrainian and Spanish (#467) (338e369)
- Corrections to the translated docs and catalogues (#464) (4c26f21)
- Spanish in the app, and docs pages in every language (#463, closes #460, #461) (a5bb458)
- Language pickers: type to find a language, in the app and the docs (#451, closes #450) (e571c28)

### Documentation

- **release:** the 1.14.5 record (#458) (5843c69)

### Contributors

@ibrahimroshdy

## 1.14.5 (2026-11-05)

### Highlights

- **Caddy or Ollama: one step before you upgrade.** `compose.yaml` now runs Kept alone. If you use either, download `compose.full.yaml` and set `COMPOSE_FILE=compose.full.yaml` in `.env`, or the next download of `compose.yaml` leaves Kept on plain http. Behind your own proxy, `KEPT_TRUSTED_PROXIES` in `.env` now takes effect. New settings need the new `compose.yaml`: bumping only `KEPT_IMAGE` keeps the old file (#414).
- **One Kept on more than one address, and longer sign-ins over http.** `KEPT_EXTRA_ADDRESSES` adds a tailnet or LAN address beside your main one, and `KEPT_HTTP_SIGN_IN_DAYS` keeps you signed in longer over plain http. Admin, Status shows both (#405, #404).
  <!-- whats-new ![settings](addresses.webp) -->
- **Connectors stay signed in.** MCP connectors now use refresh tokens. Each existing one sees the consent page once, then stays connected (#411).
- **Ukrainian, Hide Personal, and a place tree you can size.** Kept now comes in Ukrainian. Personal can leave your menu, Home, lists and search. Drag the place tree's edge to change its width, or collapse it (#444, #392, #427).
  <!-- whats-new ![places](place-tree.mp4) -->

### Fixes

- **server:** issue refresh tokens to MCP connectors (#413, closes #411) (23d8e4d)

### Translations

- add Ukrainian (uk) translation (#444) (5583f68)

### Other

- Fixes from the final review before the release (#456) (1260551)
- Homebox import: Paperless links take their title from Paperless (#454, closes #422) (655b054)
- Places: trashing and restoring write a history line for the places they move (#455, closes #441) (8310758)
- One Kept on more than one address (#440, closes #405) (f0653d2)
- Longer sign-ins over plain http, set by the admin (#434, closes #404) (4671fde)
- Hide the Personal location (#438, closes #392) (6f99e0e)
- Consent page: say the app stays signed in after you sign out here (#430, closes #423) (a0cd12c)
- Small fixes left from the last two reviews (#439, closes #425) (3d67712)
- Nightly cleanup: remove expired refresh tokens (#442, closes #424) (65b27d4)
- Place tree: drag its edge to change its width, and collapse it like the main navigation (#433, closes #427, reported by @strausmann) (587209c)
- Place tree: a box's name stays readable, its count goes under it when the row is narrow (#431, closes #426, reported by @strausmann) (ee9775a)
- Paperless: the start of a word finds it in Link from Paperless (#429, closes #420, reported by @jpbaril) (c8218a7)
- Dates: a date with no time shows the right day west of UTC (#428, closes #417, reported by @jpbaril) (491177b)
- Compose: a reverse proxy named in .env is trusted; the settings check catches fixed values (#416) (624e8f4)
- Install: compose.yaml runs Kept alone; Caddy and Ollama move to compose.full.yaml (#415, closes #414) (4b70a79)

### Documentation

- **release:** the 1.14.4 record, and the Home Assistant app at 1.14.4 (#410) (624a4b5)

### Contributors

@BrunIF · @ibrahimroshdy · @strausmann

## 1.14.4 (2026-11-03)

### Highlights

- **Edit a purchase from its thing.** Date, shop, price, total, tax, notes and receipts by name, on the thing's page (#348).
  <!-- whats-new ![things](purchase.mp4) -->
- **Furniture you can turn, merge and split.** A cube shelf on its side, renumbered or keeping its codes; merged and split compartments keep their labels, and show on the map (#238).
  <!-- whats-new ![places](furniture.mp4) -->
- **Rooms at their real size.** Width and length to the centimetre when you add a room or arrange the map, from 50 cm (#372).
  <!-- whats-new ![map](room-size.webp) -->
- **Vietnamese, and your date format.** Kept in a sixth language; dates in your region's style, ISO included (#391, #362).
  <!-- whats-new ![settings](date-format.webp) -->

### Fixes

- **deps:** seroval 1.6.11 (five advisories); dev compose on 127.0.0.1 (#371) (90bd0bc)

### Translations

- **vi:** review fixes for the Vietnamese catalogue (#395) (5340093)
- add Vietnamese (vi) translation (#391) (25d69bf)

### Other

- Final review fixes for 1.14.4: furniture undo, Arabic sizes, file names on undo, assistant words (#408) (a859bab)
- Checks: every setting reaches compose and the Home Assistant app, or says why not (#407) (614528d)
- Behind a proxy: turn HSTS off, and docs for the address error (#406, closes #403) (99f2efa)
- Pre-release review fixes for 1.14.4 (#402) (6e8f7b0)
- Map: real room sizes, rooms from 50 cm (#372) (#401, closes #372) (88a9537)
- Furniture: turn it, merge and split compartments, compartments on the map (#238) (#400, closes #238, reported by @strausmann) (b84e6f9)
- From the discussions (part 1): edit a purchase, date format, one Furniture type, file names, tall photos, page titles (#397) (0453de7)
- From the discussions (part 2): search by name only, the embeddings warning, Personal's name, CSV help, export dates, Lending in one tap (#396) (64a3d6a)
- Faster editing and selecting: range select, one bulk bar, type from Edit, the label card (#398, closes #366) (6842ab1)
- Docs: the Home Assistant app and the integration, with the diagram (#370) (20b4ce4)
- Kept on Home Assistant: list the app (#289) (#367) (bcdb809)

### Documentation

- units for vehicles' meters and fuel (#386) (120e283)
- all features on one page, a lending page, and the README list (#384) (82c4601)
- created-by line; testing ongoing; chart resources comment (#380) (d179b7a)
- **release:** the 1.14.3 record (#365) (413ea97)

### Contributors

@ibrahimroshdy · @thanhtupppp

## 1.14.3 (2026-10-29)

### Highlights

- **Floor plan to map.** Upload a plan and Kept drafts its rooms; you check them, then add them with one Undo.
  <!-- whats-new ![map](floor-plan.webp) -->
- **Fold places in the place tree.** Fold a place, or all of them; the path to your page stays open (#358).
  <!-- whats-new ![places](place-folds.mp4) -->
- **Runs on 1 GB.** Tested on 1 GB of memory with one core; a backup now needs about half the memory (#176).
  <!-- whats-new ![settings](backups.webp) -->
- **Coming to Home Assistant.** Kept as an app in Home Assistant's sidebar, backed up with Home Assistant; it shows up there once its listing is added.
  <!-- whats-new ![map](home-assistant.webp) -->

### Other

- 1.14.3: floor plan to map, What's new with pictures, fold places (#358), runs on 1 GB (#176), the Home Assistant app (#359, closes #176, #358) (dad0fd5)

### Documentation

- **release:** the 1.14.2 record (#356) (a645e2e)

### Contributors

@ibrahimroshdy

## 1.14.2 (2026-10-28)

### Highlights

- **UPC barcodes scan on iPhone.** UPC-E codes, common on small packs, read again on every iPhone, and a product typed as 12 digits matches the same product scanned as 13. Things saved from earlier scans are still found.
- **First-run setup takes requests from Kept's own page only.** Another site can no longer try setup codes, and a refused attempt doesn't use one up.
- **Honest docs on location positions.** A location's position comes from a Kept export today; setting it in the app is coming.

### Other

- 1.14.2: UPC barcodes on iPhone, first-run setup from Kept only, honest location-position docs (#354) (adea716)

### Documentation

- **release:** the 1.14.1 record (#353) (82bb24d)

### Contributors

@ibrahimroshdy

## 1.14.1 (2026-10-28)

### Highlights

- **Furniture with compartments.** Add here → Furniture with compartments makes a cube shelf, bookcase, chest or shelving unit and every compartment in it in one step, upright or on its side, with codes from the furniture's own code and one Undo (#238).
- **Label-maker tape, and codes with no QR.** Labels print on 9, 12, 18 and 24 mm tape, and Scan reads a printed code when there's no QR, offline, asking first when it isn't sure (#303).
- **Coming from Homebox, fixed.** A sold date alone no longer marks things Sold, and Repair this import puts them back; Paperless links come in as Paperless links; type a new brand right in the Brand field (#346, #347, #349).
- **Paperless in the Paperwork list.** Linked documents sit with your files, Link from Paperless is next to Add a file, and a linked document's kind can be changed (#347).
- **Open things you logged.** A vehicle's saved service opens with its notes, to edit or delete with Undo; a photo opens full screen; moving-box sheets ask Printed OK? so packed boxes get the tape (#296, #295, #307).
- **A shorter tour, and What's new.** Help's tour is a compact list that covers the graph, Select and Arrange, and after an update Kept shows once what's new.
- **Shapes, AI apps and fixes.** Cube storage and a tall bookcase on the map; AI apps can edit places and turn them into boxes; no "Couldn't load this" flash after Turn into a room, merge or trash (#240, #241, #313).

### Features

- **web:** open a thing's photo full screen (#295) (#332, closes #295, reported by @ibrahimroshdy) (18dd2a0)

### Other

- 1.14.1: Homebox import fixes, label-maker tape, furniture with compartments, Help and What's new (#351, closes #303, #346, #347, #349, reported by @jpbaril) (ad201f3)
- Web: the precache budget is 3,500 KiB, and docs-only CI runs the docs tests (#350) (c1c8f60)
- 1.14.1: vehicle services you can open, moving-box labels, MCP place edits, two new shapes (#345, closes #240, #241, #296, #307, #313, reported by @strausmann) (7144721)

### Documentation

- **users:** add a user-facing troubleshooting guide (#261) (f174218)
- **users:** add a webhooks page (#277) (c03c84b)
- **users:** add a modules and presets page (#276) (51cf7b4)
- **admin:** add a monitoring setup guide (#266) (c1e6db9)
- **users:** add a glossary of terms (#264) (7914bc9)
- **developers:** add a security guide for developers (#263) (9c2c9bd)
- **developers:** add a contributing guide to the docs site (#262) (332b5a5)
- **users:** add a getting started quick-start guide (#265) (6cbdac9)
- **release:** the 1.14.0 record (#344) (db65b70)

### Contributors

@canblmz1 · @ibrahimroshdy · @oke3

## 1.14.0 (2026-10-28)

### Highlights

- **Graph view.** A location's floors, rooms, boxes and things as a graph, in 2D or 3D, each floor a layer of its own. Pick a node for its card, pick it again to go in, and the path above takes you back. Every node is a button with its kind, count and flags, and a text list mirrors the graph. The view switch is now List · Grid · Graph · Table · Map, each with an icon (#207).
- **Move a room on the map.** In Arrange, drag a room (on a phone, hold its floor first) and everything in it moves with it. It snaps to whole metres, never overlaps another room, and arrow keys move it too. On a phone the card no longer covers Cancel (#301, #330).
- **Try the map shows what the app shows.** What's in under the map, names first with the tape only on printed labels, and the same card as the app (#301).
- **A blank label on a place you already have.** Scan it and choose Attach to an existing place, claim it at the end of a scan session, or start from a place's page with Add a label code (#329).
- **Move several things to the Trash.** Select mode in a place's list has Move to Trash, with one Undo for all of them. Something lent out asks first, in the spreadsheet too (#294).
- **Security.** better-auth 1.7.13 fixes a critical advisory where an OAuth state could be used as a magic link to sign in as someone else (GHSA-965c-763c-88jm), and 28 Dependabot alerts are fixed (zod, fastify, undici, nodemailer, fast-uri). Update soon.
- **Small fixes.** A scan session's Last reads no longer shows empty rows for unmatched codes, the edit form's conflict sheet names every field again, and turning a place into a box opens the box at once instead of flashing "Couldn't load this".

### Other

- Move several things to the Trash at once, and the README tour (#341, closes #294) (9fd3cbc)
- Scan: attach a blank label to a place you already have (#340, closes #329, reported by @fabienlege) (8eb63b8)
- Places A to Z e2e: its own location every attempt (#339, closes #336) (9eb64f2)
- Map Arrange on a phone: the card no longer covers Cancel (#338, closes #330) (9a32ff1)
- Graph view: a location as a graph, in 2D and 3D (#337, closes #207) (9252c88)
- Map: move a room in Arrange, and Try the map shows what the app shows (#331, closes #301) (5a67981)
- Security: better-auth 1.7.13 (OAuth state as a magic link, OAuth Proxy, rate limits) (#335) (eff339f)
- README and docs screenshots for 1.13.1, and a new README set (#334) (e54a008)
- Security: fix the 28 Dependabot alerts (zod, fastify, undici, nodemailer, fast-uri) (#333) (0a5dd75)

### Documentation

- **release:** the 1.13.1 record (#328) (33ac3c7)

### Contributors

@ibrahimroshdy

## 1.13.1 (2026-10-27)

### Highlights

- **A thing's type under its name.** Lists, Large tiles, search and the palette show the type in quiet grey ("Furniture"), and a box's row says how many things are in it.
- **Activity reads right after Turn places into boxes.** Plain rows instead of "Name → empty", "box" instead of "container", no Undo on what was already undone, and links that open the box (or the place it was merged into).
- **Homebox import polish.** Suggested boxes A to Z, a typed name becomes a new type, the check step speaks ahead ("comes in archived"), an empty custom field is named as left out, and an ended thing says "Archived" or "Sold" everywhere.
- **Small fixes.** The HTTPS strip stays dismissed on every device, filter chips stay on one line, the sort menu says places keep their own order, the tour counts the same chapters as Help, and four tests no longer fail under load.

### Other

- Box counts in lists, the type under a thing's name, and small UI fixes (#326, closes #321) (acf1988)
- Homebox import: A to Z boxes, typed type names, wording ahead, empty fields said (#325, closes #320) (ed142c2)
- Four load-proof tests, and the tour counts the same chapters as Help (#324, closes #312, #314) (5c6ab3e)
- Activity after Turn places into boxes: plain rows, "box", no dead Undo, links that open (#323, closes #319) (5dcace5)

### Documentation

- **release:** the 1.13.0 record (#318) (59cf813)

### Contributors

@ibrahimroshdy

## 1.13.0 (2026-10-27)

### Highlights

**Kept on a home network, and moving over from Homebox.** Before and now:

| | Before | Now |
|---|---|---|
| Install | A git clone, five passwords you make yourself, and the setup code from the logs | `docker compose run --rm init` and one compose file: four steps, passwords generated, the setup code on screen (#272) |
| Uploads over http | Photos and files fail on a home-network address | They upload (#267) |
| Wrong address | "That email or username and password don't match." | The address this Kept is set up for, with a link (#267) |
| Tokens on a home network | Need HTTPS, so AI apps and Home Assistant can't connect | `kept admin token create` on the server (#267) |
| Export over http | Refused | Works without secret values; secrets still need HTTPS (#273) |
| The http notice | Can't be dismissed; Get started never finishes | The banner can be dismissed; "Staying on my home network" finishes the step (#267, #273) |
| Homebox instructions | "Collection settings → Export" | Collection → Tools → Backup & Restore → Create Backup → Download (#267) |
| Homebox types | `global.item`; no "no type"; one box makes every item a box | Item and Location; No type or New type…; only the item that holds things becomes a box (#268) |
| Import report | Flagged rows don't say why; quantity 0 becomes 1 | Every row says why; quantity 0: keep 0 or archive, set to 1, or leave out; the report stays in Activity; a past import can be repaired (#268) |
| Boxes at import | Every location comes in as a place | Locations that look like boxes are offered as boxes (#268) |
| Place order | Creation order; Box 10 before Box 2 | A–Z with numbers in order; floors keep their order; your own order where you want it (#269, #270) |
| Many boxes at once | One at a time, no undo | Pick many, convert in one step, one Undo (#270) |
| Boxes in the tree | Missing from the tree and the pickers | In the tree with a count of what's inside, up to 50 a place, then +N boxes; pickers and Move find them (#269) |
| Codes in lists | An amber code on every row | Names first; the amber tape only on things with a printed label (#271) |
| Sidebar | One long list with Locations far down; imports switch on the Household set (Money, Warranties, Schedules and more) | Home and Inbox, Locations, Tracking, Tools, then the rest; Tracking and Tools fold; imports and new accounts start with Essentials (#267, #268) |
| Prices, warranties, maintenance at import | Money turned on for everyone | An import into a new location turns on only the modules your backup has data for, each shown with its count; untick any to keep it as notes (#268) |

- **Require two-factor from the app.** Owners turn it on for a location in Members and see who still needs two-factor or a passkey. Members who haven't set one up are told why the location won't open, with a button to set it up.
- **Label every place, not only things.** "Label everything here" asks Things or Places, and places that never had a label get their code and print with the rest.
- **Clearer sign-in and offline sizes.** "Sign in with Google" reads with one space, and This device says "Nothing to download" or "Calculating…" instead of "About 0 byte".

### Fixes

- two-factor for a location from the app, labels for every place, sign-in and offline wording (#255) (6e722dd)

### Other

- Many places into boxes with one Undo, and a place's own order (#315, closes #270) (8767c56)
- Names first: the amber tape only on things with a printed label (#311, closes #271) (1c2cde1)
- Places A–Z with numbers in order, and boxes stay in the tree (#309, closes #269) (9215f22)
- Your own data over http: export without secret values, and a home-network guide (#308, closes #273) (e6753bf)
- Test: the audit money check ignores digits inside ids (#310) (ae28dee)
- 1.13.0 small fixes: metrics token in Compose, webhook text, CI docs, Vitest 5.0.3 (#306, closes #297, #298, #299, #300) (0cf775c)
- Discord release post: tables as bullet lines (#304) (70799ac)
- README: what's next, by release (#305) (672b2c4)
- FAQ: Homebox backup wording, how Kept differs from Homebox, free or paid (#302) (30dbd7c)
- CLA check: let Dependabot's pull requests through (#291) (111e700)
- README: the quick start needs 1.13.0 until it's released (#292) (a61c2bc)
- CODEOWNERS: the maintainers team reviews every pull request (#290) (fb81ee4)
- Home network over http: uploads, copy, the wrong-address message and tokens (#284, closes #267) (373a0fe)
- Install with Docker Compose without a git clone or hand-made passwords (#285, closes #272) (5ec4e62)
- The Homebox import speaks Homebox and can repair a past import (#286, closes #268) (fd79f3b)

### Documentation

- **users:** add a standalone photos and paperwork page (#283) (9ea9a57)
- **users:** add a standalone short IDs and labels page (#282) (a7067eb)
- **users:** add a standalone things page (#281) (03d4ec0)
- **users:** add a standalone spreadsheet page (#280) (1ec7c33)
- **users:** add a standalone locations page (#279) (15515b6)
- **users:** add a standalone home page (#278) (cd2eaa0)
- **users:** add a standalone insights page (#275) (e79f704)
- **users:** add a standalone condition reports page (#274) (c930732)
- **users:** add a standalone search page (#260) (26a549e)
- **users:** add a standalone reports, insurance and claims page (#259) (c74ac36)
- **users:** add a standalone sharing a location page (#258) (dcbc1f2)
- **users:** add a standalone reminders and notifications page (#257) (a199fb4)
- **users:** add a standalone vehicles and machines page (#256) (1ab83d7)
- **readme:** what's next after 1.12.5 (#254) (dc08503)
- **release:** the 1.12.5 record (#253) (32adc16)

### Contributors

@ibrahimroshdy · @oke3

## 1.12.5 (2026-10-21)

### Highlights

- **Security update for the MCP server.** The MCP SDK moves to 2.3.1, closing the open advisories. Kept's `/mcp` now also accepts only tokens issued for this Kept's own `/mcp` address, and refuses oversized tool calls while it keeps serving. Kept already gave every request its own MCP server, so answers never crossed between clients; a test now proves it.
- **A readable release page.** Each release now opens with its highlights, then what changed and the issues it closes, how to upgrade, and who wrote it. Image digests and verify commands are folded at the end.

### Fixes

- **deps:** MCP SDK 2.3.1 and vite 8.3.4 for the open security advisories (#251) (cc29ebb)

### Documentation

- **release:** the 1.12.4 record (#248) (28e2d72)

### Behind the scenes

- **release:** Contributors lists the code's authors (#250) (1ad535e)

### Contributors

@ibrahimroshdy

## 1.12.4 (2026-10-21)

### Features

- **mail:** Kept's logo and colours in every email (#244) (01767e9)
- **auth:** passkeys and the authenticator app in Settings (#239) (e573c4e)

### Fixes

- **labels:** the preview is the print, nothing cut, the right sheet confirmed (#246) (92a225b)
- **e2e:** room for eleven test servers in the dev Postgres (#245) (abdda14)
- **move:** the place box waits for its places and boxes (#233) (fbd917b)

### Documentation

- **readme:** the Discord server (#242) (5f0aac2)
- **readme:** a Docker Hub badge (#236) (af1f1c6)
- **readme:** what's next after 1.12.3 (#234) (69e3c42)
- **release:** the 1.12.3 record (#232) (3f901c8)

## 1.12.3 (2026-10-21)

### Features

- **scan:** more barcode types (#230) (f1f2220)

### Fixes

- **undo:** the sheet perf run's undo, and test text without planning labels (#229) (ce45847)

### Documentation

- **readme:** what Kept does now, and the current roadmap (#228) (255f7d0)
- commit ids follow the rewritten history (#225) (a8d94fe)
- **readme:** what's next after 1.12.2 (#224) (b0b249c)
- **release:** the 1.12.2 record (#223) (014e585)

## 1.12.2 (2026-10-21)

### Features

- **tags:** tags you can actually use (#220) (94854c0)
- stocktakes and kits with hand-overs (#219) (74bedbb)

### Fixes

- **security:** tighter tokens, OAuth revoke, webhook senders and origin checks (#221) (4945652)
- **ai:** the assistant fits small per-minute limits, every field for the assistant and MCP, live model lists and OpenRouter embeddings (#218) (5f55764)
- **labels:** the sheet preview shows what each label prints (#217) (e432b0d)

### Documentation

- **readme:** what's next after 1.12.1 (#214) (c9c22c9)
- **release:** the 1.12.1 record (#213) (8431f1f)

## 1.12.1 (2026-10-20)

### Features

- **import:** older Homebox: its spreadsheet, the right versions, and a clear refusal (#210) (722ebd5)
- **help:** one tour in chapters; Help at full page width (#211) (1918e79)
- **map:** shape library, request a shape, homelab shapes (#208) (c421571)

### Documentation

- **readme:** what's next after 1.12.0 (#206) (811827e)
- **release:** the 1.12.0 record (#205) (6e6f816)

## 1.12.0 (2026-10-20)

### Features

- **scan:** scan sessions: count, pack into and move to, many labels in one walk (#202) (d4342f3)
- Room photos: fill a room from 1–5 photos (#201) (5bd2276)

### Fixes

- **room:** room photos stay private until reviewed; the demo says no AI runs (#203) (90551aa)

### Documentation

- **release:** the 1.11.1 record (#200) (7b3c50d)

## 1.11.1 (2026-10-20)

### Fixes

- **map:** a place's own card, the map paints before WebGL, README what's next (#198) (fe12277)

### Documentation

- **release:** the 1.11.0 record (#196) (eb2a0a3)

## 1.11.0 (2026-10-20)

### Features

- **web:** Tours, a short walkthrough for every section (#193) (f5abfcd)
- **map:** a place's page has Map: a floor or a room on its own (#192) (9459300)

### Documentation

- **release:** the 1.10.8 record (#187) (d04b515)

## 1.10.8 (2026-10-20)

### Documentation

- **readme:** what's next, from the roadmap (#180) (d46247b)
- **release:** the 1.10.7 record (#179) (a9eb9b5)

## 1.10.7 (2026-10-20)

### Fixes

- **web:** two timers no longer outlive their screens (#165) (f50cfd1)

### Documentation

- **release:** the 1.10.6 record (#158) (c63a8bf)

### Other

- Kept 1.10.7: MCP moving tools, moves in exports, faster sheet saves, map card and walls, hang things on a wall (#164) (c2a5fd0)

## 1.10.6 (2026-10-17)

### Fixes

- **map:** rooms face their screens, arms clamp at the back edge, Add on it lists things not on the map yet (#150, #151, #152) (#156) (d11cd6b)

### Documentation

- **release:** the 1.10.5 record (#155) (bf68da1)

## 1.10.5 (2026-10-16)

### Fixes

- **reports:** lock email-only options when mail isn't set up (#141) (#153) (a0cc944)

### Documentation

- **release:** the 1.10.4 record (#149) (11c55c3)

## 1.10.4 (2026-10-16)

### Fixes

- **activity:** plain sentences, not JSON and event codes (#140) (#147) (571deab)

### Documentation

- **release:** the 1.10.3 record (#146) (6898875)

## 1.10.3 (2026-10-16)

### Features

- **map:** put small things on a desk or a monitor without dragging (#137) (#144) (7b5742f)

### Fixes

- **web:** grid keeps places and things apart, with tile sizes (#139) (#143) (13b77ee)

### Documentation

- **release:** the 1.10.2 record (#136) (557d296)

## 1.10.2 (2026-10-15)

### Fixes

- **map:** shapes for everyday electronics, word-start search, and a picker above the keyboard (#130) (#134) (56b51dc)

### Documentation

- **release:** the 1.10.1 record (#133) (9a6e02f)

## 1.10.1 (2026-10-15)

### Documentation

- a README with a quick hosting guide and more pictures; SEO for keptinventory.info (#131) (b5db189)
- **release:** the 1.10.0 record (#128) (8006f24)

## 1.10.0 (2026-10-15)

### Features

- **moving:** pack, track and unpack boxes (D251) (#126) (7b03c4c)
- **things:** a spreadsheet view with edit in place and bulk edit (D250) (#125) (8382d53)

### Documentation

- **release:** the 1.9.2 record (#124) (d56b066)

## 1.9.2 (2026-10-15)

### Documentation

- **site:** what Kept connects to, as one picture on the integrations page (#122) (cb12ee2)
- **release:** the 1.9.1 record (#121) (67e4090)

## 1.9.1 (2026-10-15)

### Documentation

- **site:** the map clip on the landing page, playing as the page loads (#119) (7143051)
- **release:** the 1.9.0 record (#118) (ca0c07d)

## 1.9.0 (2026-10-15)

### Features

- **map:** suggested shapes with pictures and search, picked for you when it's clear (D249) (#116) (390d845)
- **paperwork:** link things to their Paperless-ngx documents (D248) (#111) (0698962)

### Documentation

- **release:** the 1.8.1 record (#109) (e74b8e5)

## 1.8.1 (2026-10-15)

### Fixes

- **schedules:** a one-off schedule is done once it's completed (D247) (#105) (a14810e)

### Documentation

- **site:** try the whole app in the browser (D246) (#106) (f243db1)
- **release:** the 1.8.0 record (#104) (c541a3f)
- **screens:** showcase money in US dollars (#103) (56a7c97)

## 1.8.0 (2026-10-15)

### Features

- **api:** read what needs you from Home Assistant and dashboards (D244) (#100) (7df8f05)

### Documentation

- **release:** the 1.7.1 record (#99) (a5b029d)

## 1.7.1 (2026-10-15)

### Features

- **help:** a guided tour that matches today's screens, skippable and resumable (D242) (#96) (b270d40)

### Fixes

- **map:** Arabic on the map: its font, floor initials and two card words (#97) (943a31a)

### Documentation

- **site:** a landing page that fits on a phone, with Kept open on desktop and phone (D243) (#95) (b0846d6)
- **site:** try the 3D map in the browser (D241) (#94) (4a2d638)
- **release:** the 1.7.0 record (#93) (53b0abc)

## 1.7.0 (2026-10-15)

### Features

- **home:** see what needs you and where everything is at a glance (D240) (#91) (b5fdc1c)

### Documentation

- **release:** the 1.6.1 record (#90) (f667bb0)

## 1.6.1 (2026-10-15)

### Features

- **notify:** choose notifications once for all locations, override per location (D239) (#86) (4cf3075)

### Fixes

- **web:** the sidebar keeps the location you are in chosen (D224) (#87) (3ddd146)

### Documentation

- **site:** a landing page with the 3D map, what feeds into Kept, and SEO (D89, D199) (#88) (7910cab)
- **release:** the 1.6.0 record (#85) (6d64b61)

## 1.6.0 (2026-10-15)

### Features

- **map:** see a location as a 3D map, floor by floor, and arrange it (D237) (#83) (1fe8e44)

### Documentation

- **release:** the 1.5.1 record (#82) (3d1f65f)

## 1.5.1 (2026-10-15)

### Features

- **portability:** condition reports travel in a Kept export (D238) (#79) (9b44c67)

### Fixes

- the assistant logs a service from stock, the boards show Insights live, a swapped sheet stays open (D236, D234) (#80) (2fdbfd2)

### Documentation

- **release:** the 1.5.0 record (#78) (1f77811)

## 1.5.0 (2026-10-15)

### Features

- **insights:** see spending, value, vehicle costs and warranty cover across locations (D234) (#76) (bca2cc8)
- **services:** a service line can use stock from a consumable (D236) (#75) (08b1d82)
- **share:** read-only share links for a box, a place or a search (D233) (#74) (afa84ad)
- **condition:** record a rented home's condition at move-in and move-out (D235) (#73) (8b98e81)
- **notify:** Apprise channels, through the operator's Apprise API server (D232) (#72) (e9ad700)

### Documentation

- **release:** the 1.4.1 record (#71) (e298b1d)

## 1.4.1 (2026-10-14)

### Fixes

- **web:** a sheet closed while the page is leaving doesn't cancel the next load (#69) (416b604)
- **assistant:** size each request under the provider's per-minute token limit (#68) (ecf1bda)
- **reports:** a render that peaks past its memory limit between samples fails as memory (#66) (6f042bb)

### Documentation

- **release:** the 1.4.0 record (#65) (e30d437)

## 1.4.0 (2026-10-14)

### Features

- **capture:** email-in, receipts from a location's IMAP mailbox (D231) (#63) (591ae76)
- **capture:** several things in one photo, behind an admin switch (D230) (#62) (303a1a1)

### Documentation

- **release:** the 1.3.0 record (#61) (8ef336b)

## 1.3.0 (2026-10-14)

### Features

- **vehicles:** import a vehicle's history from LubeLogger (D229) (#59) (ac9249d)
- **reports:** email a report, or have it sent every week or month (D228) (#58) (b7ec8de)
- **notify:** ntfy and Telegram channels (D227) (#57) (62441b1)

### Documentation

- **release:** the 1.2.0 record (#55) (90bda97)

## 1.2.0 (2026-10-14)

### Features

- **auth:** Google sign-in, and linking outside sign-ins from Settings (D226) (#53) (5fc1b84)
- **accounts:** delete your own account, with 30 days to keep it (D225) (#52) (5956122)

### Documentation

- **release:** the 1.1.0 record (#51) (d034cdc)

## 1.1.0 (2026-10-14)

### Features

- **locations:** places panel and readable location addresses (D224) (#47) (d8fc0ff)
- **views:** the layout isn't part of a saved view (D223) (#46) (93bbe93)
- **web:** a location's contents as a grid (#45) (540a43a)
- **web:** a location's contents fold by section (#44) (138c46b)
- **labels:** print a location's unprinted labels from its page (#43) (d49129f)

### Documentation

- **release:** the 1.0.6 record (#49) (1584045)
- **design:** the screens board shows 1.1's places panel, grid and folding sections (#48) (556cb93)

## 1.0.6 (2026-10-14)

### Fixes

- **modules:** Moving mode isn't built yet: What to track shows it as Coming soon, and it can't be switched on (#41) (6ddd652)
- **release:** the README installs the release, and a tag must be new (#40) (9009f6f)
- **sync:** the op ledger lasts as long as an op may be resent (#39) (7f4b594)
- **import:** a CSV that isn't UTF-8 is refused, not imported as garbled names (#38) (18b8ce2)
- **backup:** problems the backups found no longer stay quiet (#37) (66a8fd9)
- **mcp:** update_thing files an alias by its script, not as English (#36) (c2f01b0)
- **imports:** a failed Homebox step forgets the brand it made, so the next item imports (#35) (54efa36)
- **web:** nothing follows you into another location or to the next person (#34) (113b924)
- **assistant:** confirmed cards send the thing's version only to tools that check it (#33) (347eee1)
- **auth:** tokens end with the account: a disabled user's stop, a claim revokes them (#32) (72a1c10)
- **sync:** the orphan purge keeps an upload whose queued op may still come (#31) (1306372)
- **test:** date fixtures count calendar days in Cairo, not 24-hour steps from UTC (#30) (47873b2)
- **web:** the guided tour no longer sends people off its own path (#27) (7288974)
- **web:** review fixes for #2, #3, #18 and the docs move; two flaky tests (#26) (c69c2ff)
- **mcp:** add_thing resolves a short-ID or container place_id, and a saved write never answers an error (#25) (6e2b15b)

### Documentation

- the images are public and releases are signed into the transparency log: the install, verify and security pages say so (#41) (6ddd652)
- **design:** the screens board catches up with 1.0.5 (#29) (6f18575)
- **release:** the 1.0.4 and 1.0.5 records, and fixes 1.0.1's changelog missed (#28) (a07ea9d)

## 1.0.5 (2026-10-11)

### Fixes

- **web:** tour Next/Got it hover stays amber instead of flipping gray (#23) (245b55e)

### Documentation

- README badge to keptinventory.info (#24) (fecbc77)

## 1.0.4 (2026-10-11)

No user-facing changes: tagged on 1.0.3's commit (3309837) before the README fix it was cut for
had merged, so it is 1.0.3 rebuilt. That fix shipped in 1.0.5.

## 1.0.3 (2026-10-11)

### Features

- **web:** full interactive guided tour with Keep/Discard (#21) (a234928)

## 1.0.2 (2026-10-10)

### Features

- **web:** "Show me around" tours seven stops, not four (#19) (5e4e5a1)
- **web:** navigate inside a location — back link, outline, readable URLs (#18) (2d5e6ab)
- **mcp:** add_thing says per item whether its place was found or made (#17) (c8705ef)
- **web:** location settings General gains timezone and currency (#16) (c0cda03)

### Fixes

- **web:** isolate subject names in notification headings and loan texts (#14) (2bc5637)
- **web:** a sheet closing must not traverse history while a navigation is in flight (#10) (86d069f)

### Documentation

- **release:** the 1.0.1 record, and the missing 1.0.0 one (#9) (f00a249)

### Other

- release: retry creating the GitHub release on server errors (#13) (8b3dc2d)

## 1.0.1 (2026-10-08)

### Features

- **web:** Get started asks the instance admin to set up email while mail is off (993698f)
- **contributing:** a CLA beside the DCO, signed once on a contributor's first pull request (74a625a)

### Fixes

- **capture:** photos named after AI is connected show their names without a reload (#4) (037e1b8)
- **assistant:** fit a free-tier plan's per-minute limit, and say so when a question doesn't (#3) (b697706)
- **web:** the sidebar expands while the assistant's panel is docked (#2) (12612db)
- **web:** a page left blank because the app's code failed to load reloads once by itself (#8) (d655b04)
- **web:** fuel trends opened offline before their first load show nothing instead of an error (#8) (d655b04)
- **inbox:** a receipt's shop and date fill in when its reading arrives after the review opened,
  unless you've typed your own (#8) (d655b04)

### Security

- **deps:** sharp 0.35.5, whose bundled librsvg renders uploaded brand logos; patched form-data,
  source-map-js, postcss-selector-parser and esbuild in the build tools (#6) (47d7d07)

## 1.0.0 (2026-10-07)

The first release.

- **Inventory:** locations, rooms, shelves, boxes and things, with photos, documents, tags,
  custom fields, quantities, saved views, search and a restorable trash.
- **Capture:** photograph a thing, a receipt or a label, online or offline; your AI provider
  suggests the details.
- **Labels:** printable sheets with a short ID and a QR code; scan one to open what it's on.
- **The household:** shared locations with roles, lending, schedules, warranties, paperwork, an
  insurance report, and reminders in the app, by mail, by push and in a calendar feed.
- **Vehicles and machines:** readings, services, fuel and running costs.
- **AI assistant and MCP server:** ask in plain words; Claude and other AI agents connect at
  `/mcp` with a personal token or OAuth.
- **Backups you can read:** nightly restic backups with a copy that opens in a browser; imports
  from Homebox and CSV; full exports.
- **Five languages:** English, Arabic (right to left), French, German and Italian; installs on a
  phone as an app.
- **Releases:** a multi-arch image (amd64, arm64) and a Helm chart, both signed with cosign.
