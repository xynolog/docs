# Components

Component library reference for `@xynolog/react-ui`.

## Overview

The library provides components organized by functionality:

- **Authentication Components** - Error displays (signing in happens at the issuer)
- **Resource Viewers** - Display and interact with resources
- **Layout Components** - Page structure and navigation
- **Annotation Components** - Semantic markup and collaboration
- **Modals & Overlays** - Dialogs and pop-ups
- **UI Elements** - Toolbars, toasts, and widgets
- **Accessibility** - Screen reader and keyboard navigation support

All components are framework-agnostic. Components that need routing accept a `Link` component as a prop, allowing you to use Next.js Link, React Router Link, or any other router.

## Resource Components

### ResourceViewer

Displays a resource, with an annotation overlay (highlights, references, comments, tags) on a
text, an image or a PDF. **Bring-your-own-session:** it takes your `XynologSession` directly — no
`XynologProvider`, cache or translation context. Its language is a required prop, a `locale` of
react-ui's own or your `translationManager`, and it mounts its own `TranslationProvider` from it.

```tsx
import { ResourceViewer, useResourceLoader } from '@xynolog/react-ui';

function ResourcePane({ rId }: { rId: ResourceId }) {
  const { resource, annotations } = useResourceLoader(session.client, rId);
  if (!resource) return null;  // still loading

  return (
    <ResourceViewer
      locale="en"
      session={session}
      resource={{ ...resource, content }}    // `content` is the host's to fetch
      annotations={annotations}
      onOpenResource={(id) => navigate(id)}  // host-owned nav for a followed reference
    />
  );
}
```

**Props:**
- `session` — the `XynologSession` backing the resource (its client mutates/invalidates; its bus feeds annotation events); `null` while loading.
- `resource` — the `ResourceDescriptor` with `content` merged in: the decoded text, the address of a file that is shown by one (`useMediaUrl`), or `undefined` for what could not be had, and then the viewer shows the type and a download.
- `annotations` — grouped annotations (`useResourceLoader` returns them ready-shaped).
- `onOpenResource?` — a resolved reference was followed; called with that resource's `ResourceId` (host-owned navigation).
- `onOpenPanel?` — an annotation click requests a side panel (omit for a bare view).
- `sparkleAnnotationIds?`, `showLineNumbers?`, `hoverDelayMs?`, `hoveredAnnotationId?`, `generatingReferenceId?` — optional presentation / coordination hints.

**Ids are typed.** `useResourceLoader` takes a `ResourceId`, and `onOpenResource` hands one
back. A description's `@id` is one already. Text from outside the SDK — a route parameter, a
query string — becomes one through `@xynolog/core`. Ask before any hook runs, in a component of
its own:

```tsx
import { isResourceId } from '@xynolog/core';

function ResourceRoute({ id }: { id: string }) {
  if (!isResourceId(id)) return <p>No such resource.</p>;  // narrows `id` to a ResourceId
  return <ResourcePane rId={id} />;
}

function ResourcePane({ rId }: { rId: ResourceId }) {
  const { resource, annotations } = useResourceLoader(session.client, rId);
  return resource ? <ResourceViewer locale="en" session={session} resource={{ ...resource, content }} annotations={annotations} /> : null;
}
```

`isResourceId` asks without throwing. The constructor `resourceId(text)` throws a `TypeError`
for text the rule refuses: an id is 1 to 128 of `A–Z a–z 0–9 _ -`. `AnnotationId` and `JobId`
follow the same rule, with `isAnnotationId` / `annotationId` and `isJobId` / `jobId`.

**Features:**
- Browse / annotate modes (annotate mode persisted in `localStorage`), CodeMirror syntax highlighting, the annotation overlay, responsive layout.
- Speaks the SDK bus — an annotation edit made elsewhere updates the open document with no refetch.

> **Full end-to-end integration** — loading the resource, then its text or the address of its file — is walked through in the SDK developer guide's *Render a resource in the browser — the embeddable viewer* recipe: [DEVELOPER-GUIDE.md](../DEVELOPER-GUIDE.md). For the batteries-included, provider-based page, see `ResourceViewerPage`.

### BrowseView

The read-only render layer that `ResourceViewer` composes in browse mode — markdown/media
rendering plus the annotation overlay applied over the DOM. It takes **decoded `content`** (not
a resource object) and a `XynologSession` for its bus. Most hosts use `ResourceViewer` rather
than this directly.

