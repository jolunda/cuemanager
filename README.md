# Cuemanager

Körschema Live och Cueify i en app. Körschemat rullar på klockan som tidigare, och varje
programpunkt kan få en ljud-cue: en låt från en Spotify-spellista eller en egen ljudfil från
showmappen, med starttid.

Appen är en statisk webbsida utan server. Spotify-inloggningen sker direkt i webbläsaren med
PKCE, så ingen klienthemlighet behövs. Schema, cues och inloggning sparas på enheten
(localStorage), och schemat kan dessutom sparas som fil i showmappen.

## Filer

| Fil | Innehåll |
| --- | --- |
| `index.html` | Sidans uppbyggnad |
| `style.css` | Utseende |
| `app.js` | Körschemat (från Körschema Live) och kopplingen till ljud-cues |
| `showmapp.js` | Showmappen: välja mapp, hitta ljudfiler, spara och öppna schemat |
| `spotify.js` | Spotify-inloggning och uppspelning (logiken från Cueify 0.6.3) |
| `config.js` | Client ID för Spotify-appen (kan lämnas tomt) |

## Snabbknappar

- **Mellanslag**: följer schemat. Har pågående punkt en ljud-cue som inte spelats ännu (t.ex.
  när klockan startade punkten) spelas den. Annars är mellanslag Nästa, och nästa punkts cue
  startar. Mellanslag hoppar aldrig fram till en cue längre ner.
- **Esc**: stoppar ljud som spelar (eller stänger en öppen ruta).
- **H**: Håll av/på.
- **←**: tillbaka till föregående punkt (schemat hålls då).

Knapparna gör inget när man skriver i ett fält eller har en ruta öppen, och på en enhet som
följer en show.

## Så räknas tiderna

- Varje punkt har en **planerad start**, och klockslaget gäller alltid. En lång punkt knuffar
  inte nästa: punkter får pågå samtidigt (mingelpiano 18:15, 45 min, och "Dörrarna öppnas"
  18:30 startar 18:30). En punkt som fortsätter visas som *Pågår* i schemat och som
  *Pågår också* under NU.
- Listan sorteras efter planerad start, även när du lägger till eller flyttar en punkt. Att
  ändra en punkts tid ändrar aldrig någon annan punkt.
- Schemat rullar av sig självt: en punkt startar på sin tid.
- **Nästa** avslutar pågående punkt och startar nästa direkt. Görs det 5 min för tidigt
  flyttas alla efterföljande tider 5 min tidigare.
- **Håll** stoppar nästa punkt. Släpps Håll 3 min efter att nästa punkt skulle ha startat,
  startar den då och efterföljande tider flyttas 3 min senare.
- **Låsta** punkter (t.ex. lunch) står kvar på sin tid. Efter en låst punkt gäller planen igen.
- **Återställ tider** sätter tillbaka kundens tider och längder; egna punkter behåller sin
  planerade tid.

## Live på flera enheter

En dator **styr** showen och andra enheter **följer** samma schema och läge i realtid via
Firebase. Följande enheter kan inte ändra något, och ljud spelas aldrig på dem.

- **Live → Dela det här schemat live** ger en showkod (t.ex. `K7QM2X`), en länk och en
  styrnyckel.
- På en annan enhet: öppna länken, eller **Live → Följ en show** med koden.
- **Ta över styrningen** med styrnyckeln flyttar styrningen hit; den andra datorn börjar då
  följa. Ljud som redan spelar där går att stoppa där.
- Följer man en show ligger enhetens eget schema orört och kommer tillbaka med
  **Sluta följa**.

Schemat lagras hos Google (Firebase) under showkoden. Den som har koden kan läsa schemat,
bara den som har styrnyckeln kan ändra det.

### Engångsinställning av Firebase

1. Gå till <https://console.firebase.google.com> och logga in med Google-kontot.
2. **Skapa ett projekt**, t.ex. `cuemanager`. Google Analytics behövs inte.
3. **Build → Realtime Database → Skapa databas.** Välj plats **Belgien (europe-west1)** och
   starta i **låst läge**.
4. Fliken **Regler**: ersätt allt med innehållet i `database.rules.json` och tryck **Publicera**.
5. **Projektinställningar (kugghjulet) → Dina appar → Webb `</>`.** Registrera appen
   (Firebase Hosting behövs inte) och kopiera objektet `firebaseConfig`.
6. Klistra in det i `config.js` som `firebase: { apiKey: ..., databaseURL: ..., ... }`,
   committa och pusha. Kontrollera att `databaseURL` finns med.

## Så används ljudet

