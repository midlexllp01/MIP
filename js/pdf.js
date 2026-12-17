(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  const PAGE_W = 595.28; // A4 width in pt
  const PAGE_H = 841.89; // A4 height in pt
  const MARGIN_X = 40;
  const MARGIN_TOP = 38;
  const FOOTER_Y = 30;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const MAX_Y_BOTTOM = PAGE_H - 54; // stop above footer

  function sanitizePdfText(input) {
    if (input === null || input === undefined) return '';
    return String(input)
      .replace(/[\u2018\u2019\u201A]/g, "'")
      .replace(/[\u201C\u201D\u201E]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/\u2022/g, '*')
      .replace(/\u00A0/g, ' ')
      .replace(/[^\x20-\x7E\n]/g, '');
  }

  function pdfEscape(str) {
    return sanitizePdfText(str)
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  function rgbStr(rgb) {
    return (
      (rgb[0] / 255).toFixed(4) +
      ' ' +
      (rgb[1] / 255).toFixed(4) +
      ' ' +
      (rgb[2] / 255).toFixed(4)
    );
  }

  // Approximate Helvetica proportional width for accurate text wrapping
  function estimateTextWidth(text, fontSize, isBold) {
    const clean = sanitizePdfText(text);
    const scale = isBold ? 1.04 : 1.0;
    let units = 0;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if ('ilI.,:;!|\'` '.includes(ch)) units += 0.28;
      else if ('fjrt()-[]/'.includes(ch)) units += 0.35;
      else if ('mwMW@%'.includes(ch)) units += 0.84;
      else if (ch >= 'A' && ch <= 'Z') units += 0.67;
      else if (ch >= '0' && ch <= '9') units += 0.56;
      else units += 0.52;
    }
    return units * fontSize * scale;
  }

  function wrapLines(text, maxWidth, fontSize, isBold) {
    const clean = sanitizePdfText(text).replace(/\r\n/g, '\n');
    if (!clean.trim()) return [];
    const paragraphs = clean.split('\n');
    const lines = [];

    for (const para of paragraphs) {
      if (!para.trim()) {
        lines.push('');
        continue;
      }
      const words = para.trim().split(/\s+/);
      let current = '';

      for (const word of words) {
        const candidate = current ? current + ' ' + word : word;
        if (estimateTextWidth(candidate, fontSize, isBold) <= maxWidth) {
          current = candidate;
        } else {
          if (current) lines.push(current);
          // Handle super-long single token
          if (estimateTextWidth(word, fontSize, isBold) > maxWidth) {
            let chunk = '';
            for (const ch of word) {
              if (estimateTextWidth(chunk + ch, fontSize, isBold) > maxWidth && chunk) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            current = chunk;
          } else {
            current = word;
          }
        }
      }
      if (current) lines.push(current);
    }
    return lines;
  }

  function dataUrlToJpegObject(dataUrl, maxW, maxH, cleanOffWhite) {
    return new Promise((resolve) => {
      if (!dataUrl) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          let w = img.naturalWidth || img.width || 240;
          let h = img.naturalHeight || img.height || 100;
          const ratio = Math.min(1, maxW / w, maxH / h);
          w = Math.max(2, Math.round(w * ratio));
          h = Math.max(2, Math.round(h * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          // Lift faint off-white background pixels to pure white for seamless PDF placement
          if (cleanOffWhite) {
            try {
              const imgData = ctx.getImageData(0, 0, w, h);
              const px = imgData.data;
              for (let i = 0; i < px.length; i += 4) {
                if (px[i] > 238 && px[i + 1] > 238 && px[i + 2] > 238) {
                  px[i] = 255;
                  px[i + 1] = 255;
                  px[i + 2] = 255;
                }
              }
              ctx.putImageData(imgData, 0, 0);
            } catch {
              // Ignore if pixel manipulation isn't available
            }
          }

          const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.93);
          const base64 = jpegDataUrl.split(',')[1];
          const binary = atob(base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          resolve({ bytes, width: w, height: h });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function strToAsciiBytes(str) {
    const arr = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      arr[i] = str.charCodeAt(i) & 0xff;
    }
    return arr;
  }

  function concatByteArrays(arrays) {
    let total = 0;
    for (const a of arrays) total += a.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) {
      out.set(a, offset);
      offset += a.length;
    }
    return out;
  }

  class SimplePdfBuilder {
    constructor() {
      this.pages = [];
      this.images = []; // { name, bytes, width, height }
      this.currentStream = [];
      this.newPage();
    }

    newPage() {
      if (this.currentStream.length > 0) {
        this.pages.push(this.currentStream.join('\n'));
      }
      this.currentStream = [];
    }

    // Convert top-down Y (from top edge) to PDF bottom-up Y
    py(yFromTop) {
      return PAGE_H - yFromTop;
    }

    addImageResource(imgObj) {
      if (!imgObj) return null;
      const name = 'Im' + (this.images.length + 1);
      this.images.push({ name, ...imgObj });
      return name;
    }

    drawImage(name, x, yTop, w, h) {
      const yBottom = PAGE_H - yTop - h;
      this.currentStream.push(
        `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${yBottom.toFixed(2)} cm /${name} Do Q`
      );
    }

    rect(x, yTop, w, h, options) {
      const opts = options || {};
      const yBottom = PAGE_H - yTop - h;
      const ops = ['q'];
      if (opts.fill) ops.push(`${rgbStr(opts.fill)} rg`);
      if (opts.stroke) {
        ops.push(`${rgbStr(opts.stroke)} RG`);
        ops.push(`${(opts.lineWidth || 0.7).toFixed(2)} w`);
      }
      ops.push(`${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
      if (opts.fill && opts.stroke) ops.push('B');
      else if (opts.fill) ops.push('f');
      else if (opts.stroke) ops.push('S');
      ops.push('Q');
      this.currentStream.push(ops.join(' '));
    }

    line(x1, y1Top, x2, y2Top, strokeRgb, lineWidth) {
      const ops = [
        'q',
        `${rgbStr(strokeRgb || [203, 213, 225])} RG`,
        `${(lineWidth || 0.7).toFixed(2)} w`,
        `${x1.toFixed(2)} ${this.py(y1Top).toFixed(2)} m`,
        `${x2.toFixed(2)} ${this.py(y2Top).toFixed(2)} l S`,
        'Q',
      ];
      this.currentStream.push(ops.join(' '));
    }

    polyline(points, strokeRgb, lineWidth) {
      if (!points || points.length < 2) return;
      const ops = [
        'q',
        '1 J 1 j',
        `${rgbStr(strokeRgb || [255, 255, 255])} RG`,
        `${(lineWidth || 1.6).toFixed(2)} w`,
        `${points[0][0].toFixed(2)} ${this.py(points[0][1]).toFixed(2)} m`,
      ];
      for (let i = 1; i < points.length; i++) {
        ops.push(`${points[i][0].toFixed(2)} ${this.py(points[i][1]).toFixed(2)} l`);
      }
      ops.push('S Q');
      this.currentStream.push(ops.join(' '));
    }

    text(str, x, yBaselineTop, options) {
      const opts = options || {};
      const font = opts.font || 'F1'; // F1=Helv, F2=Helv-Bold, F3=Helv-Oblique, F4=Times-Italic
      const size = opts.size || 10;
      const color = opts.color || [15, 23, 42];
      const align = opts.align || 'left';
      const isBold = font === 'F2';

      let drawX = x;
      if (align === 'right') {
        drawX = x - estimateTextWidth(str, size, isBold);
      } else if (align === 'center') {
        drawX = x - estimateTextWidth(str, size, isBold) / 2;
      }

      const escaped = pdfEscape(str);
      this.currentStream.push(
        `BT /${font} ${size.toFixed(2)} Tf ${rgbStr(color)} rg 1 0 0 1 ${drawX.toFixed(2)} ${this.py(yBaselineTop).toFixed(2)} Tm (${escaped}) Tj ET`
      );
    }

    buildBlob(footerBranding) {
      if (this.currentStream.length > 0) {
        this.pages.push(this.currentStream.join('\n'));
        this.currentStream = [];
      }

      const totalPages = this.pages.length;
      const muted = [100, 116, 139];
      const ruleColor = [226, 232, 240];

      // Stamp consistent footer on every page
      const finalizedStreams = this.pages.map((stream, index) => {
        const pageNum = index + 1;
        const leftText = `${footerBranding.organizationName}  |  ${footerBranding.tagline}`;
        const centerText = `${footerBranding.cohortLabel} - Intern Assessment Report Card`;
        const rightText = `Page ${pageNum} of ${totalPages}`;
        const ruleY = PAGE_H - (FOOTER_Y + 12);
        const textY = PAGE_H - FOOTER_Y;

        const footerOps = [
          `q ${rgbStr(ruleColor)} RG 0.7 w ${MARGIN_X.toFixed(2)} ${this.py(ruleY).toFixed(2)} m ${(PAGE_W - MARGIN_X).toFixed(2)} ${this.py(ruleY).toFixed(2)} l S Q`,
          `BT /F2 8.00 Tf ${rgbStr(footerBranding.primaryRgb)} rg 1 0 0 1 ${MARGIN_X.toFixed(2)} ${this.py(textY).toFixed(2)} Tm (${pdfEscape(leftText)}) Tj ET`,
          `BT /F1 7.80 Tf ${rgbStr(muted)} rg 1 0 0 1 ${(PAGE_W / 2 - estimateTextWidth(centerText, 7.8, false) / 2).toFixed(2)} ${this.py(textY).toFixed(2)} Tm (${pdfEscape(centerText)}) Tj ET`,
          `BT /F2 8.00 Tf ${rgbStr(muted)} rg 1 0 0 1 ${(PAGE_W - MARGIN_X - estimateTextWidth(rightText, 8, true)).toFixed(2)} ${this.py(textY).toFixed(2)} Tm (${pdfEscape(rightText)}) Tj ET`,
        ];
        return stream + '\n' + footerOps.join('\n');
      });

      // Assemble PDF 1.4 binary objects
      // Obj 1: Catalog
      // Obj 2: Pages
      // Obj 3..6: Standard Type1 Fonts (F1=Helvetica, F2=Helvetica-Bold, F3=Helvetica-Oblique, F4=Times-Italic)
      // Obj 7..: Image XObjects (if any)
      // Next: Page & Content Stream pairs
      const objects = [];
      const addObject = (bytes) => {
        objects.push(bytes);
        return objects.length;
      };

      // Reserve slots 1 and 2
      objects.push(null); // 1: Catalog
      objects.push(null); // 2: Pages

      const f1 = addObject(strToAsciiBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'));
      const f2 = addObject(strToAsciiBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'));
      const f3 = addObject(strToAsciiBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>'));
      const f4 = addObject(strToAsciiBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>'));

      const imageEntries = [];
      for (const img of this.images) {
        const dict = `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`;
        const end = '\nendstream';
        const objNum = addObject(concatByteArrays([strToAsciiBytes(dict), img.bytes, strToAsciiBytes(end)]));
        imageEntries.push(`/${img.name} ${objNum} 0 R`);
      }

      const xObjectDict = imageEntries.length > 0 ? `/XObject << ${imageEntries.join(' ')} >>` : '';
      const resourcesDict = `<< /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R /F4 ${f4} 0 R >> ${xObjectDict} >>`;

      const pageObjNums = [];
      for (const streamText of finalizedStreams) {
        const streamBytes = strToAsciiBytes(streamText);
        const contentObjNum = addObject(
          concatByteArrays([
            strToAsciiBytes(`<< /Length ${streamBytes.length} >>\nstream\n`),
            streamBytes,
            strToAsciiBytes('\nendstream'),
          ])
        );
        const pageObjNum = addObject(
          strToAsciiBytes(
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources ${resourcesDict} /Contents ${contentObjNum} 0 R >>`
          )
        );
        pageObjNums.push(pageObjNum);
      }

      objects[0] = strToAsciiBytes('<< /Type /Catalog /Pages 2 0 R >>');
      objects[1] = strToAsciiBytes(
        `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`
      );

      const chunks = [];
      const header = new Uint8Array([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
        0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, // binary comment
      ]);
      chunks.push(header);
      let cursor = header.length;

      const offsets = [0]; // object 0
      for (let i = 0; i < objects.length; i++) {
        offsets.push(cursor);
        const prefix = strToAsciiBytes(`${i + 1} 0 obj\n`);
        const suffix = strToAsciiBytes('\nendobj\n');
        chunks.push(prefix, objects[i], suffix);
        cursor += prefix.length + objects[i].length + suffix.length;
      }

      const xrefOffset = cursor;
      let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i < offsets.length; i++) {
        xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
      }
      xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
      chunks.push(strToAsciiBytes(xref));

      return new Blob([concatByteArrays(chunks)], { type: 'application/pdf' });
    }
  }

  async function downloadAssessmentPdf(record, branding) {
    const {
      ASSESSMENT_CRITERIA,
      RATING_BANDS,
      RECOMMENDATION_OPTIONS,
      CERTIFICATION_STATEMENT,
      calculateScoreSummary,
      formatDisplayDate,
      sanitizeFilename,
    } = Midlex.data;

    const mono = branding.printTheme === 'monochrome';
    const PRIMARY = mono ? [17, 24, 39] : [11, 79, 36]; // Midlex Deep Forest Green
    const ACCENT = mono ? [75, 85, 99] : [198, 152, 46]; // Midlex Metallic Gold
    const GOLD = mono ? [107, 114, 128] : [198, 152, 46];
    const SLATE_TEXT = [15, 23, 42];
    const MUTED = [100, 116, 139];
    const BORDER = [203, 213, 225];
    const SOFT_BG = [247, 249, 247];
    const WHITE = [255, 255, 255];

    const summary = calculateScoreSummary(record.scores);
    const pdf = new SimplePdfBuilder();

    const activeLogoSrc = Midlex.data.getActiveLogoSrc(branding);

    // Pre-convert official/uploaded logo and any drawn/uploaded signatures into JPEG resources
    const [logoImg, supSigImg, coordSigImg] = await Promise.all([
      activeLogoSrc ? dataUrlToJpegObject(activeLogoSrc, 560, 220, true) : Promise.resolve(null),
      (record.approval.supervisorSignature.mode === 'drawn' ||
        record.approval.supervisorSignature.mode === 'uploaded') &&
      record.approval.supervisorSignature.imageDataUrl
        ? dataUrlToJpegObject(record.approval.supervisorSignature.imageDataUrl, 420, 130)
        : Promise.resolve(null),
      (record.approval.coordinatorSignature.mode === 'drawn' ||
        record.approval.coordinatorSignature.mode === 'uploaded') &&
      record.approval.coordinatorSignature.imageDataUrl
        ? dataUrlToJpegObject(record.approval.coordinatorSignature.imageDataUrl, 420, 130)
        : Promise.resolve(null),
    ]);

    const logoName = pdf.addImageResource(logoImg);
    const supSigName = pdf.addImageResource(supSigImg);
    const coordSigName = pdf.addImageResource(coordSigImg);

    let y = MARGIN_TOP;

    const drawSectionHeading = (title) => {
      pdf.rect(MARGIN_X, y, CONTENT_W, 20, { fill: PRIMARY });
      pdf.rect(MARGIN_X, y, 4, 20, { fill: ACCENT });
      pdf.text(title, MARGIN_X + 12, y + 13.5, { font: 'F2', size: 9.5, color: WHITE });
      y += 26;
    };

    const drawContinuationHeader = () => {
      pdf.rect(MARGIN_X, MARGIN_TOP, CONTENT_W, 22, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
      pdf.rect(MARGIN_X, MARGIN_TOP, 3.5, 22, { fill: PRIMARY });
      pdf.text(`${branding.organizationName}  |  ${branding.cohortLabel}`, MARGIN_X + 10, MARGIN_TOP + 14, {
        font: 'F2',
        size: 8.5,
        color: PRIMARY,
      });
      const internLabel = record.internDetails.fullName
        ? `Intern: ${record.internDetails.fullName}`
        : 'Individual Intern Assessment Report Card';
      pdf.text(internLabel, PAGE_W - MARGIN_X - 8, MARGIN_TOP + 14, {
        font: 'F1',
        size: 8.5,
        color: MUTED,
        align: 'right',
      });
      y = MARGIN_TOP + 34;
    };

    const ensureSpace = (neededHeight) => {
      if (y + neededHeight > MAX_Y_BOTTOM) {
        pdf.newPage();
        drawContinuationHeader();
      }
    };

    // ================= PAGE 1: OFFICIAL HEADER =================
    // Top ribbon accent
    pdf.rect(MARGIN_X, y, CONTENT_W, 4, { fill: PRIMARY });
    pdf.rect(MARGIN_X + CONTENT_W * 0.72, y, CONTENT_W * 0.28, 4, { fill: ACCENT });
    y += 14;

    // Logo or Vector Midlex Crest on left, Cohort pill on right
    if (logoName && logoImg) {
      const maxH = 44;
      const maxW = 165;
      const ratio = Math.min(maxW / logoImg.width, maxH / logoImg.height);
      const drawW = logoImg.width * ratio;
      const drawH = logoImg.height * ratio;
      pdf.drawImage(logoName, MARGIN_X, y - 2, drawW, drawH);
    } else {
      // Crisp vector Midlex badge
      pdf.rect(MARGIN_X, y, 32, 32, { fill: PRIMARY });
      pdf.polyline(
        [
          [MARGIN_X + 7, y + 23],
          [MARGIN_X + 7, y + 9],
          [MARGIN_X + 16, y + 17.5],
          [MARGIN_X + 25, y + 9],
          [MARGIN_X + 25, y + 23],
        ],
        WHITE,
        2.1
      );
      pdf.line(MARGIN_X + 11.5, y + 24.5, MARGIN_X + 20.5, y + 24.5, ACCENT, 2.1);
      pdf.text(branding.organizationName, MARGIN_X + 40, y + 15, {
        font: 'F2',
        size: 16,
        color: PRIMARY,
      });
      pdf.text(branding.tagline.toUpperCase(), MARGIN_X + 40, y + 27, {
        font: 'F2',
        size: 7.5,
        color: ACCENT,
      });
    }

    // Cohort Tag Pill on right
    const cohortW = Math.max(106, estimateTextWidth(branding.cohortLabel, 8.5, true) + 22);
    pdf.rect(PAGE_W - MARGIN_X - cohortW, y + 4, cohortW, 20, {
      fill: SOFT_BG,
      stroke: ACCENT,
      lineWidth: 0.9,
    });
    pdf.text(branding.cohortLabel, PAGE_W - MARGIN_X - cohortW / 2, y + 17, {
      font: 'F2',
      size: 8.5,
      color: PRIMARY,
      align: 'center',
    });

    y += 44;

    // Document Title Banner
    const titleLines = wrapLines(branding.programmeTitle, CONTENT_W - 10, 12.5, true);
    for (const line of titleLines) {
      pdf.text(line, PAGE_W / 2, y + 10, {
        font: 'F2',
        size: 12.5,
        color: PRIMARY,
        align: 'center',
      });
      y += 16;
    }

    pdf.text(`${branding.cohortLabel}   |   ${branding.tagline.toUpperCase()}`, PAGE_W / 2, y + 4, {
      font: 'F2',
      size: 8.5,
      color: ACCENT,
      align: 'center',
    });
    y += 13;
    pdf.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, BORDER, 0.9);
    y += 14;

    // ================= SECTION A: INTERN'S DETAILS =================
    drawSectionHeading("SECTION A: INTERN'S DETAILS");

    const detailsRows = [
      ['Full Name', record.internDetails.fullName],
      ['Institution', record.internDetails.institution],
      ['Course of Study', record.internDetails.courseOfStudy],
      ['Department / Unit', record.internDetails.department],
      ['Internship Period', record.internDetails.internshipPeriod],
      ['Name of Supervisor', record.internDetails.supervisorName],
    ];

    const colLabelW = 152;
    const colValW = CONTENT_W - colLabelW;
    const detailRowH = 22;

    // Table header
    pdf.rect(MARGIN_X, y, colLabelW, 20, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
    pdf.rect(MARGIN_X + colLabelW, y, colValW, 20, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
    pdf.text('PARTICULARS', MARGIN_X + 8, y + 13, { font: 'F2', size: 8, color: MUTED });
    pdf.text('INFORMATION', MARGIN_X + colLabelW + 8, y + 13, { font: 'F2', size: 8, color: MUTED });
    y += 20;

    for (let i = 0; i < detailsRows.length; i++) {
      const [label, val] = detailsRows[i];
      const bg = i % 2 === 1 ? [252, 253, 255] : WHITE;
      pdf.rect(MARGIN_X, y, colLabelW, detailRowH, { fill: bg, stroke: BORDER, lineWidth: 0.6 });
      pdf.rect(MARGIN_X + colLabelW, y, colValW, detailRowH, { fill: bg, stroke: BORDER, lineWidth: 0.6 });
      pdf.text(label, MARGIN_X + 8, y + 14.2, { font: 'F2', size: 9, color: PRIMARY });
      if (val && val.trim()) {
        const clipped = wrapLines(val.trim(), colValW - 16, 9.2, false)[0] || '';
        pdf.text(clipped, MARGIN_X + colLabelW + 8, y + 14.2, { font: 'F1', size: 9.2, color: SLATE_TEXT });
      }
      y += detailRowH;
    }

    y += 18;

    // ================= SECTION B: PERFORMANCE SCORECARD =================
    drawSectionHeading('SECTION B: PERFORMANCE SCORECARD');

    pdf.text(
      'Assessment Scale: Each criterion is scored according to the maximum points allocated.',
      MARGIN_X,
      y + 5,
      { font: 'F3', size: 8.5, color: MUTED }
    );
    y += 14;

    const snW = 36;
    const maxWCol = 66;
    const scoreWCol = 82;
    const critW = CONTENT_W - snW - maxWCol - scoreWCol;
    const scoreRowH = 23;

    // Header row
    pdf.rect(MARGIN_X, y, snW, 22, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
    pdf.rect(MARGIN_X + snW, y, critW, 22, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
    pdf.rect(MARGIN_X + snW + critW, y, maxWCol, 22, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
    pdf.rect(MARGIN_X + snW + critW + maxWCol, y, scoreWCol, 22, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });

    pdf.text('S/N', MARGIN_X + snW / 2, y + 14, { font: 'F2', size: 8, color: PRIMARY, align: 'center' });
    pdf.text('ASSESSMENT CRITERIA', MARGIN_X + snW + 8, y + 14, { font: 'F2', size: 8, color: PRIMARY });
    pdf.text('MAX PTS', MARGIN_X + snW + critW + maxWCol / 2, y + 14, {
      font: 'F2',
      size: 8,
      color: PRIMARY,
      align: 'center',
    });
    pdf.text('SCORE', MARGIN_X + snW + critW + maxWCol + scoreWCol / 2, y + 14, {
      font: 'F2',
      size: 8,
      color: PRIMARY,
      align: 'center',
    });
    y += 22;

    for (let i = 0; i < ASSESSMENT_CRITERIA.length; i++) {
      const c = ASSESSMENT_CRITERIA[i];
      const val = record.scores[c.key];
      const rowBg = i % 2 === 1 ? [250, 252, 254] : WHITE;

      pdf.rect(MARGIN_X, y, snW, scoreRowH, { fill: rowBg, stroke: BORDER, lineWidth: 0.6 });
      pdf.rect(MARGIN_X + snW, y, critW, scoreRowH, { fill: rowBg, stroke: BORDER, lineWidth: 0.6 });
      pdf.rect(MARGIN_X + snW + critW, y, maxWCol, scoreRowH, { fill: rowBg, stroke: BORDER, lineWidth: 0.6 });
      pdf.rect(MARGIN_X + snW + critW + maxWCol, y, scoreWCol, scoreRowH, {
        fill: rowBg,
        stroke: BORDER,
        lineWidth: 0.6,
      });

      pdf.text(String(c.sn), MARGIN_X + snW / 2, y + 14.8, {
        font: 'F2',
        size: 9,
        color: MUTED,
        align: 'center',
      });
      pdf.text(c.label, MARGIN_X + snW + 8, y + 14.8, {
        font: 'F1',
        size: 9.2,
        color: SLATE_TEXT,
      });
      pdf.text(String(c.maxPoints), MARGIN_X + snW + critW + maxWCol / 2, y + 14.8, {
        font: 'F1',
        size: 9,
        color: MUTED,
        align: 'center',
      });
      const scoreText =
        val !== null && val !== undefined ? `${val} / ${c.maxPoints}` : `___ / ${c.maxPoints}`;
      pdf.text(scoreText, MARGIN_X + snW + critW + maxWCol + scoreWCol / 2, y + 14.8, {
        font: val !== null && val !== undefined ? 'F2' : 'F1',
        size: 9.2,
        color: val !== null && val !== undefined ? PRIMARY : MUTED,
        align: 'center',
      });

      y += scoreRowH;
    }

    // Total Row
    const totalH = 26;
    pdf.rect(MARGIN_X, y, snW + critW, totalH, { fill: PRIMARY, stroke: PRIMARY, lineWidth: 0.6 });
    pdf.rect(MARGIN_X + snW + critW, y, maxWCol, totalH, { fill: PRIMARY, stroke: PRIMARY, lineWidth: 0.6 });
    pdf.rect(MARGIN_X + snW + critW + maxWCol, y, scoreWCol, totalH, {
      fill: ACCENT,
      stroke: ACCENT,
      lineWidth: 0.6,
    });
    pdf.text('TOTAL SCORE', MARGIN_X + snW + 8, y + 16.5, { font: 'F2', size: 9.8, color: WHITE });
    pdf.text('100', MARGIN_X + snW + critW + maxWCol / 2, y + 16.5, {
      font: 'F2',
      size: 9.8,
      color: WHITE,
      align: 'center',
    });
    const totalText = summary.hasAnyScore ? `${summary.totalScore} / 100` : '___ / 100';
    pdf.text(totalText, MARGIN_X + snW + critW + maxWCol + scoreWCol / 2, y + 16.5, {
      font: 'F2',
      size: 10.5,
      color: WHITE,
      align: 'center',
    });

    // ================= PAGE 2: COMMENTS, RATING, RECOMMENDATION, APPROVAL =================
    pdf.newPage();
    drawContinuationHeader();

    // SECTION C: SUPERVISOR'S COMMENTS
    drawSectionHeading("SECTION C: SUPERVISOR'S COMMENTS");

    const commentBlocks = [
      ['1. Key Tasks and Responsibilities Undertaken', record.comments.keyTasks],
      ['2. Notable Strengths and Contributions', record.comments.notableStrengths],
      ['3. Areas for Improvement', record.comments.areasForImprovement],
      ['4. General Assessment', record.comments.generalAssessment],
    ];

    for (const [heading, body] of commentBlocks) {
      const wrapped = wrapLines(body || '', CONTENT_W - 18, 8.8, false);
      const lineCount = Math.max(2, wrapped.length);
      const boxH = 18 + lineCount * 12.2 + 8;

      ensureSpace(boxH + 8);

      pdf.rect(MARGIN_X, y, CONTENT_W, 17, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
      pdf.text(heading, MARGIN_X + 8, y + 11.8, { font: 'F2', size: 8.5, color: PRIMARY });

      const bodyH = boxH - 17;
      pdf.rect(MARGIN_X, y + 17, CONTENT_W, bodyH, { fill: WHITE, stroke: BORDER, lineWidth: 0.6 });

      if (wrapped.length > 0) {
        let ty = y + 30;
        for (const line of wrapped) {
          pdf.text(line, MARGIN_X + 9, ty, { font: 'F1', size: 8.8, color: SLATE_TEXT });
          ty += 12.2;
        }
      } else {
        // Neat writing lines for blank printable form
        pdf.line(MARGIN_X + 10, y + 33, PAGE_W - MARGIN_X - 10, y + 33, BORDER, 0.5);
        pdf.line(MARGIN_X + 10, y + 46, PAGE_W - MARGIN_X - 10, y + 46, BORDER, 0.5);
      }

      y += boxH + 7;
    }

    y += 5;

    // SECTION D: FINAL PERFORMANCE RATING
    ensureSpace(148);
    drawSectionHeading('SECTION D: FINAL PERFORMANCE RATING');

    const scaleW = 248;
    const summaryW = CONTENT_W - scaleW - 14;
    const scaleRowH = 17;
    const scaleStartY = y;

    // Scale table header
    pdf.rect(MARGIN_X, y, 92, 18, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
    pdf.rect(MARGIN_X + 92, y, scaleW - 92, 18, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
    pdf.text('SCORE', MARGIN_X + 8, y + 12, { font: 'F2', size: 7.8, color: MUTED });
    pdf.text('RATING', MARGIN_X + 100, y + 12, { font: 'F2', size: 7.8, color: MUTED });
    y += 18;

    for (const band of RATING_BANDS) {
      const isActive = summary.ratingBand && summary.ratingBand.label === band.label;
      const fill = isActive ? PRIMARY : WHITE;
      const txtColor = isActive ? WHITE : SLATE_TEXT;
      pdf.rect(MARGIN_X, y, 92, scaleRowH, { fill, stroke: BORDER, lineWidth: 0.6 });
      pdf.rect(MARGIN_X + 92, y, scaleW - 92, scaleRowH, { fill, stroke: BORDER, lineWidth: 0.6 });
      pdf.text(band.pdfRange, MARGIN_X + 8, y + 11.8, {
        font: isActive ? 'F2' : 'F1',
        size: 8.3,
        color: txtColor,
      });
      pdf.text(band.label + (isActive ? '  *' : ''), MARGIN_X + 100, y + 11.8, {
        font: isActive ? 'F2' : 'F1',
        size: 8.3,
        color: txtColor,
      });
      y += scaleRowH;
    }

    const scaleTotalH = y - scaleStartY;

    // Right side summary card
    const cardX = MARGIN_X + scaleW + 14;
    pdf.rect(cardX, scaleStartY, summaryW, scaleTotalH, {
      fill: SOFT_BG,
      stroke: BORDER,
      lineWidth: 0.7,
    });
    pdf.rect(cardX, scaleStartY, summaryW, 3.5, { fill: ACCENT });

    pdf.text("INTERN'S FINAL SCORE", cardX + 14, scaleStartY + 24, {
      font: 'F2',
      size: 7.8,
      color: MUTED,
    });
    const finalScoreDisplay = summary.hasAnyScore ? `${summary.totalScore} / 100` : '_______ / 100';
    pdf.text(finalScoreDisplay, cardX + 14, scaleStartY + 46, {
      font: 'F2',
      size: 20,
      color: PRIMARY,
    });

    pdf.line(cardX + 14, scaleStartY + 58, cardX + summaryW - 14, scaleStartY + 58, BORDER, 0.7);

    pdf.text('OVERALL PERFORMANCE RATING', cardX + 14, scaleStartY + 76, {
      font: 'F2',
      size: 7.8,
      color: MUTED,
    });

    if (summary.ratingBand) {
      const badgeColor = mono ? PRIMARY : summary.ratingBand.rgb;
      pdf.rect(cardX + 14, scaleStartY + 84, summaryW - 28, 24, { fill: badgeColor });
      pdf.text(summary.ratingBand.label.toUpperCase(), cardX + summaryW / 2, scaleStartY + 99.5, {
        font: 'F2',
        size: 10,
        color: WHITE,
        align: 'center',
      });
    } else {
      pdf.line(cardX + 14, scaleStartY + 102, cardX + summaryW - 14, scaleStartY + 102, MUTED, 0.7);
    }

    y += 14;

    // SECTION E: SUPERVISOR'S RECOMMENDATION
    ensureSpace(88);
    drawSectionHeading("SECTION E: SUPERVISOR'S RECOMMENDATION");

    pdf.text('Please tick the appropriate option:', MARGIN_X, y + 4, {
      font: 'F3',
      size: 8.5,
      color: MUTED,
    });
    y += 12;

    const recColW = (CONTENT_W - 10) / 2;
    const recBoxH = 24;
    for (let i = 0; i < RECOMMENDATION_OPTIONS.length; i++) {
      const opt = RECOMMENDATION_OPTIONS[i];
      const col = i % 2;
      const row = Math.floor(i / 2);
      const rx = MARGIN_X + col * (recColW + 10);
      const ry = y + row * (recBoxH + 6);
      const isChecked = (record.recommendations || []).includes(opt.key);

      pdf.rect(rx, ry, recColW, recBoxH, {
        fill: isChecked ? [240, 253, 250] : WHITE,
        stroke: isChecked ? ACCENT : BORDER,
        lineWidth: isChecked ? 0.9 : 0.6,
      });

      // Checkbox square
      const cbX = rx + 8;
      const cbY = ry + 6.5;
      pdf.rect(cbX, cbY, 11, 11, {
        fill: isChecked ? ACCENT : WHITE,
        stroke: isChecked ? ACCENT : PRIMARY,
        lineWidth: 0.9,
      });
      if (isChecked) {
        pdf.polyline(
          [
            [cbX + 2.5, cbY + 5.7],
            [cbX + 4.8, cbY + 8.4],
            [cbX + 8.8, cbY + 3.0],
          ],
          WHITE,
          1.6
        );
      }

      pdf.text(opt.label, cbX + 17, ry + 15, {
        font: isChecked ? 'F2' : 'F1',
        size: 8.3,
        color: SLATE_TEXT,
      });
    }

    y += 2 * (recBoxH + 6) + 10;

    // SECTION F: APPROVAL AND CERTIFICATION
    ensureSpace(165);
    drawSectionHeading('SECTION F: APPROVAL AND CERTIFICATION');

    const certLines = wrapLines(CERTIFICATION_STATEMENT, CONTENT_W - 16, 8.4, false);
    const certBoxH = certLines.length * 11.5 + 12;
    pdf.rect(MARGIN_X, y, CONTENT_W, certBoxH, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
    let cy = y + 14;
    for (const line of certLines) {
      pdf.text(line, MARGIN_X + 8, cy, { font: 'F3', size: 8.4, color: SLATE_TEXT });
      cy += 11.5;
    }
    y += certBoxH + 10;

    // Two side-by-side certification cards
    const sigCardW = (CONTENT_W - 12) / 2;
    const sigCardH = 122;

    const drawSignatureCard = (x, cardY, title, fields, sigData, sigImgObj, sigResName, dateStr) => {
      pdf.rect(x, cardY, sigCardW, sigCardH, { fill: WHITE, stroke: BORDER, lineWidth: 0.7 });
      pdf.rect(x, cardY, sigCardW, 18, { fill: SOFT_BG, stroke: BORDER, lineWidth: 0.6 });
      pdf.text(title, x + 8, cardY + 12.2, { font: 'F2', size: 8, color: PRIMARY });

      let fy = cardY + 31;
      for (const [lbl, val] of fields) {
        pdf.text(lbl + ':', x + 8, fy, { font: 'F2', size: 7.8, color: MUTED });
        const lblW = estimateTextWidth(lbl + ':', 7.8, true);
        if (val && val.trim()) {
          const clipped = wrapLines(val.trim(), sigCardW - lblW - 22, 8.5, false)[0] || '';
          pdf.text(clipped, x + 12 + lblW, fy, { font: 'F1', size: 8.5, color: SLATE_TEXT });
        }
        pdf.line(x + 12 + lblW, fy + 2.5, x + sigCardW - 10, fy + 2.5, BORDER, 0.5);
        fy += 17;
      }

      // Signature area
      const sigBaseY = cardY + sigCardH - 28;
      pdf.text('Signature:', x + 8, sigBaseY, { font: 'F2', size: 7.8, color: MUTED });
      const sigLineX1 = x + 54;
      const sigLineX2 = x + sigCardW - 10;
      pdf.line(sigLineX1, sigBaseY + 2, sigLineX2, sigBaseY + 2, BORDER, 0.6);

      if (sigData.mode === 'typed' && sigData.typedText && sigData.typedText.trim()) {
        pdf.text(sigData.typedText.trim(), sigLineX1 + 6, sigBaseY - 2, {
          font: 'F4',
          size: 14,
          color: PRIMARY,
        });
      } else if ((sigData.mode === 'drawn' || sigData.mode === 'uploaded') && sigResName && sigImgObj) {
        const availW = sigLineX2 - sigLineX1 - 8;
        const availH = 26;
        const ratio = Math.min(availW / sigImgObj.width, availH / sigImgObj.height);
        const dw = sigImgObj.width * ratio;
        const dh = sigImgObj.height * ratio;
        pdf.drawImage(sigResName, sigLineX1 + 4, sigBaseY - dh + 1, dw, dh);
      }

      // Date row
      const dateY = cardY + sigCardH - 10;
      pdf.text('Date:', x + 8, dateY, { font: 'F2', size: 7.8, color: MUTED });
      if (dateStr) {
        pdf.text(formatDisplayDate(dateStr), x + 36, dateY, { font: 'F1', size: 8.5, color: SLATE_TEXT });
      }
      pdf.line(x + 34, dateY + 2, x + sigCardW - 10, dateY + 2, BORDER, 0.5);
    };

    drawSignatureCard(
      MARGIN_X,
      y,
      'SUPERVISOR CERTIFICATION',
      [
        ["Supervisor's Name", record.approval.supervisorName],
        ['Designation', record.approval.supervisorDesignation],
      ],
      record.approval.supervisorSignature,
      supSigImg,
      supSigName,
      record.approval.supervisorDate
    );

    drawSignatureCard(
      MARGIN_X + sigCardW + 12,
      y,
      'REVIEWED AND ENDORSED BY',
      [['Programme Coordinator', record.approval.coordinatorName]],
      record.approval.coordinatorSignature,
      coordSigImg,
      coordSigName,
      record.approval.coordinatorDate
    );

    // Build & trigger PDF download
    const blob = pdf.buildBlob({
      organizationName: branding.organizationName,
      tagline: branding.tagline,
      cohortLabel: branding.cohortLabel,
      primaryRgb: PRIMARY,
      goldRgb: GOLD,
    });

    const internSlug = record.internDetails.fullName
      ? sanitizeFilename(record.internDetails.fullName)
      : 'Blank_Template';
    Midlex.storage.triggerBlobDownload(blob, `Midlex_Assessment_Report_Card_${internSlug}.pdf`);
  }

  Midlex.pdf = {
    downloadAssessmentPdf,
  };
})(window);