```tsx
import { BrowseView, useResourceLoader } from '@xynolog/react-ui';
import { getPrimaryRepresentation } from '@xynolog/core';

const { annotations } = useResourceLoader(session.client, resourceId);  // grouped by motivation

<BrowseView
  locale="en"
  content={content}
  mimeType="text/markdown"
  resourceUri={resource['@id']}
  checksum={getPrimaryRepresentation(resource)?.checksum}
  annotations={annotations}
  annotateMode={false}
  session={session}
/>
```

**Key props:** `content` (`undefined` for what could not be had: the view then shows the type and a download), `mimeType` (`undefined` for a resource with no display, which the view then says), `resourceUri` (a `ResourceId`), `checksum` (of the file its download link offers; with none, the link is disabled), `annotations`, `annotateMode`, `session`, and the language, `locale` or `translationManager` (required); `hoveredAnnotationId?`, `selectedClick?`, `hoverDelayMs?`, `sparkleAnnotationIds?`, `renderers?` (override the read-only media renderers).

### AnnotateView

The annotate-mode layer that `ResourceViewer` composes for creating annotations (text selection
+ drawing). Like `BrowseView` it takes decoded `content` + a `XynologSession`, plus annotation
UI state. Most hosts use `ResourceViewer`.

```tsx
import { AnnotateView, useResourceLoader, type AnnotationUIState } from '@xynolog/react-ui';
import { getPrimaryRepresentation } from '@xynolog/core';

const { annotations } = useResourceLoader(session.client, resourceId);  // grouped by motivation
const [uiState, setUiState] = useState<AnnotationUIState>({
  selectedMotivation: 'highlighting',
  selectedClick: 'detail',
  selectedShape: 'rectangle',
});

<AnnotateView
  locale="en"
  content={content}
  mimeType="text/markdown"
  resourceUri={resource['@id']}
  checksum={getPrimaryRepresentation(resource)?.checksum}
  annotations={annotations}
  uiState={uiState}
  onUIStateChange={(changes) => setUiState((current) => ({ ...current, ...changes }))}
  annotateMode={true}
  session={session}
/>
```

**Key props:** `content`, `mimeType` and `checksum` (as `BrowseView` takes them), `resourceUri` (a `ResourceId`), `annotations`, `uiState`, `annotateMode`, `session`, and the language, `locale` or `translationManager` (required); `onUIStateChange?`, `editable?`, `enableWidgets?`, `getTargetResourceName?`, `generatingReferenceId?`, `showLineNumbers?`, `hoverDelayMs?`, `sparkleAnnotationIds?`.

### AnnotationHistory

The resource's annotation-event history. Takes the events to show, as
`client.browse.events(rId)` gives them, and the host's framework-agnostic
navigation primitives (`Link` + `routes`). Each row names its event's `agent`, a
person or software, by name, or by its DID where no name is known, and then what
they said they did it with, the event's `instrument`: `Ann, with gemma3:27b`. A job's
events name other people too, whose names are read through the `session`; `session={null}`
shows them by DID.

```tsx
import { AnnotationHistory } from '@xynolog/react-ui';

<AnnotationHistory session={session} events={events} Link={Link} routes={routes} />
```

**Key props:** `session` (or `null`), `events`, `Link`, `routes` (required); `eventsLoading?`, `eventsError?`, `onRetryEvents?`, `annotations?`, `hoveredAnnotationId?`, `onEventHover?`, `onEventClick?`. The two callbacks are called with the row's `AnnotationId`, or `null`.

---

## Authentication Components

Neither signing in nor signing up is a form here. A knowledge base trusts an issuer, and your
application sends the user there (`XynologBrowser.beginSignIn` / `completeSignIn` in `@xynolog/sdk`);
accounts are created at that issuer by an administrator. No component in this package collects a
credential; the one authentication component is the error display below.

### AuthErrorDisplay

Display authentication error messages.

```tsx
import { AuthErrorDisplay } from '@xynolog/react-ui';

<AuthErrorDisplay
  errorType="AccessDenied" // or "Configuration", "Verification", etc.
  Link={Link}
  translations={{
    pageTitle: 'Authentication Error',
    tryAgain: 'Try signing in again',
    errorConfiguration: 'There is a problem with the server configuration.',
    errorAccessDenied: 'Your account is not permitted to sign in.',
    errorVerification: 'The verification token has expired or has already been used.',
    errorGeneric: 'An authentication error occurred.',
  }}
/>
```

