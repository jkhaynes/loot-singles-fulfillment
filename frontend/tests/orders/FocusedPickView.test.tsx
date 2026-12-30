import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { FocusedPickView } from '../../src/features/orders/FocusedPickView'
import { groupOrderLines } from '../../src/features/orders/orderGrouping'
import type { OrderLineDetail, PickingIssueDetail } from '../../src/features/orders/ordersApi'
import { buildIssueLine, buildLine, buildOrder } from '../support/orderBuilders'

/** Keeps the report being written, as the order page does. */
function View(props: Parameters<typeof FocusedPickView>[0]) {
  const [openReport, setOpenReport] = useState(props.openReport)
  return <FocusedPickView {...props} openReport={openReport} onReportChange={setOpenReport} />
}

function renderView(
  lines: OrderLineDetail[],
  overrides: Partial<Parameters<typeof FocusedPickView>[0]> = {},
) {
  const props = {
    order: buildOrder({ lines }),
    groups: groupOrderLines(lines),
    savingLineIds: new Set<number>(),
    isFinishing: false,
    onPicked: vi.fn(),
    onUndoPick: vi.fn(),
    undoingLineId: null,
    onReportIssue: vi.fn(),
    openReport: null,
    onReportChange: vi.fn(),
    onCompleted: vi.fn(),
    initialLineId: null,
    onLineChange: vi.fn(),
    onOpenImage: vi.fn(),
    finishError: null,
    releaseError: null,
    onErrorLeft: vi.fn(),
    failedSaves: new Map(),
    onFailureSeen: vi.fn(),
    isReleasing: false,
    onRelease: vi.fn(),
    labelButton: null,
    ...overrides,
  }

  return { props, ...render(<View {...props} />, { wrapper: MemoryRouter }) }
}

/** Three cards in one box, so navigation can be exercised without crossing a boundary. */
function oneBox() {
  return [
    buildLine({ set: 'Alpha', productName: 'First Card' }),
    buildLine({ set: 'Alpha', productName: 'Second Card' }),
    buildLine({ set: 'Alpha', productName: 'Third Card' }),
  ]
}

const next = () => screen.getByRole('button', { name: /^(Skip|Next|Review)$/ })
const previous = () => screen.getByRole('button', { name: 'Back', exact: true })
const pickedButton = () => screen.getByRole('button', { name: /^picked|^pulled all/i })

