/** Presentation only; never establishes a valid quote or recommendation. */
export function pendingQuoteLabel(previous, link, now, validityMs) {
  if (!previous || previous.link !== link) return 'Em análise';
  if (previous.changed === true) return 'Cotação a atualizar';
  if (Number.isFinite(previous.checked) && Number.isFinite(now) && Number.isFinite(validityMs)
      && validityMs > 0 && previous.checked <= now && now - previous.checked >= validityMs)
    return 'Cotação a atualizar';
  return 'Em análise';
}