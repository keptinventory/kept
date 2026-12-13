---
title: Label webhook
description: "Send a label to a print service of your own instead of printing in the browser: setting it up, what Kept sends, how it is signed, and printing through the API."
---

A **label webhook** makes **Print** on a label send that label to an address you run, such as a
print bridge, a small service in front of a printer, or an automation in n8n. Kept doesn't
talk to the printer itself and doesn't draw the label: it posts the label's data, and your receiver
decides the layout and the printer.

A location has at most one. Once it has one, **Print** on a label no longer opens the browser's
print dialog: it asks for the number of copies and sends the label to the webhook. **Print in browser
instead** in the same dialog still gives you the old way. Without a label webhook, nothing changes.

Optional: only if you want labels printed by something other than the browser.

## Set it up

An owner or admin of the location: **Location settings → Label webhook**, then **Set up a webhook**.

| Field | What it is |
|---|---|
| **Webhook address** | Required. Where Kept sends the label, such as `https://labels.example.com/print`. `http` or `https`, up to 500 characters, no `#fragment`. |
| **Header name** | Optional. The header the secret travels in, such as `Authorization`. Letters, digits and hyphens, starting with a letter. Not a name HTTP or Kept uses itself, such as `Host`, `Cookie`, `Content-*`, `Proxy-*` or `Kept-*`. |
| **Secret** | Optional. Sent in the header above, and used to sign every request. Printable characters, at most 512; spaces only inside, none at the start or end. For an `Authorization` header enter the whole value, such as `Bearer abc123`. |
| **Parameters** | Optional. Up to 20 name and value pairs, sent in every request as `params`: a printer name, a label size, anything your receiver wants. Names are letters, digits and `_ . -`; a value is up to 200 characters. |

**Test webhook** sends a sample label to the saved address and shows the status the receiver
answered with. The sample is a real `label.print` request with invented data (a "Cordless drill" in
"Home"). It is marked as a test: `"test": true` in the body and a `Kept-Test: true` header, where a
real print has `"test": false` and no such header. A receiver that doesn't look at the mark can't
tell it from a print, so **it may really print a label**. Up to six tests a minute.

## Signing and authentication are optional

Only the address is required. What Kept sends depends on what you filled in:

| Header name | Secret | Kept sends |
|---|---|---|
| set | set | The secret in that header, and `Kept-Signature` |
| empty | set | `Kept-Signature` only |
| set | empty | Nothing extra: a header with no secret in it is never sent |
| empty | empty | Nothing extra |

With no secret, a request goes out **unsigned and without any authentication**, and the settings
page says so. Anyone who learns the address could then post to it, so use a secret unless the
receiver sits on a network only you reach.

If the address starts with `http://`, the secret travels in clear text and the settings page warns you. Use an `https://` address when the receiver offers one.

