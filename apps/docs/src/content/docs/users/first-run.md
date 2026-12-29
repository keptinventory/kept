---
title: Your first minutes
description: Claim a new Kept with its setup code, create your first home, add things, invite people and choose a language and theme.
---

This page starts once Kept is running and you can open its address. Installing it is covered in
[Install with Docker Compose](/install/compose/).

## 1. Claim the server with the setup code

The first time Kept starts with no admin, it prints a one-time setup code in its logs, as
`KEPT SETUP CODE: K7Q-2M9`. Opening Kept's address takes you to **Set up this Kept**, three steps:

1. **Setup code.** Type the six characters. The dash is optional and case doesn't matter. The code
   stops working once it's used. Lost the logs? `kept admin setup-code` issues a new one
   ([how, under Compose](/install/compose/#3-finish-setup)).
2. **First account.** Your name, email and a password of at least 8 characters. This account is the
   **instance admin**: it runs the server (users, sign-up, backups). It can't see inside anyone's
   home unless they invite it.
3. **Instance options.** One switch: **Let anyone with the address create an account**. Leave it
   off for a household: people join through an invite, or you add them. You can change it later in
   Settings → Admin.

**Finish setup** takes you to Home.

:::caution[Finish it straight away]
Until setup is finished, anyone who can open the address could try to claim the server.
:::

AI and barcode lookup aren't part of setup. Kept works without them, and you can connect AI later
([AI providers](/users/ai-providers/)).

## 2. Read Home's Get-started checklist

Home opens with **Get started**, one line with your progress and the next step, worked out from
what you've really done, so steps tick themselves. The arrow opens the steps:

| Step | What it asks |
|---|---|
| **Put Kept on HTTPS** | Shown to the instance admin while Kept is served over plain HTTP. Phones block the camera, installing Kept, push notifications and location over HTTP. See [HTTPS](/install/https/). |
| **Create your first home** | A location, below. |
| **Add 3 things** | A few you'd hate to lose track of. |
| **Print your first label** | When Labels is on in a location. |
| **Invite someone** | A link or a QR code; nobody needs email. |
| **Connect an AI provider** | Not shown to invited members, or in a location on the Essentials preset. |
| **Install on your phone** | Ticks itself the first time you open Kept from its home-screen icon. |

**×** hides it for good; **Help → Get-started checklist → Bring it back** shows it again. It goes
away by itself when every step is done. More on Home in [everyday use](/users/everyday-use/#home).

## 3. Create your first home

Everyone has a **Personal** location from the start: it's yours alone (no members, invites or
share links) and it's where a capture with no location lands. Rename it in **Location settings →
General**, and Kept shows the new name everywhere. Once you have another location you can [hide
it](/users/locations/#hide-personal) in **Settings → Me → Your locations**. Shared things belong in
a location of their own. Choose **Create your first home** (or **New location** on Home):

1. **What's this place called?** A name, like Home or Garage, and its kind: House, Apartment,
   Garage, Storage unit, Office, Vacation home or Other.
2. **Rooms.** The kind's template fills in rooms and spots; rename, remove or **Add room or spot**.
   Every location also has **Unplaced**, for things that don't have a place yet. **Skip** keeps only
   Unplaced.
3. **What to track.** Three presets:
   - **Essentials**: finding things: rooms, boxes, labels and search.
   - **Household**: adds receipts and warranties, reminders, lending, paperwork and vehicles.
   - **Complete**: adds fuel, things you run out of, passwords and codes, moving house, and
     "Connect ChatGPT or Claude".

The timezone and currency come from your browser. Change them, and switch single modules on or off,
in the location's **Location settings** (**General** and **What to track**). Turning a module off
hides it; nothing is deleted.

## 4. Add your first thing

The fastest way is **Capture**, the middle tab on a phone: point the camera, press the shutter, and
the thing is saved where the place chip at the top says. A name is optional while you capture:
with an AI provider connected, Kept names it from the photo; without one, unnamed things wait in
the **Inbox** for a name. On a computer, **Add here** on a room or box adds a thing with a form.
[Everyday use](/users/everyday-use/) covers capture, labels and the rest.

## 5. Invite people

Sharing happens per location: someone you invite to Home sees Home, and nothing else of yours.
After you create a location, Home shows an **Invite people to …** card; the same page is under
**Location settings → Members → Invite**.

1. Choose the **Role** and, under **Access**, **No end date** or **Until a date**. Their access, and
   any tokens they make, stop on that date.
2. **Create invite link.** You get the link with **Copy link** and a QR code to **Scan with their
   phone**. The link works once, for 7 days, and shows under Members as a pending invite until it's
   used, where you can revoke it.
3. **Send by email** works only when the server has email set up (`KEPT_SMTP_URL`).

The person opens the link, then joins with their account or creates one; while sign-up is closed,
the invite is the only way to make an account.

### The roles

| Role | What they can do in that location |
|---|---|
| **Owner** | Everything, including two-factor rules, transfer and deletion. There is one owner. |
| **Admin** | Invite and remove members and viewers, settings and modules, import and export, share links and claim packs, delete permanently. Only the owner grants or removes admins. |
| **Member** | Add, edit, move, lend and trash things; log readings and services; print labels; use AI capture. Money is visible. |
| **Viewer** | Look and search only. Money is hidden unless the location allows viewers to see it; the assistant answers but can't change anything. |

The full matrix is `MATRIX` in
[`packages/shared/src/roles.ts`](https://github.com/keptinventory/kept/blob/main/packages/shared/src/roles.ts).

### People without email

For a child or a parent with no email, an owner or admin uses **Add someone without email** on the
Members page. Kept makes a **managed account** with a username and shows a one-time code (it works
once, for 30 minutes). The person signs in with **I have a one-time code**, their username and the
code, and chooses their own password; you never see it. Whoever created the account (while still
an owner or admin there), or that location's owner, can issue a new code later, which signs the
account out everywhere. The person can add an email to take the account over. A managed account can't own a location, and a location
holds at most 20 of them.

## 6. Language and theme

**Settings → Me → Display** holds the device's display choices, applied before the page draws:

- **Language**: العربية, Deutsch, English, Español, Français, Italiano, Polski, Українська, Tiếng Việt or 简体中文.
  Open the list, or type to find one: its own name, its name in English or in the language you're
  using, and small typos are fine (`german`, `deutsch` and `francais` all work). Arabic lays the whole app out
  right to left. The sign-in pages have the same picker. Until you pick one, Kept follows the browser's language. Emails and reminders follow the language you last chose.
- **Digits in Arabic**: Western (0123) or Eastern (٠١٢٣), shown only while the language is Arabic.
  Short IDs and serial numbers always stay in Western digits.
- **Region**: where dates, numbers and money are written for, in every language and apart from
  it: English set to Germany writes `10.11.2026` and `1.234,50`, and every word stays English.
  Open the list or type to find one; each region shows today's date and an amount written its
  way, and the names are in your language. **Automatic**, first in the list and
  the default, keeps no region of your own: the app writes the browser's region when the browser
  is in your language (English in the United Kingdom, Spanish in Mexico), else your language's
  usual one (the United States for English, Egypt for Arabic), and emails and PDFs your
  language's usual one. A region you pick is kept on your account, so every device, emails,
  reminders and PDFs write dates and numbers the same way; Kept never saves one by itself. The
  date picker types dates in your language's order for the region (English for Germany:
  10/11/2026). Arabic keeps its digits choice in every region.
- **Amounts** are read the way your region writes them. Where the comma is the decimal mark, as
  in Germany, `1.234` is one thousand two hundred and thirty-four and `12,50` is twelve and a half.
  An amount that could be read either way, like `0.125`, is refused rather than guessed.
  Quantities, number fields, meter readings, schedules, exchange rates, and AI prices and limits
  are read the same way.
- **Date format**: **Default** (29 Oct, with the year only for other years), 29 Oct 2026,
  29/10/2026 or 2026-10-29 (as the United Kingdom writes them). Each choice shows today's date
  written that way, in your region. Purchase and
  warranty dates always show the year.
- **Theme**: **System** (follows the device's light or dark setting), **Light** or **Dark**.
- **Units**: **Metric** or **Imperial**, kept on your account rather than the device, so every
  device follows it. Imperial shows room sizes, furniture sizes, the height of a thing on a wall
  and label stock sizes in feet and inches, fuel use in mpg or mi/kWh, and a vehicle you add gets
  an odometer in miles. What you've saved never changes: sizes stay in centimetres and readings as
  you entered them. An odometer has its own unit: see [Vehicles](/users/vehicles/#units).
- **Content width**: **Centered** or **Full width**, on screens 768 px and wider.
- **Place tree**: **On wide screens** (beside the page from 1280 px, inside it below) or **Always
  beside** (from 768 px with the sidebar collapsed, from 1024 px with it open), on screens 768 px
  and wider.

## 7. Take a tour

**Help → The tour** walks you through Kept on the real screens, in short chapters of three to six
steps each:

| Chapter | What it shows |
|---|---|
| Basics | Home, your locations, Scan, Search, and where everything else is |
| Things & places | adding to a location, what's in it, and a thing's page and its tabs |
| Graph & 3D map | the List, Grid, Graph, Table, Map switch (Table on a computer), the graph in 2D or 3D, 3D or plan, pins, floors and Arrange, where a room moves with what's in it |
| Capture & Inbox | picking what you capture, the shutter, and reviewing what Kept read |
| Scanning | a scan session: count, pack or move, where, and what Finish changes |
| Search & labels | the search field, saved views, Select (move, print labels, Move to Trash), printing labels and Scan, which can put a blank label on a place you have |
| Moving | starting a move, its boxes, and where they are |
| Lending | what's lent out, Mark returned, and Lend on a thing |
| Schedules & reminders | a new schedule, what's due, Complete, and how reminders reach you |
| Paperwork & warranties | the paperwork library, what's expiring, adding a file, claims |
| Vehicles & fuel | the vehicles list, logging a reading or a service, the services you can open, and fuel |
| Import & export | where an import comes from, the file, and exporting |
| Settings & sharing | notifications, your locations, inviting people, what to track |

Only the chapters you have are listed: a module's chapter shows while it's on in one of your
locations, and a viewer gets no steps that change anything.

- At the top: how many chapters are done, with a thin bar, and **Take the tour**. Once some are
  done it reads **Continue the tour** and picks up at the first chapter you haven't finished.
- Below it, one short row per chapter: its number and its steps. Tap a row to start the tour at
  that chapter. Finished chapters fold away under **Done (N)**; open it to replay one.
- The tour starts from Help. The top bar of a page keeps to that page's own tools; a scan
  session's **Start a session** has a small **Show me** for its chapter.
- The popover shows where you are: "Chapter 3 of 12, step 2 of 5".
- **Next** moves on, **Back** goes back within the chapter, the arrow keys do both, and **Esc**
  or **×** closes it.
- A chapter's last step names the next one: **Continue** goes straight into it, **Stop here**
  ends the tour there. The last chapter ends with **Done**.
- The page still works while the tour runs: tap anything outside the highlight. Going somewhere
  the tour didn't open closes it.
- A finished chapter says **Done** on Help, on every device. A chapter you close part-way starts
  from its first step next time.
- A chapter that needs something to show and finds nothing makes one clearly named sample, such
  as "Sample: Cordless drill". When the tour ends you choose to keep it or discard it; it never
  touches what you already have.
- The tour never starts by itself.

A few one-time hints also appear the first time you use Capture, Scan, the Inbox's suggested
values or Labels.

After Kept is updated, **What's new in Kept** shows what changed, once per release for each person,
on every device. It opens with **Updated to** and the new version, then **from** the version you
used before, when Kept knows it. The release's highlights are cards on one screen, each with a
picture or its section's icon, a title and a line; tap one to open its slide, with a short clip
where there is one. **Next** and **Back**, the dots, the arrow keys or a swipe move between slides,
and **All highlights** goes back to the cards. A release of fixes only says
**Fixes and small improvements**. If you skipped releases, **Also since** lists them under the new
one; open it for each one's highlights and release notes. **Got it** puts the card away, and
**Help → What's new** shows it again. Clips play muted and can be paused; with reduced motion
turned on they stay still until you press **Play**. Offline, a highlight shows its section's icon
in place of its picture. It never shows on a new account, or over Capture or Scan. The highlights
are in English in every language, with a link to the full release notes on GitHub.

:::tip[Keep the keys]
Before the first AI key, secret value or backup, Kept waits until the instance admin has saved the
[recovery kit](/admin/recovery-kit/) (Admin → Status asks for it). Without the kit, a backup can't
bring back AI keys or stored passwords on a new server.
:::
