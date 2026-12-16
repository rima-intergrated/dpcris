# Naming Conventions

DPCRIS naming conventions, applied uniformly across the server, web dashboard,
and mobile apps. Shared helpers such as `round2` live in
`server/src/utils/helpers.js`; middleware primaries are `requireAuth` and
`requireRole`.

## Files & modules

| Kind | Pattern | Examples |
|---|---|---|
| Mongoose models | `PascalCase` singular | `Parcel.js`, `GuardrailAction.js` |
| Routes / controllers / services / validators | `<domain>.routes.js`, `<domain>.controller.js`, `<domain>.service.js`, `<domain>.validators.js` | `parcels.routes.js`, `auth.controller.js`, `compliance.service.js` |
| Middleware / utils | lowercase or `camelCase` by subject | `auth.js`, `apiKeyAuth.js`, `helpers.js`, `pagination.js` |
| React components & pages | `PascalCase` files, PascalCase components | `Dashboard.jsx`, `StatCard` (in `ui.jsx`) |
| Mobile screens | `PascalCase` screen files | `CaptureScreen.js`, `ChatScreen.js` |
| Docs | `UPPER_SNAKE.md` | `ARCHITECTURE.md`, `SECURITY_PLAN.md` |

## Functions

- **Verb-first `camelCase`**: `getDashboardSummary`, `resolveTariff`,
  `evaluateParcelSla`, `dispatchParcelStatusNotification`, `issueTrackingOtp`,
  `anonymizeExpiredPii`, `escapeRegExp`, `sha256Hash`, `generateTrackingId`.
- **HTTP handlers** are verb/noun phrases matching the route action:
  `listParcels`, `createParcel`, `appendEvent`, `overrideGuardrail`, `me`, `login`.
- **Middleware primaries**: `requireAuth`, `requireRole`, `requirePermission`,
  `requireAudience`, `requireTrackingToken`, `enforceTenantScope`. Use only these names in new code.
- **Predicates/assertions** start with `is`/`has`/`requires`/`assert`:
  `isTerminalStatus`, `isMacraRole`, `requiresMfa`, `assertTransition`,
  `assertLicensedOperator`, `phoneKeyMatches`.
- **Event/action constants** are `UPPER_SNAKE` with `*_VALUES` arrays derived
  from them (`PARCEL_STATUS` / `PARCEL_STATUS_VALUES`).

## Variables & parameters

- Full descriptive nouns; **no single-letter names** except loop counters
  (`index`/`i` in `for` loops). Collection items are named by role:
  `parcelRow`, `operatorRow`, `complaintRow`, `guardrailAction`, `statusSlice`,
  `serviceSlice`, `operatorOption`, `optionValue`, `tariff`, `rule`, `eventItem`,
  `evidenceItem`, `validatedRow`, `rowError`, `expiredParcel`, `tabItem`.
- Collections are plural (`operators`, `evidenceItems` via param name,
  `complaintsByStatus`); single records singular (`selectedParcel`).
- Booleans read as conditions: `isActive`, `hasConsent`, `dryRun`, `isGlobal`.
- State updaters name the previous value: `currentFilters`, `currentForm`,
  `currentMessages` — never `(f) =>` / `(m) =>`.
- Money/rounding helpers are shared, not redefined per module:
  `round1`/`round2` from `server/src/utils/helpers.js`.
- User-facing serialization has one name: `toPublicUser`. Hashing has one
  name: `sha256Hash`. Request IDs are created with `generateRequestId`.

## Single names, no aliases

Every concept has exactly one exported name. When renaming, update all call
sites in the same change and delete the old export — do not keep compatibility
aliases.

## React/mobile specifics

- Components: `PascalCase`; handlers `onX` props, `handleX` definitions
  (`handleLogout`, `toggleDetail`); refs `somethingRef`.
- Screen state is named for what it holds (`trackingId`, `devCode`,
  `queueCount`), and list rendering names the item (`parcelRow`, `tabItem`).
