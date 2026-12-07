export function hasCoverDimensions(width: number, height: number): boolean {
  return width >= 80 && height >= 80 && width * height <= 40_000_000
}

export function hasRenderableCoverDimensions(width: number, height: number): boolean {
  // The browser reports density-corrected CSS pixels, not the source file dimensions.
  return width > 1 && height > 1
}
