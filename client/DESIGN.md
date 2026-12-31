# Fundleaf mobile interface

Fundleaf helps people see where their monthly income went, find individual transactions, and plan what they can still spend. The interface pairs quiet, instrument-like typography with a cash flow diagram that ties the monthly numbers together.

## Color and type

Profile → Appearance offers System, Light, and Dark previews. System follows the device appearance. Cobalt, Iris, and Fern are independent accent choices with swatches for both appearances. Positive income, warning, and danger colors keep the same meanings.

| Role            | Light     | Dark      |
| --------------- | --------- | --------- |
| Canvas          | `#F5F6FA` | `#141416` |
| Primary surface | `#FFFFFF` | `#1C1D21` |
| Main text       | `#171B2A` | `#F5F5FA` |
| Secondary text  | `#565E72` | `#B4B5C1` |
| Cobalt accent   | `#2948CB` | `#AABFFF` |
| Iris accent     | `#6541AC` | `#D7BDFF` |
| Fern accent     | `#146653` | `#93DECA` |
| Danger          | `#AA3449` | `#FFADB8` |

`constants/ThemePalettes.ts` owns these roles, including the corresponding on-accent, selected, and statement colors. Keep accent color in the spending ribbon, primary actions, and selection. Let neutral surfaces, alignment, and typography distinguish other content. Normal text pairs pass 4.5:1 contrast across all six appearance and accent combinations.

DM Sans semibold sets the screen headings and large totals. System text supplies labels, reading copy, and controls. Ledgers use tabular digits and right-align amounts. Protect full values at large text sizes and keep source-currency details below the converted amount.

Use 20 dp page gutters, a 4 dp spacing grid, 48 dp touch targets, and hairlines to separate dense rows. Shapes are 14 dp for fields and buttons, 22 dp for cards, and 28 dp for sheets. The floating navigation uses a pill and a single moving selection marker.

## Screen and interaction decisions

- Home leads with the amount left after spending and identifies the income basis. When income is unavailable, the headline reports net spending or net credits. The compact cash flow ribbons retain tap selection. Monthly details show signed daily spending and the category breakdown. The budget preview separates spending outside set limits and surfaces overspent categories. A near-term estimated bill appears above recent transactions only in the current month.
- The same reporting-month button opens a sheet on all three financial screens. The sheet supports previous/next, jump to current month, and swipe. A swipe commits the reporting period after settling.
- Transaction search and creation share one row, with filters alongside the ledger. The category picker uses categories from transactions in the selected reporting month. Keep the virtualized list and original-currency references.
- Budgets and Home use the same totals for spending within set limits and outside them. The Categories section surfaces every overspent category ahead of others. Forms identify the reporting month, and Month setup validates each selected limit before applying the batch.
- Profile groups appearance and the color scheme separately from reporting currency and bank settings.
- Finance Buddy keeps the composer below the conversation and above the keyboard. The header opens Profile → Finance Buddy, which groups providers by whether they need an API key. Cloud connections have separate credential and model sheets, a visible sharing switch and collapsed privacy details. On-device mode shows installation, progress and local summary controls in place. The conversation follows new text only while the reader is near the bottom.

## Motion

| Before                                                    | After                                                      | Reason                                                              |
| --------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------- |
| Selected tab grows and moves adjacent tabs                | Fixed touch targets with one 195 ms translated indicator   | Keeps the entire navigation predictable during repeated tab changes |
| Button feedback relies on opacity                         | A short, interruptible 0.97-scale press and 150 ms release | Confirms the touch while keeping the action immediate               |
| Swipe-to-delete animates the icon through legacy Animated | The native Reanimated gesture moves the row                | Keeps row movement responsive while the ledger renders              |
| Sheet physics vary with platform defaults                 | One damped, non-bouncing spring with system reduced motion | Gives the sheet a consistent response to release and dismissal      |

`constants/Motion.ts` owns interaction timings. A tap traces the selected cash flow ribbon in 390 ms. Changing the palette sends a 420 ms circular ripple from the top-right corner to the bottom-left corner. With system reduced motion, skip the ripple and button scale, snap the tab indicator, and disable sheet travel. Preserve keyboard, safe-area, back, and unsaved-draft behavior.

Busy states use `FundleafLoader`, which defaults to scaling circles and displays a static graphic under reduced motion. Set `DEFAULT_LOADER` in `components/brand/FundleafLoader.tsx` to switch the app-wide default. Use the optional `variant` prop to select a graphic for an individual loading state.
