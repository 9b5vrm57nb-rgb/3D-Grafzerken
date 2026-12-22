# Grafmonument-editor

3D-ontwerpprogramma voor grafmonumenten, volledig in de browser. Stel een monument samen uit losse onderdelen, kies de steen, zet er opschriften op en maak een render, een technische tekening of een deellink voor de klant.

De app is een gewone webpagina: geen installatie en geen buildstap. Alles wat ze nodig heeft (Three.js, lettertypes, Supabase) staat in deze repository.

## Online zetten met GitHub Pages

1. Open in deze repository **Settings > Pages**.
2. Kies bij *Source* **Deploy from a branch**, daarna de branch met de app en de map **/ (root)**. Klik op **Save**.
3. Na enkele minuten staat het adres van de app bovenaan op diezelfde pagina.

Zolang `config.js` leeg is, werkt alles, maar bewaart elke browser zijn eigen ontwerpen.

## Gedeelde database en accounts (Supabase)

1. Maak op [supabase.com](https://supabase.com) een project, bij voorkeur in de EU (Frankfurt).
2. Open **SQL Editor**, plak de inhoud van [`database/setup.sql`](database/setup.sql) en klik op **Run**.
3. Open **Settings > API Keys** en kopieer de *publishable key* (`sb_publishable_...`). Vul die samen met het adres van het project in [`config.js`](config.js) in. Beide mogen openbaar zijn. Zet er nooit een geheime sleutel (`sb_secret_...`) in.
4. Zet bij **Authentication > URL Configuration** de *Site URL* op het adres van de app.
5. Zet bij **Authentication > Sign In / Providers** de optie om nieuwe gebruikers zich zelf te laten registreren uit.

### Een medewerker toevoegen

1. **Authentication > Users > Add user > Create new user**: e-mailadres en een tijdelijk wachtwoord.
2. **Table Editor > medewerkers**: pas de naam aan en zet `actief` op `true`.
3. De medewerker meldt zich in de app aan (tabblad *Galerij*) en wijzigt daar via *Account* het wachtwoord.

Toegang intrekken: zet `actief` op `false`.

„Wachtwoord vergeten” verstuurt een e-mail. De ingebouwde maildienst van Supabase is beperkt; stel voor een echt team een eigen SMTP-server in bij **Authentication > Emails**.

### Wie ziet wat

| Tabel | Inhoud | Lezen | Wijzigen |
|---|---|---|---|
| `stenen` | eigen steensoorten met foto | iedereen | actieve medewerkers |
| `instellingen` | naam van het atelier, eigen kleuren | iedereen | actieve medewerkers |
| `zerken` | veelgebruikte zerken van het team | actieve medewerkers | actieve medewerkers |
| `ontwerpen` | „Mijn ontwerpen” | alleen de eigenaar | alleen de eigenaar |
| `medewerkers` | wie toegang heeft | actieve medewerkers | alleen via Supabase |

Stenen en instellingen zijn openbaar leesbaar, zodat een klant een deellink met een eigen steen juist ziet.

### Goed om te weten

- **Gratis plan:** Supabase pauzeert een gratis project na een week zonder gebruik. Hervatten kan in het dashboard. Het gratis plan maakt geen automatische back-ups.
- **Back-up:** *Instellingen > Algemeen > Back-up downloaden* bewaart de teamgegevens en uw eigen ontwerpen in één bestand. Zet dat bestand niet in deze repository.
- **Privacy:** ontwerpen kunnen namen van overledenen bevatten. Een deellink bevat het volledige ontwerp: wie de link heeft, ziet het.

## Lokaal starten

```
python3 -m http.server 8000
```

Open daarna http://localhost:8000. Rechtstreeks dubbelklikken op `index.html` werkt niet.

## Opbouw

| Pad | Wat |
|---|---|
| `index.html` | de editor (HTML, CSS en JavaScript) |
| `config.js` | adres en publieke sleutel van de database |
| `js/opslag.js` | aanmelden, database en back-up |
| `database/setup.sql` | tabellen en toegangsregels |
| `vendor/` | Three.js 0.160.0 (MIT), supabase-js 2.121.0 (MIT), lettertypes van Fontsource (SIL OFL) |

De prijsberekening zit in de code maar staat uit (`SHOW_PRICE` in `index.html`). De bedragen zijn voorbeeldwaarden.
