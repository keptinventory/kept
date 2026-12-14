---
title: Pulpity
description: Liczniki Kept na pulpicie. Gotowe do skopiowania widżety dla Homepage, Glance i Homarr, które odczytują z podsumowania Kept, co jest po terminie, co ma termin i czemu kończy się ważność.
---

Pulpit może pokazywać, co w Kept czeka na Ciebie: po terminie, z terminem, z kończącą się
ważnością, pożyczone komuś, niepewne i z niskim zapasem – łącznie i dla każdej lokalizacji. Każdy
widżet poniżej odczytuje jedno wywołanie, `GET /api/v1/summary`, z
[tokenem osobistym](/pl/users/mcp-clients/#utwórz-token-osobisty) (**Tylko odczyt**, z
lokalizacjami, które chcesz liczyć). [Home Assistant](/pl/users/home-assistant/) odczytuje to samo
wywołanie.

## Podsumowanie

```json
{
  "asOf": "2026-10-15T11:30:00.000Z",
  "totals": { "things": 61, "unplaced": 4, "overdue": 2, "due": 3, "expiring": 2,
              "lentOut": 2, "borrowedIn": 0, "uncertain": 2, "longUnseen": 0, "lowStock": 0 },
  "locations": [
    { "id": "…", "name": "Home", "kind": "home", "timeZone": "Africa/Cairo",
      "counts": { "things": 34, "unplaced": 1, "overdue": 2, "due": 1, "expiring": 1,
                  "lentOut": 1, "borrowedIn": 0, "uncertain": 1, "longUnseen": 0,
                  "lowStock": null } }
  ]
}
```

- Każdy licznik to ten sam, który widać na ekranie Start w Kept, dla lokalizacji dostępnych dla
  tokenu.
- `null` w lokalizacji: ten moduł jest tam wyłączony (Pożyczanie dla `lentOut` i `borrowedIn`,
  Zapasy dla `lowStock`). `totals` sumują lokalizacje, w których moduł działa, więc zawsze są
  liczbami.
- Bez nazw przedmiotów i bez pieniędzy.
- Żaden licznik nie uwzględnia szkiców, dopóki nie zostaną zaakceptowane.

Trzymaj token w sekretach pulpitu, a nie w pliku, który komuś udostępniasz. Każdy przykład używa
`https://kept.example.org`: wpisz adres swojego Kept.

## Homepage

