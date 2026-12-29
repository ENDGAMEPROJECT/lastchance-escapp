/* Structural data for the Ads Corridor posters.
   Shared between AdsCorridor.jsx (rendering and answer check) and
   i18n/roomText.js (building {ads_code}) so the wall order is defined once. */
export const ADS_POSTERS = [
  // Display order 2 · 1 · 4 · 3. `textIndex` points at this poster's i18n text.
  { id: 'prize', textIndex: 1, tint: 'gold', image: '2-get-gift.png' },
  { id: 'trial', textIndex: 0, tint: 'blue', image: '1-get-offer.png' },
  { id: 'virus', textIndex: 3, tint: 'purple', image: '4-get-protection.png' },
  { id: 'rich', textIndex: 2, tint: 'green', image: '3-get-rich.png' },
]
