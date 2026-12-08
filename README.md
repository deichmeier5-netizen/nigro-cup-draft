# Nigro Cup – Fearless draft

Sdílená stránka na Fearless draft. Všichni, kdo mají odkaz, vidí draft živě. Nepotřebuje žádné knihovny, stačí Node.js 18 nebo novější.

## Spuštění u sebe na počítači

```
node server.js
```

Pak otevři http://localhost:3000

## Nastavení (proměnné prostředí)

| Proměnná | K čemu je | Výchozí |
|---|---|---|
| `PORT` | port serveru | `3000` |
| `EDIT_KEY` | heslo pro úpravy. Když ho nastavíš, picky může měnit jen ten, kdo heslo zadá na stránce. Ostatní se jen dívají. | bez hesla, upravovat může kdokoliv |
| `DATA_FILE` | kam se ukládají série | `data.json` vedle `server.js` |

## Nasazení zdarma na Render.com

1. Nahraj tuhle složku na GitHub jako nový repozitář.
2. Na render.com klikni na **New → Web Service** a vyber ten repozitář.
3. Nastav:
   - **Runtime:** Node
   - **Build Command:** nech prázdné, nebo `npm install`
   - **Start Command:** `node server.js`
   - **Instance Type:** Free
4. V **Environment** přidej `EDIT_KEY` s heslem, které dáš kapitánům.
5. Po nasazení dostaneš adresu typu `https://nigro-cup.onrender.com`. Tu pošli kapitánům.

Dvě věci k free verzi Renderu:
- Když na stránku nikdo dlouho nepřijde, server se uspí. První otevření pak trvá asi 30–60 s.
- Data (`data.json`) se smažou při každém novém nasazení nebo restartu. Na jeden turnaj to stačí. Pokud chceš data uchovat napořád, přidej na Renderu **Disk** (placený) a nastav `DATA_FILE=/var/data/data.json`.

Podobně to funguje i na Railway, Fly.io nebo na vlastním VPS. Stačí spustit `node server.js`.