**Props:**
- `errorType` - Type of authentication error (`string | null`)
- `Link` - Link component from your router
- `translations` - The page title, the try-again link, and one message per error type (`AuthErrorDisplayProps['translations']`)

**Supported Error Types:**
- `Configuration` - Server configuration issues
- `AccessDenied` - User not authorized
- `Verification` - Email verification failed
- Other types show generic error message

---

## Layout Components

These compose the app chrome and are **framework-agnostic**: instead of importing
`next/navigation` or a translation library, they take the host's primitives as props — `Link`
(your router's link component), `routes` (a `RouteBuilder`), and translation functions (`t`,
`tNav`, `tHome`). Wire them once from your shell. Each component's own `Props` interface is the
source of truth for the full (and evolving) list; the essentials are below.

### PageLayout

The standard page shell — composes `UnifiedHeader` around your content, which it renders
in a `MainContent`. (It does *not* take `header` / `sidebar` slots.)

```tsx
import { PageLayout } from '@xynolog/react-ui';

<PageLayout Link={Link} routes={routes} tNav={tNav} tHome={tHome}>
  {content}
</PageLayout>
```

Also optional: `className`.

### UnifiedHeader

Application header (branding + nav + user menu). Presentation via `variant`
(`'standalone' | 'embedded' | 'floating'`) and `isAuthenticated`. No role flags — nothing in
the nav is gated on one. No `userName` prop either; the user menu resolves identity from the
session.

```tsx
<UnifiedHeader Link={Link} routes={routes} t={t} tHome={tHome} variant="standalone" isAuthenticated={isAuthenticated} />
```

### LeftSidebar

Collapsible sidebar; it manages its own collapse state (persisted to `localStorage`). `children`
may be a render function `(isCollapsed, toggleCollapsed, navigationMenu) => ReactNode`.

```tsx
<LeftSidebar Link={Link} routes={routes} t={t} tHome={tHome} collapsible isAuthenticated={isAuthenticated}>
  {(isCollapsed, toggle, navigationMenu) => navigationMenu(() => {})}
</LeftSidebar>
```

### NavigationMenu

The link to the knowledge page, shown to every authenticated user — no role gates it, because
no role exists to gate it with. `currentPath` highlights it on that page.

```tsx
<NavigationMenu Link={Link} routes={routes} t={t} currentPath={pathname} />
```


## Annotation Components

See [ANNOTATIONS.md](ANNOTATIONS.md) for detailed annotation documentation.

### AnnotateToolbar

The tool bar `ResourceViewer` composes in annotate mode. **Purely presentational**: each
control reports its chosen value via a callback and the owner (viewer instance or host)
applies it — the bar holds no pref state, emits no bus events, and touches no storage.
Composed for you by `ResourceViewer`; use it directly only for a custom annotate surface.

```tsx
import { AnnotateToolbar, ANNOTATORS, type ClickAction } from '@xynolog/react-ui';
import type { Motivation } from '@xynolog/sdk';

function AnnotateBar() {
  const [selectedMotivation, setSelectedMotivation] = useState<Motivation | null>(null);
  const [selectedClick, setSelectedClick] = useState<ClickAction>('detail');
  const [annotateMode, setAnnotateMode] = useState(true);

  return (
    <AnnotateToolbar
      selectedMotivation={selectedMotivation}   // 'linking' | 'highlighting' | 'assessing' | 'commenting' | 'tagging' | null
      selectedClick={selectedClick}             // 'detail' | 'follow' | 'jsonld' | 'deleting'
      annotateMode={annotateMode}
      annotators={ANNOTATORS}
      onSelectionChange={setSelectedMotivation}
      onClickActionChange={setSelectedClick}
      onModeChange={setAnnotateMode}
    />
  );
}
```

Optional: `parts` (which of the four control groups to render — `'clickAction' | 'mode' | 'selection' | 'shape'`), `compact` (icon-only inline form), `selectedShape` + `onShapeChange`, `mediaType` (gates the shape group), `showDeleteButton`. See the `AnnotateToolbarProps` interface for the rest.

### Annotation Panels

