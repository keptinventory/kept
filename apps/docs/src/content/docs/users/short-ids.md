---
title: Short IDs and labels
description: "Six-character IDs, printing labels on sheets, rolls and label-maker tape, what the scanner does with every code it reads, scanning a code with no QR code, and which code Kept keeps where."
---

When a new thing reaches the server it gets a short ID: six letters and digits, like `7KQ-4MZ`,
never reused. Until then it shows **ID pending**. A label carries the ID as text and, on every
stock but narrow label-maker tape, in a QR code that opens the thing. A label keeps its code for
good, so a lost one reprints the same.

Lists, search results and the ⌘K palette show a thing by its name. Its code shows there as amber
label tape only once it has a printed label: a label confirmed with **Printed OK?**, or a blank
label claimed for it. A moving box's contents sheet counts too, once confirmed the same way ([Moving
house](/users/moving/)). Amber means "this one is labelled". On its own page a thing or place
without a printed label shows its code small and grey, after the rest; one with a label shows the
tape. A thing with more than one label (a blank label claimed for it, say) shows the code of the one
printed last. Search and the scanner find a thing by any of its codes.

## Printing

**Printing** (Labels in the menu, or **Label** on a thing): choose what to print (a selection,
**Label everything unprinted** in a location or place, or a **Blank sheet**), choose the **Label
stock**, pick where to start on a partly used sheet, and print from the browser. The **Sheet
preview** is the print itself, smaller: the same
QR codes, names and places, broken over the same lines. A name is never cut short: a long one
wraps and its type gets smaller, and one that still doesn't fit is listed before you print, with
a link to rename it. The page is set to the sheet's paper with no margins, so the print dialog's
defaults (scale 100 %) put every label in its cell.

The label stocks (with **Units** set to **Imperial** in Settings → Me → Display, the picker shows
these sizes in inches, to two decimals: the Letter sheet's labels are 2.63 × 1 in; printing is the
same either way):

| Stock | Size | Each label |
|---|---|---|
| A4 sheet, 24 labels | 70 × 37 mm, 3 × 8 | QR code, short ID, name and place |
| A4 sheet, 65 labels | 38 × 21 mm, 5 × 13 | QR code and short ID |
| Letter sheet, 30 labels (Avery 5160 layout) | 67 × 25 mm, 3 × 10 | QR code, short ID, name and place |
| Label printer rolls | 50 × 30, 40 × 30 and 62 × 29 mm | QR code, short ID, name and place |
| Label-maker tape, 9 and 12 mm (Brother TZe and similar) | 40 and 50 mm long | Short ID in large type, and the name. No QR code |
| Label-maker tape, 18 and 24 mm | 50 and 60 mm long | QR code, short ID in large type, and the name |

