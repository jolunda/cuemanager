# Cuemanager

Körschema Live och Cueify i en app. Körschemat rullar på klockan som tidigare, och varje
programpunkt kan få en ljud-cue: en låt från en Spotify-spellista och en starttid i låten.

Appen är en statisk webbsida utan server. Spotify-inloggningen sker direkt i webbläsaren med
PKCE, så ingen klienthemlighet behövs. Schema, cues och inloggning sparas bara på enheten
(localStorage).

## Filer

| Fil | Innehåll |
| --- | --- |
| `index.html` | Sidans uppbyggnad |
| `style.css` | Utseende |
| `app.js` | Körschemat (från Körschema Live) och kopplingen till ljud-cues |
| `spotify.js` | Spotify-inloggning och uppspelning (logiken från Cueify 0.6.3) |
| `config.js` | Client ID för Spotify-appen (kan lämnas tomt) |

## Så används ljudet

- **Nästa** startar nästa punkt. Har punkten en cue spelas låten direkt från starttiden.
- **Mellanslag** fungerar som GO i Cueify. Spelar något pausas det, annars spelas nästa
  cue som inte har spelats än, med början vid pågående punkt.
- När klockan startar en punkt av sig själv startas inget ljud. Cuen visas som *LJUD REDO*
  och spelas med mellanslag.
- **◀** backar en punkt och gör cuerna efter den redo igen.
- En låt pausas strax före slutet, så att Spotify inte fortsätter till nästa låt i spellistan.
- Med **Förladda** laddas nästa cue pausad på starttiden med volym 0, så att GO bara
  behöver återuppta uppspelningen.

Tryck på en rad i schemat för att välja låt och starttid (m:ss, t.ex. `1:23` eller `1:23.5`).

## Komma igång

1. Gå till developer.spotify.com/dashboard och öppna Spotify-appen (samma som Cueify går bra).
2. Lägg till sidans adress som Redirect URI, exakt som den visas i appens Spotify-dialog:
   - lokalt: `http://127.0.0.1:8000/` (Spotify godkänner inte `localhost`)
   - publicerat, t.ex. GitHub Pages: `https://<konto>.github.io/<repo>/`
3. Starta lokalt:

   ```powershell
   python -m http.server 8000 --bind 127.0.0.1
   ```

4. Öppna `http://127.0.0.1:8000/`, tryck **Spotify**, klistra in Client ID och logga in.
5. Hämta spellistan med showens låtar och välj vilken enhet som ska spela.

Kontot behöver Spotify Premium. Så länge Spotify-appen är i utvecklingsläge måste varje
användares e-post finnas under User Management i dashboarden, och appen kan bara läsa
spellistor som användaren själv äger eller samarbetar på.

## Inte med i version 1

- Synk mellan enheter (Körschema Live synkade via Claude). Allt sparas nu per enhet.
- Claude-tolkning vid import. Importen sorterar med nyckelord, som reservvägen i Körschema Live gjorde.