describe('FocusedPickView — one card at a time', () => {
  it('shows the current card and not the others', () => {
    renderView(oneBox())

    expect(screen.getByRole('heading', { name: 'First Card' })).toBeInTheDocument()
    expect(screen.queryByText('Second Card')).not.toBeInTheDocument()
  })

  it('names the set and how many cards to pull from it, counting every copy', () => {
    const lines = oneBox()
    renderView([{ ...lines[0], quantity: 3 }, ...lines.slice(1), buildLine({ set: 'Beta' })])

    expect(screen.getByRole('heading', { name: 'Alpha', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('5 cards')).toBeInTheDocument()
  })

  it('says "1 card" for a set of one', () => {
    renderView([buildLine({ set: 'Alpha' }), buildLine({ set: 'Beta' })])

    expect(screen.getByText('1 card')).toBeInTheDocument()
  })
})

// FR-011. Asserted positively — no request issued, no outcome changed. "No error appeared"
// would pass against a component that recorded silently.
describe('FocusedPickView — moving records nothing', () => {
  it('issues no request while moving forward', async () => {
    const user = userEvent.setup()
    const { props } = renderView(oneBox())

    await user.click(next())
    await user.click(next())

    expect(screen.getByRole('heading', { name: 'Third Card' })).toBeInTheDocument()
    expect(props.onPicked).not.toHaveBeenCalled()
    expect(props.onReportIssue).not.toHaveBeenCalled()
  })

  it('leaves every card unresolved after a full pass', async () => {
    const user = userEvent.setup()
    const lines = oneBox()
    const { props } = renderView(lines)

    await user.click(next())
    await user.click(next())
    await user.click(previous())
    await user.click(previous())

    expect(lines.every((line) => line.pickOutcome === null)).toBe(true)
    expect(props.onPicked).not.toHaveBeenCalled()
  })

  it('still offers to record a card the picker passed over', async () => {
    const user = userEvent.setup()
    renderView(oneBox())

    await user.click(next())
    await user.click(previous())

    expect(pickedButton()).toBeEnabled()
    expect(pickedButton()).toHaveAttribute('aria-pressed', 'false')
  })
})

// FR-019a. The defect this screen was rebuilt to fix.
describe('FocusedPickView — moving is never blocked', () => {
  function singleCardBoxes() {
    return ['Alpha', 'Beta', 'Gamma'].map((set) => buildLine({ set, productName: `Card ${set}` }))
  }

  it('crosses into the next box with the current one unresolved', async () => {
    const user = userEvent.setup()
    renderView(singleCardBoxes())

    await user.click(next())

    expect(screen.getByRole('heading', { name: 'Card Beta' })).toBeInTheDocument()
  })

  it('walks single-card boxes end to end with nothing resolved', async () => {
    const user = userEvent.setup()
    renderView(singleCardBoxes())

    await user.click(next())
    await user.click(next())

    expect(screen.getByRole('heading', { name: 'Card Gamma' })).toBeInTheDocument()
  })

  it('announces a new box on the card rather than on a screen of its own', async () => {
    const user = userEvent.setup()
    renderView(singleCardBoxes())

    await user.click(next())

    // The card is still there — this is a band, not an interstitial.
    expect(screen.getByRole('heading', { name: 'Card Beta' })).toBeInTheDocument()
    expect(screen.getByText('New set · 1 card')).toBeInTheDocument()
  })

  it('announces a set entered by going back, until the picker leaves the card', async () => {
    renderView([...oneBox().slice(0, 2), buildLine({ set: 'Beta' })])
    await userEvent.click(next())
    await userEvent.click(next())

    await userEvent.click(previous())
    expect(screen.getByText('New set · 2 cards')).toBeInTheDocument()

    await userEvent.click(previous())
    expect(screen.getByText('2 cards')).toBeInTheDocument()
  })
})

describe('FocusedPickView — reachable without swiping', () => {
  it('reaches every card using the on-screen controls alone', async () => {
    const user = userEvent.setup()
    renderView(oneBox())

    const seen = [screen.getByRole('heading', { level: 2 }).textContent]
    await user.click(next())
    seen.push(screen.getByRole('heading', { level: 2 }).textContent)
    await user.click(next())
    seen.push(screen.getByRole('heading', { level: 2 }).textContent)

    expect(seen).toEqual(['First Card', 'Second Card', 'Third Card'])
  })

  it('disables going back from the first card rather than hiding the control', () => {
    renderView(oneBox())

    expect(previous()).toBeDisabled()
  })
})

describe('FocusedPickView — recording is explicit', () => {
  it('records a pick for the current card only', async () => {
    const user = userEvent.setup()
    const lines = oneBox()
    const { props } = renderView(lines)

    await user.click(next())
    await user.click(pickedButton())

    expect(props.onPicked).toHaveBeenCalledTimes(1)
    expect(props.onPicked).toHaveBeenCalledWith(lines[1].id)
  })

  it('confirms visibly once recorded', () => {
    renderView([buildLine({ set: 'Alpha', productName: 'Done', pickOutcome: 'picked' })])

    expect(screen.getByRole('button', { name: 'Picked ✓' })).toBeInTheDocument()
  })

  it('says it is saving while the request is in flight', () => {
    const lines = oneBox()
    renderView(lines, { savingLineIds: new Set([lines[0].id]) })

    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
  })

  it('reports an issue against the current card', async () => {
    const user = userEvent.setup()
    const lines = oneBox()
    const { props } = renderView(lines)

    await user.click(screen.getByRole('button', { name: /report issue/i }))
    await user.click(screen.getByRole('button', { name: /submit issue/i }))

    expect(props.onReportIssue).toHaveBeenCalledTimes(1)
    expect(props.onReportIssue.mock.calls[0][0]).toBe(lines[0].id)
  })
})

// PRD §5.3, §15 — the costliest picking error in the shop.
describe('FocusedPickView — quantity', () => {
  it('states a quantity greater than one loudly, in words and figures', () => {
    renderView([buildLine({ set: 'Alpha', quantity: 3 })])

    expect(screen.getByText('Pull 3 copies')).toHaveAttribute('data-emphasis', 'high')
  })

  it('carries the count into the button label', () => {
    renderView([buildLine({ set: 'Alpha', quantity: 3 })])

    expect(screen.getByRole('button', { name: 'Pulled all 3' })).toBeInTheDocument()
  })

  it('says nothing about quantity for a single copy', () => {
    renderView([buildLine({ set: 'Alpha', quantity: 1 })])

    // Printing "1" on every card would train the picker to ignore the element that matters
    // when it says 3.
    expect(screen.queryByText(/^Pull/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Picked' })).toBeInTheDocument()
  })
})

describe('FocusedPickView — card identity', () => {
  it('shows the number, its set size, the variant and the condition, and no rarity', () => {
    renderView([
      buildLine({
        set: 'Alpha',
        collectorNumber: '#067/086',
        variant: 'Holofoil',
        condition: 'Near Mint',
        rarity: 'Double Rare',
      }),
    ])

    const card = screen.getByRole('article')
    expect(within(card).getByText('#067')).toBeInTheDocument()
    expect(within(card).getByText('of 086')).toBeInTheDocument()
    // The one fact the artwork cannot carry (PRD §16).
    expect(within(card).getByText('Holofoil')).toBeInTheDocument()
    expect(within(card).getByText('Near Mint')).toBeInTheDocument()
    expect(within(card).queryByText(/Double Rare/)).not.toBeInTheDocument()
  })

  it('omits the variant when the line has none', () => {
    renderView([buildLine({ set: 'Alpha', variant: null })])

    expect(screen.queryByText('Holofoil')).not.toBeInTheDocument()
  })

  it.each([
    ['Hollow Wurm (0714)', '#714', 'Hollow Wurm'],
    ['Glimmerfox ex (219)', '#219/191', 'Glimmerfox ex'],
    ['Hollow Wurm (0715)', '#714', 'Hollow Wurm (0715)'],
    ['Hollow Wurm (0714)', null, 'Hollow Wurm (0714)'],
    ['Lantern (Borderless)', '#482', 'Lantern (Borderless)'],
    ['Dusk Courier (12)', '#12a', 'Dusk Courier (12)'],
  ])('names %s with number %s as "%s"', (productName, collectorNumber, shown) => {
    renderView([buildLine({ productName, collectorNumber })])

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(shown)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(shown)
  })

  it('shows no image rather than a wrong one when none resolved', () => {
    renderView([buildLine({ set: 'Alpha', imageUrl: null })])

    expect(screen.getByText('No image')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /larger/ })).not.toBeInTheDocument()
  })
})

// 027: where the main button leads, said before it is pressed.
describe('FocusedPickView — what comes next', () => {
  const comingNext = () => screen.getByText('Next', { selector: 'b' }).parentElement

  it('names the next card of the same set', () => {
    renderView(oneBox())
    expect(comingNext()).toHaveTextContent('Same set · Second Card')
  })

  it('names the next set, without a number the card repeats', () => {
    renderView([
      buildLine({ set: 'Alpha' }),
      buildLine({ set: 'Beta', productName: 'Hollow Wurm (0714)', collectorNumber: '#714' }),
    ])
    expect(comingNext()).toHaveTextContent(/New set: Beta · Hollow Wurm$/)
  })

  it('says the review comes after the last card', () => {
    renderView([buildLine()])
    expect(comingNext()).toHaveTextContent('Review the order')
  })

  it('passes over cards already picked, as the main button does', () => {
    const [first, second, third] = oneBox()
    renderView([first, { ...second, pickOutcome: 'picked' }, third])
    expect(comingNext()).toHaveTextContent('Same set · Third Card')
  })

  it('names the very next card on a reported one, as its button does', () => {
    renderView([
      buildIssueLine({ set: 'Alpha' }),
      buildLine({ set: 'Alpha', productName: 'Done', pickOutcome: 'picked' }),
    ])
    expect(comingNext()).toHaveTextContent('Same set · Done')
  })
})

describe('FocusedPickView — the buttons under the main one', () => {
  it('reads Skip on an open card, Next on a resolved one and Review on the last', async () => {
    renderView([
      buildLine({ set: 'Alpha' }),
      buildIssueLine({ set: 'Alpha' }),
      buildLine({ set: 'Alpha' }),
    ])

    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await userEvent.click(screen.getByRole('button', { name: 'Review' }))

    expect(screen.getByRole('region', { name: 'Final review' })).toBeInTheDocument()
  })
})

describe('FocusedPickView — card image', () => {
  it('asks TCGplayer for a sharp rendition of an API line thumbnail', () => {
    renderView([
      buildLine({
        set: 'Alpha',
        productName: 'Api Card',
        imageUrl: 'https://tcgplayer-cdn.tcgplayer.com/product/900001_75w.jpg',
      }),
    ])

    const image = screen.getByRole('img', { name: 'Api Card' })
    expect(image).toHaveAttribute(
      'src',
      'https://tcgplayer-cdn.tcgplayer.com/product/900001_400w.jpg',
    )
    expect(image).toHaveAttribute(
      'srcset',
      'https://tcgplayer-cdn.tcgplayer.com/product/900001_400w.jpg 400w, https://tcgplayer-cdn.tcgplayer.com/product/900001_in_1000x1000.jpg 1000w',
    )
    expect(image).toHaveAttribute('sizes')
  })

  it('falls back to the stored thumbnail, then to no image, when loading fails', () => {
    const thumbnail = 'https://tcgplayer-cdn.tcgplayer.com/product/900001_75w.jpg'
    renderView([buildLine({ set: 'Alpha', productName: 'Api Card', imageUrl: thumbnail })])

    fireEvent.error(screen.getByRole('img', { name: 'Api Card' }))
    expect(screen.getByRole('img', { name: 'Api Card' })).toHaveAttribute('src', thumbnail)
    expect(screen.getByRole('img', { name: 'Api Card' })).not.toHaveAttribute('srcset')

    fireEvent.error(screen.getByRole('img', { name: 'Api Card' }))
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByText('No image')).toBeInTheDocument()
  })

  it('shows any other image exactly as stored', () => {
    renderView([
      buildLine({
        set: 'Alpha',
        productName: 'Pdf Card',
        imageUrl: 'https://cards.scryfall.io/large/front/a/b/ab12.jpg',
      }),
    ])

    const image = screen.getByRole('img', { name: 'Pdf Card' })
    expect(image).toHaveAttribute('src', 'https://cards.scryfall.io/large/front/a/b/ab12.jpg')
    expect(image).not.toHaveAttribute('srcset')
  })
})

describe('FocusedPickView — the final review', () => {
  it('opens past the last card, listing every product', async () => {
    const user = userEvent.setup()
    renderView([
      buildLine({ set: 'Alpha', productName: 'Pulled', quantity: 2, pickOutcome: 'picked' }),
      buildLine({ set: 'Beta', productName: 'Left Open' }),
    ])

    await user.click(next())
    await user.click(next())

    expect(screen.getByText(/count the sleeve/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Pulled/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Left Open/i })).toBeInTheDocument()
  })

  it('jumps back to a card from the review and carries on', async () => {
    const user = userEvent.setup()
    renderView([
      buildLine({ set: 'Alpha', productName: 'Left Open' }),
      buildLine({ set: 'Beta', productName: 'Done', pickOutcome: 'picked' }),
    ])

    await user.click(next())
    await user.click(next())
    await user.click(screen.getByRole('button', { name: /Left Open/i }))

    expect(screen.getByRole('heading', { name: 'Left Open', level: 2 })).toBeInTheDocument()
  })

  it('completes only on a deliberate press, recording nothing', async () => {
    const user = userEvent.setup()
    const onCompleted = vi.fn()
    const lines = [buildLine({ set: 'Alpha', productName: 'Left Open' })]
    const { props } = renderView(lines, { onCompleted })

    await user.click(next())
    await user.click(screen.getByRole('button', { name: /finish picking/i }))

    expect(onCompleted).toHaveBeenCalledTimes(1)
    expect(props.onPicked).not.toHaveBeenCalled()
    expect(lines[0].pickOutcome).toBeNull()
  })

  it('returns to the cards without completing', async () => {
    const user = userEvent.setup()
    const onCompleted = vi.fn()
    renderView([buildLine({ set: 'Alpha', productName: 'Only One' })], { onCompleted })

    await user.click(next())
    await user.click(screen.getByRole('button', { name: /back to the cards/i }))

    expect(screen.getByRole('heading', { name: 'Only One', level: 2 })).toBeInTheDocument()
    expect(onCompleted).not.toHaveBeenCalled()
  })
})

