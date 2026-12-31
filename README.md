# Notefox app

Notefox for iPhone, iPad, Android, Mac, Windows and Linux. Same notes and same account as the
[browser extension](https://github.com/Sav22999/websites-notes).

| Folder | What | Technology |
| --- | --- | --- |
| `packages/core` | data model, synchronisation, API client, cleaning of the notes | TypeScript |
| `packages/ui` | colours, sizes, icons, fonts and components shared by the apps | CSS, Vue 3 |
| `apps/mobile` | iPhone, iPad, Android phones and tablets | Capacitor |
| `apps/desktop` | Mac, Windows, Linux | Tauri 2 |

```bash
npm install
npm test
npm run typecheck
```

Read [docs/DATA-FORMAT.md](docs/DATA-FORMAT.md) before touching what is saved, and
[docs/WORKING-TOGETHER.md](docs/WORKING-TOGETHER.md) before starting a branch.

Licence: MPL 2.0.
