import React, { useMemo } from "react";
import { Svg, Rect } from "react-native-svg";
import { encodeCode128B } from "../utils/code128";

/**
 * Linear Code 128-B barcode for a tracking ID (same ID as the QR above it).
 * Warehouse scanners read this faster than QR; phones read the QR.
 */
export default function Barcode({ value, height = 48, barColor = "#212121" }) {
  const encoded = useMemo(() => {
    try {
      return encodeCode128B(value);
    } catch {
      return null;
    }
  }, [value]);

  if (!encoded) return null;

  const bars = [];
  let x = 0;
  for (const bit of encoded.bits) {
    if (bit === "1") {
      bars.push(<Rect key={`bar-${x}`} x={x} y={0} width={1} height={52} fill={barColor} />);
    }
    x += 1;
  }

  return (
    <Svg width="100%" height={height} viewBox={`-10 0 ${encoded.width + 20} 52`} preserveAspectRatio="xMidYMid meet" accessibilityLabel={`Barcode for ${value}`}>
      {bars}
    </Svg>
  );
}
