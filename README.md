# WorkTime

**How much of your work pays for what?** Enter your working hours, pay and expenses, and WorkTime shows how long you work each year for taxes, rent, savings and everything else, and how much is left for you.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/desktop-dark.png">
  <img alt="WorkTime: boxes for working time and pay on the left, a donut chart of where the money goes on the right" src="docs/desktop-light.png">
</picture>

WorkTime runs entirely in the browser. There is no account, no tracking and no server that stores your figures.

> [!NOTE]
> All figures, including taxes and social security, are rough estimates. WorkTime is a playful visualization tool, not tax, legal or financial advice.

## What it does

- **Time and pay are sliders.** Drag a box sideways, or double-click it to type a number, and everything that depends on it follows: per hour, per month, per year, gross or net.
- **Working time** with individual hours per weekday, vacation, and public holidays for all German states, Austria, the common ones in Switzerland and the federal ones in the USA.
- **Several sources of earnings**: jobs, mini-jobs, self-employment, investment income, rental and other income, tax-free income and child benefit.
- **One person or a household**: add your partner's job, and the chart shows the household income with shared expenses.
- **Taxes** as a rate or an amount of your own, or estimated for Germany (tax years 2024 to 2027). Married couples can be assessed jointly, with social security worked out for each partner.
- **Expenses**: recurring, one-off, tax-deductible and savings.
- **A chart** of where the money goes, by day, week, month or year. It can be saved as PNG or SVG.
- **Comparison**: keep the current figures as "Before", change anything, and see both charts side by side.
- **Undo and redo**, presets, a guided start, and a light and a dark theme.
- **Sharing** by link, plus export and import as a JSON file.
- **11 languages**, and it can be installed and used offline.

## Privacy

- Your figures are stored in your browser's local storage and are never sent anywhere.
- A shared link contains the figures themselves, in the part after `#`, which browsers do not send to the server. Anyone who has the link can read them.
- The page loads nothing from other sites. The [security headers](deploy/security-headers.conf) of the image enforce that.

## Run it

With Docker:

```sh
docker compose up --build
```

Then open <http://localhost:8080>. The container runs without root privileges and with a read-only file system.

Without Docker, using Node.js 26 or newer:

```sh
npm install
npm run build
npm run preview
```

Then open <http://localhost:3001>.

## Host it

The build in `dist/` consists of static files with relative URLs, so any web server and any path will do. Please note:

- **HTTPS** is required for offline use, installing, native sharing and the button that copies a link (`localhost` works without it).
- **Security headers**: if you do not use the image, take them over from [deploy/security-headers.conf](deploy/security-headers.conf). [deploy/nginx.conf](deploy/nginx.conf) shows suitable caching rules.
- **Legal notice**: the footer links to `/legal.html` at the root of the server. This page is not part of the app, because its content depends on who hosts it. With the image, mount yours:

  ```yaml
  services:
    worktime:
      volumes:
        - ./legal.html:/usr/share/nginx/html/legal.html:ro
  ```

## Develop

```sh
npm install
npm run dev # http://localhost:3000
```

The repository also has a dev container. Before committing, run:

```sh
npm run check # types, linting, formatting and tests
```

| Command           | Purpose                                |
| ----------------- | -------------------------------------- |
| `npm run dev`     | Development server with live reloading |
| `npm run build`   | Type check and production build        |
| `npm run preview` | Serve the production build             |
| `npm run check`   | All checks; the image build runs them  |
| `npm run test`    | Tests once (`test:watch`: on change)   |
| `npm run lint`    | Linting; warnings count as errors      |
| `npm run format`  | Format all files                       |

WorkTime is written in TypeScript with React, Vite, Tailwind CSS and Base UI.

| Folder           | Contents                                                      |
| ---------------- | ------------------------------------------------------------- |
| `src/domain`     | Data model and calculations, without any user interface       |
| `src/state`      | Current data, undo history, saving in the browser             |
| `src/components` | User interface; `sections` holds the parts of the page        |
| `src/i18n`       | Translations                                                  |
| `src/lib`        | Formatting, storage, sharing, theme and other helpers         |
| `src/legal`      | Dialog with the license, the libraries and privacy            |
| `plugins`        | Build plugins: service worker, license list, version from git |
| `deploy`         | Web server configuration of the image                         |

### Change the data model

Saved data, exports and shared links carry a version number. After every change to the shape of the data, raise `DATA_VERSION` in [src/domain/model.ts](src/domain/model.ts) and add a migration to `MIGRATIONS`. Otherwise people lose their data.

### Add a language

1. Copy [src/i18n/locales/en.ts](src/i18n/locales/en.ts) and translate it.
2. Register it in [src/i18n/locales/index.ts](src/i18n/locales/index.ts) and add its code to `LANGUAGES` in [src/domain/model.ts](src/domain/model.ts).
3. Add its rules for numbers, currencies and dates to `TYPOGRAPHY` in [src/lib/typography.ts](src/lib/typography.ts).

The type checker reports missing texts. The tests check the placeholders, and that German tax terms are named in parentheses.

### Add a tax year

Add the figures to `TAX_YEARS` in [src/domain/germanTax.ts](src/domain/germanTax.ts), with their source, and extend [src/domain/germanTax.test.ts](src/domain/germanTax.test.ts). For years without figures, the app uses the closest known year and says so.

## License

[MIT](LICENSE) © 2026 Hirnmoder. The licenses of the libraries are listed in the app under "Licenses & privacy".