Rolls and tape print one label per page, at the label's size: in the print dialog, choose your
label printer and that size. For a label-maker app that takes images, **Share as images** makes one
PNG per label. Narrow tape has no room for a QR code that scans, so it carries the short ID large
instead: the scanner reads it from the text ([Scanning a code with no QR
code](#scanning-a-code-with-no-qr-code)).

A location can send each label to a service of its own instead of the browser's print dialog: see [Label webhook](/users/label-webhook/).

**The QR code holds**, below the stock on stocks with a QR code: **The link** (the default), which
any phone camera opens, or **The code only**: the short ID alone, a much smaller QR code that prints
and scans more easily on small labels. Only Kept's own scanner reads a code-only label; a phone
camera shows just the text. Labels of both kinds keep working, and the choice is remembered on this
browser, like the stock.

**Print the place**, on by default: the place under each label's name, such as "Garage › Shelf
2". Untick it for things that move around, so no label shows an old place: the name gets the room,
and scanning the label shows where the thing is now. The choice is remembered on this browser, like
the stock, and the print view has the same tick box, so you can change it when you reprint a batch
or open one on another browser. Labels already printed don't change. A [label webhook](/users/label-webhook/)
always sends the place, whatever **Print the place** says; the receiver's template decides whether
to print it.

### Your own sheets

A sheet that isn't in the list gets a template of its own: Settings → Account → **Labels** →
**New sheet template** (or **Your own sheets and printers** under the stocks). Enter the page size,
the columns and rows, the label's width and height, the gap across and down, and the four margins,
from the packet or the maker's template; **Start from** fills them in from a built-in sheet to
adjust. Left and right are the paper's own sides in every language. The sizes follow **Units**: mm,
or inches.

The figures say more than a layout needs (left margin + labels + gaps + right margin is the page's
width), so Kept checks that they add up as you type and says by how much they don't, across or
down. It never changes a figure to make them fit. Makers round their figures, so half a millimetre
per axis passes. The **Preview** beside the form draws the page and its labels from the same
figures. A sheet holds at most 200 labels.

Saved templates show in the **Label stock** picker beside the built-in stocks, in every location
of the account. **Copy** starts a new one from a template. What a label prints follows its size:
a label under 15 mm on a side prints **the short ID only**, as narrow tape does, since a QR code
that small wouldn't scan; under 25 mm high or 45 mm wide, the QR code and the short ID; larger,
the name and place too. Owners, admins and members make and change templates; owners and admins
delete them. A batch made on a template that was deleted since reprints on the default sheet, and
the print page says so.

### Printer calibration

Some printers feed the paper a little off, so every label lands a millimetre or two away from its
cell. A **printer** (Settings → Account → **Labels** → **New printer**) holds the correction:
**Move across** and **Move down** in mm (more moves the print right or down), and, only if needed,
**Scale across** and **Scale down** in per cent. It belongs to the printer, not the sheet: choose
it under **Printer** on the print page, and it moves every sheet printed with it. The choice is
remembered on this browser.

To find the figures, **Print a test page** on plain paper at scale 100 %: it draws every cell's
outline and a crosshair at its centre, with a 100 mm ruler across and one down. Hold it against
the label sheet in front of a light and see how far the crosshairs sit from the middle of the
labels: if they print 1 mm too far right, enter −1 mm across. If the 100 mm ruler measures 99 mm,
enter 101 %. Print the test page again to check.

### After printing

Afterwards, **Printed OK?** asks about the batch you just printed and records it; from then on
those things and places show the amber tape. **Recent
batches** shows what each one holds, when and where it was made and whether it printed; one not
confirmed yet can be marked **Printed OK** or **Not printed** there, and reprints with the same
codes. Printing the same things again while their sheet is unconfirmed offers that sheet
instead of a new one. Things whose ID is still pending can't be printed yet.

## Scanning

**Scan** on Home and Search opens the camera. On a phone with more than one back camera,
**Switch camera** (the camera button at the side of the view) moves to the next one: if a small
label won't come into focus, try another. The phone remembers the one you chose, and
[scan sessions](/users/scanning-sessions/) use it too. If the next one doesn't open (it is gone,
or turns out to face you), the usual back camera comes back and nothing is remembered.

| You scan | Kept |
|---|---|
| A Kept label for something you can see | Opens it and marks it seen just now |
| A Kept code printed with no QR code (narrow tape) | Opens it, read from the text, or asks **Is this the code?** first when the read isn't clear ([below](#scanning-a-code-with-no-qr-code)) |
| A blank label | Offers **New box here**, **Attach to an existing thing** or **Attach to an existing place** (a room, shelf or spot) |
| A product barcode | Offers to add it as a new thing; with barcode lookup turned on by the admin, it's named from Open Food Facts, Open Products Facts or Open Beauty Facts |
| A serial number or asset tag that a thing has | Opens that thing |
| A barcode a thing has | Opens that thing; several things ask which |
| A code nothing has yet | Names its type and offers to add it as a new thing, keeping the code as its barcode or its serial number |
| A Homebox label, after a [Homebox import](/users/import-export/) | Opens the imported thing |
| Anything else | Says it isn't a Kept label |

A label claimed for a place shows on it as amber tape, like one printed for it. Claiming works
offline: it waits on the phone until it syncs, and if another phone claimed the same label first
you're told what has it. Members, admins and owners can claim; viewers can't.

To label a place you've already stuck a blank on, open the place and choose **Add a label code**
(under Manage): the scanner opens, and the blank you scan offers that place first.

A label stays with what it is stuck on. When [compartments are merged](/users/locations/#merging-and-splitting-compartments),
the labels of the ones merged away open the merged compartment; a split gives each its label
back. When furniture is [turned](/users/locations/#turning-furniture), each compartment keeps its
label, whether it is renumbered or not.

The codes Kept reads, and where a new thing keeps them:

| Code | Usually on | Kept keeps it as |
|---|---|---|
| QR code | Kept labels, Homebox labels | The label |
| EAN-13, EAN-8, UPC-A, UPC-E | Products | Barcode |
| Code 128, Codabar | Shop, asset and library labels | Barcode |
| ITF-14 | Cartons | Barcode, when its check digit is right; otherwise you pick |
| Code 39, Code 93 | Asset tags, IT stickers | Serial number, or Barcode if you pick it |
| Data Matrix | Electronics, chargers, parts | A GS1 code: its GTIN as the barcode and its serial as the serial number. Plain text: you pick |
| PDF417, Aztec | Shipping labels, warranty cards, tickets | You pick; text too long for either field (64 characters for a barcode, 100 for a serial number) isn't kept |

A Kept label wins in any of these. A serial number matches exactly as it was stored, and only
online: the phone's offline copy holds no serial numbers. GS1 codes typed with brackets, like
`(01)04006381333931(21)K7Q2X9`, are read the same way.

A worn label, or no camera: **Type the code**. The Capture camera recognises Kept labels too, and
offers to open that box or capture into it.

### Scanning a code with no QR code

A label with no QR code (narrow tape) scans by its printed short ID. Point **Scan** at the code, so
it fills about a third of the camera's width, and hold still for a moment: Kept reads the six
characters from the text and opens the thing, as it would from a QR code, and a message says which
code it read.

- **On the phone, offline too.** The reading happens on the phone; the picture is never sent
  anywhere. It works without a connection for anything in the phone's copy.
- **Never a wrong thing.** Kept opens a code only when it read every character clearly, twice in a
  row, and the code is one of yours. When it isn't sure, it shows the code it read and what it
  opens, and asks **Is this the code?** before opening it. A code that matches none of your
  labels opens nothing: **Scan again**, or **Type the code**.
- **Kept's own print only.** It reads the short ID as Kept prints it, in its own typeface. A code
  typed into a label maker by hand, in the label maker's font, may not read: type it instead.

Only **Scan** reads printed codes. Scanning sessions, the box check and the Capture camera read
QR codes and barcodes only.

## Write NFC tag

On iPhone or iPad, go to Settings → Me → This device → NFC tags and enable **Show Write NFC tag on labels**. Off by default, saved on this device only.

Use your public Kept address, never a Home Assistant ingress URL.

Create a shortcut named `Prepare Kept NFC Tag` in Shortcuts. Any website can run it by name.

1. Get the text of Shortcut Input. Use **If** to check that it starts with `https://kept.example/l/`. Replace the example with the exact prefix shown in Kept, including the final slash.
2. Inside **If**, add **Scan NFC (TBP)** from Toolbox Pro. Select **Write** and **URI**, with **Shortcut Input** as the value.
3. Under **Otherwise**, add **Stop This Shortcut**. Test with a different address and confirm the writer never opens.

For any thing or place with a code, choose **Write NFC tag** in its label controls on your iPhone. For a place without a code, choose **Add a label code** first. Hold the tag near the phone, then tap it to verify the correct record opens.

## Related

- [Scanning sessions](/users/scanning-sessions/) for scanning a whole box at once.
- [Tags](/users/tags/) for saying what else a thing is.
- [Everyday use](/users/everyday-use/) for the wider picture.
