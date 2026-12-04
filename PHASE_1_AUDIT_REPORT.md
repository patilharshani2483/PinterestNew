# Phase 1 audit

Written before any fixes. Our app was measured in Chrome (production build) at 1920, 1440, 1024, 768, 390 and 360px. Pinterest was measured on its public, signed-out pages (search results, Explore, pin page, mobile Explore). Its signed-in home feed, hover overlays and sidebar were not visible, so those could not be compared directly.

## 1. Working features

Confirmed by the existing browser suite (22 flows) and 19 API tests: masonry feed, infinite scroll, pin overlay and direct URLs, back/forward and scroll restore, search, save/unsave/undo, boards, share, download, hide, notifications, messages, follow, lightbox, owner mode, publish/edit/delete, mobile sheets. No horizontal overflow, broken image ratios or covered header controls on 13 routes at six widths. No console errors.

## 2. Incomplete features

| ID | Finding |
| --- | --- |
| I1 | Create form loses everything typed if you leave the page |
| I2 | Touch: no long-press menu on pins |
| I3 | Uploads are sent at original size, so a 10 MB photo is served as is |

## 3. Broken features

| ID | Finding | Evidence |
| --- | --- | --- |
| B1 | Edit Profile modal opens with its top cut off | `y = -36` at 1440, 1024, 390, 360 |
| B2 | Explore jumps while loading | Layout shift 0.35 at 1920, 0.38 at 1440 (good is under 0.1) |
| B3 | Pin page at 768px squeezes the board picker to "Pr..." | Screenshot |

## 4. Visual inconsistencies

| ID | Area | Pinterest (measured) | Ours |
| --- | --- | --- | --- |
| V1 | Buttons | 16px radius | Full pills |
| V2 | Icon buttons | 16px rounded squares | Circles |
| V3 | Greys | Warm: `#E5E5E0` fill, `#62625B` subtle, `#91918C` outline | Neutral `#F1F1F1`, `#5F5F5F`, `#DADADA` |
| V4 | Text | `#211922` | `#111111` |
| V5 | Search bar | 24px radius, `#E5E5E0` | 16px, `#F1F1F1` |
| V6 | Filter chips | 48px tall, pastel fill, thumbnail | 44px, grey, text only |
| V7 | Columns at 1024px | 4 at 234px | 3 at 291px |
| V8 | Feed gutter | 20px | 16px |
| V9 | Feed cards | No creator row | Same creator repeated on every card |
| V10 | Pin page | Bordered card, related pins flow beside and below | Centred shadow card, related only below |
| V11 | Headings | 36px, weight 700 | Weight 600 |
| V12 | Mobile nav | Icons only, bordered header | Labels, no border |
| V13 | Mobile Explore | One column of 280px tiles, 32px radius | Two small columns |

## 5. Missing functionality and performance gaps

| ID | Finding |
| --- | --- |
| M1 | No responsive images: every card downloads the 800px+ file (Pinterest serves 236/474/736) |
| M2 | Each card mounts its full hover overlay, menus and portals up front: 1,517 DOM nodes for 33 cards |
| M3 | Every card re-renders its overlay on any save: 67 ms click-to-frame at 4x CPU slowdown |
| M4 | Explore sections have no loading placeholders |

## Corrections made while fixing

- B1: the cause was focus scrolling the modal on open, not its centring. The top could be reached by scrolling back up.
- M3: the 67 ms figure was a single noisy sample. Repeated runs showed saves were already fast (about 3 ms of script at 4x slowdown), so this was not a real problem.