- **Nästa** startar nästa punkt. Har punkten en cue spelas låten direkt från starttiden.
- **Mellanslag** fungerar som GO i Cueify. Spelar något stoppas det, annars spelas nästa
  cue som inte har spelats än, med början vid pågående punkt.
- Startar en ny cue medan något spelar tonas det gamla ut på cirka en sekund. Spotify till
  Spotify byter låt direkt, eftersom båda går i samma spelare.
- När klockan startar en punkt av sig själv startas inget ljud. Cuen visas som *LJUD REDO*
  och spelas med mellanslag.
- **◀** backar en punkt och gör cuerna efter den redo igen.
- En låt pausas strax före slutet, så att Spotify inte fortsätter till nästa låt i spellistan.
- Med **Förladda** laddas nästa Spotify-cue pausad på starttiden med volym 0, så att GO bara
  behöver återuppta uppspelningen. Filer förladdas alltid och startar nästan direkt.

Tryck på en rad i schemat för att välja källa (Spotify eller fil) och starttid
(m:ss, t.ex. `1:23` eller `1:23.5`). Cuen visas i kolumnen Ljud/Musik.

### Spotify-styrning (t.ex. en iPad som spelar)

Välj **Spotify-styrning** i redigeringsrutan för att styra Spotify på vald enhet utan att
byta låt eller spellista:

- **⏭ Nästa låt** gör samma sak som ⏭ i Spotify-appen och spelar sedan vidare genom listan.
  Kö, blanda och upprepa lämnas som de är. Står Spotify pausad startar den.
- **⏸ Pausa** och **▶ Fortsätt** pausar och fortsätter där det stod.

Enheten väljs under **Ljud → Spotify → Spela på enhet**; ingen spellista behöver hämtas.
En punkt med Spotify-styrning startar aldrig av klockan, varken punkten eller kommandot. När
dess tid kommer fortsätter punkten före (ÖVER TID), den väntande punkten visas som **VÄNTAR PÅ
GO**, och tiderna efter flyttas lika mycket som du väntar. Mellanslag eller Nästa startar punkten
och kommandot.
På iPad måste Spotify-appen vara öppen, annars försvinner den ur enhetslistan efter en stund.

## Egna ljudfiler i showmappen

1. Lägg eventets ljudfiler i en mapp, t.ex. `OneDrive\Event\Gavlecon 2026\Ljud`.
   Undermappar i upp till tre nivåer läses. Format: mp3, wav, m4a/aac, ogg, opus, flac.
2. Tryck **Ljud → Välj showmapp** och välj mappen. Filerna kopieras inte.
   Nästa gång Cuemanager öppnas räcker **Återanslut showmappen** (webbläsaren frågar igen).
3. På en punkt: välj **Fil i showmappen**, filen och start. Stopp, volym och tona in/ut är valfria.
   **▶ Provlyssna** och **Sätt start här** hjälper att hitta rätt ställe.
4. **Spara schemat i mappen** skriver `show.cuemanager`. På en annan dator: välj samma mapp
   (t.ex. via OneDrive) och tryck **Öppna schemat från mappen**. Cuerna hittar filerna via namnet.
5. **Kontrollera cues** före showen visar filer som saknas eller inte går att spela, och låtar
   som inte finns i spellistan.

Showmappen kräver Chrome eller Edge. Filerna spelas från datorns vanliga ljudutgång.

## Komma igång

1. Gå till developer.spotify.com/dashboard och öppna Spotify-appen (samma som Cueify går bra).
2. Lägg till sidans adress som Redirect URI, exakt som den visas i appens Spotify-dialog:
   - lokalt: `http://127.0.0.1:8000/` (Spotify godkänner inte `localhost`)
   - publicerat, t.ex. GitHub Pages: `https://<konto>.github.io/<repo>/`
3. Starta lokalt:

   ```powershell
   python -m http.server 8000 --bind 127.0.0.1
   ```

4. Öppna `http://127.0.0.1:8000/`, tryck **Ljud** och logga in på Spotify.
5. Hämta spellistan med showens låtar och välj vilken enhet som ska spela.

Kontot behöver Spotify Premium. Så länge Spotify-appen är i utvecklingsläge måste varje
användares e-post finnas under User Management i dashboarden, och appen kan bara läsa
spellistor som användaren själv äger eller samarbetar på.

## Inte med än

- Synk i realtid mellan enheter (Körschema Live synkade via Claude). Schemat flyttas i stället
  med filen i showmappen.
- Claude-tolkning direkt i Cuemanager. Tolka i stället kundens schema i Körschema Live-artefakten,
  tryck **Exportera till Cuemanager** där och klistra in resultatet under **Importera**.
  Inklistrad vanlig text sorteras med nyckelord, vilket ger sämre uppdelning.
