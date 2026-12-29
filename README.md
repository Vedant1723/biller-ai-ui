# Biller AI UI

Angular interface for Biller AI. It only talks to the backend over HTTP, and can live in any folder or repository.

There is one box for everything. Choose what to look for (templates, partners, billers, routes or pass-throughs) and type a part of the name. Paste what
a partner sent, and the templates are built and tested at once. Drop a document, and every API in it is built. Or say what you need: `disable demo
power in Kenya`. The menu on the left creates a flow template, biller, route or pass-through, and opens everything else.

It follows the look of the Control Room: the same header, menu on the left, underlined fields, raised buttons and cards. Two more colours run through every page: **blue is ours, plum is the partner's**. In a table, a picker, a template or an output, the colour says whose
field it is. Green, amber and red only say that something works, needs a look or is broken.

## Run it locally

Needs Node 22.22.3+, 24.15+ or 26+. For Node 22.12 to 22.22 (such as 22.13.1 with npm 10.9.2), use the branch whose name ends with `node-22-13`.

1. Start the backend, from its `backend` folder:

   ```powershell
   $env:JAVA_RUNTIME_PROTOCOL='sculpt'
   $env:JAVA_RUNTIME_URL='https://YOUR-SCULPT-HOST'
   $env:JAVA_RUNTIME_BEARER_TOKEN='YOUR-TOKEN'
   .\.venv\Scripts\python.exe -m scripts.run_local
   ```

   Generating works without Sculpt. Testing and approving need it.

2. Start the UI, from this folder:

   ```powershell
   npm install
   npm start
   ```

   Open http://localhost:4200.

`proxy.conf.mjs` forwards API calls and adds the gateway headers, so the key never reaches the browser. It finds
`runtime-private/local-config.json` when this folder is inside or beside `transformatio-agent`; otherwise set
`TA_LOCAL_CONFIG`. To use a deployed backend, set `TA_BACKEND`, and `TA_CHANNEL_NAME` and `TA_SERVICE_ID` for ingress mode.

## Using a deployed backend

`npm start` sends API calls to a backend on this computer. To use a backend in UAT instead, copy
`proxy.local.example.json` to `proxy.local.json` and fill it in. Git ignores that file.

| Key | Meaning |
|---|---|
| `backend` | Backend host only, without `/transformation-agent` |
| `serviceId`, `channelName` | The `x-service-id` and `x-channel-name` your ingress expects |
| `tlsVerify` | `false` accepts a certificate this computer does not trust |

Environment variables `TA_BACKEND`, `TA_SERVICE_ID`, `TA_CHANNEL_NAME` and `TA_TLS_VERIFY` win over the file.
A **502 Bad Gateway** means the backend could not be reached: the `npm start` window shows the reason after `http proxy error`.
A notice at the top of the page says when the deployed backend is older than the page.

## Using it

**The first time,** press **Try it with an example** on the first page. It builds both templates from a made-up partner, with nothing to save.

**Finding something.** The drop-down in the box says what is searched, and stays as it was chosen. Only that kind is looked for, so nothing else is called.
Templates and partners are found in every country at once. Billers, routes and pass-throughs are listed by country: name it (`demo power kenya`), choose
it at the top, or press its button. A whole name can be opened directly. A **partner** opens as a table of its APIs and countries, and shows where one is
missing.

**All partners** shows every partner in every country at a glance. Each lamp is one API, always in the same place: green is live, amber is worth a look,
hollow is switched off. A click on a partner opens it. A click on an empty place opens it with that country, and one button puts everything it has there.
Below stands what was changed last, and by whom.

**A new partner.** Paste a sample into the box: JSON, XML, ISO lines or cURL, the request, the reply or both. Nothing has to be chosen first.
**Flow Template**, in the menu on the left, is the same as a form, for someone who wants to name the partner and the country first, or to enter our side by hand.

