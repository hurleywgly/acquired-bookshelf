export function hasCoverDimensions(width: number, height: number): boolean {
  return width >= 80 && height >= 80 && width * height <= 40_000_000
}
