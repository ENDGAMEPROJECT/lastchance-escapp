// Selection rules are revealed in feedback after the player judges the spins.
// `forced` is the segment the wheel always lands on — null would make it fair,
// and both wheels being rigged is what the corridor's answer says (see
// game/escapp.js, puzzle 3). The array order is the order the verdicts are
// joined in, so reordering these changes the answer: `npm run check:escapp`
// verifies the two still agree.
export const ROULETTE_WHEELS = [
  { id: 'w1', highlight: 3, forced: 3, couponBait: true, icons: ['coupon', 'coupon', 'coupon', 'coupon', 'coupon', 'coupon', 'coupon', 'none'] },
  { id: 'w3', highlight: 5, forced: 7, retryBait: true, icons: ['phone', 'tablet', 'cash', 'console', 'headset', 'laptop', 'cash', 'none'] },
]
export const ROULETTE_SEGMENTS = 8
export function rouletteResult(wheel, random = Math.random) {
  return wheel.forced ?? Math.floor(random() * ROULETTE_SEGMENTS)
}
export function correctRouletteVerdict(wheel, verdict) {
  return verdict === (wheel.forced === null ? 'fair' : 'rigged')
}
