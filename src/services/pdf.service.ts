import PDFDocument from "pdfkit";
import {
  formatDateForPdf,
  formatDhakaDateTimeLong,
  formatTime12h,
} from "../utils/dates";
import { ApiError } from "../utils/ApiError";
import type { AuthUserDocument } from "../utils/authUser";
import {
  findAppointmentPopulated,
  idString,
  type LeanRecord,
} from "./appointment.shared";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 50;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const COLORS = {
  brand: "#0F766E",
  brandDark: "#134E4A",
  ink: "#111827",
  muted: "#6B7280",
  faint: "#9CA3AF",
  border: "#E5E7EB",
  panel: "#F8FAFC",
  success: "#047857",
  danger: "#B91C1C",
  white: "#FFFFFF",
};

const MODE_LABELS: Record<string, string> = {
  "in-person": "In-person consultation",
  online: "Online video consultation",
};

function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `BDT ${Math.round(safe).toLocaleString("en-US")}`;
}

function titleCase(value: string): string {
  return value.replace(/\b[a-z]/g, (char) => char.toUpperCase());
}

function renderPdf(title: string, build: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: MARGIN,
      bufferPages: true,
      info: {
        Title: title,
        Author: "Vonmed",
        Creator: "Vonmed REST API",
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", (error: Error) => reject(error));
    try {
      build(doc);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Shared drawing helpers                                                     */
/* -------------------------------------------------------------------------- */

function drawBrandHeader(
  doc: PDFKit.PDFDocument,
  documentTitle: string,
  documentSubtitle?: string
): number {
  // Brand mark
  doc.save();
  doc.roundedRect(MARGIN, 46, 14, 14, 3).fill(COLORS.brand);
  doc.restore();

  doc
    .font("Helvetica-Bold")
    .fontSize(21)
    .fillColor(COLORS.brandDark)
    .text("VONMED", MARGIN + 22, 43, { lineBreak: false });

  doc
    .font("Helvetica")
    .fontSize(8.5)
    .fillColor(COLORS.muted)
    .text("Specialist healthcare, simplified.", MARGIN, 70, {
      lineBreak: false,
    });

  doc
    .font("Helvetica-Bold")
    .fontSize(13)
    .fillColor(COLORS.ink)
    .text(documentTitle.toUpperCase(), MARGIN, 47, {
      width: CONTENT_WIDTH,
      align: "right",
    });

  if (documentSubtitle) {
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text(documentSubtitle, MARGIN, 65, {
        width: CONTENT_WIDTH,
        align: "right",
      });
  }

  doc
    .moveTo(MARGIN, 86)
    .lineTo(PAGE_WIDTH - MARGIN, 86)
    .lineWidth(2)
    .strokeColor(COLORS.brand)
    .stroke();

  return 102;
}

function drawLabelValue(
  doc: PDFKit.PDFDocument,
  label: string,
  value: string,
  x: number,
  y: number,
  width: number,
  options: { bold?: boolean; valueSize?: number } = {}
): number {
  doc
    .font("Helvetica-Bold")
    .fontSize(7.5)
    .fillColor(COLORS.muted)
    .text(label.toUpperCase(), x, y, { width, characterSpacing: 0.4 });
  doc
    .font(options.bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(options.valueSize ?? 10)
    .fillColor(COLORS.ink)
    .text(value, x, y + 11, { width });
  return y + 11 + doc.heightOfString(value, { width }) + 10;
}

function drawSectionHeading(
  doc: PDFKit.PDFDocument,
  title: string,
  y: number
): number {
  doc
    .font("Helvetica-Bold")
    .fontSize(7.5)
    .fillColor(COLORS.brandDark)
    .text(title.toUpperCase(), MARGIN, y, {
      width: CONTENT_WIDTH,
      characterSpacing: 0.8,
    });
  return y + 15;
}

function drawParagraph(
  doc: PDFKit.PDFDocument,
  text: string,
  y: number,
  options: { muted?: boolean; size?: number } = {}
): number {
  const size = options.size ?? 10;
  const width = CONTENT_WIDTH;
  doc
    .font(options.muted ? "Helvetica-Oblique" : "Helvetica")
    .fontSize(size)
    .fillColor(options.muted ? COLORS.muted : COLORS.ink);
  const height = doc.heightOfString(text, { width, lineGap: 2.5 });
  doc.text(text, MARGIN, y, { width, lineGap: 2.5 });
  return y + height + 12;
}

function drawFooter(doc: PDFKit.PDFDocument, note: string): void {
  const y = PAGE_HEIGHT - 58;
  doc
    .moveTo(MARGIN, y - 10)
    .lineTo(PAGE_WIDTH - MARGIN, y - 10)
    .lineWidth(0.75)
    .strokeColor(COLORS.border)
    .stroke();
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(COLORS.muted)
    .text(note, MARGIN, y, { width: CONTENT_WIDTH, align: "center" });
}

function drawWatermark(doc: PDFKit.PDFDocument, text: string): void {
  doc.save();
  doc.translate(PAGE_WIDTH / 2, PAGE_HEIGHT / 2);
  doc.rotate(-Math.PI / 6);
  doc
    .font("Helvetica-Bold")
    .fontSize(92)
    .fillColor(COLORS.faint)
    .fillOpacity(0.16)
    .text(text, -280, -46, { width: 560, align: "center", lineBreak: false });
  doc.fillOpacity(1);
  doc.restore();
}

/* -------------------------------------------------------------------------- */
/* Access control                                                             */
/* -------------------------------------------------------------------------- */

async function loadAuthorizedAppointment(
  appointmentId: string,
  user: AuthUserDocument
): Promise<LeanRecord> {
  const populated = await findAppointmentPopulated(appointmentId);
  if (!populated) {
    throw ApiError.notFound("Appointment not found.");
  }
  const doc = populated.doc;
  const userId = String(user._id);
  const isOwner = idString(doc.patientId) === userId;
  const isDoctor = idString(doc.doctorId) === userId;
  const isAdmin = user.role === "admin";
  if (!isOwner && !isDoctor && !isAdmin) {
    throw ApiError.forbidden();
  }
  return { ...doc, __payment: populated.payment };
}

function doctorInfo(doc: LeanRecord): {
  name: string;
  licenseNumber: string;
  clinicName: string;
  departmentName: string;
} {
  const doctor = (doc.doctorId ?? {}) as LeanRecord;
  const profile = (doctor.doctorProfile ?? {}) as LeanRecord;
  const department = profile.department as LeanRecord | undefined;
  return {
    name: String(doctor.name ?? "Doctor"),
    licenseNumber: String(profile.licenseNumber ?? "").trim(),
    clinicName: String(profile.clinicName ?? "").trim(),
    departmentName:
      department && typeof department === "object"
        ? String(department.name ?? "")
        : "",
  };
}

/* -------------------------------------------------------------------------- */
/* Consultation invoice                                                       */
/* -------------------------------------------------------------------------- */

export async function generateInvoicePdf(
  appointmentId: string,
  user: AuthUserDocument
): Promise<{ buffer: Buffer; filename: string }> {
  const doc = await loadAuthorizedAppointment(appointmentId, user);
  const payment = doc.__payment as LeanRecord | null;
  const patient = (doc.patientId ?? {}) as LeanRecord;
  const doctor = doctorInfo(doc);

  const bookingRef = String(payment?.bookingRef || doc._id);
  const transactionId = String(payment?.transactionId || "");
  const isPaid = payment?.status === "paid";
  const paymentStatusLabel = payment?.status
    ? titleCase(String(payment.status))
    : titleCase(String(doc.paymentStatus ?? "unpaid"));
  const paidAt = payment?.paidAt ? new Date(payment.paidAt) : null;
  const fee = Number(doc.fee) || 0;
  const filename = `Vonmed-Invoice-${bookingRef}.pdf`;
  const issuedAt = formatDhakaDateTimeLong(new Date());

  const buffer = await renderPdf(`Vonmed Invoice ${bookingRef}`, (pdf) => {
    let y = drawBrandHeader(pdf, "Consultation Invoice", `Booking ref: ${bookingRef}`);

    // Billed to / invoice details
    const leftX = MARGIN;
    const rightX = MARGIN + CONTENT_WIDTH / 2 + 12;
    const colWidth = CONTENT_WIDTH / 2 - 12;

    let leftY = y;
    leftY = drawLabelValue(pdf, "Billed to", String(patient.name ?? "Patient"), leftX, leftY, colWidth, { bold: true, valueSize: 11 });
    leftY = drawLabelValue(pdf, "Patient ID", String(patient._id ?? ""), leftX, leftY, colWidth);

    let rightY = y;
    rightY = drawLabelValue(pdf, "Issue date", issuedAt, rightX, rightY, colWidth);
    rightY = drawLabelValue(pdf, "Booking reference", bookingRef, rightX, rightY, colWidth);
    rightY = drawLabelValue(
      pdf,
      "Transaction ID",
      transactionId || "Not available",
      rightX,
      rightY,
      colWidth
    );

    y = Math.max(leftY, rightY) + 6;
    pdf.moveTo(MARGIN, y).lineTo(PAGE_WIDTH - MARGIN, y).lineWidth(0.75).strokeColor(COLORS.border).stroke();
    y += 16;

    // Consultation details panel
    const rowCount = 4;
    const panelHeight = rowCount * 30 + 18;
    pdf.roundedRect(MARGIN, y, CONTENT_WIDTH, panelHeight, 8).fill(COLORS.panel);
    const panelX = MARGIN + 14;
    const panelWidth = CONTENT_WIDTH - 28;
    const dateText = `${formatDateForPdf(String(doc.date))} · ${formatTime12h(String(doc.startTime))} – ${formatTime12h(String(doc.endTime))}`;
    const doctorLine = doctor.licenseNumber
      ? `${doctor.name}  ·  BMDC Reg. ${doctor.licenseNumber}`
      : doctor.name;

    let rowY = y + 12;
    const rows: Array<[string, string]> = [
      ["Doctor", doctorLine],
      ["Department", doctor.departmentName || "General consultation"],
      ["Clinic", doctor.clinicName || "Vonmed online consultation"],
      ["Appointment", `${dateText}  ·  ${MODE_LABELS[String(doc.mode)] ?? String(doc.mode)}`],
    ];
    for (const [label, value] of rows) {
      pdf.font("Helvetica-Bold").fontSize(8).fillColor(COLORS.muted).text(label, panelX, rowY, { width: 90 });
      pdf.font("Helvetica").fontSize(9.5).fillColor(COLORS.ink).text(value, panelX + 98, rowY, { width: panelWidth - 98 });
      rowY += 30;
    }
    y += panelHeight + 22;

    // Fee breakdown
    y = drawSectionHeading(pdf, "Fee breakdown", y);

    const tableX = MARGIN;
    const tableWidth = CONTENT_WIDTH;
    const amountWidth = 150;
    const drawAmountRow = (label: string, amount: string, options: { bold?: boolean; fill?: string } = {}) => {
      const rowHeight = 28;
      if (options.fill) {
        pdf.rect(tableX, y, tableWidth, rowHeight).fill(options.fill);
      }
      pdf
        .font(options.bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(options.bold ? 11 : 10)
        .fillColor(COLORS.ink)
        .text(label, tableX + 12, y + 8, { width: tableWidth - amountWidth - 24 });
      pdf
        .font(options.bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(options.bold ? 11 : 10)
        .fillColor(COLORS.ink)
        .text(amount, tableX, y + 8, { width: tableWidth - 12, align: "right" });
      y += rowHeight;
    };

    drawAmountRow("Consultation fee", formatMoney(fee));
    pdf.moveTo(tableX, y).lineTo(tableX + tableWidth, y).lineWidth(0.5).strokeColor(COLORS.border).stroke();
    drawAmountRow("Platform fee", formatMoney(0));
    pdf.moveTo(tableX, y).lineTo(tableX + tableWidth, y).lineWidth(0.5).strokeColor(COLORS.border).stroke();
    drawAmountRow("Total", formatMoney(fee), { bold: true, fill: COLORS.panel });
    y += 20;

    // Payment status
    const statusColor = isPaid ? COLORS.success : COLORS.danger;
    pdf
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text("PAYMENT STATUS", MARGIN, y, { width: CONTENT_WIDTH, characterSpacing: 0.8 });
    y += 13;
    pdf
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor(statusColor)
      .text(paymentStatusLabel, MARGIN, y, { width: CONTENT_WIDTH });

    if (isPaid && paidAt && !Number.isNaN(paidAt.getTime())) {
      pdf
        .font("Helvetica")
        .fontSize(9)
        .fillColor(COLORS.muted)
        .text(`Paid on ${formatDhakaDateTimeLong(paidAt)}`, MARGIN, y + 16, { width: CONTENT_WIDTH });
      y += 22;
    } else if (!isPaid) {
      pdf
        .font("Helvetica")
        .fontSize(9)
        .fillColor(COLORS.muted)
        .text(
          `Amount due: ${formatMoney(fee)}. Pay online from your Vonmed appointments dashboard.`,
          MARGIN,
          y + 16,
          { width: CONTENT_WIDTH }
        );
      y += 22;
    }

    if (!isPaid) {
      drawWatermark(pdf, "UNPAID");
    }

    drawFooter(
      pdf,
      "Thank you for choosing Vonmed. This invoice was generated electronically and does not require a signature."
    );
  });

  return { buffer, filename };
}

/* -------------------------------------------------------------------------- */
/* Prescription                                                               */
/* -------------------------------------------------------------------------- */

interface MedicationRow {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
}

const MED_COLUMNS: Array<{ key: keyof MedicationRow; label: string; width: number }> = [
  { key: "name", label: "Medication", width: 150 },
  { key: "dosage", label: "Dosage", width: 90 },
  { key: "frequency", label: "Frequency", width: 150 },
  { key: "duration", label: "Duration", width: 105 },
];

const TABLE_PADDING_X = 8;
const TABLE_PADDING_Y = 7;

function cellHeight(
  pdf: PDFKit.PDFDocument,
  text: string,
  width: number,
  font: string,
  size: number
): number {
  pdf.font(font).fontSize(size);
  return pdf.heightOfString(text, { width: width - TABLE_PADDING_X * 2, lineGap: 1.5 });
}

export async function generatePrescriptionPdf(
  appointmentId: string,
  user: AuthUserDocument
): Promise<{ buffer: Buffer; filename: string }> {
  const doc = await loadAuthorizedAppointment(appointmentId, user);
  const prescription = doc.prescription as LeanRecord | undefined;
  const medications = Array.isArray(prescription?.medications)
    ? (prescription!.medications as MedicationRow[])
    : [];

  if (!prescription || medications.length === 0) {
    throw ApiError.notFound(
      "No prescription has been issued for this appointment yet."
    );
  }

  const patient = (doc.patientId ?? {}) as LeanRecord;
  const doctor = doctorInfo(doc);
  const filename = `Vonmed-Prescription-${String(doc._id)}.pdf`;
  const advice = String(prescription.advice ?? "").trim();
  const notes = String(prescription.notes ?? "").trim();
  const symptoms = String(doc.symptoms ?? "").trim();

  const buffer = await renderPdf(`Vonmed Prescription ${String(doc._id)}`, (pdf) => {
    let y = drawBrandHeader(pdf, "Prescription", `Rx ref: ${String(doc.date)}-${String(doc._id).slice(-6).toUpperCase()}`);

    // Doctor letterhead block
    pdf.roundedRect(MARGIN, y, CONTENT_WIDTH, 74, 8).fill(COLORS.panel);
    pdf
      .font("Helvetica-Bold")
      .fontSize(13)
      .fillColor(COLORS.ink)
      .text(`Dr. ${doctor.name.replace(/^Dr\.?\s+/i, "")}`, MARGIN + 14, y + 12, {
        width: CONTENT_WIDTH - 28,
      });
    const credentials = [
      doctor.licenseNumber ? `BMDC Reg. No: ${doctor.licenseNumber}` : "",
      doctor.departmentName,
      doctor.clinicName,
    ]
      .filter(Boolean)
      .join("  ·  ");
    pdf
      .font("Helvetica")
      .fontSize(9.5)
      .fillColor(COLORS.muted)
      .text(credentials || "Vonmed specialist", MARGIN + 14, y + 32, {
        width: CONTENT_WIDTH - 28,
      });
    pdf
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text(
        `${MODE_LABELS[String(doc.mode)] ?? String(doc.mode)}  ·  ${formatDateForPdf(String(doc.date))}, ${formatTime12h(String(doc.startTime))} – ${formatTime12h(String(doc.endTime))}`,
        MARGIN + 14,
        y + 49,
        { width: CONTENT_WIDTH - 28 }
      );
    y += 90;

    // Patient + date
    const halfWidth = CONTENT_WIDTH / 2 - 10;
    let leftY = drawLabelValue(pdf, "Patient", String(patient.name ?? "Patient"), MARGIN, y, halfWidth, { bold: true, valueSize: 11 });
    let rightY = drawLabelValue(pdf, "Prescription date", formatDateForPdf(String(doc.date)), MARGIN + CONTENT_WIDTH / 2 + 10, y, halfWidth);
    drawLabelValue(pdf, "Patient ID", String(patient._id ?? ""), MARGIN, leftY, halfWidth);
    drawLabelValue(pdf, "Consultation", `${formatTime12h(String(doc.startTime))} · ${MODE_LABELS[String(doc.mode)] ?? String(doc.mode)}`, MARGIN + CONTENT_WIDTH / 2 + 10, rightY, halfWidth);
    y = Math.max(leftY, rightY) + 34;
    pdf.moveTo(MARGIN, y).lineTo(PAGE_WIDTH - MARGIN, y).lineWidth(0.75).strokeColor(COLORS.border).stroke();
    y += 16;

    // Reported symptoms
    if (symptoms) {
      y = drawSectionHeading(pdf, "Reported symptoms", y);
      y = drawParagraph(pdf, symptoms, y, { size: 9.5 });
      y += 4;
    }

    // Diagnosis / consultation notes
    y = drawSectionHeading(pdf, "Diagnosis / Consultation notes", y);
    y = drawParagraph(
      pdf,
      notes || "No diagnosis notes recorded for this consultation.",
      y,
      { muted: !notes, size: 9.5 }
    );
    y += 4;

    // Medications table
    y = drawSectionHeading(pdf, "Medications", y);
    const tableX = MARGIN;

    const drawTableHeader = (): void => {
      pdf.rect(tableX, y, CONTENT_WIDTH, 24).fill(COLORS.brand);
      let x = tableX;
      for (const column of MED_COLUMNS) {
        pdf
          .font("Helvetica-Bold")
          .fontSize(8)
          .fillColor(COLORS.white)
          .text(column.label.toUpperCase(), x + TABLE_PADDING_X, y + 8, {
            width: column.width - TABLE_PADDING_X * 2,
            characterSpacing: 0.4,
          });
        x += column.width;
      }
      y += 24;
    };

    drawTableHeader();

    medications.forEach((medication, index) => {
      const texts: Record<keyof MedicationRow, string> = {
        name: String(medication.name ?? ""),
        dosage: String(medication.dosage ?? ""),
        frequency: String(medication.frequency ?? ""),
        duration: String(medication.duration ?? ""),
      };
      const heights = MED_COLUMNS.map((column) =>
        cellHeight(pdf, texts[column.key], column.width, index % 2 ? "Helvetica" : "Helvetica-Bold", 9)
      );
      const rowHeight = Math.max(...heights) + TABLE_PADDING_Y * 2 + 2;

      if (y + rowHeight > PAGE_HEIGHT - 120) {
        pdf.addPage();
        y = 60;
        drawTableHeader();
      }

      pdf
        .rect(tableX, y, CONTENT_WIDTH, rowHeight)
        .fill(index % 2 === 0 ? COLORS.panel : COLORS.white);
      let x = tableX;
      for (const column of MED_COLUMNS) {
        pdf
          .font(column.key === "name" ? "Helvetica-Bold" : "Helvetica")
          .fontSize(9)
          .fillColor(COLORS.ink)
          .text(texts[column.key], x + TABLE_PADDING_X, y + TABLE_PADDING_Y, {
            width: column.width - TABLE_PADDING_X * 2,
            lineGap: 1.5,
          });
        x += column.width;
      }
      pdf
        .moveTo(tableX, y + rowHeight)
        .lineTo(tableX + CONTENT_WIDTH, y + rowHeight)
        .lineWidth(0.5)
        .strokeColor(COLORS.border)
        .stroke();
      y += rowHeight;
    });

    y += 20;
    if (y > PAGE_HEIGHT - 190) {
      pdf.addPage();
      y = 60;
    }

    // Advice
    y = drawSectionHeading(pdf, "Advice", y);
    y = drawParagraph(
      pdf,
      advice || "No additional advice recorded for this consultation.",
      y,
      { muted: !advice, size: 9.5 }
    );
    y += 12;

    // Signature block
    if (y > PAGE_HEIGHT - 150) {
      pdf.addPage();
      y = 60;
    }
    const signatureX = PAGE_WIDTH - MARGIN - 210;
    pdf
      .moveTo(signatureX, y + 34)
      .lineTo(PAGE_WIDTH - MARGIN, y + 34)
      .lineWidth(0.75)
      .strokeColor(COLORS.ink)
      .stroke();
    pdf
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .fillColor(COLORS.ink)
      .text("Digitally issued via Vonmed", signatureX, y + 40, {
        width: 210,
        align: "center",
      });
    pdf
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text(`Dr. ${doctor.name.replace(/^Dr\.?\s+/i, "")}${doctor.licenseNumber ? ` · BMDC Reg. ${doctor.licenseNumber}` : ""}`, signatureX, y + 54, {
        width: 210,
        align: "center",
      });

    drawFooter(
      pdf,
      "This prescription is digitally issued through Vonmed and is valid without a handwritten signature."
    );
  });

  return { buffer, filename };
}