- It picks the standard API on our side, matches the fields, works out formats (dates, country codes, decimals, cents), and runs the templates.
  A reply gets rules, so that SUCCESS is only said when the partner said so.
- A line that is certain needs nothing. An amber line says why it should be looked at, with buttons for the likely answers. One click settles it,
  and **Take the first suggestion for all** settles all of them.
- `orderDetails` and `customerParameters` get the fields this partner needs. What only the customer knows can be asked for: **Ask for it as …**
- **Our side** is taken from the API that fits, or from one that is chosen under *Our API*: then the form shows its request and response, and both can be
  changed. When it is none of them, enter our request and our response in the same place. The whole sample of a flow template, with headers, works too.
  **Add headers** has a place for the headers and the additional properties that come with our request.
- Every sample can be pasted, dropped into its box, or opened from a file.
- **Start empty** begins a template without samples, for someone who adds its fields by hand.

**The flow template page** is the one place for a template, new or live. It is laid out like the form of the Control Room: the fields of the flow template,
the connection details, the contract it came from, and one button for each of the four transformations: request, response, URL and header. A button is
green when there is something in it. **Other fields** has the rest of the record. Everything else opens as a window over this page:

- **Edit … Transformation** has the FreeMarker Editor, the Payload, the Response, the Ideal Response and the Response Diff side by side. **Test** (Ctrl Enter)
  runs the template with the payload, marks the line of a mistake and says what is wrong. **Submit** keeps everything in the flow template, **Cancel** closes it
  without what was done there, and **Reset** goes back to how it was when it was opened. The diff compares the fields: another value is shown, and is no mistake.
- **Field mapping**, in the same window, is the template as a list of fields, and **Test cases** has your own cases and inputs that are worth trying.
- The payload of a request has our request, its headers and its additional properties in one text, the way Sculpt keeps them. For a response, **Failed reply**
  is a second payload: what the partner answers when it refuses. Sculpt has no ideal response for the URL and the headers, so there it is only compared.
- **raw conf** is the whole record as Sculpt keeps it, in one text, to look at, to copy, and to change in one go. Keys stay hidden, and can be replaced.
- **Create** and **Update** run the tests of both sides first, and go on to the save window only when they pass. It asks who the partner is, names the template
  the way your live ones are named, and shows the lines that change for a live one.

**A live template.** Type a part of its name and press Enter. It opens on the same page with its real values, whoever wrote it. In its mapping, a change touches one
expression and nothing else, and a template that cannot be shown as a list can be edited as code.

- **Test cases** try it with an input of your own, or with inputs that are worth trying: without a field, with quotes in a name, with an amount of seven digits,
  with an empty list, with another result code. Each says what comes out and whether that is right. **Fix all** puts everything right that it knows a change
  for, as one step that can be undone. Nothing is saved or sent to the partner by a test. It works for a new template as well. **As one JSON** shows the
  request with its headers and additional properties the way Sculpt keeps them, in one text.
- **What is wrong in it is said on the page and above its fields,** with one button that puts it right: a status that is always SUCCESS, a field name with a typing error,
  `$body.x` without braces, a password in the template.
- **The same change elsewhere.** When the partner is live in other countries, the save window offers the same change there, ready to look at.
  One click saves all of them. Where the template differs, it says how, and leaves it alone.
- **Replicate**, in the menu on the left or under the three dots of a template, puts templates into one country, several, or all of them. Search for the templates and choose one, several or
  everything that was found, up to 20 at once. Each copy is a line that can be opened: its name, address, method, headers, tenant and texts, or the whole
  record as **JSON**. Currency, dialling code and country are changed already, and the address and keys come from another template of the partner in that
  country, when there is one. What needs a look says so. What is live there already stays as it is, unless you say *Replace it*. One button saves all of
  them, and one that fails says why and can be tried again. It also makes a copy with another name in the same country.
