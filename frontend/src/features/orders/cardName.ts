interface NamedCard {
  productName: string
  collectorNumber: string | null
}

/** "#0714" and "0714" are both card 714. */
const plain = (number: string) => number.replace(/^#/, '').replace(/^0+(?=\d)/, '')

/**
 * A card's name for the picking screen, where its number stands beside it. A "(0714)" at the end is
 * left out only when it repeats that number, and is part of the name otherwise (027).
 */
export function cardName({ productName, collectorNumber }: NamedCard): string {
  const ending = / \((\d+)\)$/.exec(productName)
  if (!ending || collectorNumber === null) return productName
  const isRepeated = plain(ending[1]) === plain(collectorNumber.split('/')[0])
  return isRepeated ? productName.slice(0, ending.index) : productName
}
