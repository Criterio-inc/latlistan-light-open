# Låtlistan Light

Ett sällskapsspel för en kväll med vänner. Värden startar spelet på en Mac som är kopplad till skärm och högtalare. Gästerna går med från mobilen genom att skanna en QR-kod och tävlar om att placera låtar rätt i tid på sin egen tidslinje. Först till tio rätt vinner.

Light-versionen behöver inga konton och inga nycklar. Värden väljer bland tio färdiga teman, och låtarna kommer ur en inbyggd låtbank som är kontrollerad mot Apples katalog. Värdens dator spelar ett 30 sekunders klipp av varje låt, och DJ:n kommenterar rundorna med Macens inbyggda svenska röst. Det är syskonspelet till Låtresan, där en AI väljer musiken och tecknar gästerna.

## Det här behövs

- En Mac med macOS 13.5 (Ventura) eller senare, Intel eller Apple Silicon.
- Internet, för låtklippen från Apple.
- Gästerna på samma wifi som Macen.

## Starta spelet

Dubbelklicka på **Låtlistan Light** i Programmappen. Appen startar spelets server, visar en startbild och öppnar sedan värdens sida. QR-koden byggs av datorns adress på nätet, till exempel `http://192.168.0.226:5002`. Servern stängs när du avslutar appen (⌘Q).

Första gången kan macOS fråga om Låtlistan Light Server får ta emot inkommande anslutningar. Svara Tillåt, annars når gästerna inte spelet.

Loggen ligger i `~/Library/Logs/Låtlistan Light.log` och går att öppna i Konsol-appen.

## Så går en kväll

**Värden** väljer ett eller flera teman, eller Blandat, och ett spelläge. Spelet plockar fyrtio låtar ur temana med spridning över decennierna och visar en QR-kod. Låtar som spelats tidigare samma kväll kommer sist i kön.

**Gästerna** skannar koden, skriver sitt namn och får ett scennamn, till exempel "DJ Anna" eller "Kapten Bo". Värden trycker Start.

**Varje runda** spelas ett klipp om och om igen tills alla svarat. Gästerna placerar kortet före eller efter korten de redan har, eller gissar årtalet i det svårare läget. När alla svarat avslöjas facit och DJ:n säger låten, året och hur det gick. Under temavalet kan DJ:n provlyssnas eller stängas av.

Tappar en gäst wifi:t finns spelet kvar. Öppna samma sida igen och tryck på återanslut.

## Teman och låtbanken

Teman: Svenska klassiker, Melodifestivalen & Eurovision, Schlager & dansband, Allsång & sommarplågor, Pophits världen runt, Rockklassiker, Disco, funk & soul, Hiphop & R&B, Dans & elektroniskt samt Film, tv & musikal.

Låtlistorna är vanliga textfiler i `latlistor/`, en per tema, med en låt per rad:

```
ABBA | Dancing Queen | 1976
```

Så lägger du till låtar:

1. Skriv raden i rätt fil. Samma låt får stå i flera teman.
2. Kör `npm run latar`. Skriptet söker upp nya rader hos Apple (ungefär tio låtar i minuten) och skriver `server/data/latbank.json`. Årtalet tas från Apple om det ligger inom två år från listans.
3. Läs `latlistor/MISSADE.txt`. Där står låtar som inte hittades med rätt år. Rätta raden eller ta bort den och kör igen.
4. Bygg om appen.

## Bygga appen

```bash
cd desktop && ./bygg-app.sh    # bygger Låtlistan Light.app för Intel och Apple Silicon (kräver Rust med båda målen och universell Node)
./sign-app.sh                  # signerar, notariserar och lägger Latlistan-Light-<datum>.dmg på skrivbordet
```

## För utveckling

```bash
npm install          # paket
npm run dev          # utvecklingsserver med omladdning, port 5002
npm run check        # typkontroll
npm run test         # spelmotorn, DJ:n och låtbanken
npm run build        # produktionsbygge till dist/
npm start            # kör produktionsbygget
npm run latar        # kontrollera nya låtar mot Apple
```

Kod: `client/` (React, Vite, Tailwind), `server/` (Express, Socket.io), `shared/` (typer och teman). Inget sparas mellan spelen.

## Felsökning

| Problem | Gör så här |
|---|---|
| Lampan Låtklipp är röd | Datorn når inte Apple. Kontrollera internet. |
| Adressen under QR-koden har en annan port än 5002 | Något annat program använder 5002. Appen tar då en annan ledig port och allt fungerar ändå. |
| Gästernas mobiler når inte spelet | Kontrollera att de är på samma wifi. Adressen står under QR-koden. |
| Ingen musik hörs | Klicka på Spela om datorn stoppat ljudet, eller hoppa över låten. |
| DJ:n är tyst | Kontrollera att DJ:n är påslagen på temasidan. Saknar datorn svensk röst läggs den till under Systeminställningar → Hjälpmedel → Talat innehåll → Systemröst. Replikerna syns alltid som text. |
| Något annat | Öppna loggen i Konsol, eller kör `npm run dev` i Terminal för att se felen direkt. |

## Öppen källkod och ursprung

Det här är den öppna kopian av [Låtlistan Light](https://appar.critero.se/latlistan-light/). Spelet bygger på [BeatBrawl](https://github.com/fltman/beatbrawl), ett musikquiz av Anders Bjarby som han delar under Creative Commons Erkännande 4.0 (CC BY 4.0). Critero Consulting AB har gjort om det till ett svenskt sällskapsspel utan konton och nycklar, med tio teman, en kontrollerad låtbank, Macens egen röst som DJ och en Mac-app.

Ändringarna delas under samma licens, som står i `LICENSE` ([CC BY 4.0 på svenska](https://creativecommons.org/licenses/by/4.0/deed.sv)). Du får använda, ändra och dela koden, även kommersiellt, så länge du anger att den kommer från Anders Bjarby och Critero Consulting AB och länkar till licensen. Gör du en egen version, ge den ett eget namn och en egen ikon.

Låtklippen och skivomslagen hämtas från Apple medan spelet pågår och följer inte med i repot. Låtlistorna i `latlistor/` innehåller bara artist, titel och år.

Repot uppdateras när en ny version av spelet släpps. Hittar du ett fel kan du öppna ett ärende här eller mejla kontakt@criteroconsulting.se.
