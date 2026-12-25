const bidi = require("bidi-js")();

// pdfkit לא יודע לסדר שורה שמערבבת עברית, מספרים ואנגלית.
// לכן מחלקים כל שורה לקטעים לפי כיוון, ומציירים אותם אחד אחרי השני.

// מחזיר את קטעי השורה בסדר שבו הם מופיעים על הדף, משמאל לימין
function getVisualRuns(line) {
  const levels = bidi.getEmbeddingLevels(line, "rtl");
  const mirrored = bidi.getMirroredCharactersMap(line, levels);
  const runs = [];

  for (const index of bidi.getReorderedIndices(line, levels)) {
    const isRtl = levels.levels[index] % 2 === 1;
    let last = runs[runs.length - 1];
    if (!last || last.isRtl !== isRtl) {
      last = { isRtl, original: "", visual: "" };
      runs.push(last);
    }
    last.original += line[index];
    last.visual += mirrored.get(index) || line[index]; // סוגריים מתהפכים בעברית
  }

  // הגופן הופך בעצמו קטע שיש בו עברית, ולכן מוסרים לו את הטקסט בסדר הרגיל
  return runs.map(({ isRtl, original, visual }) =>
    isRtl && /[א-ת]/.test(original) ? [...original].reverse().join("") : visual
  );
}

// features גורם ל-pdfkit לטפל בקטע שלם ולא מילה-מילה
const RUN_OPTIONS = { lineBreak: false, features: [] };

function measure(doc, line) {
  return getVisualRuns(line).reduce((width, run) => width + doc.widthOfString(run, RUN_OPTIONS), 0);
}

function wrapLines(doc, text, maxWidth) {
  const lines = [];
  let current = "";
  for (const word of String(text).split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && measure(doc, candidate) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  return [...lines, current];
}

function writeHebrew(doc, text, { align = "right" } = {}) {
  const { left, right, bottom } = doc.page.margins;
  const contentWidth = doc.page.width - left - right;
  const lineHeight = doc.currentLineHeight(true);

  for (const line of wrapLines(doc, text, contentWidth)) {
    if (doc.y + lineHeight > doc.page.height - bottom) doc.addPage();
    const y = doc.y;
    const width = measure(doc, line);
    let x = align === "center" ? left + (contentWidth - width) / 2 : left + contentWidth - width;
    for (const run of getVisualRuns(line)) {
      doc.text(run, x, y, RUN_OPTIONS);
      x += doc.widthOfString(run, RUN_OPTIONS);
    }
    doc.x = left;
    doc.y = y + lineHeight;
  }
  return doc;
}

module.exports = { writeHebrew };
