# Etiketje

**Gebruik de app: https://berndverhofstadt.github.io/etiketje/** (iPhone: open dit adres in de gratis app Bluetooth Browser)

Labels ontwerpen en via Bluetooth afdrukken op Niimbot-printers, zonder account en zonder cloud. Gemaakt voor de B3S, mobiel eerst.

Etiketje is een onafhankelijk project en hoort niet bij Niimbot.

## Wat het doet

- **Label herkennen.** De app leest de barcode uit de RFID-chip van de rol. Je kiest het formaat één keer; daarna kent de app die rol. Dat werkt enkel op printers die de chip doorgeven. De gewone B3S (modelnummer 256, 260 of 262) doet dat niet; daar wissel je met één tik tussen je laatst gebruikte labels.
- **Iconen.** Ruim 13.000 iconen, offline, doorzoekbaar in het Nederlands en het Engels. Eigen SVG's kunnen ook.
- **Sjablonen.** Voorbeelden en eigen sjablonen passen zich aan elk formaat aan en zijn als bestand te delen.
- **Bulk.** Plak een lijst of kolommen uit een rekenblad en druk in één keer voor elke regel een ander label af. Na een stop of een lege rol ga je verder waar je gebleven was.
- **Invulvelden.** `{datum}`, `{datum+90}`, `{nr}` en `{nr:3}` in tekst, QR-code en streepjescode.

## Toestellen

| Toestel | Hoe | Status |
| --- | --- | --- |
| Windows, Linux, macOS, Android | Chrome of Edge, via Bluetooth of (pc) USB | Getest op een B3S vanuit Edge op Linux: afdrukken via Bluetooth en USB |
| iPhone, iPad | De gratis app Bluetooth Browser; Safari kent geen Web Bluetooth | Afdrukken op een B3S bevestigd; de iOS-app bouwt, maar is nog niet getest |

Op Linux staat Bluetooth in de browser standaard uit: zet `chrome://flags/#enable-web-bluetooth` (in Edge `edge://flags/#enable-web-bluetooth`) aan en herstart de browser. Voor USB moet je gebruiker in de groep `dialout` zitten.

## Ontwikkelen

```bash
npm ci
npm run dev      # open met ?demo voor een printer zonder toestel, ?demo=ABC voor een rol met die barcode, ?demo=geen voor een B3S zonder rolherkenning
npm test
npm run check
npm run build    # resultaat in dist/, te hosten op elke webserver met HTTPS
```

Bluetooth in de browser werkt alleen via HTTPS of op `localhost`.

### iPhone en Android

`npm run sync` zet de webapp over naar `ios/` en `android/`. Zonder Mac bouw je de iPhone-app met de GitHub-workflow "iPhone-app bouwen"; het resultaat moet je nog ondertekenen met je Apple-account. Pas voor publicatie in een winkel `appId` in `capacitor.config.ts` aan naar een domein dat je bezit.

## Afdrukprofiel

niimbluelib heeft voor de B3S geen standaardprofiel. Etiketje gebruikt `B1`, dat volgens [gebruikers](https://github.com/MultiMote/niimbluelib/issues/1#issuecomment-3686721171) werkt. Het is te wijzigen bij Instellingen.

## Nog na te meten

- De kabellabels per twee (vlakken van 38 × 12,5 mm, staart van 40 × 8 mm). De maten komen van een tekening van de fabrikant en zijn nog niet op een echte afdruk nagemeten.
- De bedrukbare breedte op labels van 50 mm.

MIT-licentie, zie ook [NOTICE.md](NOTICE.md).
