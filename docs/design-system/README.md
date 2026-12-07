# Tracker — Plan de mission

L'interface de Tracker se lit comme un plan d'ingénieur : bleu cyanotype la nuit (thème par défaut), papier de mission le jour, sur une trame millimétrée de 24 px. Titres condensés en capitales, données en machine à écrire, badges en tampons, angles droits.

- `tokens.json` : source de vérité des couleurs, de la typographie et des tailles. `web/src/design/tokens.json` en est une copie, vérifiée par un test.
- `mockups/` : maquettes d'origine. `V3Systeme.dc.html` montre les fondations, `V3Timeline.dc.html` contient toutes les pages. Les textes y sont en français, l'application est en anglais.
- `assets/logos/` : l'orbite de Tracker, pour fonds clairs et sombres.
- `/theme-test` dans l'application : couleurs, styles de texte et tampons dans les deux thèmes.

## Couleur

- `now` (orange) marque le présent et la sélection : aiguille, onglet actif, ligne ouverte, jour courant. En texte, on utilise `now-text`.
- `action` est le seul aplat de bouton et de page active.
- Chaque type d'événement a son icône et sa couleur `type-*`. Dans un graphique, sa série est `chart-1` à `chart-5`.
- `critical` et `impact` signalent ce qui touche les utilisateurs, une P1 ou un chevauchement (hachures `bg-hatch`).
- Aucune couleur en dur, sauf les logos de langages et les icônes des fournisseurs cloud.
- Le texte tient 4,5:1 sur ses fonds. `muted`, `type-*` et `status-*` ont été ajustés par rapport aux maquettes pour cela.

## Tampons

Un badge est un `Stamp` de 22 px, en mono et en capitales (`web/src/components/event/Stamps.tsx`).

| Famille | Statuts de l'API |
| --- | --- |
| plan | `planned`, `waiting_approval` |
| run | `start`, `in_progress`, `open` |
| ok | `success`, `done`, `close` |
| warn | `warning` |
| fail | `failure`, `error` |
| info | tout le reste |

Dans une liste, seules la production et les priorités P1 et P2 sont tamponnées (`quiet`) : le reste s'écrit en texte simple.

## Typographie

Archivo condensé (`text-display-*`) pour les titres et les grands chiffres, Hanken Grotesk pour le texte, Space Mono pour les heures, les durées, les versions, les compteurs et les libellés (`text-label`).

## Composants

- `Panel`, `MetricTile`, `Segmented`, `ViewTabs`, `EmptyState` : `components/ui/panel.tsx`.
- `DataTable`, `SearchField` : `components/ui/data-table.tsx`. `Menu` : `components/ui/menu.tsx`.
- `EventTable`, `EventLines`, `FilterBar`, `EventSheet` : `components/event/`. Les filtres vivent dans l'URL.
- Une fiche événement s'ouvre avec `useEventSheet().openEvent(event, list)`.

Filets plutôt qu'ombres : seuls les menus, dialogues et volets en portent une. Les animations s'arrêtent avec `prefers-reduced-motion`. Interface en anglais, sans emoji.