The side-panel renderers for each annotation motivation. **Bring-your-own-session**, like
`ResourceViewer`: every panel takes a `session: XynologSession | null` prop directly — no
`XynologProvider` required — plus the resource's mark unit as `mark: MarkStateUnit | undefined`,
which a panel asks to delegate a job, drop the annotation being composed, or clear an ended
job's display, and the **grouped annotation arrays + UI state** (from `useResourceLoader` /
the page state unit). They render what you pass, send interactions through the session's
client and the mark unit, and follow `browse:click` on its bus for entry focus.
`session={null}` renders inert (display-only), and `mark={undefined}` leaves the delegate,
cancel and dismiss controls inert.

```tsx
import { HighlightPanel, createMarkStateUnit, useResourceLoader, useSessionStateUnit } from '@xynolog/react-ui';

const { annotations } = useResourceLoader(session.client, rId);
// The resource's mark unit, made and disposed with the session (the page unit holds one as `mark`).
const mark = useSessionStateUnit(session, (s) => createMarkStateUnit(s.client, rId));

// One motivation — no session provider, just the session:
<HighlightPanel
  session={session}
  mark={mark}
  resourceId={rId}
  annotations={annotations.highlights}
  pendingAnnotation={null}  // the mark in progress (`MarkStateUnit.pendingAnnotation$`), or null
  job={null}                // the delegated job, as it stands (`MarkStateUnit.job$`), or null
  failure={null}            // why that job is followed no further (`MarkStateUnit.failure$`), or null
  annotateMode
/>
```

Also exported: `CommentsPanel`, `TaggingPanel`, `ReferencesPanel`, `AssessmentPanel`,
`ResourceInfoPanel`, and `UnifiedAnnotationsPanel` (all motivations in one tabbed panel —
additionally takes `annotators`, `Link` + `routes` for its reference-tab links, and
`onOpenResource?` for host-owned navigation when a resolved reference is followed).
Each panel's `Props` interface lists its state inputs. `resourceId` is a `ResourceId`, and
`onOpenResource` is called with one. `JsonLdPanel` is the one exception
that still reads `XynologProvider`; its editor also reads `LineNumbersProvider` and, for
its light or dark theme, `ThemeProvider`.

### Panel Entries

The per-annotation row each panel composes — exported for hosts that build their own list
chrome around the same interaction contract: `HighlightEntry`, `ReferenceEntry`,
`CommentEntry`, `AssessmentEntry`, `TagEntry`. Same bring-your-own-session shape.

```tsx
import { CommentEntry, ReferenceEntry } from '@xynolog/react-ui';

<>
  <CommentEntry session={session} comment={annotation} isFocused={false} />

  <ReferenceEntry
    session={session}
    reference={annotation}
    isFocused={false}
    onOpenResource={(id) => navigate(id)}  // 🔗 opens the resolved resource (host nav)
  />
</>
```

**The shared contract:**
- `session`, the annotation (prop named by motivation: `highlight` / `reference` / `comment` / `assessment` / `tag`), and `isFocused` are required; `isHovered?` pulses the row, `ref?` reaches the row element.
- Click emits `browse:click` via `session.client.browse.click(id)` — the same event `ResourceViewerPage` routes to panel focus, so a host-composed list and any Xynos Logos surface on the same session stay in sync for free.
- Hover (debounced) emits the beckon hover signal that highlights the annotation in an open viewer on the same session.
- The row names the annotation's author. Where somebody else made it, or its maker said what with, a line says so: `Via my-highlighter, with gemma3:27b`.
- `ReferenceEntry` extras: `onOpenResource?` (host navigation when the resolved reference is followed; called with its `ResourceId`), `annotateMode?` (resolve / unlink affordances), `isGenerating?`.

---

## Modals & Overlays

### SessionEndedModal

Displays when the active knowledge base's session ends: its token could not be
renewed (`expired`), or the knowledge base refused the sign-in (`refused`).
Reads `sessionEnded$` from the active session's `SessionSignals`.

```tsx
import { SessionEndedModal } from '@xynolog/react-ui';

<SessionEndedModal />
```

**Features:**
- Says why the session ended, in the person's language (namespace `SessionEndedModal`)
- Offers signing in again, or going home; either acknowledges the signal

### PermissionDeniedModal

Displays when a request is refused for lack of permission. Reads
`permissionDenied$` from the active session's `SessionSignals`.

```tsx
import { PermissionDeniedModal } from '@xynolog/react-ui';

<PermissionDeniedModal />
```

**Features:**
- Its own copy in the person's language (namespace `PermissionDeniedModal`)
- Beneath it, the refusal's own message, unaltered and marked as the knowledge base's
- Offers going back, going home, or switching account

