declare module 'svgo/dist/svgo.browser.js' {
  export function optimize(input: string, options?: Record<string, unknown>): { data: string }
}
declare module 'gifenc' {
  export function GIFEncoder(): {
    writeFrame(
      pixels: Uint8Array,
      width: number,
      height: number,
      options: Record<string, unknown>,
    ): void
    finish(): void
    bytes(): Uint8Array
  }
  export function quantize(
    rgba: Uint8ClampedArray,
    colors: number,
    options?: Record<string, unknown>,
  ): number[][]
  export function applyPalette(
    rgba: Uint8ClampedArray,
    palette: number[][],
    format?: string,
  ): Uint8Array
}
