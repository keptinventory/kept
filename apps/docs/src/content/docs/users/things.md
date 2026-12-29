---
title: Things
description: "A thing's page and what you can do with it: edit and merge fields, notes in Markdown, the Actions menu, Archive, History and Activity, Trash, and secret fields."
---

A thing's page has its photos, its name and **ID**, its full path, and sections for what it
tracks: **Details**, **Paperwork and warranties**, **Value**, **Meters**, **Loans**, **Claims**,
**Links**, **Schedules** and **History**. Sections whose module is off in the location don't show.

Its name, **ID** and path sit beside the photo, or above it on a phone. Under **Details**,
the thing's notes come first.

**Details** lists only what has a value: no row for a size, a last-seen date or a type the thing
doesn't have, and no **Details** at all when nothing is recorded. Members and up still see
**Size** with **Add a size**, the one place to give a size.

- **Edit** opens the fields in place. If someone else changed the same field since you opened it,
  Kept shows both values and asks: **Keep mine**, **Keep theirs** or **Edit**. Fields only one of
  you changed merge without asking. A **Several choices** field is a drop-down of its options:
  type to find one, choose as many as you like, and take one off with its ×. A room or a piece of
  furniture whose kind has such a field works the same.
- Two arrows beside the link back to its place step to the previous and the next thing in the
  same place or box, A to Z, the order its list shows; "2 of 12" between them says where you
  are. On a keyboard, `[` and `]` do the same. While editing, **Save and next** saves and opens
  the next thing's fields, for going through a batch one after another.
- **Brand**: pick one of the account's brands, or type a new name and choose **Add “…”**. Anyone
  who edits things can add one; owners and admins rename and merge them under **Settings → Account
  → Brands**.
  On the brand's page, owners and admins **Add a logo**; it shows wherever the brand does.
- **Type**: Kept's built-in types and the account's own; change it in **Edit**, or tap the type
  at the top of the page (**No type** until it has one). A thing with no type just takes one. From
  one type to another, Kept lists the values that will be archived before you save: they stay
  under **Archived fields** and come back if you switch back. Each shows under its field's name,
  or under its key when fields of different names share that key. Owners and admins change a built-in
  under **Settings → Account → Types** with **Customise**, which makes the account's copy; from
  then on the copy is the one every list offers, so a customised type shows once. The copy keeps
  the built-in's name, in each person's language, until someone renames it. In **Settings → Account
  → Types**, a type's page lists its things under **Things of this type**, to search and filter; the
  things of the types below it are on those types' pages.
- **Label**: on a computer, the **Label** card beside the details shows the label as it prints
  (QR code, short ID, name), with **Print** and **Download** (a PNG). On a phone, the **Label**
  row in Details opens it. See [short IDs and labels](/users/short-ids/).
- **Purchase**: when and where it was bought, how the receipt names it, the price of one, the
  receipt's total and tax, and notes. Members and above change any of it with **Edit** beside it,
  also while the thing itself is being edited, or **Add the purchase** when there is none (where
  the Money module is on). For a shop that isn't in the list, type its name and choose
  **Add “…”**. The price is optional, and its currency starts as the location's. When you add a
  thing, a shop or a price with no date is saved as bought today. Prices need the Money module and
  someone who may see them. A purchase
  can hold several things, as one receipt does: its date and shop are the same for all of them,
  and the sheet says so. **Remove** deletes a purchase that is this thing's alone, receipts and
  all, or takes the thing off a receipt it shares. A purchase kept in another location (the thing
  moved) is changed there.
