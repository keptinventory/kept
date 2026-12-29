---
title: Locations, rooms and boxes
description: "The tree everything sits in: locations, rooms and spots, boxes and containers, Unplaced, a location's layouts (List, Grid, Graph, Table, Map), and Select for many things at once."
---

Everything sits in a tree: a **location** (Home, Garage, a storage unit) holds **rooms and
spots** ("room or spot" is Kept's word for any place), which hold **things**. A thing can be a
**box or container** that holds other things, as deep as you like. Each location also has
**Unplaced**, for things that don't have a place yet.

- On a location, room or box, **Add here** adds a **Thing**, a **Box / container** or a **Room or
  spot**, or [furniture with compartments](#furniture-with-compartments).
- Lists have a search box, **+ Filter**, saved **Views**, and a **Display** button for sort order
  and grouping. Filters live in the address, so a filtered list can be bookmarked or shared.
- **Select** (beside the search box, for anyone who can edit things) ticks things in the list of a
  location, place or box, in List or Grid. Click or tap anywhere on a row to tick it;
  **⌘/Ctrl-click** still opens the thing in a new tab. **Shift-click** a row (or **Shift+Space** on
  its checkbox) to tick every row from the one you ticked last. Then: **Move**, **Add tags…** or
  **Remove tags…**, **Set a field…**, **Pick up** (into the tray), **Print labels**, **Add to
  incident** and **Claim pack** (owners and admins, where Receipts and warranties is on), or **Move
  to Trash**.
  The bar is the [Table's](/users/spreadsheet/).
- **Set a field…** gives every ticked thing one value: type, brand, model, condition and the
  rest. Changes wait, marked **Not saved yet**, until **Save N changes**; one **Undo** takes the
  whole save back. It needs a connection. If someone changed one of them meanwhile, that one
  waits: **Keep mine** or **Keep theirs**.
- **Move to Trash** takes up to 200 at a time and needs a connection. It asks first what happens
  to what's inside a box (move it out, or trash it too) and about anything lent out, then one
  **Undo** brings them all back.
- **Order:** places and things read A to Z with numbers in order (Box 2 before Box 10), the same
  in the app, offline, in exports and for AI apps. Floors come first, in their own order. On a
  place, **Display → Things: sort by** orders its things; its places stay A to Z.
- **Your own order:** on a place, **Manage → Order of the places here → Custom order** puts the
  places inside it in the order you choose: drag one by its handle, or use the up and down arrows
  beside it (keyboard and screen readers too). **A to Z** comes back any time, and
  switching to **Custom order** again brings your order back. The tree, the map, exports and AI
  apps follow it.
- **Order of the floors:** on a location's page, **Order of the floors** sets the order of the
  floors at its top the same way: drag one, or use the up and down arrows beside it. The map stacks
  them in that order, the first is the ground floor. The other places at the top of a location
  stay A to Z. It shows once there are two floors, for anyone who can edit there.
- **Turn places into boxes…** on a place's **Manage** lists the places inside it: tick some, or
  **Select all**, and they become boxes in one step, each keeping its ID, label and contents. A
  place with places inside can't be ticked: a box holds things only. The toast's **Undo** turns
  them all back into places, as they were; it stays in the history for 7 days.
- **The assistant and AI apps** can do the same: rename a place, change its kind or its icon, move
  it, set its fields, the order of the places in it or of the floors at the top, and turn places
  into boxes (`update_place` and `turn_into_boxes`, [MCP clients](/users/mcp-clients/)). The assistant shows a card to confirm
  first; Undo works as in the app.
- **The place tree** (beside the page on a computer, **All places** on a phone) shows boxes under
  their place with how many things are in each, up to 50 a place, then **+N boxes**. The arrow
  beside a place folds what's under it; **Fold all** and **Open all** do every place at once.
  Kept remembers your folds for your account, on every device. The places above the page you're
  on stay open, even after **Fold all**.
- **Drag things onto it:** drag a thing from a list (a location's, a place's or a box's) onto a
  place or a box in the tree, or onto a place in the list, and it moves there. With **Select** on,
  drag one of the ticked things to move them all. A place that can't take them doesn't light up:
  where they already are, a box onto itself, or a location you can only view. One thing dropped on
  a rack opens its position, to give it a unit; until then the rack lists it as not placed. The
  toast's **Undo** puts them back. Without dragging (the keyboard, a screen reader, a phone or a
  tablet): **Select**, tick, then **Move**.
- **Where it goes:** beside the page from 1280 px wide, inside it (**All places**) on a narrower
  window. **Settings → Me → Display → Place tree → Always beside** keeps it beside the page on a
  narrower window too: from 768 px with the sidebar collapsed, from 1024 px with it open. A phone
  always shows it inside the page: beside it, the page would be too narrow to read. This device
  remembers the choice.
- **Its width** (wherever it is beside the page): drag the line along the tree's edge, or focus it
  and use the arrow keys, Home and End. **Collapse places**, the button at the top of the tree,
  folds it to leave the page all the room; **Expand places** brings it back. This device remembers
  both.
- **It keeps its place:** open a place or a box from the tree, and on the next page the tree is
  scrolled where it was, so you can walk a room's boxes one after another. Arriving from search, a
  link or a scanned label, it scrolls to show the page's own row. With the keyboard, focus stays
  on that row. **Back to top**, after the last row of a tall tree, goes back up to the location.
- On a location, **Sort them** goes through Unplaced one thing at a time with a place picker.
- A box opened from its label shows a photo grid of what's inside.
- **Layouts:** a location's page switches between **List**, **Grid**, **Graph**, **Table** and
  **Map**, each with its icon. **Graph** draws the location as a graph of its floors, rooms, boxes
  and things, in 2D or 3D ([The graph](/users/graph/)). **Table** shows its things as a spreadsheet,
  on a screen 1024 px wide or more ([The spreadsheet view](/users/spreadsheet/)), so a phone shows
  List, Grid, Graph, Map. **Map** shows the location in 3D, floor by floor, with its rooms,
  shelves and boxes ([The location map](/users/location-map/)). The list's **Display** menu offers
  the same choice. A place's own page (not Unplaced) has the switch too, without Table. Kept
  remembers the layout for each location and each place on that device.
- **Grid** shows a location's or room's places and things as tiles, under the same **Places** and
  **Things** headings as List; each heading folds away. **Display → Size** picks **Small**,
  **Medium** or **Large** tiles (3, 2 or 1 a row on a phone), and Kept remembers your size on that
  device.
- On a computer or tablet, the sidebar marks the location you're in: on its page, and on its
  rooms, things, boxes and settings.
- **A cover photo:** a room, a spot, a piece of furniture or a compartment has a cover photo, as a
  thing does. On the place's page, **Add a cover photo** takes one with **Take a photo** or
  **Choose a photo**, or picks one of the place's own photos; **Change the cover** does it again.
  The cover shows at the top of the place's page, on its row and tile in List and Grid, in search,
  on the map's card and when its label is scanned; without one, its icon shows. **Edit
  photos** sets the order and the cover ([Photos](/users/photos-paperwork/)). Owners, admins and
  members can; viewers see it. [Room photos](/users/room-photos/) can keep one photo as the room's
  cover.
- **An icon of its own:** a room, a spot, a piece of furniture or a compartment shows its kind's
  icon until you choose another. On the place's page, **Rename → Change icon** opens the icon
  picker: rooms and furniture first, and its search finds any other icon. **Use the kind's icon**
  goes back. It shows in the place tree, in lists, in search and where you choose a place to move
  to, and History shows the old and the new one. Owners, admins and members can change it, and
  **Undo** puts the old one back.

![A location in Grid with Small tiles: the Places, 9 heading over the rooms, then the Things, 20+ heading over the things, six tiles a row, each with its name only](../../../assets/screens/grid-desktop-light.webp)

![The same grid in the dark theme](../../../assets/screens/grid-desktop-dark.webp)

Links use IDs, never the path, so moving a thing never breaks a link to it.

## Furniture with compartments

A cube shelf, a bookcase or a chest of drawers is one place, and each cube, shelf or drawer is a
place inside it, with its own name, label and, if you like, its own code. A server rack is
furniture too, measured in rack units ([Racks](#racks)).

- **Add here → Room or spot → Furniture with compartments…** makes the furniture and all its
  compartments in one step. Pick a template: a cube shelf 1 × 4, 2 × 2, 2 × 4, 4 × 4 or 2 × 8,
  a bookcase (6 shelves), a chest of drawers (9) or a shelving unit (4). Change the number of
  shelves or drawers before you add it. The furniture's kind is **Furniture**; its compartments
  are **Cube**, **Shelf** or **Drawer**.
- **How it stands:** a cube shelf that isn't square can stand **Upright** or lie **On its side**.
  A 2 × 4 upright is 4 rows of 2; on its side, 2 rows of 4. The compartments are built as it
  stands.
- **Counting:** from the top left, row by row, as you see it in front of you. A 4 × 4 is Cube 1
  to Cube 16; a 2 × 4 on its side has 1 to 4 on the top row and 5 to 8 below. The sheet shows the
  numbers before you add it. **Compartment names** take `{n}` for the number, `{row}` and
  `{col}` for where it sits. `{parent}` is the furniture's own code and `{parent_name}` its name, so `{parent}-F{row:02}{col:02}` names the cubes `KX06-F0101` and so on.
- **Codes:** **Its own code** gives the furniture a code (`KX01`), and **Compartment codes** a
  pattern for the compartments, such as `{parent}-F{col:02}{row:02}`: `{parent}` is the
  furniture's code, `{col:02}` the column with two digits. A 4 × 4 then gets `KX01-F0101` to `KX01-F0404`. Each code is checked against
  the location's format rule (**Settings → the location → General → Your own codes**) and
  against the codes already there; if one doesn't fit, nothing is made and Kept names the code.
  Scanning or searching a code finds its compartment.
- **Undo:** the toast's **Undo** puts the furniture and its compartments in the Trash and frees
  their codes, as long as nothing was put in them or changed since. **Restore** from the Trash takes the codes back, unless something else has one by then.
- **Labels:** on the new furniture, **Label everything here** prints a label for it and for every
  compartment, in counting order.
- **Its page** shows the compartments as it stands, numbered as their labels are. Tap one to open
  it. **Print their labels** prints all of them again, in counting order, with the names they
  have now.
- **Move to trash:** its compartments go to the trash with it and come back with it on
  **Restore**. If something is in it or in any compartment, Kept asks only about that: **Move them
  to** the room it stands in (or **Choose another place**), or **Trash them too**. A box moves as
  it is, with what is inside it. A place you added to the furniture yourself counts as something in
  it. The toast's **Undo** puts each one back in its own compartment. Its codes and its compartments' codes are free to use again at once; **Restore** or **Undo** takes each back unless something else has it by then.

### Adding compartments to a place

A shelf, a cupboard or a chest you made as a plain place can get compartments later, without
making it again.

- **Add compartments…** is under **Manage** on the page of a place that has none. Fill it in as
  for **Furniture with compartments…**: a template, how it stands, the number of shelves or
  drawers, the compartments' names and codes. There is no name and no parent place to ask for:
  it is this place.
- The place keeps its name, its kind, its codes, its label, its photo and what is in it, and
  nothing moves. Its compartments are made inside it.
- `{parent}` in a name or a code pattern is the place's first own code. A place with no code
  can't use `{parent}` in the **Compartment names** or the **Compartment codes (optional)**: Kept says so and
  makes nothing. Use a pattern without it, and leave the codes empty if you don't want any.
- In **Custom order**, the new compartments go after the places already in it. In A to Z, they
  sort with them.
- **Undo** takes the compartments out again, as long as nothing was put in them or changed
  since: no thing or place in one, no rename, no code, no new order among them. It is refused
  once the furniture was turned, merged, split or given another layout, and after **Label
  everything here**, because that gives the compartments short IDs. Renaming or moving the place
  itself doesn't stop it. Afterwards the place is a plain place again and offers **Add
  compartments…** once more; **Restore** from the Trash gives them back, with their codes unless something else has one by then, as plain places inside it.
- **Where it isn't offered:** the app doesn't show **Add compartments…** on furniture that already
  has compartments (change its layout instead), a rack, a compartment, the Unplaced area, a
  floor, or a place that still holds compartments of another piece of furniture that an older
  version left there when they were moved or merged in (move them out first). Asked directly,
  through the API or an AI app, Kept refuses each with a sentence of its own.
- **Furniture that was saved as a room:** a place added at the top of a location or on a floor is
  a **Room** unless you chose another kind. **Add compartments…** is greyed out there: change its
  kind first, under **Rename**, to **Closet** or **Spot**.
- **AI apps** can do it with `update_place` and a `template` ([MCP clients](/users/mcp-clients/#the-tools)).

### Turning furniture

**Turn it…** on the furniture's page, for a cube shelf that isn't square.

- **Its top went:** **To the right** or **To the left**, as you face it. Each compartment moves
  with the unit, with its things and its printed label.
- **Its compartments** is asked every time, because the labels are already on:
  - **Renumber:** each compartment gets the number, name and code of where it now stands, counted
    from the top left again. An old code still works: it opens the compartment now in the place it
    named. Print the labels again for the new names.
  - **Keep the codes:** only how it stands changes. Every compartment keeps its number, name and
    codes.
- The sheet shows the new grid before you turn it. A name or a code you typed yourself stays with
  its compartment either way.
- **Undo** turns it back, numbers, names and codes included, as long as nothing in it changed
  since.

### Merging and splitting compartments

A cube insert or a removed shelf makes two or more compartments one.

- **Merge or split…**, then tap compartments side by side that make a rectangle, and **Merge**.
  The top left one stays, with its number, name and code. The others go to the Trash; their codes
  and printed labels open the merged compartment, and what was in them moves into it.
- To split a merged compartment, tap it and **Split**. Each cell comes back with its code and its
  label; things stay in the top left one.
- **Undo** reverses either. Compartments an Undo takes out go to the Trash, and **Restore** from the
  Trash gives them back, with their codes unless something else has one by then.
- **Your own templates:** **Settings → Account → Templates → Furniture** has the account's own
  place templates: cubes across and up (upright), shelves or drawers, the kinds, the names and
  the code pattern, shared with the locations you choose. Owners and admins make them; anyone who
  can add places uses them.
- **A template's picture, link and size:** a template can have a picture (a product photo or a drawing), a product link and its outer size in centimetres. Furniture made from it shows the picture, marked **From the template**, until it has a photo of its own. **Copy** on a template opens the form filled in with its values and picture, named "… (copy)"; a new template can **Start from** a built-in one or one of yours.
- **AI apps** can do the same: `create_place` takes a `template`, and `update_place` a `template`, a `turn` or
  a `layout` ([MCP clients](/users/mcp-clients/#the-tools)); there a layout change only adds, and takes no compartment out. Merging and splitting stay in the app. `list_place_templates` lists the built-in templates and yours, `create_place_template` makes one or copies one with `from`, and `update_place_template` changes one; `create_place` also takes a template by its name.

### Changing the layout

**Change layout…** on the furniture's page, when a cube shelf gets another row, a bookcase loses a
shelf, or cubes become drawers.

- **Its compartments are**: **Cubes**, **Shelves** or **Drawers**. Shelves and drawers are one
  column, so going from cubes to drawers keeps one column of them.
- **Size:** cubes **Across** and **Up**, or how many shelves or drawers, as it stands now.
- **New rows go** **At the bottom** or **At the top**, and **New columns go** **At the right** or
  **At the left**; for shelves and drawers it reads **New ones go**. When it gets smaller, the same
  choice is **Rows taken out** and **Columns taken out**, or **Taken out** for shelves and drawers:
  they come off that end.
- **Its compartments** is asked every time, as for turning. **Renumber** counts them again from the
  top left, each with the number, name and code of where it now stands; a code whose place is gone
  is freed. **Keep the codes** keeps every number, name and code, and numbers the new compartments
  after them and after those you put in the Trash on their own. **Renumber** doesn't count what is
  in the Trash, so restoring one later can repeat a name.
- The sheet shows the grid after the change, the new compartments marked **New**, and what is
  **Taken out**, with what each holds. A cut through a merged compartment is refused: split it
  first.
- **What is in them goes to** is asked only when a compartment taken out holds something: the
  furniture itself, or a compartment that stays. Nothing is put in the Trash but the empty
  compartments, and their codes are free to use again at once.
- **Undo** puts it back as it was, compartments, codes and what was in them included, as long as
  nothing in it changed since. Compartments an Undo takes out go to the Trash, and **Restore** from
  the Trash gives them back, with their codes unless something else has one by then.
- **Restore** from the Trash brings a compartment taken out back as a plain place inside the
  furniture, not into its grid; **Undo** puts it back in the grid, unless
  it has been given compartments of its own since: then it comes back as a plain place too.
- **A compartment you put in the Trash on its own** keeps its place in the grid: a layout change or
  a turn moves it with its row and column, and **Restore** or **Undo** puts it back there. If its
  row or column was taken out, or its place is taken, it comes back as a plain place inside the
  furniture.
- **A compartment you move to another place** leaves the grid and is a plain place there. **Undo**
  puts it back where it was, if that is still free.

### Racks

A 19-inch or 10-inch rack is furniture measured in rack units (U). Gear is a thing in it: how many
units it takes, and the unit it starts at.

- **Add here → Room or spot → Furniture with compartments…**, then a rack template: **19-inch
  rack, 42U**, **19-inch rack, 24U**, **12U on a wall**, **6U on a wall** or **10-inch rack, 8U**.
  Change its **Units** (1 to 60) and whether it is **Numbered from** **The bottom** (U1 at the
  bottom, the usual way) or **The top**. A rack has no compartment places; **Its own code** is
  optional.
- **Its page** shows the rack **Seen from** the **Front** or the **Rear**, top to bottom: each
  piece at its units (`U11`, `U5–U6`) and the free units between them as **Empty**. Units are
  written as the rails print them, in every language.
- **Put gear in:** move a thing into the rack as into any place. It shows under **Not placed
  yet**, and **Place it** asks where: **Starts at** (its lowest unit, or its top one in a rack
  numbered from the top), **Height** in rack units (halves too, such as 1.5), **Faces** (**Front**
  or **Rear**) and **Depth**. **Full depth** takes the unit on both faces; **Half depth** only on
  its own, so a half-depth switch at the front and a shelf at the rear can share a unit.
- **Refused:** two pieces in the same unit on the same face, or a piece past the top of the rack.
  Kept names the piece that is there ("U11 is taken by Switch at the front.") and saves nothing.
- **Height 0** is gear beside the rails, such as a power strip or a cable manager: it takes no
  unit and is listed under **Beside the rails (0U)**.
- **The thing's page** shows **In the rack**: the rack, the units and the depth, with **Change**.
  **Take it off its unit** frees the unit and leaves the thing in the rack.
- **Moving gear out** of the rack frees its unit; moved back in, it is **Not placed yet** again.
- **Undo** puts a position back, unless someone has taken that unit since.
- **Your own rack templates:** in **Settings → Account → Templates → Furniture**, choose **Rack**
  under **Compartments**, then its **Units**, **Numbered from**, **Rack width** (19-inch or
  10-inch) and **Mounted**. A rack has no compartments, so there are no names or codes for them.
  It is listed with the built-in racks when you add furniture, and makes that rack; **Start from**
  takes a built-in rack and **Copy** copies yours.
- **Move gear** on its page: drag a piece onto free units (with a mouse), or press **Move**, then
  the up and down arrow keys, each step read out ("U9, full depth"), and Enter to put it down or
  Escape to put it back (moving the focus away puts it back too). Nothing is saved until it is
  down; **Undo** puts it back.
- **Put something here** on free units: find a thing in this location by its name or code, or
  type a name under **Or add a new thing**, then say where it sits in the sheet that opens at
  those units. A thing from elsewhere moves into the rack when you save; if its unit was taken
  meanwhile, it goes back where it was.
- **Change rack** changes its **Units** and **Numbered from**. Gear stays where it is; only the
  numbers on its units change. Fewer units are refused while gear sits above the new top ("Switch
  is above U10: move it lower first.").
- **Set up as a rack:** a place drawn on the map as a server rack or a wall rack gets **Set up as
  a rack** on its page, with the units of its shape. What is in it stays, **Not placed yet**.
  **Undo** takes the set-up back until gear is placed in it.
- **Unit addresses:** a rack with its own code has an address for each unit, its code then the
  unit: `RACK1-U12`. Scan or search it to open the gear in that unit, or the rack at that unit
  when it is free; the same code on racks in two locations asks which. A real code, serial
  number or barcode with that text always wins. Addresses need a connection.
- **Offline**, a rack's page reads from the phone's copy; moving gear waits for a connection.
- **AI apps** can do the same: `create_place` takes a rack template with `units` and `numbering`;
  `update_place` takes `rack` (`units`, `numbering`, `width` 19 or 10, `mount` floor or wall) to
  set a place up as a rack or change one; `update_thing` takes `rack_units` and `rack_at`; and
  `search_things` finds the gear at an address ([MCP clients](/users/mcp-clients/#the-tools)).

## Its icon

Each location can have an icon of its own, so Home, Garage and a storage unit look different.

- **Choose it:** **Location settings → General → Icon**, for owners and admins. **Change icon**
  opens the icon picker types use: houses, buildings and other places first, and its search finds
  any other icon. Picking one saves it.
- **Where it shows:** the menu, Home, More, the locations in Settings (deleted ones too), search,
  the location's page and the centre of its graph.
- **None chosen:** the kind's icon shows, as before. **Use the kind's icon** goes back to it.
- Everyone who can open the location sees its icon. The history says who changed it and when. A
  location export carries it, and importing that export brings it back.

## Sizes: does it fit here?

A place can have a size, and so can a thing ([Things](/users/things/#size)), so Kept can say
whether a thing fits before you move it.

- **A place's inside:** on its page, **Size → Add a size**: its width, depth and height inside, in
  your units (**Settings → Me → Display → Units**). A cupboard, a drawer, a shelf. Give all three,
  or none.
- **Furniture** takes its **Outside** too, and each compartment takes its inside from it: the
  width shared between its columns and the height between its rows, less the boards as the map
  draws them (a cube shelf's frame and dividers; a bookcase's or chest's 18 mm boards, plinth and
  back; a shelving unit's posts and shelves, open all round, the top shelf given 40 cm at most).
  A compartment's page says **From the size of** its furniture. Give a compartment its own
  inside when its shelf sits somewhere else; its own wins. A cube shelf with no size takes the
  33 cm cubes the map draws for it.
- **Moving a thing** that has a size somewhere with an inside, a box's included, the move sheet
  says **Fits**, **Fits turned** (a quarter turn on the floor: width and depth swapped), or what is
  too big and by how much, for the way round that comes closest: **Too wide by 4 cm and too high
  by 2 cm**. Kept never lays a thing on its side, and never stops the move: a soft box squashes and
  a lid comes off. With a size unknown on either side, it says nothing.
- **Rooms** have no size here: a room's size is its rectangle on the
  [map](/users/location-map/#a-rooms-real-size).
- **Racks:** gear with a size is checked against the rack's width and depth (its height is its
  units). A 19-inch rack's opening is 450 mm unless you give the rack an inside; its depth counts
  once you give one. The rack's page, **Place it** and the thing's page say **Too deep by 5 cm**;
  the position is still saved, since deep gear can stand out at the back.
- **AI apps:** `add_thing` and `update_thing` take `size` (its outside) and `inside`, and
  `update_place` takes `inside` and `outside`, each `[width, depth, height]` in millimetres, null
  to clear one; `get_thing` gives them back ([MCP clients](/users/mcp-clients/#the-tools)).

## Its position

A location's position lets Capture's **Suggest where I am** pick it when you're there
([Kept on your phone](/users/phone-app/#camera-gallery-and-scanning)).

- **Set it:** **Location settings → General → Position**, for owners and admins. **Use where I am
  now** reads the phone's position once (the browser asks first) and fills **Latitude** and
  **Longitude**; or type them in degrees, such as 30.0444 and 31.2357. Then **Save**. **Remove
  position** clears it. Personal has none: it goes wherever you do.
- **Over plain HTTP** browsers refuse to give the position: type it instead.
- **Open in maps** opens OpenStreetMap at the saved position in a new tab. Only then does the
  position leave Kept.
- **How near:** Capture suggests a location when the phone is within 150 m of its position, the
  nearer one if two are. 150 m covers a house and its garden plus a phone's usual error indoors,
  and still tells two streets apart.
- **Who sees it:** owners and admins, on this page; and the phones of those who add things there,
  for the suggestion. Viewers and share links never get it. The history says the position
  changed, who changed it and when, never where. A location export carries it, and importing
  that export brings it back.

## Hide Personal

Everyone gets a **Personal** location. If you have no use for it, turn on **Hide Personal** in
**Settings → Me → Your locations**, and turn it off to show it again any time. It's your own
preference: nobody else sees a change.

- **Gone from:** the locations in the menu, Home, lists, search and their filters. A module only
  Personal tracks (Vehicles, say) leaves the menu with it.
- **Unchanged:** everything in it. A link to Personal or to a thing in it still opens it. Hiding
  is tidying up, not protection: it locks nothing.
- **Reminders still reach you**, as notifications, in the digest and in the calendar feed. Turn
  them off in **Settings → Me → Notifications**, where Personal is still listed.
- **Capture** starts in your other location, or in Personal if you can't add things anywhere else.
- **Import** offers the other locations you own or administer, or Personal if there are none. A
  past import still opens from Activity, wherever it went.
- **Keep available offline** in **Settings → This device** keeps Personal's row while its copy is
  on the device, so you can turn it off.
- **Export my data** carries the first other location you own, and Personal stays on **Export a
  location**. If you own no other location, it carries Personal.
- **Your personal AI key** also pays for a location you own and use alone, when that location's
  account has no key of its own. It never pays for a shared location.
- **The assistant** leaves Personal out, unless you open it from Personal. **Connections** (personal
  tokens and connected apps) keep the locations you gave them, hidden or not.

You can't hide it while it's your only location. If it becomes your only location later (you
leave, you're removed, the other location is deleted), it shows again by itself, and hides again
when you have another.

## Related

- [Everyday use](/users/everyday-use/) for the wider picture.
- [Tags](/users/tags/) for what a thing is besides where it is.
- [Sharing a location](/users/everyday-use/#sharing-a-location) for letting people into one.
