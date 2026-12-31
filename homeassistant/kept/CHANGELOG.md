# Changelog

The app's version is Kept's. Newest first; Kept's full notes:
<https://github.com/keptinventory/kept/blob/main/CHANGELOG.md>.

## 1.14.18

- Click a row to select it. With Select on, a click or a tap anywhere on a thing's row ticks it, not only its checkbox (#846). In a location, a place or a box, Shift-click ticks every row from the last one. Cmd-click or Ctrl-click still opens the thing in a new tab.
- Choose several options from a list. A custom field of the kind Several choices is now a drop-down: typing finds an option, it stays open while you choose, and each choice has its own remove button (#820). Rooms and furniture can fill in such a field too, and amounts as well (#830, #862). A template holds choices and dates (#873).
- Easier to move, name and correct. Moving a thing shows rooms, spots and boxes under the place they are in, and each match says where it is (#844). In the Inbox, a draft's photo is large while you name it (#840). A type's page in Account settings lists the things that use it (#842). Any reading can be edited, the first one included (#859). The icon picker has about 350 more icons (#848), and search finds any part of a Chinese name (#861).
- Fixes, and two things to check after updating. Apprise now sends only to services with an address of their own, like Discord, Slack or Pushover. If anyone uses it for email or for their own Gotify, ntfy or Matrix, an instance admin has to turn on Allow private addresses in Admin → Settings, or those reminders stop. An `https://` link from Discord or Slack has to be added again as `discord://…` or `slack://…`. And a public shared list saved with a very short search can show a few more things than before, so have a look at yours. Fixed: a code scanned without a name waits in the Inbox instead of being lost (#883). A pick list keeps a name you typed in full (#867), and on a phone it stays open when you put the keyboard away (#835). Going back from a form with changes and choosing Stay keeps them (#860), and a Save that is refused goes to the field that needs you (#866). Closing a window leaves the page where it was (#821, #828). A link to a section of a thing opens there (#864). Print pending labels leaves out labels that are done or turned off, and has Dismiss (#725). The setup page no longer stops on an error once the account is made (#890), and a path in `KEPT_PUBLIC_URL` no longer breaks signing in (#891).

## 1.14.17

- An icon for each place. A room, a piece of furniture, a shelf or a drawer can have an icon of its own: on its page, choose Rename, then Change icon (#790). It shows in the place tree, lists, search and history. The assistant and connected AI apps can set it too, and a place of a kind you made shows that kind's icon everywhere.
- Take a photo from a thing's page. On a phone or a tablet, a thing's page has Take a photo beside Add a photo, and it opens the camera (#724). And with AI connected, a captured photo's type is now chosen from your own types and the built-in ones, so it no longer stays empty because the AI put it in other words (#785).
- Add a new shop as you type. Type a shop that isn't in your list and choose Add, as with a brand. If you leave the box without adding it, the name stays and the box says it isn't saved yet. A new thing keeps its purchase date and shop when you leave the price empty, and a price starts with the location's currency (#800).
- Smaller things and fixes. Moving several things at once offers every box, one inside another too, and searching by name finds any box however many a location has. The Shop and Brand lists close once you pick, and emptying the box takes the choice away. A box with no name reads Untitled, not Unplaced. A shop recognised on a receipt can be cleared. The assistant's card always shows the box you chose under Where. The assistant understands a request for another icon in Arabic and Ukrainian. Help no longer shows a finished chapter as not done while it opens. When two people add compartments to one place at once, the second is told it already has them. Email-in checks the sender before it reads an email's files, and skips an email whose HTML is too deep to read. A passkey that doesn't check who holds it, by Face ID, a fingerprint or a PIN, no longer signs you in. Dates in the Try Kept sample home move with today.

## 1.14.16

- Compartments for furniture you already have, and a new layout later. A place you already have can take compartments from a template, and keeps its name, codes and contents (#436). Later, add or take out rows, columns, shelves or drawers, or turn shelves into drawers, with a preview first. Compartments that stay keep their codes and labels unless you renumber; what was in one that goes moves to the furniture or to a compartment you choose; one Undo puts it back (#744). A trashed place frees its codes, and its compartments', for something new at once; Restore and Undo take each back unless something else has it by then (#743).
- Notes in Markdown. A thing's notes show headings, lists, tables, links, bold and code, and the Notes field has Write and Preview. HTML stays text, a link says where it goes, and a picture in a note is never loaded (#613).
- Drag things onto a place, and floors in your order. On a list, drag a thing onto a place or a box in the place tree to move it there; with Select on, every ticked thing goes. It is the same move as the picker, with Undo (#545). A location's floors keep the order you give them, by a drag or the up and down arrows, and the map stacks them that way (#694).
- Smaller things and fixes. Kept speaks Polish, in the app, its e-mails and reports, and its docs (#726, #748). A fuel fill can be edited, not only removed (#740). With numbering on, own codes show the right next number (#761). The Admin tab with the instance settings is called Settings. "Print the place" can be turned off when printing, for a label with the name alone (#695). In AI apps, `log_fuel` takes the station, when the fill happened, a missed fill before it and a note, as the app's form does (#745, #746). Dates from another year show the year everywhere in the app. German calls a thing a Gegenstand everywhere (#698). A place that becomes a floor goes after the other floors (#734). Drafts from a connection keep their Inbox item through an export and import, stay off the agenda and Home's counts, and their card shows what Accept takes (#730). Every Home count leaves drafts out. A connected app can write notes as long as the app's, 5,000 characters. With a label webhook, a thing's label preview shows the place the webhook sends. Undoing a place's trash keeps the floors in order (#742). A list's search box keeps the keyboard while its results change, on a phone too (#729). Discarding the receipt of a purchase that is already confirmed says its photos stay, and closes the currency question from the same read (#728). Change the address of a saved Paperless, mailbox or AI connection, and Kept asks for its token, password or key again (#781). In the Home Assistant app, reports and other PDFs are made again, and a floor plan can be read from a PDF (#778). A drawer or shelf moved into other furniture no longer locks its layout; if a piece already says its compartments no longer fill its grid, move the one that doesn't belong out and back in (#756).

## 1.14.15

- Reminders in Discord and Slack. A Discord or Slack webhook is a reminder channel beside ntfy, Telegram and Apprise, in Settings, Me, Notifications. Reminders and the daily digest arrive with the same words as the email (#690).
- Admin alerts where each admin wants them. An instance admin chooses where admin alerts go: email, push, ntfy, Telegram, Apprise, Discord or Slack. Email and push stay on until changed (#692).
- An assistant's things wait in the Inbox. An MCP connection can add things as drafts for someone to check. They wait in the Inbox, and stay off reminders and Home until accepted (#691).
- Fixes. AI work in progress is handed back when Kept stops, and picked up again (#689). A slow search-by-meaning job is no longer run twice at once (#718). Archived and custom fields keep their own names (#714). Four messages count and show numbers your way (#720). A receipt in the Inbox can be discarded, with D or its button, thanks to @cDurham (#706).

## 1.14.14

- Details show what's filled in. A thing's Details list only the fields that have a value. An empty field leaves no row (Size stays for anyone who can add one), a line under the box says how many are still empty, and a thing with none filled in has no Details box (#685).
- How long Kept waits for the AI. Each AI provider has its own wait, from 10 to 240 seconds (80 unless you change it), for a slow model on your own machine. A photo read that runs out says the provider took too long (#686).
- Fixes. The Inbox says when the AI found nothing in a photo, and a receipt's history names the right line (#680). The Batteries field reads Battery size (#708). The mail-in port reads your region's digits (#683). The Home Assistant app runs Postgres 18.7 (#717).

## 1.14.13

- Print a label to a webhook. A location can send a label's words to an address its owners or admins set, such as a small script that drives a label printer, instead of the browser's print dialog. The address and its secret are stored sealed, and only an explicit Print sends (#639, thanks @strausmann).
- Numbers read the way you write them. Quantities, number fields, readings, schedules, exchange rates and AI prices and limits all read and show numbers in your region's format: 2,5 in German, Arabic digits in Arabic. A number that could mean two things is refused instead of guessed (#661, #662, thanks @canblmz1; #677, #679). Repeatable text fields keep spaces and commas while typing (#674).
- The thing page and the map. A thing's name sits beside its photo, and its notes come first under Details (#676). The map has a dishwasher shape (#675).
- Fixes. The Home Assistant app starts with ssl on when the key is root's alone (#673). A place with a repeatable number field saves its Details again (#699). The AI model list keeps a model you typed (#678). The docs use the app's own words in every language (#693, #700).

## 1.14.12

- The name arrives on its own. A thing's page shows its name and fields as soon as AI has read the photo, without a reload, and looks again when a provider's wait ends (#650).
- AI settings save. Loading the model list or testing the connection no longer counts as a change, so the open form saves instead of answering "This changed since you opened it" (#651).
- A photo AI couldn't use says so. When nothing in the model's answer could be used, the photo fails with that reason instead of passing as read. One thing keeps its name and details even when the model gives its box in the wrong units (#649).
- Fixes and security updates. In languages that write 2,5, the stock dialog no longer saves a quantity of 2,5 as 25. A broken invite or reset link shows "this link is incomplete" instead of an error page (#656), small AI calls are no longer recorded as free (#657), and glob, minimatch, cross-spawn and the docs' astro are on patched versions.

## 1.14.11

- Step through a place. Previous and next on a thing's page, also with `[` and `]`, and Save and next on the edit form, for going through a batch you just captured (#550).
- Move by scanning. The move sheet scans the label of the place or box it goes to, and each field has a clear button to search again (#575). The installed app gets Scan and Scan session shortcuts on Android (#577).
- Tags as photos. A tag's page shows its things as a grid of photo tiles in three sizes (#561).
- More over MCP and tokens. Create and change schedules, link things to each other, and set a rack unit while moving gear into a rack; every change is in the history and can be undone (#620, #631, #547).

## 1.14.10

- Kept's docs in Simplified Chinese. Every user, admin and install page at keptinventory.info is now in Simplified Chinese too, so the docs speak every language the app does (#626).
- Clearer words in Chinese and Spanish. In Chinese, AI models read 模型, the Complete preset 完整模式, the home screen's Shortcuts 快捷方式, and Type the code 输入编码. In Spanish, the preset and a full kit read Completo and the schedule button Completar (#627).

## 1.14.9

- Simplified Chinese, and a region for dates and numbers. Kept now speaks Simplified Chinese (thanks to X-T-E-R and huhubeibei), and Settings → Me → Display has a Region apart from the language, so English in Germany writes 10.11.2026 and 1.234,50 in the app, emails and PDFs (#562, #565, #500).
- Photos where you want them. Drop photos and files onto a thing, choose its cover and the order, and give rooms, furniture and compartments a cover photo too (#504, #503, #435).
- Does it fit here? Sizes on things and places, and a plain answer when moving a thing ("Too wide by 4 cm"); racks get unit addresses like RACK1-U12, dragging gear, and furniture templates you can copy and manage over MCP (#484, #432).
- Labels on your own sheets, and backups from Admin. Your own sheet templates, printer calibration with a test page, and a smaller QR code that holds the code alone; and backups set up and tested in Admin → Backups (#389, #564, #377).

## 1.14.8

- Turn Counts off. A location that doesn't count can switch Counts off like Labels or Lending: its menus, reminders and planned counts step aside, box checks stay, and nothing is deleted (#506).
- Two new map shapes. A shelving unit you size by width, depth, height and shelves, and a water purifier (#485, #443).
- More for personal tokens and MCP. A token can read and add warranties, look up and add vendors and tags, and change a thing's lifecycle. Every change is in the history, and a new warranty or a lifecycle change can be undone (#522, #524, #526).
- Fixes people ran into. Backups to HTTPS storage such as S3 and R2 no longer hang (#573), taking units off a thing that was moved between locations now works (#583), a customised built-in type keeps its name (#546), and Move to Trash no longer disappears from the selection bar (#543).

## 1.14.7

- Home Assistant in one click. Home Assistant finds Kept and asks; someone in Kept allows it with a code. No token to copy (#376).
- Racks in rack units. 19-inch and 10-inch racks, seen from the front or the rear, with gear placed at its unit (#373).
- Metric or imperial. Choose once in Settings: map and furniture sizes, label sizes and fuel use follow it. Odometers count in km or mi, and Change unit relabels or converts the readings, with Undo (#385).
- PDFs in your language. Reports, condition, vehicle and contents sheets, the readable copy and insurance claim packs, in each reader's language (#465). Claim pack wording reads differently from insurer to insurer: corrections are welcome in an issue.

## 1.14.6

- Kept in Spanish. The app, emails, reminders and the docs (#460).
- Docs in every language. User, admin and install pages in Arabic, English, French, German, Italian, Spanish, Ukrainian and Vietnamese (#461).
- Type to find your language. In the app's picker and on the docs site (#450). Emails and reminders now follow the language you pick.
- Emails and the assistant in Ukrainian and Vietnamese too. Reminders, push, built-in names, Try the map, shape search and the Home Assistant app's options follow. PDFs stay in English and Arabic for now.

## 1.14.5

- Caddy or Ollama: one step before you upgrade. `compose.yaml` now runs Kept alone. If you use either, download `compose.full.yaml` and set `COMPOSE_FILE=compose.full.yaml` in `.env`, or the next download of `compose.yaml` leaves Kept on plain http. Behind your own proxy, `KEPT_TRUSTED_PROXIES` in `.env` now takes effect. New settings need the new `compose.yaml`: bumping only `KEPT_IMAGE` keeps the old file (#414).
- One Kept on more than one address, and longer sign-ins over http. `KEPT_EXTRA_ADDRESSES` adds a tailnet or LAN address beside your main one, and `KEPT_HTTP_SIGN_IN_DAYS` keeps you signed in longer over plain http. Admin, Status shows both (#405, #404).
- Connectors stay signed in. MCP connectors now use refresh tokens. Each existing one sees the consent page once, then stays connected (#411).
- Ukrainian, Hide Personal, and a place tree you can size. Kept now comes in Ukrainian. Personal can leave your menu, Home, lists and search. Drag the place tree's edge to change its width, or collapse it (#444, #392, #427).

## 1.14.4

- Edit a purchase from its thing. Date, shop, price, total, tax, notes and receipts by name, on the thing's page (#348).
- Furniture you can turn, merge and split. A cube shelf on its side, renumbered or keeping its codes; merged and split compartments keep their labels, and show on the map (#238).
- Rooms at their real size. Width and length to the centimetre when you add a room or arrange the map, from 50 cm (#372).
- Vietnamese, and your date format. Kept in a sixth language; dates in your region's style, ISO included (#391, #362).

## 1.14.3

- The first version of the app, experimental: Kept and its own database, Home Assistant backups,
  Kept inside Home Assistant (ingress) with Kept's own address on port 8080.