Widżet [Custom API](https://gethomepage.dev/widgets/services/customapi/) w pliku
`services.yaml`. Token pochodzi ze zmiennej środowiskowej `HOMEPAGE_VAR_KEPT_TOKEN`
([sekrety w środowisku](https://gethomepage.dev/installation/docker/#using-environment-secrets)).
Sprawdzone z dokumentacją Homepage 2.5.0.

```yaml
- Home:
    - Kept:
        href: https://kept.example.org
        description: What needs you
        widget:
          type: customapi
          url: https://kept.example.org/api/v1/summary
          refreshInterval: 300000 # 5 minutes
          headers:
            Authorization: Bearer {{HOMEPAGE_VAR_KEPT_TOKEN}}
          mappings:
            - field: totals.overdue
              label: Overdue
              format: number
            - field: totals.due
              label: Due
              format: number
            - field: totals.expiring
              label: Expiring
              format: number
            - field: totals.lowStock
              label: Low stock
              format: number
```

Albo osobno dla każdej lokalizacji, po jednym wierszu:

```yaml
        widget:
          type: customapi
          url: https://kept.example.org/api/v1/summary
          refreshInterval: 300000
          headers:
            Authorization: Bearer {{HOMEPAGE_VAR_KEPT_TOKEN}}
          display: dynamic-list
          mappings:
            items: locations
            name: name
            label: counts.overdue
```

## Glance

Widżet [`custom-api`](https://github.com/glanceapp/glance/blob/main/docs/configuration.md#custom-api)
w pliku `glance.yml`. `${KEPT_TOKEN}` jest odczytywany ze środowiska Glance. Sprawdzone z
dokumentacją Glance 0.8.6.

```yaml
- type: custom-api
  title: Kept
  cache: 5m
  url: https://kept.example.org/api/v1/summary
  headers:
    Authorization: Bearer ${KEPT_TOKEN}
    Accept: application/json
  template: |
    <div class="flex justify-between text-center">
      <div>
        <div class="color-highlight size-h3">{{ .JSON.Int "totals.overdue" }}</div>
        <div class="size-h6">OVERDUE</div>
      </div>
      <div>
        <div class="color-highlight size-h3">{{ .JSON.Int "totals.due" }}</div>
        <div class="size-h6">DUE</div>
      </div>
      <div>
        <div class="color-highlight size-h3">{{ .JSON.Int "totals.expiring" }}</div>
        <div class="size-h6">EXPIRING</div>
      </div>
      <div>
        <div class="color-highlight size-h3">{{ .JSON.Int "totals.lowStock" }}</div>
        <div class="size-h6">LOW STOCK</div>
      </div>
    </div>
    <ul class="list list-gap-10" style="margin-top: 1rem">
    {{ range .JSON.Array "locations" }}
      <li>{{ .String "name" }}: {{ .Int "counts.overdue" }} overdue, {{ .Int "counts.due" }} due</li>
    {{ end }}
    </ul>
```

Przy certyfikacie z podpisem własnym dodaj `allow-insecure: true`.

## Homarr

Widżet niestandardowy (Homarr 2.x). Zapisz poniższą definicję jako `kept.homarr-widget.json`, a
potem w Homarr: **Custom widgets → Import**. W **Configure API sources** wpisz adres swojego Kept w
miejsce podpowiedzianego, zaznacz potwierdzenie i wklej token w pole **API key or token**. Potem
dodaj widżet do tablicy: **Choose item to add → Custom widget**. Homarr wywołuje Kept ze swojego
serwera i nie pokazuje tokenu w przeglądarce.

Sprawdzone ze schematem importu Homarr 2.5.2, ale jeszcze nie w jego podglądzie: zanim na nim
polegasz, użyj **Test and preview**.

- `networkScope: private` pozwala Homarr dotrzeć do Kept w Twojej sieci LAN. Homarr odrzuca adresy
  Tailscale `100.x` przy każdym ustawieniu i nie podąża za przekierowaniami: użyj adresu Kept w
  sieci LAN, tego docelowego.
- Certyfikat z podpisem własnym prawdopodobnie zostanie odrzucony; użyj zaufanego albo `http://` w
  sieci LAN.

```json
{
  "$schema": "homarr-custom-widget-v2",
  "name": "Kept",
  "description": "Overdue, due, expiring, lent out, uncertain and low stock from Kept.",
  "sources": {
    "default": {
      "name": "Kept",
      "baseUrl": "https://your-kept.example.com",
      "networkScope": "private",
      "auth": "bearer"
    }
  },
  "requests": {
    "summary": {
      "path": "/api/v1/summary",
      "cacheSeconds": 60
    }
  },
  "options": {
    "showLocations": {
      "label": "Show each location",
      "control": "switch",
      "default": true
    }
  },
  "template": "<Stack gap=\"sm\" p=\"sm\" h=\"100%\" style={{ minWidth: 0, minHeight: 0 }}>\n  <Group justify=\"space-between\" wrap=\"nowrap\"><Text size=\"xs\" c=\"dimmed\" tt=\"uppercase\" fw={700}>Kept</Text><RefreshButton requestId=\"summary\" label=\"Refresh\" size=\"xs\" /></Group>\n  {status.summary?.loading && <Skeleton height={120} radius=\"md\" />}\n  {status.summary?.ok === false && <Alert color=\"red\" title=\"Kept unavailable\">{status.summary.error || \"Check the address and token under Configure sources.\"}</Alert>}\n  {!status.summary?.loading && status.summary?.ok !== false && <ScrollArea style={{ flex: 1, minHeight: 0 }}><Stack gap=\"sm\">\n    <SimpleGrid type=\"container\" cols={{ base: 2, \"300px\": 3 }} spacing=\"xs\">{[{ label: \"Overdue\", value: data.summary?.totals?.overdue }, { label: \"Due\", value: data.summary?.totals?.due }, { label: \"Expiring\", value: data.summary?.totals?.expiring }, { label: \"Lent out\", value: data.summary?.totals?.lentOut }, { label: \"Uncertain\", value: data.summary?.totals?.uncertain }, { label: \"Low stock\", value: data.summary?.totals?.lowStock }].map(item => <Paper key={item.label} withBorder radius=\"md\" p=\"sm\"><Text size=\"xs\" c=\"dimmed\">{item.label}</Text><Text fw={700} size=\"xl\">{item.value ?? \"-\"}</Text></Paper>)}</SimpleGrid>\n    {options.showLocations && <Stack gap={0}>{(data.summary?.locations ?? []).map(location => <Group key={location.id} justify=\"space-between\" wrap=\"wrap\" gap=\"xs\" py=\"xs\"><Text size=\"sm\" fw={600}>{location.name}</Text><Text size=\"xs\" c=\"dimmed\">{\"Overdue \" + location.counts.overdue + \" \u00b7 Due \" + location.counts.due}</Text></Group>)}</Stack>}\n  </Stack></ScrollArea>}\n</Stack>"
}
```
