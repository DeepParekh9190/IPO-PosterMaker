import PDFDocument from "pdfkit";

export type AsbaData = {
  tenantName: string;
  clientCode: string;
  clientName: string;
  pan: string;
  dpId: string | null;
  bankName: string | null;
  upiId: string | null;
  ipoName: string;
  board: string;
  priceBand: string;
  lotSize: number | null;
  openDate: string | null;
  closeDate: string | null;
  category: string;
  quantity: number;
  pricePerShare: number;
  cutOff: boolean;
  amount: number;
  generatedAt: Date;
};

const money = (n: number) => `Rs.${n.toLocaleString("en-IN")}`;

/** Builds a printable ASBA / IPO application form as a PDF Buffer. */
export async function buildAsbaPdf(data: AsbaData): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 48 });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const line = (y: number) => {
    doc.moveTo(48, y).lineTo(547, y).strokeColor("#d8d2e4").lineWidth(0.8).stroke();
  };
  const row = (label: string, value: string | null, y: number) => {
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#666270").text(label, 48, y);
    doc.font("Helvetica").fontSize(10).fillColor("#22202a").text(value || "-", 190, y - 1, { width: 350 });
  };

  doc.font("Helvetica-Bold").fontSize(18).fillColor("#2c2a33").text(data.tenantName, 48, 48);
  doc.font("Helvetica").fontSize(10).fillColor("#7c7890").text("ASBA / IPO Application Form", 48, 72);
  doc.font("Helvetica-Bold").fontSize(12).fillColor("#2c2a33").text(data.ipoName, 48, 96, { width: 499 });
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#7c7890")
    .text(`${data.board}  |  Generated ${data.generatedAt.toLocaleString("en-IN")}`, 48, 118);
  line(136);

  let y = 152;
  doc.font("Helvetica-Bold").fontSize(11).fillColor("#2c2a33").text("Client details", 48, y);
  y += 22;
  row("Client code", data.clientCode, y); y += 20;
  row("Client name", data.clientName, y); y += 20;
  row("PAN", data.pan, y); y += 20;
  row("DP ID", data.dpId, y); y += 20;
  row("Bank", data.bankName, y); y += 20;
  row("UPI ID", data.upiId, y); y += 28;
  line(y - 8);

  y += 12;
  doc.font("Helvetica-Bold").fontSize(11).fillColor("#2c2a33").text("Issue details", 48, y);
  y += 22;
  row("Price band", data.priceBand, y); y += 20;
  row("Lot size", data.lotSize ? `${data.lotSize} shares` : "-", y); y += 20;
  row("Open / Close", `${data.openDate || "-"} to ${data.closeDate || "-"}`, y); y += 28;
  line(y - 8);

  y += 12;
  doc.font("Helvetica-Bold").fontSize(11).fillColor("#2c2a33").text("Bid details", 48, y);
  y += 22;
  row("Category", data.category, y); y += 20;
  row("Quantity (shares)", String(data.quantity), y); y += 20;
  row("Price per share", data.cutOff ? `Cut-off (${money(data.pricePerShare)})` : money(data.pricePerShare), y); y += 20;
  row("Total application amount", money(data.amount), y); y += 32;
  line(y - 10);

  doc.font("Helvetica-Bold").fontSize(10).fillColor("#2c2a33").text("Declaration", 48, y);
  y += 18;
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#5c5868")
    .text(
      "I confirm that the details above are correct and I authorise the ASBA/UPI mandate for this application. "
        + "The UPI mandate must be approved by me in my own UPI application. GMP is unofficial and not investment advice.",
      48,
      y,
      { width: 499, lineGap: 3 },
    );
  y += 62;
  doc.moveTo(48, y).lineTo(220, y).strokeColor("#9c98a8").stroke();
  doc.font("Helvetica").fontSize(8).fillColor("#7c7890").text("Client signature", 48, y + 6);

  doc.end();
  return done;
}