// 018-phone-issue-card. A reported product kept the actions of an untouched one: its main button
// still read "Pulled all 4" on a product reported as 3 of 4, and one tap on it replaced the report.
// A reported product now shows its issue on a chip, and its dock offers only moving on.
const shortReport: PickingIssueDetail = {
  issueType: 'cardNotFound',
  requiredQuantity: 4,
  foundQuantity: 3,
  note: 'Only 3 in the binder slot',
  reportedByEmployeeName: 'Sam',
  reportedAt: '2026-09-21T14:14:00Z',
}

function reportedFirst() {
  return [
    buildIssueLine({
      set: 'Alpha',
      productName: 'Reported Card',
      quantity: 4,
      currentIssue: shortReport,
    }),
    buildLine({ set: 'Alpha', productName: 'Next Up' }),
  ]
}

const issueDockNext = () => screen.getByRole('button', { name: 'Next card' })

describe('FocusedPickView — a reported product (018 US1)', () => {
  // T003
  it('names the issue on a chip, even when counts were recorded', () => {
    renderView(reportedFirst())

    expect(screen.getByRole('button', { name: 'Card Not Found' })).toBeInTheDocument()
  })

  it('offers only moving on, and states no quantity pulled', () => {
    renderView(reportedFirst())

    expect(issueDockNext()).toBeInTheDocument()
    expect(next()).toBeInTheDocument()
    expect(previous()).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^picked|^pulled all/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /report issue/i })).not.toBeInTheDocument()
  })

  it('keeps the product identity and its quantity emphasis', () => {
    renderView(reportedFirst())

    expect(screen.getByRole('heading', { name: 'Reported Card' })).toBeInTheDocument()
    expect(screen.getByText('Pull 4 copies')).toHaveAttribute('data-emphasis', 'high')
  })

  // T004
  it('moves to the next product and records nothing', async () => {
    const user = userEvent.setup()
    const { props } = renderView(reportedFirst())

    await user.click(issueDockNext())

    expect(screen.getByRole('heading', { name: 'Next Up' })).toBeInTheDocument()
    expect(props.onPicked).not.toHaveBeenCalled()
    expect(props.onReportIssue).not.toHaveBeenCalled()
  })

  it('opens the final review from the last product, as the arrow does', async () => {
    const user = userEvent.setup()
    renderView([
      buildIssueLine({
        set: 'Alpha',
        productName: 'Only Card',
        quantity: 4,
        currentIssue: shortReport,
      }),
    ])

    await user.click(issueDockNext())

    expect(screen.getByText(/count the sleeve/i)).toBeInTheDocument()
  })

  it('is still reported after moving away and back', async () => {
    const user = userEvent.setup()
    renderView(reportedFirst())

    await user.click(next())
    await user.click(previous())

    expect(screen.getByRole('button', { name: 'Card Not Found' })).toBeInTheDocument()
    expect(issueDockNext()).toBeInTheDocument()
  })

  // T005 — what must not change.
  it('leaves a product with no outcome as it was', () => {
    renderView([buildLine({ set: 'Alpha', productName: 'Untouched', quantity: 4 })])

    expect(screen.getByRole('button', { name: 'Pulled all 4' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /report issue/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next card' })).not.toBeInTheDocument()
  })

  it('leaves a picked product as it was, with no chip', () => {
    renderView([buildLine({ set: 'Alpha', productName: 'Pulled', pickOutcome: 'picked' })])

    expect(screen.getByRole('button', { name: /picked ✓/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Card Not Found' })).not.toBeInTheDocument()
  })
})

// T008 — the sheet the chip opens: what was reported, and nothing invented where it wasn't.
const reportedAt = new Date(shortReport.reportedAt).toLocaleString()
const sheet = () => screen.getByRole('dialog', { name: 'Reported issue' })
const openSheet = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Card Not Found' }))

function reportedWith(report: Partial<PickingIssueDetail>) {
  return [
    buildIssueLine({
      set: 'Alpha',
      productName: 'Reported Card',
      quantity: 4,
      currentIssue: { ...shortReport, ...report },
    }),
    buildLine({ set: 'Alpha', productName: 'Next Up' }),
  ]
}

describe('FocusedPickView — the reported-issue sheet (018 US2)', () => {
  it('does not open on arriving at the product', () => {
    renderView(reportedFirst())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows what was reported when the chip is tapped', async () => {
    const user = userEvent.setup()
    renderView(reportedFirst())

    await openSheet(user)

    expect(within(sheet()).getByText('Card Not Found')).toBeInTheDocument()
    expect(within(sheet()).getByText('Required 4 · Found 3')).toBeInTheDocument()
    expect(within(sheet()).getByText('Only 3 in the binder slot')).toBeInTheDocument()
    // Amended 2026-09-22: the design holds for every issue type, so nothing assumes a shortage.
    expect(sheet()).not.toHaveTextContent(/pulled|short/i)
    expect(within(sheet()).getByText(`Sam · ${reportedAt}`)).toBeInTheDocument()
  })

  it('omits the quantity when only one count was recorded', async () => {
    const user = userEvent.setup()
    renderView(reportedWith({ requiredQuantity: null }))

    await openSheet(user)

    expect(sheet()).not.toHaveTextContent(/Required/)
  })

  it('omits the quantity when neither count was recorded', async () => {
    const user = userEvent.setup()
    renderView(
      reportedWith({
        requiredQuantity: null,
        foundQuantity: null,
      }),
    )

    await openSheet(user)

    expect(sheet()).not.toHaveTextContent(/Required/)
  })

  it('shows a report with no counts, such as a damaged card, without a counts line', async () => {
    const user = userEvent.setup()
    renderView(
      reportedWith({
        issueType: 'damaged',
        requiredQuantity: null,
        foundQuantity: null,
        note: 'Corner crease, and it is the only copy',
      }),
    )

    await user.click(screen.getByRole('button', { name: 'Damaged' }))

    expect(within(sheet()).getByText('Damaged')).toBeInTheDocument()
    expect(within(sheet()).getByText('Corner crease, and it is the only copy')).toBeInTheDocument()
    expect(sheet()).not.toHaveTextContent(/Required|pulled|short/i)
  })

  it('omits the note when none was recorded', async () => {
    const user = userEvent.setup()
    renderView(reportedWith({ note: null }))

    await openSheet(user)

    expect(within(sheet()).queryByText('Only 3 in the binder slot')).not.toBeInTheDocument()
    expect(within(sheet()).getByText('Required 4 · Found 3')).toBeInTheDocument()
  })

  it('shows the time alone when the reporter is unknown', async () => {
    const user = userEvent.setup()
    renderView(reportedWith({ reportedByEmployeeName: null }))

    await openSheet(user)

    expect(within(sheet()).getByText(reportedAt)).toBeInTheDocument()
  })

  it('closes on Close, and records nothing', async () => {
    const user = userEvent.setup()
    const { props } = renderView(reportedFirst())

    await openSheet(user)
    await user.click(within(sheet()).getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(props.onPicked).not.toHaveBeenCalled()
    expect(props.onReportIssue).not.toHaveBeenCalled()
  })

  it('closes when the picker moves to another product', async () => {
    const user = userEvent.setup()
    renderView(reportedFirst())

    await openSheet(user)
    await user.click(next())
    await user.click(previous())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

// T013 — correcting a report from the sheet. Both corrections are outcomes the picker could always
// record (015: a later outcome replaces a report); they have moved from the dock to the sheet.
describe('FocusedPickView — correcting a report (018 US3)', () => {
  it('offers Resolved, Edit report and Close to someone who can record', async () => {
    const user = userEvent.setup()
    renderView(reportedFirst())

    await openSheet(user)

    expect(within(sheet()).getByRole('button', { name: 'Resolved' })).toBeInTheDocument()
    expect(within(sheet()).getByRole('button', { name: 'Edit report' })).toBeInTheDocument()
    expect(within(sheet()).getByRole('button', { name: 'Close' })).toBeInTheDocument()
  })

  it('reads Resolved whatever the quantity', async () => {
    const user = userEvent.setup()
    renderView([
      buildIssueLine({
        set: 'Alpha',
        productName: 'Single',
        quantity: 1,
        currentIssue: { ...shortReport, requiredQuantity: 1, foundQuantity: 0 },
      }),
    ])

    await openSheet(user)

    expect(within(sheet()).getByRole('button', { name: 'Resolved' })).toBeInTheDocument()
  })

  it('records the product as picked when the report is resolved', async () => {
    const user = userEvent.setup()
    const lines = reportedFirst()
    const { props } = renderView(lines)

    await openSheet(user)
    await user.click(within(sheet()).getByRole('button', { name: 'Resolved' }))

    expect(props.onPicked).toHaveBeenCalledWith(lines[0].id)
  })

  it('cannot be tapped again while the correction is saving', async () => {
    const user = userEvent.setup()
    const lines = reportedFirst()
    const { rerender, props } = renderView(lines)

    await openSheet(user)
    rerender(<View {...props} savingLineIds={new Set([lines[0].id])} />)

    expect(within(sheet()).getByRole('button', { name: 'Resolved' })).toBeDisabled()
    expect(within(sheet()).getByRole('button', { name: 'Edit report' })).toBeDisabled()
  })

  // A save that fails leaves the line reported, so the sheet and chip stay as they were.
  it('stays open, unchanged, when the product is still reported after saving', async () => {
    const user = userEvent.setup()
    const lines = reportedFirst()
    const { rerender, props } = renderView(lines)

    await openSheet(user)
    await user.click(within(sheet()).getByRole('button', { name: 'Resolved' }))
    rerender(<View {...props} savingLineIds={new Set()} />)

    expect(sheet()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Card Not Found' })).toBeInTheDocument()
  })

  it('opens the issue form filled in from the current report', async () => {
    const user = userEvent.setup()
    renderView(reportedFirst())

    await openSheet(user)
    await user.click(within(sheet()).getByRole('button', { name: 'Edit report' }))

    expect(screen.queryByRole('dialog', { name: 'Reported issue' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Issue type')).toHaveValue('cardNotFound')
    expect(screen.getByLabelText('Quantity required')).toHaveValue(4)
    expect(screen.getByLabelText('Quantity found')).toHaveValue(3)
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Only 3 in the binder slot')
  })

  it('submits the changed report', async () => {
    const user = userEvent.setup()
    const lines = reportedFirst()
    const { props } = renderView(lines)

    await openSheet(user)
    await user.click(within(sheet()).getByRole('button', { name: 'Edit report' }))
    await user.selectOptions(screen.getByLabelText('Issue type'), 'wrongVariant')
    await user.click(screen.getByRole('button', { name: 'Submit Issue' }))

    expect(props.onReportIssue).toHaveBeenCalledWith(lines[0].id, {
      issueType: 'wrongVariant',
      requiredQuantity: 4,
      foundQuantity: 3,
      note: 'Only 3 in the binder slot',
    })
  })

  it('changes nothing when the changed report is cancelled', async () => {
    const user = userEvent.setup()
    const { props } = renderView(reportedFirst())

    await openSheet(user)
    await user.click(within(sheet()).getByRole('button', { name: 'Edit report' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(props.onReportIssue).not.toHaveBeenCalled()
    expect(props.onPicked).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Card Not Found' })).toBeInTheDocument()
  })
})

// T038 (branch review BR-001). The chip needs both a reported outcome and a report; the dock used
// to switch on the outcome alone. A line marked reported but carrying no report would then show
// neither the chip (so no sheet, so no corrections) nor anything to record — a screen the picker
// could do nothing with. The server writes the two together, so this guards the gap rather than a
// live defect, and it is what the desktop row already does.
describe('FocusedPickView — reported with no report to show (018 BR-001)', () => {
  it('keeps the ordinary actions rather than leaving nothing to record', () => {
    renderView([
      buildLine({
        set: 'Alpha',
        productName: 'Half Reported',
        quantity: 4,
        pickOutcome: 'hasIssue',
        currentIssue: null,
      }),
    ])

    expect(screen.getByRole('button', { name: 'Pulled all 4' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /report issue/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next card' })).not.toBeInTheDocument()
  })
})

describe('FocusedPickView — API-imported lines', () => {
  it('reads "No number" for a line with no collector number, never blank or null', () => {
    renderView([buildLine({ collectorNumber: null })])

    expect(screen.getByText('No number')).toBeInTheDocument()
    expect(screen.queryByText('null')).not.toBeInTheDocument()
  })

  it('shows a language other than English beside the condition', () => {
    renderView([buildLine({ condition: 'Near Mint', language: 'Japanese' })])

    expect(screen.getByText('Near Mint · Japanese')).toBeInTheDocument()
  })

  it.each([['English'], [null]])('shows nothing extra for language %s', (language) => {
    renderView([buildLine({ condition: 'Near Mint', language })])

    expect(screen.getByText('Near Mint')).toBeInTheDocument()
    expect(screen.queryByText(/English/)).not.toBeInTheDocument()
  })

  it('still emphasises a quantity above one', () => {
    renderView([buildLine({ quantity: 3, collectorNumber: null, language: 'Japanese' })])

    expect(screen.getByText('Pull 3 copies')).toHaveAttribute('data-emphasis', 'high')
  })
})
