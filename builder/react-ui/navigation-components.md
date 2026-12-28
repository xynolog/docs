# Navigation Components

The sidebar and menu navigation in `@xynolog/react-ui`. None of these components imports a router
or an icon library: the host passes its `Link` (see [ROUTING.md](ROUTING.md)) and its icons as
props, and the components report what the user did as events on the bus.

| Component | Renders |
|---|---|
| `CollapsibleResourceNavigation` | A sidebar of fixed items followed by one tab per open resource, reorderable by drag or keyboard |
| `SortableResourceTab` | One open-resource tab; `CollapsibleResourceNavigation` renders these |
| `NavigationMenu` | The link to the knowledge page, for a header dropdown or a sidebar |
| `ObservableLink` | A plain anchor that emits `nav:link-clicked` when clicked |

## CollapsibleResourceNavigation

Props: `CollapsibleResourceNavigationProps`. The resources are the session's open resources
(`OpenResource` from `@xynolog/sdk`); `getResourceHref` turns a resource id into its path, which
is usually `routes.resourceDetail`.

```tsx
import { CollapsibleResourceNavigation } from '@xynolog/react-ui';
import { Bars3Icon, ChevronLeftIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';

<CollapsibleResourceNavigation
  fixedItems={[{ name: 'Discover', href: '/know/discover', icon: MagnifyingGlassIcon }]}
  resources={openResources}
  isCollapsed={isCollapsed}
  currentPath={pathname}
  Link={Link}
  getResourceHref={routes.resourceDetail}
  onNavigate={navigate}
  translations={{ title: 'Knowledge' }}
  icons={{ chevronLeft: ChevronLeftIcon, bars: Bars3Icon }}
/>
```

It changes nothing itself. Reordering emits `tabs:reorder`, closing a tab emits `tabs:close`, and
the collapse control emits `shell:sidebar-toggle`; the host's state follows those events. Closing
the tab that is showing calls `onNavigate` with the first fixed item's `href`, so the page does
not stay on a resource that is no longer open.

`navigationMenu`, when given, renders in a dropdown under the header and receives a function that
closes it.

## NavigationMenu

Takes `Link`, `routes` and a translate function `t`, and renders one link, with the text
`t('know')`, to `routes.knowledge()`, or to `/know` when `routes` lacks it. Where `currentPath`
is that page or one under it, the link has `aria-current="page"`. `onItemClick` runs when the
link is clicked, which a dropdown uses to close itself.

## ObservableLink

Props: `ObservableLinkProps`, an anchor's attributes plus an optional `label`. It renders an
`<a>`, not the host's `Link`, and emits `nav:link-clicked` with the `href` and `label` before the
browser follows it.

## Styling

Each component's classes are defined beside it: `CollapsibleResourceNavigation.css`,
`NavigationMenu.css` and `NavigationTabs.css` in sdk's
`typescript/react-ui/src/components/navigation/`.
