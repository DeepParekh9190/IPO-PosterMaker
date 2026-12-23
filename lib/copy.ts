import type { Ipo } from "./ipos.ts";

const DISCLAIMER = "GMP is unofficial. Not investment advice.";

const gmpText = (ipo: Ipo) =>
  ipo.gmp != null
    ? `${ipo.gmp > 0 ? "+" : ""}₹${ipo.gmp}${ipo.gmpPercent ? ` (${ipo.gmpPercent})` : ""}`
    : "-";

export const templates = [
  {
    key: "whatsapp",
    label: "WhatsApp chat",
    build: (ipo: Ipo, showGmp = true) =>
      [
        `🚀 ${ipo.name} IPO`,
        "",
        `💰 Price: ${ipo.priceBand}`,
        `📦 Lot: ${ipo.lot ?? "-"} shares (${ipo.minInvestment})`,
        ...(showGmp ? [`📈 GMP: ${gmpText(ipo)}`] : []),
        `🗓 ${ipo.open} → ${ipo.close}`,
        `✅ Allotment: ${ipo.allotment}`,
        `📊 Listing: ${ipo.listing}`,
        "",
        showGmp ? DISCLAIMER : "Not investment advice.",
      ].join("\n"),
  },
  {
    key: "community",
    label: "WhatsApp community",
    build: (ipo: Ipo, showGmp = true) =>
      [
        `📢 ${ipo.name} IPO`,
        ipo.board === "SME" ? "SME · High risk" : "Mainboard",
        "",
        `• Price band: ${ipo.priceBand}`,
        `• Lot size: ${ipo.lot ?? "-"} shares`,
        `• Minimum investment: ${ipo.minInvestment}`,
        `• Issue size: ${ipo.issueSize}`,
        ...(showGmp ? [`• GMP: ${gmpText(ipo)}`] : []),
        `• Open / Close: ${ipo.open} → ${ipo.close}`,
        `• Allotment: ${ipo.allotment}`,
        `• Listing: ${ipo.listing}`,
        "",
        showGmp ? `${DISCLAIMER} Apply at your own risk.` : "Apply at your own risk.",
        "#IPO #IPOAlert",
      ].join("\n"),
  },
  {
    key: "x",
    label: "X / Twitter",
    build: (ipo: Ipo, showGmp = true) =>
      [
        `${ipo.name} IPO`,
        `${ipo.priceBand} | Lot ${ipo.lot ?? "-"} | Min ${ipo.minInvestment}`,
        ...(showGmp ? [`GMP ${gmpText(ipo)}`] : []),
        `Open ${ipo.open} → ${ipo.close} | Lists ${ipo.listing}`,
        "",
        "Not investment advice.",
      ].join("\n"),
  },
] as const;

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}