- **The purchase's receipts** sit under it by name: a receipt keeps its file's name ("B.TECH
  invoice 4471"), and **Edit** adds, renames, replaces and removes them. They belong to the
  purchase, so every thing bought on it shows them. A receipt added under **Paperwork** belongs to
  this thing alone and shows only there; when the same file is in both, the purchase's says **Also
  in Paperwork**, so it isn't a second receipt.
- **Actions** has Move, Lend, Label, Split, Duplicate, Save as template, Mark seen, Not here,
  Change lifecycle (sold, given away, thrown out), Archive, Re-type, Convert to a room or spot,
  and Move to Trash.
- **Archive** is for a thing that's still yours but put away: the winter tyres, the old phone in
  a drawer. Like a sold thing it leaves the lists of things in use and stops its reminders, and
  its page shows **Archived** with **Unarchive** beside it, one tap back into use. Filter lists
  and search by **Archived** to find them. Both can be undone.
- **History** lists every change with who made it; most changes can be undone from there or from
  the toast that follows them. **Activity** in the menu is the same across your locations.
  Each change is one sentence: "Put Galaxy S23 on the map in Office", "Captured Bosch drill, 18 V
  from a photo", "Made an insurance report for Home". A field set for the first time shows its value; a
  map arrangement with more than five changes says how many, and **Show** lists them.

  ![Activity in Home: Arranged the map with four changes listed under it, a capture showing the name and model it got, and an insurance report with 8 things and photos](../../../assets/screens/activity-desktop-light.webp)

  ![The same activity in the dark theme](../../../assets/screens/activity-desktop-dark.webp)

- **Trash** keeps trashed things for 30 days; members and above restore, admins delete for good.
- **Passwords and codes** (the Complete preset) are secret fields: hidden until someone allowed
  to reveals one, which is logged.
- **Links** tie a thing to another of the same location: an accessory, a spare part or a
  consumable for it, bundled with it, replacing it, or related. Adding or removing one can be
  undone for 7 days. A [connected app or a personal token](/users/mcp-clients/) adds and removes
  them too: the tools `link_things` and `unlink_things`, or `POST /api/v1/things/{id}/links` and
  `DELETE /api/v1/thing-links/{linkId}`. Paperless links are made in the app only.

Viewers see the same page with no actions except **Copy link**.

## Notes

A thing's notes show above **Details**, formatted: they take Markdown, so headings (`#`),
bulleted and numbered lists, tables, links, bold, italic, code and quotes show as such. Each line
break shows as typed, so notes written as plain text look as they did. In **Edit**, the **Notes**
field has **Write** and **Preview**: **Preview** shows the note as the page will.

- Only web addresses (`https://`, `http://`) and email addresses (`mailto:`) become links, and a
  web link opens in a new tab. Any other link shows as the text it was typed as. When a link's words don't say where it goes, its site (or email address) shows after it.
- HTML shows as text, never as markup.
- A picture in a note is never loaded, so no other site learns that you opened the page: its
  description shows instead, as a link that opens the picture when you choose to.
- Where a note shows in short, on a draft's card in the Inbox or a row of a shared list, it shows
  its words without the formatting. A shared box shows its notes formatted.
- Kept keeps the note as typed: an export, the API and a
  [connected app](/users/mcp-clients/) get the same text, and a connected app can write Markdown
  too. Notes from Homebox keep their Markdown ([import and export](/users/import-export/)).

## Size

**Details → Size** holds its outside as it stands, width × depth × height, and for something that
holds things its inside too, in your units (**Settings → Me → Display → Units**). Members and up
use **Add a size** or **Change**; give all three sides, or none, and **Undo** puts it back. When the
thing's type has its own field called **Size**, and none called **Dimensions**, this row reads
**Dimensions**, so the two differ.

- **Moving it** somewhere with an inside, the move sheet says whether it fits, turned a quarter if
  need be, or how much it is too big on each side ("Too wide by 4 cm"). It never stops the move.
  See [Sizes: does it fit here?](/users/locations/#sizes-does-it-fit-here).
- **In a rack**, **In the rack** says when gear is too wide or too deep for it.
- **On the map** it is drawn at its size.

## Related

- [Everyday use](/users/everyday-use/) for the wider picture.
- [Counts and stocktakes](/users/counts/) for checking a room against the list.
- [Import and export](/users/import-export/) for bringing many things in.