`Kept-Signature` is checked the way [every webhook's](/users/webhooks/#checking-the-signature) is:
`t=<unix seconds>,v1=<HMAC-SHA256 of "<t>.<body>">`. Every request also carries `Content-Type:
application/json`, `Kept-Event: label.print` and a `Kept-Delivery` id that is the same for a request sent
with the same `Idempotency-Key` and fresh for every other send, so a receiver that has already
taken a delivery can drop its repeat.

The secret is stored sealed, never shown again and never written to a log or the activity history.
Leave the field empty to keep the saved secret, or **Remove secret** to clear it.

**Changing the address or the header name drops the saved secret**, unless you type a new one with
the change. A secret is never sent on to a different receiver than the one you gave it for.

## What Kept sends

One POST per print, as JSON. A thing and a container have the same shape, a container with
`details.contents`; a place has its own `details`.

| Field | Meaning |
|---|---|
| `event` | Always `label.print` |
| `kind` | `thing`, `container` or `place` |
| `id` | The id of the thing or place |
| `short_code` | Its [short ID](/users/short-ids/), such as `K7D2QX` |
| `label_url` | What the label's QR code opens: `<your Kept address>/l/<short_code>` |
| `url` | The thing's or place's page in Kept |
| `own_codes` | Your own codes on it, alphabetical; empty if none |
| `name` | Its name |
| `path` | Where it is: the location's name first, then the places and containers above it. Always sent, whatever **Print the place** says; your template decides whether to print it |
| `location` | `id` and `name` of the location |
| `copies` | How many to print, 1 to 99 |
| `params` | The parameters you set, as they are; `{}` if none |
| `sent_at` | When Kept sent it, ISO 8601 in UTC |
| `test` | `true` on the sample that **Test webhook** sends, `false` on every real print |
| `quantity` | Things and containers only |
| `details` | See below |

`details` of a **thing** or **container**: `type`, `brand`, `model`, `serial` and `condition` (text
or `null`), `lifecycle` (such as `in_use`), `container` (`true` for a container), `tags` (names) and
`purchase`, which is `null` or holds only `purchased_on` (a date, or `null`). A **container** also has
`contents`, the number of things directly in it. `details` of a **place**: `place_kind`, `children`
(its direct sub-places) and `things` (things lying directly in it).

**What is never sent:** notes, prices, receipts and files, photos, and anything of a thing that
isn't listed here. Kept picks fields from a fixed list; it doesn't forward the record.

A thing:

```json
{
  "event": "label.print",
  "kind": "thing",
  "id": "0190f3a2-5b7c-7d10-9e21-3c4d5e6f7a8b",
  "short_code": "K7D2QX",
  "label_url": "https://kept.example.invalid/l/K7D2QX",
  "url": "https://kept.example.invalid/t/K7D2QX",
  "own_codes": ["G-03"],
  "name": "Cordless drill",
  "path": ["Home", "Garage", "Shelf 2"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "quantity": 1,
  "copies": 1,
  "details": {
    "type": "Power tool",
    "brand": "ExampleBrand",
    "model": "X200",
    "serial": "SN-0000-EXAMPLE",
    "lifecycle": "in_use",
    "condition": "good",
    "container": false,
    "tags": ["tools"],
    "purchase": { "purchased_on": "2026-01-15" }
  },
  "params": { "printer": "garage" },
  "sent_at": "2026-12-02T09:30:00.000Z",
  "test": false
}
```

A container (a box, a drawer unit) has `"kind": "container"`, `"container": true` and one more
field in `details`:

```json
{
  "event": "label.print",
  "kind": "container",
  "id": "0190f3a2-6c1d-7e22-8a33-4d5e6f7a8b9c",
  "short_code": "M4PH8N",
  "label_url": "https://kept.example.invalid/l/M4PH8N",
  "url": "https://kept.example.invalid/t/M4PH8N",
  "own_codes": [],
  "name": "Winter clothes",
  "path": ["Home", "Attic"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "quantity": 1,
  "copies": 2,
  "details": {
    "type": "Box",
    "brand": null,
    "model": null,
    "serial": null,
    "lifecycle": "in_use",
    "condition": null,
    "container": true,
    "tags": [],
    "purchase": null,
    "contents": 12
  },
  "params": {},
  "sent_at": "2026-12-02T09:31:10.000Z",
  "test": false
}
```

A place:

```json
{
  "event": "label.print",
  "kind": "place",
  "id": "0190f3a2-7d2e-7f33-9b44-5e6f7a8b9c0d",
  "short_code": "R9WT3C",
  "label_url": "https://kept.example.invalid/l/R9WT3C",
  "url": "https://kept.example.invalid/p/R9WT3C",
  "own_codes": [],
  "name": "Shelf 2",
  "path": ["Home", "Garage"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "copies": 1,
  "details": { "place_kind": "shelf", "children": 0, "things": 14 },
  "params": {},
  "sent_at": "2026-12-02T09:32:05.000Z",
  "test": false
}
```

## Printing

**Print** on a label (a thing's or container's label, a place's label, a moving box) opens **Print
label**. Choose the number of copies, 1 to 99, and **Print**. Kept sends the label and the dialog
closes with a message; if something went wrong it stays open, says what, and offers **Try again**.
Everyone who may print labels in the location can use it. It needs the **Labels** module to be on.

- **Your receiver answered 2xx.** The label counts as printed, the same as **Printed OK?** does for
  a sheet: the first time is kept.
- **Anything else.** A refusal, a redirect (Kept doesn't follow redirects), no answer within 10
  seconds or an address it can't reach, shows as "The printer didn't take the label", with the
  status your receiver answered when there was one. Kept never shows what the receiver wrote back.
  The label stays unprinted.
- **No retry.** Kept sends once per click. A failed print isn't queued; press **Try again**.
- **Limits.** At most 30 prints a minute per location.
- **A label with no short ID yet** (one still being made) can't be sent. Try again in a moment.

Every print, and setting the webhook up, changing it and removing it, is in the activity history:
what was printed, how many copies and whether it went, never the address, a parameter or the
secret.

## Print through the API

A personal token with write access can print without the app. Make one in **Settings →
Connections**; the call needs the location's id:

```
POST /api/v1/locations/<location id>/label-webhook/print
Authorization: Bearer kpt_…
Idempotency-Key: print-drill-1
Content-Type: application/json

{ "target": { "kind": "thing", "id": "<thing id>" }, "copies": 2 }
```

`kind` is `thing` (a container is a thing) or `place`; `copies` is optional, 1 to 99, and defaults
to 1. The answer is `{"ok": true, "status": 200}`, where `status` is what your receiver answered. If the label went out but Kept couldn't write its history row, the answer also has `"auditRecorded": false`; the label was sent, and a repeat with the same key sends again, with the same `Kept-Delivery`.

Send an `Idempotency-Key`: a repeat of the same request with the same key, once the first has
been answered, is answered from the first one, with `Idempotent-Replayed: true`, and neither sends
a second label nor writes a second history row ([idempotency](/developers/api/#idempotency)). A
repeat that arrives while the first is still waiting for your receiver can send a second label;
both sends carry the same `Kept-Delivery`, so a receiver that drops a delivery it has already taken
prints once. Without a key every call prints, each with its own `Kept-Delivery`.

| Answer | Meant |
|---|---|
| `403` | The token's user may not print labels in this location (no `labels.use`) |
| `404` | The location has no label webhook, or the thing or place isn't one you can see |
| `409 conflict` | The saved webhook can't be used: it no longer matches its sealed copy, or this server can't open it. An owner or admin saves it again in the app, or removes it |
| `409 label_code_pending` | The label has no short ID yet |
| `429` | More than 30 prints a minute in this location |
| `502 webhook_failed` | The receiver didn't take it. `reason` is `timeout`, `network`, `private_address`, `redirect_refused` or `http_<status>` |

A token can't read or change the webhook's settings: that is done in the app, by an owner or admin.

## Addresses on your own network

Kept refuses to send to private addresses (such as `192.168.x.x`). For a receiver on your own
network, an instance admin allows them in **Admin → Sign-up** (**Allow private addresses**). The same
switch lets an AI provider, a Homebox import, an OIDC sign-in and every other webhook reach that
network, so turn it on knowing who can add those. See the
[security model](/admin/security-model/#outbound-requests-ssrf).

## If something is wrong

- **"Saved settings need to be saved again".** The saved webhook can't be read: its row was changed
  outside Kept, or this server can't open it, which happens after a database restore without the
  secret key (`KEPT_SECRET_KEY`) and when that key was lost or changed. Sending stops, and **Print**
  falls back to the browser's, until an owner or admin opens **Location settings → Label webhook**
  and either **Save the webhook again** or **Remove webhook**. The saved secret and parameters
  aren't kept: enter them again.
- **Kept refuses the address as private.** See above.
- **The test works, a print doesn't.** A print sends a real thing's data: check the receiver's logs
  for the id in `Kept-Delivery`.
