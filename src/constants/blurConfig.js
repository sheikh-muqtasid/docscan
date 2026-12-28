// blurConfig.js - Single place to tune blur detection values during phone calibration.

export const BLUR_CONFIG = {
  // Measure near full text resolution so blur is not hidden by shrinking.
  analysisMaxSide: 1600,
  // Tile size in pixels at analysis resolution.
  tileSize: 32,
  // Skip blank margin tiles whose luminance standard deviation is below this value.
  minTileContrast: 6,
  // Require at least this many text/detail tiles before ever showing a blur warning.
  minActiveTiles: 4,
  // Global sharpness threshold (Laplacian variance). Calibrate on real phone photos.
  globalThreshold: 200,
  // Partial-blur detection: if a large slice of active tiles (or one quadrant) is far blurrier, warn.
  partialBlurThreshold: 120,
  // Percentile (0..1) used for overall sharpness (0.75 resists a single sharp logo/corner hiding blur).
  overallPercentile: 0.75,
  // Lower percentile across active tiles to catch half-blurry / out-of-focus pages.
  lowPercentile: 0.25,
  // Minimum active tiles needed inside a quadrant to judge that quadrant for partial blur.
  minQuadrantTiles: 3,
  // A page is flagged partly blurry if a quadrant median drops below this AND below ratio * best quadrant.
  quadrantBlurRatio: 0.35,
  // Minimum active-tile count ratio of blurry tiles when lowPercentile < partialBlurThreshold.
  minSharpnessForNormalPage: 220,
};
