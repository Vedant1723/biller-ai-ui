# Biller AI UI

Angular interface for Biller AI. It only talks to the backend over HTTP, and can live in any folder or repository.

- **Ask, Biller, Route, Pass-through, Sculpt:** find, create, change, copy and compare records in every country, by request or form. The map picks
  the country, and a biller opens as a 3D view of its payment path. Changes are shown first and saved only after you confirm.
- **Transform:** the transformation agent: documents, mappings, rules, templates, tests and learning. **Send to Sculpt** on the Template tab
  saves the finished request and response templates to a flow.
- **Changes:** what you changed from here.

The 3D view needs WebGL. Without it, or with reduced motion, everything still works. Records are never written to browser storage.
These agents need a backend that has `/api/v2/biller-ai`.

## Run it locally

Needs Node 22.22.3+, 24.15+ or 26+. For Node 22.12 to 22.22 (such as 22.13.1 with npm 10.9.2), use the feature/node-22-13 branch.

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

**From a partner document** (the quick way):

1. Once: open **Standard APIs** and replace the example formats with your real ones.
2. Upload the partner's PDF, Word, Excel, Postman or OpenAPI file.
3. Check which of your APIs each one matches, then choose **Build all**. Mappings, checks, templates and tests are made for you.
4. Open anything marked **Decide** and pick one of the suggestions.
5. Choose **Review and approve**, look through the matches, and approve. **Download templates** saves them all as `.ftl` files.

**From your own payloads:**

1. Choose **Enter request and response**. The two sides are built separately, and either one can be added later.

   | | Request | Response |
   |---|---|---|
   | Source | Source request: what your system sends | Source response: what the partner returns |
   | Target | Target request: what the partner expects | Target response: what your system expects |
   | Options | Headers, additional properties | Failed response (an extra test) |

   Choose **Generate both**, then switch between **Request** and **Response** at the top. Each side has its own
   mappings, rules, template, tests, versions and approval.
2. Review the **Mapping** tab. Every target field has a match or a suggestion, shown with its sample value.
   Choose **Accept all suggestions**, or click a field to pick another one, always send a value, or leave it blank.
   **Lines** shows the same mappings as a diagram.
3. Add checks, conditional values and list filters in the **Rules** tab. The chat box also accepts short
   instructions such as `amount must be at least 1`, but typing is never required.
4. **Test** it on your sample, your own input, or suggested inputs.
5. **Approve** it. The same payload then reuses everything, and the model uses the field names for other partners.

**What it has learned** also learns from the templates that already run in Sculpt: all countries at once, or one. The backend does the work, so
the page can be closed. It shows how far each country is, why one failed or was not used, and how often the model is right.

The chat follows specific instructions. It is not a language model and does not answer open questions.

Document upload, standard APIs and learning need the backend version that has `/documents`, `/presets`, `/onboard` and `/biller-ai/learning`.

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

The code is `src/app/core/upload.ts`. Parts need a backend with `/documents/parts`.

**Deploy the backend first.** The page asks `/ready` for the backend's `api_level` and shows a notice when the deployed one is older than the
page needs. Raise `NEEDS_API_LEVEL` in `src/app/core/api.ts` together with `API_LEVEL` in the backend's `app/version.py`.

Before opening it to users:

- **Access:** people sign in with their AUUID only. It is recorded with each change, but there is no password, so it does not stop anyone from
  using another person's AUUID. Restrict who can reach the page. Deploy the matching backend first, and let the ingress pass on `x-auuid`.
- **Data:** transformations and partner documents, including payloads, are kept in the browser's local storage, separately for each AUUID, and the backend stores requests too.
  Use sample data, not real customer data.

## Check it

```sh
npm test -- --watch=false
npm run build
```

## Light and dark themes

The switch is in the left rail, above Sign out, and at the top of the sign-in page. The choice is saved on the device. Dark is the
default, so nothing changes for people who never switch.

- **Colours** live in one place: the CSS variables at the top of `src/styles.css`, with one set for dark and one for light. Components
  use only these variables, so a new component gets both themes for free. Every text colour meets the 4.5:1 WCAG contrast
  minimum on every surface it sits on, in both themes.
- **`src/app/core/theme.ts`** chooses, saves and applies the theme. The 3D map has its own matching palette in `src/app/hub/scene.ts`.
- **`public/theme.js`** applies the saved theme before the page draws, so a light page never flashes dark. It is a separate file
  because the content security policy in `nginx.conf` does not allow inline scripts.