### KbIdentityConflictModal

Displays when a different knowledge base answers at the address of one the person
registered. Reads `kbIdentityConflict$` from the active session's `SessionSignals`.

```tsx
import { KbIdentityConflictModal } from '@xynolog/react-ui';

<KbIdentityConflictModal />
```

**Features:**
- Shows both identities in full, the one registered and the one that answered
- Says what was cleared, the entry's open tabs and last position, and that the entry itself is unchanged, in the person's language (namespace `KbIdentityConflictModal`)
- Offers the knowledge base panel, by emitting `panel:open`, or dismissing; either acknowledges the signal

### KeyboardShortcutsHelpModal

Displays keyboard shortcuts help.

```tsx
import { KeyboardShortcutsHelpModal } from '@xynolog/react-ui';

const [showHelp, setShowHelp] = useState(false);

<KeyboardShortcutsHelpModal
  isOpen={showHelp}
  onClose={() => setShowHelp(false)}
/>
```

---

## UI Elements

### Toolbar

The panel-switcher rail — toggles the resource side panels (annotations, info, history,
json-ld, collaboration, knowledge-base, user, settings). Not a generic container.

```tsx
import { Toolbar } from '@xynolog/react-ui';

<Toolbar
  context="document"        // 'document' | 'simple'
  activePanel={null}        // the open panel key, or null
  isArchived={false}
/>
```

### Toast

Toast notification system.

```tsx
import { ToastProvider, useToast } from '@xynolog/react-ui';

// In providers
<ToastProvider>{children}</ToastProvider>

// In components
function MyComponent() {
  const toast = useToast();

  const handleSave = () => {
    toast.showSuccess('Saved successfully');
    // or
    toast.showError('Save failed');
    // or
    toast.showInfo('Processing...');
  };
}
```

### LiveRegion

Accessibility live region for announcements.

```tsx
import { LiveRegionProvider, useLiveRegion } from '@xynolog/react-ui';

// In providers
<LiveRegionProvider>{children}</LiveRegionProvider>

// In components
function MyComponent() {
  const { announce } = useLiveRegion();

  const handleAction = () => {
    announce('Action completed');
  };
}
```

---

## Session Components

### SessionTimer

Displays time until session expires.

```tsx
import { SessionTimer } from '@xynolog/react-ui';

<SessionTimer />
```

### SessionExpiryBanner

Warning banner before session expires.

```tsx
import { SessionExpiryBanner } from '@xynolog/react-ui';

<SessionExpiryBanner />
```

**Features:**
- Shows 5 minutes before expiration
- Auto-dismisses when session is refreshed
- Accessible announcements

### UserMenuSkeleton

Loading skeleton for user menu.

```tsx
import { UserMenuSkeleton } from '@xynolog/react-ui';

<UserMenuSkeleton />
```

---

## Accessibility Components

### SkipLinks

The skip link for keyboard users. Takes no props — it renders one link, which lands on
`MainContent`. Its text is its own copy in the person's language (namespace `SkipLinks`):
"Skip to main content" in English. Mount it once, ahead of your routes and inside your
`TranslationProvider`.

```tsx
import { SkipLinks } from '@xynolog/react-ui';

<SkipLinks />
```

### MainContent

The page's `<main>` landmark, and the element the skip link lands on. Takes the props of
`<main>`, less `id` and `tabIndex`, which are its own.

```tsx
import { MainContent } from '@xynolog/react-ui';

<MainContent className="page-body">{children}</MainContent>
```

---

## Branding Components

### XynologBranding

Xynos Logos logo + tagline. Takes a translation function `t` for the tagline text.

```tsx
import { XynologBranding } from '@xynolog/react-ui';

<XynologBranding t={t} size="lg" showTagline />
```

`size` is `'sm' | 'md' | 'lg' | 'xl'`; also optional: `showTagline`, `animated`, `compactTagline`, `className`.

---

## Utility Components

### ErrorBoundary

React error boundary for graceful error handling.

```tsx
import { ErrorBoundary } from '@xynolog/react-ui';

<ErrorBoundary fallback={(error, reset) => <button onClick={reset}>{error.message}. Try again</button>}>
  {children}
</ErrorBoundary>
```

`fallback?` is a function of the error and a `reset`; without it the boundary renders its own
notice.

### CodeMirrorRenderer

