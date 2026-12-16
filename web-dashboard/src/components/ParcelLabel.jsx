import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";
import { prettyEnum } from "../utils/format";

/**
 * Printable parcel label: QR (signed payload, phone-first) + Code128 barcode
 * (same tracking ID, warehouse scanners) + human-readable ID.
 * No sender/receiver personal data is printed on the label.
 */
export default function ParcelLabel({ parcel }) {
  const barcodeRef = useRef(null);
  const [qrDataUrl, setQrDataUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(parcel.qrPayload || parcel.trackingId, { width: 360, margin: 1 })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [parcel.qrPayload, parcel.trackingId]);

  useEffect(() => {
    if (barcodeRef.current) {
      JsBarcode(barcodeRef.current, parcel.trackingId, {
        format: "CODE128",
        lineColor: "#212121",
        background: "#FFFFFF",
        width: 2,
        height: 56,
        displayValue: false,
        margin: 0,
      });
    }
  }, [parcel.trackingId]);

  return (
    <div className="mx-auto w-full max-w-sm rounded-xl border-2 border-gray-900 bg-white p-4 text-center">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">DPCRIS · MACRA Malawi</p>
      <p className="mt-1 text-lg font-extrabold tracking-wide text-gray-900">{parcel.trackingId}</p>
      {qrDataUrl ? <img src={qrDataUrl} alt={`QR code for ${parcel.trackingId}`} className="mx-auto mt-2 h-44 w-44" /> : null}
      <svg ref={barcodeRef} className="mx-auto mt-2 max-w-full" aria-label={`Barcode for ${parcel.trackingId}`} />
      <p className="mt-2 text-sm font-semibold text-gray-800">
        {parcel.originDistrict} → {parcel.destinationDistrict}
      </p>
      <p className="text-xs text-gray-500">{prettyEnum(parcel.serviceType)} · {parcel.weightBand}</p>
      <p className="mt-2 text-[11px] text-gray-400">Scan the QR code to track this parcel. Do not remove this label.</p>
    </div>
  );
}
