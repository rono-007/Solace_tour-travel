/**
 * Computes continuous liquid Dynamic Island SVG paths for the homepage header
 * as scroll progress transitions from 0 (floating pill) to 1 (sweeping concave docked island).
 */
export function computeLiquidHeaderPaths({
  width,
  height,
  padX,
  padTop,
  progress,
  pullUp = 0,
  sag = 0,
}) {
  if (!width || !height || width < height) {
    return null;
  }

  const p = Math.max(0, Math.min(1, progress));
  const ease = p * p * (3 - 2 * p);

  const wingRaw = Math.max(0, Math.min(1, (p - 0.06) / 0.94));
  const wingEase = 1 - Math.pow(1 - wingRaw, 3);

  const convRaw = Math.max(0, Math.min(1, 1 - p * 1.95));
  const conv = convRaw * convRaw * (3 - 2 * convRaw);

  const radiusRest = height / 2;
  const targetHeight = height >= 68 ? 62 : 55;
  const visualHeight = height - (height - targetHeight) * ease;

  const clampedPull = Math.max(0, Math.min(padTop - 2, pullUp));
  const topY = padTop - clampedPull;
  const botY = padTop + visualHeight;
  const spanHeight = botY - topY;

  const insetX = Math.min(8, Math.max(3, padX * 0.16)) * ease;
  const xL = padX + insetX;
  const xR = padX + width - insetX;

  const targetRBot = Math.min(31, visualHeight * 0.5);
  const rBot = Math.min(
    spanHeight * 0.5,
    radiusRest - (radiusRest - targetRBot) * ease,
  );
  const neckY = botY - rBot;
  const dy = Math.max(4, neckY - topY);

  const maxWing = Math.min(24, Math.max(8, padX - 2));
  const xTopStartL = xL + radiusRest * conv - maxWing * wingEase;
  const xTopEndR = xR - radiusRest * conv + maxWing * wingEase;

  const dxL = xL - xTopStartL;
  const dxR = xTopEndR - xR;
  const cxRatio = 0.5523 - 0.0323 * wingEase;
  const hFrac = 0.5523;
  const slopeX = Math.min(3.5, maxWing * 0.16) * wingEase;
  const botRatio = rBot / dy;

  const lTopCp1X = xTopStartL + dxL * cxRatio;
  const lTopCp2X = xL - slopeX;
  const lTopCp2Y = neckY - dy * hFrac;

  const lBotCp1X = xL + slopeX * botRatio;
  const lBotCp1Y = neckY + rBot * hFrac;
  const lBotCp2X = xL + rBot * 0.4477;

  const rBotCp1X = xR - rBot * 0.4477;
  const rBotCp2X = xR - slopeX * botRatio;
  const rBotCp2Y = neckY + rBot * hFrac;

  const rTopCp1X = xR + slopeX;
  const rTopCp1Y = neckY - dy * hFrac;
  const rTopCp2X = xTopEndR - dxR * cxRatio;

  const botStartX = xL + rBot;
  const botEndX = xR - rBot;
  const botSpan = Math.max(0, botEndX - botStartX);
  const midX = (botStartX + botEndX) / 2;
  const clampedSag = Math.max(-3, Math.min(6, sag));
  const bellyY = botY + clampedSag;

  const f = (n) => n.toFixed(2);

  const bottomSegment =
    Math.abs(clampedSag) > 0.05 && botSpan > 20
      ? [
          `C ${f(botStartX + botSpan * 0.22)} ${f(botY)} ${f(midX - botSpan * 0.22)} ${f(bellyY)} ${f(midX)} ${f(bellyY)}`,
          `C ${f(midX + botSpan * 0.22)} ${f(bellyY)} ${f(botEndX - botSpan * 0.22)} ${f(botY)} ${f(botEndX)} ${f(botY)}`,
        ].join(" ")
      : `L ${f(botEndX)} ${f(botY)}`;

  const contourPath = [
    `M ${f(xTopStartL)} ${f(topY)}`,
    `C ${f(lTopCp1X)} ${f(topY)} ${f(lTopCp2X)} ${f(lTopCp2Y)} ${f(xL)} ${f(neckY)}`,
    `C ${f(lBotCp1X)} ${f(lBotCp1Y)} ${f(lBotCp2X)} ${f(botY)} ${f(botStartX)} ${f(botY)}`,
    bottomSegment,
    `C ${f(rBotCp1X)} ${f(botY)} ${f(rBotCp2X)} ${f(rBotCp2Y)} ${f(xR)} ${f(neckY)}`,
    `C ${f(rTopCp1X)} ${f(rTopCp1Y)} ${f(rTopCp2X)} ${f(topY)} ${f(xTopEndR)} ${f(topY)}`,
  ].join(" ");

  const fillPath = `${contourPath} L ${f(xTopStartL)} ${f(topY)} Z`;
  const topStrokePath = `M ${f(xTopStartL)} ${f(topY)} L ${f(xTopEndR)} ${f(topY)}`;
  const topStrokeOpacity = Math.max(0, 1 - p * 3.1);

  return {
    fillPath,
    contourPath,
    topStrokePath,
    topStrokeOpacity,
  };
}