CodeMirror-based renderer for text/markdown content with the annotation overlay (used internally
by `BrowseView` / `AnnotateView`). Editability is controlled by `editable` (not `readOnly`), and
it always renders markdown — there is no `language` prop.

```tsx
import { CodeMirrorRenderer } from '@xynolog/react-ui';

<CodeMirrorRenderer content={content} editable={false} showLineNumbers hoverDelayMs={200} />
```

`content` and `hoverDelayMs` are required; also optional: `segments`, `onChange`, `session`, `sparkleAnnotationIds`, `hoveredAnnotationId`, `scrollToAnnotationId`, `sourceView`, `enableWidgets`, `getTargetResourceName`, `generatingReferenceId`.

### StatusDisplay

Renders the gateway-connection / auth health indicator. Takes the host's current auth flags
(not a free-form status/message); each defaults to `false`.

```tsx
import { StatusDisplay } from '@xynolog/react-ui';

function Status({ isFullyAuthed, tokenValid }: { isFullyAuthed: boolean; tokenValid: boolean }) {
  return <StatusDisplay isAuthenticated={isAuthenticated} isFullyAuthenticated={isFullyAuthed} hasValidGatewayToken={tokenValid} />;
}
```

### ResourceTagsInline

Renders a resource's tags inline (read-only display).

```tsx
import { ResourceTagsInline } from '@xynolog/react-ui';

<ResourceTagsInline resourceId={rId} tags={['important', 'review']} isEditing={false} onUpdate={async () => {}} />
```

---

## Component Patterns

### With Translations

All components use the translation system:

```tsx
import { useTranslations } from '@xynolog/react-ui';

function MyComponent() {
  const t = useTranslations('MyComponent');

  return <button>{t('save')}</button>;
}
```

### With Routing

Components that render a link take the host's `Link` and `routes` as props (see
[ROUTING.md](ROUTING.md)):

```tsx
import type { ResourceId } from '@xynolog/core';
import type { LinkComponentProps, RouteBuilder } from '@xynolog/react-ui';

function MyComponent({ Link, routes, resourceId }: { Link: React.ComponentType<LinkComponentProps>; routes: RouteBuilder; resourceId: ResourceId }) {
  return <Link href={routes.resourceDetail(resourceId)}>Open</Link>;
}
```

### With API Data

Components fetch data by observing the SDK's live queries:

```tsx
import { useXynolog, useObservable } from '@xynolog/react-ui';

function MyComponent() {
  const client = useObservable(useXynolog().activeSession$)?.client;
  // Emissions are CacheState<ListResourcesResponse>: pending → ready | failed.
  const state = useObservable(client?.browse.resources());

  if (!state || state.status === 'pending') return <p>Loading…</p>;
  if (state.status === 'failed') return <p role="alert">{state.error.message}</p>;

  return <ul>{state.value.resources.map((r) => <li key={r['@id']}>{r.name}</li>)}</ul>;
}
```

## Styling

Components ship plain CSS: `xynolog-`-prefixed BEM classes, data attributes, and CSS custom
properties — no utility framework. A component that takes `className` adds it beside its own
classes:

```tsx
<NavigationMenu Link={Link} routes={routes} t={t} className="custom-nav" />
```

Theme through the CSS custom properties (`@xynolog/react-ui/styles/variables.css`); see
[STYLES.md](STYLES.md).

## Accessibility

All components follow WCAG 2.1 AA guidelines:

- ✅ Keyboard navigation
- ✅ Screen reader support
- ✅ Focus management
- ✅ ARIA labels and roles
- ✅ Color contrast compliance

Test with `jest-axe` (see [TESTING.md](TESTING.md#testing-accessibility) for its types):

```tsx
import { render } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';

expect.extend(toHaveNoViolations);

it('should have no accessibility violations', async () => {
  const { container } = render(<NavigationMenu Link={Link} routes={routes} t={t} />);
  const results = await axe(container);
  expect(results).toHaveNoViolations();
});
```

## See Also

- [SESSION.md](SESSION.md) - Context providers for components
- [API-INTEGRATION.md](API-INTEGRATION.md) - API hooks used by components
- [INTERNATIONALIZATION.md](INTERNATIONALIZATION.md) - Translation usage
- [ROUTING.md](ROUTING.md) - Navigation in components
- [ANNOTATIONS.md](ANNOTATIONS.md) - Annotation components
- [TESTING.md](TESTING.md) - Testing components
