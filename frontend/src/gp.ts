/** A small Gaussian process in one dimension, for the search lab. */
const kernel = (a: number, b: number, l = 0.11) => { const r = (Math.sqrt(5) * Math.abs(a - b)) / l; return (1 + r + (r * r) / 3) * Math.exp(-r) }

function solve(A: number[][], b: number[]): number[] {
  const n = b.length, L = A.map((r) => r.map(() => 0))
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j][j] }
  const z = [...b]
  for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) z[i] -= L[i][k] * z[k]; z[i] /= L[i][i] }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) z[i] -= L[k][i] * z[k]; z[i] /= L[i][i] }
  return z
}

export interface Belief { mean: number[]; sd: number[]; gain: number[] }
/** What the search believes at every place, and how much improvement it expects there. */
export function believe(xs: number[], ys: number[], at: number[]): Belief {
  const m = ys.reduce((a, b) => a + b, 0) / ys.length, v = Math.max(0.02, ys.reduce((a, y) => a + (y - m) ** 2, 0) / ys.length) * 1.4, K = xs.map((a, i) => xs.map((b, j) => kernel(a, b) + (i === j ? 1e-5 : 0))), w = solve(K, ys.map((y) => y - m)), best = Math.max(...ys)
  const mean: number[] = [], sd: number[] = [], gain: number[] = []
  for (const x of at) {
    const k = xs.map((b) => kernel(x, b)), q = solve(K, k), u = m + k.reduce((a, c, i) => a + c * w[i], 0), s = Math.sqrt(Math.max(1e-10, v * (1 - k.reduce((a, c, i) => a + c * q[i], 0)))), z = (u - best) / s
    mean.push(u); sd.push(s); gain.push((u - best) * phi(z) + (s * Math.exp((-z * z) / 2)) / Math.sqrt(2 * Math.PI))
  }
  return { mean, sd, gain }
}
/** Normal distribution, with the error function of Abramowitz and Stegun. */
export function phi(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989422804 * Math.exp((-z * z) / 2), p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return z > 0 ? 1 - p : p
}