- **Versions** shows every change that was saved from here: when, by whom, and line by line. **Go back to before this**
  brings that version back as a change that you look at and save. Billers, routes and pass-throughs have the same, and so has **Activity**.

| To do this | Do that |
|---|---|
| Change what fills a field | Click the line, then the field. Typing finds one, or becomes a fixed value |
| Write it another way | Click the line, then for example *starting with +254* or *written as 22/12/2026* |
| See what fills what as a picture | **Lines**, at the top right of the window. A click on each side connects two fields |
| Use a condition, the time of sending or a text with fields | Click the line, then *a condition*, *the time it is sent* or *a text with fields* |
| Add a field | **Add a field** below the table, or the plus beside a group. `address.city` makes the group too |
| Add a group or a list, also inside another one | **Add a group** or **Add a list** below the table, and choose what it stands *Inside* |
| Send something for every item of a list | Fill the first field of a new list from a list of ours. The line above it says *one for each of …* |
| Send only some of them | Click *all of them* in the line above the list, and choose a field and its value |
| Decide what is sent when something is missing | Click the line, then choose under *When it is missing*: nothing at all, empty, or a value of yours |
| Stop a wrong input | **Add a check** below the table: required, a number of characters, a smallest or largest amount, one of a few values, a pattern |
| Say it instead | Write it above the table: `send the date as 22/12/2026`, `status is SUCCESS when responseCode is 00, otherwise FAILED`, `remove remarks` |
| Ask about it | Write a question in the same box: `why is status FAILED?`, `what happens when email is missing?`, `is anything wrong with it?`, `what does ?c do?`. What is wrong comes with a button that puts it right |
| Edit the code or a sample | **FreeMarker Editor**, in the same window. **Test** shows what comes out |
| Go back | **Undo** in the message, or Ctrl+Z |

**Billers, routes and pass-throughs.** A biller opens with everything it calls: APIs in the order of a payment, their pass-throughs and templates, and
the route. Values are changed where they stand. One review shows everything that will be saved.

- **Creating one** asks only for what has to be known. The code or ID is written like the others in that country, categories and routes are suggested, and
  a code that is taken is recognised. A biller can be created together with its route. *All settings* shows the rest. Fields, groups and lists, such as the
  filters of a route, can be added and removed there at every level.
- **Connect an API** links a pass-through of the route, or a template, to the biller. A pass-through that does not exist yet is created on the way, and
  then connected. Each API can be switched off, and one that is off can be taken away.

**A document.** Drop one or several files of up to 10 MB anywhere: PDF, Word, Excel, PowerPoint, web pages, text, e-mails, Postman, OpenAPI, WSDL, or a ZIP
of them. Every API in it is listed with the sentence that says what it does and the standard API that it was taken for: customer details, process
transaction, transaction status, create account or account status. Those are built at once. An API that is none of them shows the partner's own request
and response, and *Make a template with these* takes them to the form for a new template. Choose another standard API, or *None of these*, and it is read
that way from then on, also in the next version of the document. What the document leaves open is listed as questions for the partner.

**Knowledge** shows what partners call each of our fields, tries a name, reads the live templates of one or all countries, lists those that are **worth a
look**, and keeps our standard APIs. Reading runs in the backend, so the page can be closed. In between it learns by itself from every template that is
opened, found or saved here. When nothing was read yet, or by an earlier version that learned less, the first page says so, with a button that starts it.

**Read only** beside the name means that `ESB_ALLOW_WRITES` is `"false"` in the backend. Everything can be opened, built and tried, and nothing can be saved,
created or replicated until it is `"true"`.

Keyboard: Ctrl+K goes to the box, arrows and Enter choose, Ctrl+S saves, Ctrl+Z and Ctrl+Y go back and forward, Escape closes.

## Logo

The logo stands beside the name, on the sign-in page and in the browser tab. It is `public/logo.svg`, named in `public/config.json`:

```json
{ "apiBase": "/transformation-agent", "logo": "logo.svg" }
```

For another one, replace the file or name another: SVG, or PNG with a transparent ground. Without `logo`, or when the file is missing, the mark of Biller AI
is shown. On the dark theme the logo gets a white ground.

## Deploy

```sh
docker build -t transformation-agent-ui:1.0 .
```

The container listens on 8080, serves `/transformation-agent-ui/`, and answers `/healthz`. Route that path on the same
ingress host as the API's `/transformation-agent`. Same host means no CORS setup, and the ingress keeps adding
`x-channel-name` and `x-service-id` to API calls.

For another API host, mount your own `config.json` over
`/usr/share/nginx/html/transformation-agent-ui/config.json`, add that host to `connect-src` in `nginx.conf`, and add this
site's origin to the backend's `CORS_ORIGINS`.

Documents of up to 10 MB get through an ingress with its default limit of 1 MB per request. Nothing has to be raised:

- A document of up to 600 KB is sent whole, as it is.
- A larger one is gzipped if that makes it fit (JSON, YAML, XML), and otherwise sent in parts of 600 KB, three at a time.
- If a proxy refuses even that, the parts get smaller, down to 50 KB, and the page remembers the size until it is reloaded.
- A part that is lost on the way is sent again up to three times. The document is read only when all of it has arrived.
- When the backend is busy with other large documents it says so (429), and the page asks again by itself every three seconds, up to eight times.

The code is `src/app/core/upload.ts`. Parts need a backend with `/documents/parts`.

**Deploy the backend first.** The page asks `/ready` for the backend's `api_level` and shows a notice when the deployed one is older than the
page needs. Raise `NEEDS_API_LEVEL` in `src/app/core/api.ts` together with `API_LEVEL` in the backend's `app/version.py`.

Before opening it to users:

- **Access:** people sign in with their AUUID only. It is recorded with each change, but there is no password, so it does not stop anyone from
  using another person's AUUID. Restrict who can reach the page. Deploy the matching backend first, and let the ingress pass on `x-auuid`.
- **Data:** the last 40 transformations and 20 documents, including their samples, are kept in the browser's local storage, separately for each AUUID. Billers and routes are
  never kept. Use sample data, not real customer data.

## Check it

```sh
npm test -- --watch=false
npm run build
```

## Where things are

- `src/app/core` has no look: `api.ts` (every call), `works.ts` (transformations, undo, keeping them in the browser), `records.ts` (billers, routes, changes
  before they are saved), `partners.ts` (documents), `nav.ts` (the address after `#`), `text.ts` (names and states in words).
- `src/app/pages` has one file per page, and `src/app/ui` the parts they share: `box.ts` (the one box), `table.ts`, `field.ts` and `rule.ts` (fields and how
  they are changed), `details.ts` (the form of a flow template), `popup.ts` (a large window over the page), `transformation.ts` (the window of one
  transformation: editor, payload, response, ideal and diff), `pick.ts` (finding templates to replicate), `form.ts` (a new record), `settings.ts` (every field of a flow template),
  `raw.ts` and `json.ts` (a record as JSON), `tree.ts` (an object or a list, at any depth), `connect.ts` (an API of a biller), `save.ts` and `review.ts`
  (the last look before saving), `dialog.ts` (the window that these share).
- The backend reads and writes templates. The page never parses one: it sends the whole text and gets the table, the output and the checks back.

## Look

- **Colours** are CSS variables at the top of `src/styles.css`, one set for light and one for dark. Components use only these. Every text colour meets the
  4.5:1 WCAG contrast minimum on every surface it stands on.
- It is light like the Control Room until someone chooses the dark theme under **Profile**. The choice is kept on the device.
  `public/theme.js` applies it before the page draws. It is a separate file because the content security policy in `nginx.conf` does not allow inline scripts.
- Motion only answers what someone did, and is off for people who asked their computer for less of it.
