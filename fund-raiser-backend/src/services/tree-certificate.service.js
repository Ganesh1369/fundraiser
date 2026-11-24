const PDFDocument = require('pdfkit');
const SVGtoPDF = require('svg-to-pdfkit');
const fs = require('fs');
const path = require('path');

// "Certificate of Tree Donation" — the client-approved SVG template does all
// the design work (header, title, ROOTS wave, decorative leaves). This module
// only paints four dynamic fields on top:
//   - donor name in Great Vibes green script, above the underline
//   - trees donated in Montserrat 23.2pt, under the TREES DONATED label
//   - amount (₹) in Montserrat 23.2pt, under the AMOUNT label
//   - date (e.g. "27 July 2026") in Montserrat 23.2pt, under the DATE label
// The template's placeholder values were removed by the designer, so no
// whitewash is needed — plain overlay is enough.

const ASSETS = path.join(__dirname, '..', 'assets');
const FONTS = path.join(ASSETS, 'fonts');
const F = {
    script: path.join(FONTS, 'GreatVibes-Regular.ttf'),
    montBold: path.join(FONTS, 'Montserrat-Bold.ttf')
};
const TEMPLATE_SVG = fs.readFileSync(
    path.join(ASSETS, 'cert', 'tree-donation-certificate-plainv3.svg'),
    'utf8'
);

// SVG viewBox — used as the PDF page size so overlay coords map 1:1.
const PAGE_W = 1086;
const PAGE_H = 814.5;

// Matches the template palette (sampled from the CERTIFICATE title / GREENER accent).
const NAME_GREEN = '#2e6d49';
const VALUE_GREEN = '#2e6d49';

// Slot coordinates measured against the SVG viewBox by inspecting DOM bboxes.
// name.cx / name.y position a Great Vibes headline just above the underline.
// The three stat labels sit with baseline at ~y=582; values are left-aligned
// under each label at textY=602 (baseline lands ~y=623).
const SLOT = {
    name:   { cx: 545, y: 373, w: 540, fontSize: 54 },
    trees:  { textX: 283, textY: 601 },
    amount: { textX: 527, textY: 601 },
    date:   { textX: 773, textY: 601 }
};
const STAT_FONT_SIZE = 20;

const fmtCurrency = (amount) =>
    '₹' + Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 0 });

const fmtDate = (d) => {
    const dt = d instanceof Date ? d : new Date(d);
    return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
};

// "NAVEEN KOTTAM" / "naveen kottam" -> "Naveen Kottam". Only the first letter
// of each word is capital, whatever case the donor typed. Words split on
// spaces, dots and hyphens ("r.k. sharma-rao" -> "R.K. Sharma-Rao").
const formatName = (raw) =>
    String(raw || '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLocaleLowerCase('en-IN')
        .replace(/(^|[\s.\-])(\p{L})/gu, (_, sep, ch) => sep + ch.toLocaleUpperCase('en-IN'));

// True if every character of `text` exists in the registered font. Great
// Vibes only covers Latin; anything else falls back to Montserrat.
const fontHasGlyphs = (doc, fontName, text) => {
    doc.font(fontName);
    const f = doc._font && doc._font.font;
    if (!f || typeof f.hasGlyphForCodePoint !== 'function') return true;
    for (const ch of text) {
        if (ch === ' ') continue;
        if (!f.hasGlyphForCodePoint(ch.codePointAt(0))) return false;
    }
    return true;
};

/**
 * Draw the certificate onto an existing PDFDocument.
 * @param {PDFDocument} doc
 * @param {object} data - { donorName, trees, amount, date }
 */
const drawCertificate = (doc, data) => {
    const { donorName, trees, amount, date } = data;

    doc.registerFont('Script', F.script);
    doc.registerFont('MontBold', F.montBold);

    SVGtoPDF(doc, TEMPLATE_SVG, 0, 0, { width: PAGE_W, height: PAGE_H });

    // Donor name — Great Vibes green script, centred above the underline.
    // Always one line: shrink the font until it fits the slot (never wrap —
    // a wrapped second line lands on top of the "Thank you" text below).
    const name = formatName(donorName) || 'Valued Donor';
    const fontName = fontHasGlyphs(doc, 'Script', name) ? 'Script' : 'MontBold';
    doc.font(fontName);
    let size = SLOT.name.fontSize;
    while (size > 8 && doc.fontSize(size).widthOfString(name) > SLOT.name.w) size -= 1;
    doc.fontSize(size);
    // Keep the baseline where the full-size name would sit, so a smaller
    // name still rests on the underline instead of floating above it.
    const ascent = (doc._font.ascender || 800) / 1000;
    const y = SLOT.name.y + ascent * (SLOT.name.fontSize - size);
    const x = SLOT.name.cx - doc.widthOfString(name) / 2;
    doc.fillColor(NAME_GREEN).text(name, x, y, { lineBreak: false });

    // Stats — Montserrat Bold 23.2pt, cert green, left-aligned under each label.
    doc.font('MontBold').fontSize(STAT_FONT_SIZE).fillColor(VALUE_GREEN);
    doc.text(String(trees), SLOT.trees.textX, SLOT.trees.textY, { lineBreak: false });
    doc.text(fmtCurrency(amount), SLOT.amount.textX, SLOT.amount.textY, { lineBreak: false });
    doc.text(fmtDate(date), SLOT.date.textX, SLOT.date.textY, { lineBreak: false });
};

/** Render the certificate to a writable stream (file / HTTP response). */
const renderTreeCertificate = (data, stream) => {
    const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 });
    doc.pipe(stream);
    drawCertificate(doc, data);
    doc.end();
};

/** Render the certificate and resolve to a PDF Buffer (for email attachment). */
const generateTreeCertificateBuffer = (data) => new Promise((resolve, reject) => {
    try {
        const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 });
        const chunks = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        drawCertificate(doc, data);
        doc.end();
    } catch (err) {
        reject(err);
    }
});

module.exports = { renderTreeCertificate, generateTreeCertificateBuffer };
