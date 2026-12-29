---
title: Photos, receipts, manuals and warranties
description: "Photos on the thing and full screen, files under Paperwork, capture modes that fill in a receipt or a label, Email-in, and how claims show what a warranty saved."
---

Photos go on the thing; everything else goes under **Paperwork**, kept as the original file:
**Add a file**, then say what it is (Receipt, Invoice, Manual, Warranty, Registration, Proof,
Document). A file Kept can't preview yet is kept anyway and marked **Preview unavailable**.

A receipt can also go on the thing's **Purchase**: there it belongs to the purchase, and every
thing bought on the same receipt shows it ([Things](/users/things/)). Under Paperwork it is the
thing's own.

**Name a file** with the pencil beside it: "Insurance 2026", "Registration card". A document or
receipt keeps its own file name when you add it ("Insurance 2026.pdf" is "Insurance 2026"); a
photo doesn't. The list shows the name, with its kind under it, and the Paperwork library finds it
by its name; leave the name empty to show its kind again. Members name the files they added,
owners and admins any file. A car's papers, a home's lease and a room's manuals are named the
same way.

- **On a phone or a tablet:** **Take a photo**, under the photo on a thing's page, opens the
  camera. **Add a photo** chooses from the photos already there.
- **Drop to add:** drag photos and files from your computer onto a thing's page. While you drag,
  the page says where they go: photos to its photos, as **Add a photo** does, and every other
  file under Paperwork as a Document that keeps its own name, as **Add a file** does. The same
  limits and messages apply. Owners, admins and members can; a viewer's page takes no drop, and
  **Add a photo** and **Add a file** stay for the keyboard.
- **A photo full screen:** tap the photo at the top of a thing's page, or a draft's in the Inbox. It
  opens fitted to the screen, the whole photo however tall or wide. Swipe, the arrow keys, or
  **Previous photo** and **Next photo** go through its photos. **+** (Zoom in) or a double-click
  shows the photo at its full size, to pan around; **−** (Zoom out) fits it to the screen again. On
  a phone a pinch uses the browser's own zoom. **×** (Close), Escape or Back closes it, and the page
  stays on the photo you left at. A photo already on the page opens offline too.
- **The cover and the order:** **Edit photos**, under the photo, lists the thing's photos in order.
  The first is the **Cover**, shown in lists and at the top of the page. **Make cover** puts a photo
  first; drag a photo onto another, or use the arrows beside each photo (**Move photo 1 earlier**,
  **Move photo 1 later** and so on), to change the order.
  The bin removes a photo, after Kept asks; the file itself stays until it's purged. Anyone who can
  edit the thing sets the order; members remove the photos they added, owners and admins any. Tip:
  photograph the rating plate first, for capture to read, then make a photo of the whole thing the
  cover. Personal tokens can't change photos; the app does.
- **A place's cover:** rooms, spots, furniture and compartments take photos too, and the first is
  the place's cover, shown on its page, its tile, in search and on the map. On the place's page,
  **Add a cover photo** (or **Change the cover**) offers **Take a photo**, **Choose a photo** or
  one of the place's photos; **Edit photos** works as on a thing. An AI app's `attach_link` for a
  place's photo opens that sheet; no tool uploads a file.
- **Capture's modes** (Thing, Receipt, Label, Reading): with AI connected, a receipt fills in the
  purchase, a label fills in brand, model and serial, and suggested values wait in the **Inbox**
  for you to accept. Prices, dates and serials are never accepted for you. A receipt in the Inbox
  can be discarded instead: its photos and what was read from them are deleted, and that can't be
  undone. A purchase that was already confirmed stays as it is, with its photos.
- **Email-in** (Location settings → Email-in, owners and admins): Kept checks one folder of a
  mailbox you already have, over IMAP, every 10 minutes. Each message's photos and PDFs, or its
  text when it has none, become a draft receipt in the **Inbox**. Only mail that arrives after you
  connect is read, and nothing in the mailbox is changed: no message is marked read, moved or
  deleted. Filter receipts into a folder such as `Kept`; **Only from these senders** keeps out
  noise, but a From address can be forged, so it isn't a security check. A wrong password, or the
  person who connected it no longer administering the location, turns it off until it is saved
  again.
- **Warranties** (Household and Complete) show a coverage bar from purchase to the end date. A
  **claim** records a repair or replacement, and a claim that cost nothing shows "Warranty saved
  you". A [personal token](/users/mcp-clients/#make-a-personal-token) reads a thing's warranties
  (`GET /api/v1/things/{id}/warranties`), lifetime and ended ones included, with each document's
  details but never a link to its file. One that can change things adds a warranty (`POST` to the
  same address), and can undo it for 7 days while nobody has edited it or added a claim or a
  document. Editing, deleting and claims stay in the app.
- **Paperwork** in the menu is the location's own documents (the lease, the home insurance), and
  **Expiring** lists things, documents and warranties by date. Text in PDFs is searchable.

## Related

- [Room photos](/users/room-photos/) for photographing a whole room so things can be found by
  sight.
- [Reports, insurance and claims](/users/everyday-use/#reports-the-inventory-insurance-and-claims)
  for the insurer's side of a claim.
- [Everyday use](/users/everyday-use/) for the wider picture.
