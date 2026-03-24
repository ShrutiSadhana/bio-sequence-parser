import { useState, useRef, useCallback } from "react";

// ─── Constants ────────────────────────────────────────────────────────────────
const AMINO_ACIDS = "ACDEFGHIKLMNPQRSTVWXY";
const PROTEIN_ONLY_LETTERS = new Set(["D","E","F","H","I","K","L","M","P","Q","R","V","W","Y"]);
const AMINO_ACIDS_NONNUCLEOTIDE = "DEFHIKLMNPQRSVWXY";
const GC_COLOR = "rgb(223, 70, 9)";
const AT_COLOR = "rgb(67, 195, 10)";
const AA_COLOR = "rgb(225, 188, 13)";

// ─── Helpers ──────────────────────────────────────────────────────────────────
function detectSequenceType(sequence) {
  for (const ch of sequence.toUpperCase()) {
    if (PROTEIN_ONLY_LETTERS.has(ch)) return "protein";
  }
  return "nucleotide";
}

function highlightBase(base, seqType) {
  const upper = base.toUpperCase();
  if (seqType === "protein") {
    return AMINO_ACIDS.includes(upper) ? AA_COLOR : null;
  }
  if (upper === "G" || upper === "C") return GC_COLOR;
  if (upper === "A" || upper === "T") return AT_COLOR;
  return null;
}

function computeStats(sequence, seqType) {
  const seqLen = sequence.length;
  const gcCount = (sequence.match(/[GCgc]/g) || []).length;
  const gcContent = seqLen > 0 ? (gcCount / seqLen) * 100 : 0;
  const aaLetters = seqType === "protein" ? AMINO_ACIDS : AMINO_ACIDS_NONNUCLEOTIDE;
  const aaCounts = {};
  for (const aa of aaLetters) aaCounts[aa] = 0;
  for (const ch of sequence.toUpperCase()) {
    if (aaLetters.includes(ch)) aaCounts[ch]++;
  }
  const aaData = {};
  for (const aa of aaLetters) {
    aaData[aa] = {
      count: aaCounts[aa],
      percentage: seqLen > 0 ? (aaCounts[aa] / seqLen) * 100 : 0,
    };
  }
  return { gcContent, seqLen, aaData, aaLetters };
}

function parseFasta(content) {
  const lines = content.split("\n");
  const sequence = lines.filter(l => !l.startsWith(">")).join("").replace(/\s/g, "");
  const headerLines = lines.filter(l => l.startsWith(">"));
  const annotations = headerLines.join("\n") || "No annotations found";
  const annotationItems = headerLines.map(line => {
    const stripped = line.replace(/^>/, "").trim();
    const spaceIdx = stripped.indexOf(" ");
    const id = spaceIdx !== -1 ? stripped.slice(0, spaceIdx) : stripped;
    const description = spaceIdx !== -1 ? stripped.slice(spaceIdx + 1).trim() : "";
    return { label: "Sequence ID", value: id, detail: description || undefined };
  });
  return { sequence, annotations, annotationItems, source: "fasta" };
}

function parseGenBank(content) {
  const featureRegex = /\/gene="([^"]+)"/g;
  const matches = [...content.matchAll(featureRegex)];
  const geneNames = matches.map(m => m[1]);
  const annotations = geneNames.join(", ") || "No annotations found";
  const locusMatch = content.match(/^LOCUS\s+(\S+)/m);
  const defMatch = content.match(/^DEFINITION\s+(.+?)(?=\n[A-Z])/ms);
  const orgMatch = content.match(/\/organism="([^"]+)"/);
  const annotationItems = [];
  if (locusMatch) annotationItems.push({ label: "Locus", value: locusMatch[1], detail: "Unique identifier for this GenBank entry" });
  if (defMatch)   annotationItems.push({ label: "Definition", value: defMatch[1].replace(/\s+/g, " ").trim(), detail: "Brief description of the sequence" });
  if (orgMatch)   annotationItems.push({ label: "Organism", value: orgMatch[1], detail: "Source organism" });
  geneNames.forEach(gene => annotationItems.push({ label: "Gene", value: gene, detail: "Annotated gene feature" }));
  if (annotationItems.length === 0) annotationItems.push({ label: "Note", value: "No annotations found in this GenBank file" });
  const sequenceMatch = content.match(/ORIGIN([\s\S]+?)\//);
  const sequence = sequenceMatch ? sequenceMatch[1].replace(/[\s0-9]/g, "") : "";
  return { sequence, annotations, annotationItems, source: "genbank" };
}

// ─── StatBar ─────────────────────────────────────────────────────────────────
function StatBar({ label, value, maxValue, color, display, compact }) {
  const pct = Math.min(100, (value / maxValue) * 100);
  return (
    <div style={{ marginBottom: "8px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "4px" }}>
        <span style={{ color: "#ccc", fontFamily: "monospace", minWidth: compact ? "32px" : "auto" }}>{label}</span>
        <span style={{ color: "#eee", fontFamily: "monospace" }}>{display}</span>
      </div>
      <div style={{ width: "100%", background: "#555", borderRadius: "9999px", height: "18px", overflow: "hidden" }}>
        <div
          style={{
            height: "100%",
            borderRadius: "9999px",
            backgroundColor: color,
            width: `${pct}%`,
            transition: "width 0.7s ease-out",
          }}
        />
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function BiologicalParser() {
  const [inputText, setInputText]         = useState("");
  const [parsedData, setParsedData]       = useState(null);
  const [showHistogram, setShowHistogram] = useState(false);
  const [saveFormat, setSaveFormat]       = useState("csv");
  const [visible, setVisible]             = useState(false);
  const fileRef = useRef(null);

  const handleParse = useCallback(() => {
    const seq = inputText.trim();
    if (!seq) { alert("Please enter or upload a sequence."); return; }
    setParsedData({ sequence: seq, annotations: "No annotations available for manual input", annotationItems: [], source: "manual" });
    setShowHistogram(true);
    setVisible(true);
  }, [inputText]);

  const handleFileUpload = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result;
      let data;
      if (file.name.endsWith(".fasta"))                              data = parseFasta(content);
      else if (file.name.endsWith(".gb") || file.name.endsWith(".gbk")) data = parseGenBank(content);
      else data = { sequence: content.replace(/\s/g, ""), annotations: "Unknown format", annotationItems: [], source: "manual" };
      setParsedData(data);
      setInputText(data.sequence);
      setShowHistogram(true);
      setVisible(true);
    };
    reader.readAsText(file);
  }, []);

  const handleClear = useCallback(() => {
    setInputText(""); setParsedData(null); setShowHistogram(false); setVisible(false);
    if (fileRef.current) fileRef.current.value = "";
  }, []);

  const handleSave = useCallback(() => {
    if (!parsedData) { alert("No data to save. Parse a sequence first."); return; }
    const saveSeqType = detectSequenceType(parsedData.sequence);
    const s = computeStats(parsedData.sequence, saveSeqType);
    const csvField = (v) => `"${String(v).replace(/"/g, '""')}"`;
    let content = "", mimeType = "text/plain";
    if (saveFormat === "csv") {
      mimeType = "text/csv";
      const aaPresent = [...s.aaLetters].filter(aa => s.aaData[aa].count > 0);
      const headers = ["Sequence_Type","Sequence","Annotations","Sequence_Length",
        ...(saveSeqType === "nucleotide" ? ["GC_Content_%"] : []),
        ...aaPresent.map(aa => `AA_${aa}_Count`),
        ...aaPresent.map(aa => `AA_${aa}_Pct`),
      ];
      content = headers.map(csvField).join(",") + "\n";
      const row = [saveSeqType, parsedData.sequence, parsedData.annotations, s.seqLen,
        ...(saveSeqType === "nucleotide" ? [s.gcContent.toFixed(2)] : []),
        ...aaPresent.map(aa => s.aaData[aa].count),
        ...aaPresent.map(aa => s.aaData[aa].percentage.toFixed(2)),
      ];
      content += row.map(csvField).join(",");
    } else {
      mimeType = "application/json";
      const aaDistribution = {};
      for (const aa of s.aaLetters) {
        if (s.aaData[aa].count > 0)
          aaDistribution[aa] = { count: s.aaData[aa].count, percentage: s.aaData[aa].percentage.toFixed(2) + "%" };
      }
      const stats = { sequence_type: saveSeqType, sequence_length: s.seqLen, amino_acid_distribution: aaDistribution };
      if (saveSeqType === "nucleotide") stats.gc_content_pct = parseFloat(s.gcContent.toFixed(2));
      content = JSON.stringify({ sequence: parsedData.sequence, annotations: parsedData.annotations, statistics: stats }, null, 2);
    }
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `sequence.${saveFormat}`;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  }, [parsedData, saveFormat]);

  const seqType = parsedData ? detectSequenceType(parsedData.sequence) : "nucleotide";
  const stats   = parsedData ? computeStats(parsedData.sequence, seqType) : null;

  // ─── Styles ────────────────────────────────────────────────────────────────
  const s = {
    root: { minHeight: "100vh", background: "#1e1e1e", color: "#fff", fontFamily: "'Outfit', 'Segoe UI', sans-serif" },
    header: { background: "#129423", padding: "12px 24px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px" },
    headerTitle: { display: "flex", alignItems: "center", gap: "10px", fontSize: "22px", fontWeight: 700 },
    headerBtns: { display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" },
    btn: { padding: "6px 14px", background: "#fff", color: "#222", fontSize: "13px", fontWeight: 600, borderRadius: "6px", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: "5px" },
    main: { maxWidth: "900px", margin: "0 auto", padding: "24px 20px" },
    card: { background: "#2e2e2e", border: "1px solid #444", borderRadius: "10px", padding: "20px", marginBottom: "20px" },
    label: { display: "block", fontSize: "13px", fontWeight: 600, color: "#aaa", marginBottom: "6px", textTransform: "uppercase", letterSpacing: "0.04em" },
    textarea: { width: "100%", height: "160px", padding: "12px", fontSize: "13px", background: "#3a3a3a", border: "2px solid #555", borderRadius: "8px", color: "#fff", fontFamily: "monospace", resize: "vertical", boxSizing: "border-box", outline: "none" },
    badge: (isProtein) => ({
      fontSize: "11px", fontWeight: 700, padding: "3px 10px", borderRadius: "9999px",
      background: isProtein ? "rgba(234,179,8,0.15)" : "rgba(59,130,246,0.15)",
      color: isProtein ? "#fde047" : "#93c5fd",
      border: `1px solid ${isProtein ? "rgba(234,179,8,0.4)" : "rgba(59,130,246,0.4)"}`,
    }),
    parseBtn: { padding: "8px 20px", background: "#129423", color: "#fff", fontWeight: 700, fontSize: "14px", borderRadius: "8px", border: "none", cursor: "pointer" },
    sectionTitle: { fontSize: "16px", fontWeight: 700, color: "#42d455", marginBottom: "12px", display: "flex", alignItems: "center", gap: "10px" },
  };

  return (
    <div style={s.root}>
      {/* ── Header ── */}
      <header style={s.header}>
        <div style={s.headerTitle}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2v-4M9 21H5a2 2 0 0 1-2-2v-4m0 0h18"/>
          </svg>
          Biological Data Parser
        </div>
        <div style={s.headerBtns}>
          <button style={s.btn} onClick={handleParse}>▶ Parse</button>
          <button style={s.btn} onClick={() => setShowHistogram(v => !v)}>
            ▤ {showHistogram ? "Hide" : "Show"} Stats
          </button>
          <a href="https://www.ncbi.nlm.nih.gov/" target="_blank" rel="noopener noreferrer" style={{ ...s.btn, textDecoration: "none" }}>
            NCBI ↗
          </a>
          <button style={s.btn} onClick={handleSave}>⬇ Save</button>
          <select value={saveFormat} onChange={e => setSaveFormat(e.target.value)}
            style={{ ...s.btn, cursor: "pointer" }}>
            <option value="csv">CSV</option>
            <option value="json">JSON</option>
          </select>
          <button style={s.btn} onClick={handleClear}>✕ Clear</button>
          <button style={s.btn} onClick={() => alert("Enter a sequence or upload a FASTA / GenBank file, then click Parse.")}>
            ? Help
          </button>
        </div>
      </header>

      {/* ── Main ── */}
      <main style={s.main}>
        {/* Input */}
        <div style={s.card}>
          <label style={s.label}>Enter sequence (manual input)</label>
          <textarea
            style={s.textarea}
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            placeholder="Paste a DNA, RNA, or protein sequence here…"
          />
          <div style={{ marginTop: "14px" }}>
            <label style={s.label}>Or upload a file (.fasta / .gb / .gbk)</label>
            <input ref={fileRef} type="file" accept=".fasta,.gb,.gbk" onChange={handleFileUpload}
              style={{ fontSize: "13px", color: "#ccc" }} />
          </div>
          <button style={{ ...s.parseBtn, marginTop: "16px" }} onClick={handleParse}>
            Parse Sequence
          </button>
        </div>

        {/* Parsed output */}
        {parsedData && visible && (
          <div style={{ ...s.card, animation: "fadeIn 0.3s ease" }}>
            <div style={s.sectionTitle}>
              Parsed Data
              <span style={s.badge(seqType === "protein")}>
                {seqType === "protein" ? "Protein / Peptide" : "Nucleotide (DNA/RNA)"}
              </span>
            </div>

            <div style={{ marginBottom: "16px" }}>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: "6px" }}>Sequence</div>
              <p style={{ fontFamily: "monospace", fontSize: "13px", lineHeight: 1.8, wordBreak: "break-all", margin: 0 }}>
                {parsedData.sequence.split("").map((base, i) => {
                  const color = highlightBase(base, seqType);
                  return <span key={i} style={color ? { color } : undefined}>{base}</span>;
                })}
              </p>
            </div>

            <div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: "6px" }}>Annotations</div>
              {parsedData.source === "manual" || parsedData.annotationItems.length === 0 ? (
                <p style={{ fontSize: "13px", color: "#777", fontStyle: "italic" }}>
                  No annotations — manually entered sequences don't carry metadata. Upload a FASTA or GenBank file to see annotations.
                </p>
              ) : (
                <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                  {parsedData.annotationItems.map((item, i) => (
                    <li key={i} style={{ display: "flex", gap: "8px", marginBottom: "8px", fontSize: "13px" }}>
                      <span style={{ color: "#42d455" }}>•</span>
                      <div>
                        <strong style={{ color: "#ddd" }}>{item.label}:</strong>{" "}
                        <span style={{ fontFamily: "monospace", color: "#fff" }}>{item.value}</span>
                        {item.detail && <p style={{ fontSize: "12px", color: "#888", margin: "2px 0 0" }}>{item.detail}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Legend */}
            <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", marginTop: "14px", fontSize: "12px" }}>
              {seqType === "nucleotide" ? (
                <>
                  <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                    <span style={{ width: 12, height: 12, borderRadius: "50%", background: GC_COLOR, display: "inline-block" }} />
                    <span style={{ color: "#aaa" }}>G/C bases</span>
                  </span>
                  <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                    <span style={{ width: 12, height: 12, borderRadius: "50%", background: AT_COLOR, display: "inline-block" }} />
                    <span style={{ color: "#aaa" }}>A/T bases</span>
                  </span>
                </>
              ) : (
                <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                  <span style={{ width: 12, height: 12, borderRadius: "50%", background: AA_COLOR, display: "inline-block" }} />
                  <span style={{ color: "#aaa" }}>Amino acid residues</span>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Statistics */}
        {parsedData && showHistogram && stats && (
          <div style={{ ...s.card, animation: "fadeIn 0.3s ease" }}>
            <div style={s.sectionTitle}>
              Sequence Statistics
              <span style={s.badge(seqType === "protein")}>
                {seqType === "protein" ? "Protein / Peptide" : "Nucleotide (DNA/RNA)"}
              </span>
            </div>

            <StatBar label="Sequence Length" value={100} maxValue={100} color="#be1c07"
              display={`${stats.seqLen} ${seqType === "protein" ? "aa" : "bp"}`} />

            {seqType === "nucleotide" && (
              <StatBar label="GC Content" value={stats.gcContent} maxValue={100} color="#42b91a"
                display={`${stats.gcContent.toFixed(2)}%`} />
            )}

            <div style={{ marginTop: "16px" }}>
              <div style={{ fontSize: "14px", fontWeight: 700, color: "#42d455", marginBottom: "10px" }}>
                {seqType === "protein" ? "Amino Acid Composition" : "Non-nucleotide Residue Distribution"}
              </div>

              {[...stats.aaLetters].filter(aa => stats.aaData[aa]?.count > 0).length === 0 ? (
                <p style={{ fontSize: "13px", color: "#777" }}>
                  {seqType === "protein" ? "No recognized amino acid residues detected." : "No non-nucleotide residues detected."}
                </p>
              ) : (
                [...stats.aaLetters].filter(aa => stats.aaData[aa]?.count > 0).map(aa => (
                  <StatBar key={aa} label={aa} value={stats.aaData[aa].percentage} maxValue={100} color="#ecad0c"
                    display={`${stats.aaData[aa].count} (${stats.aaData[aa].percentage.toFixed(2)}%)`} compact />
                ))
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#666", margin: "8px 0 14px" }}>
              <span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span>
            </div>

            <div style={{ background: "#1e1e1e", borderRadius: "8px", padding: "14px", fontSize: "13px", color: "#aaa", border: "1px solid #3a3a3a", lineHeight: 1.7 }}>
              <div style={{ fontWeight: 700, color: "#ddd", marginBottom: "6px" }}>How to interpret the plot:</div>
              <div><span style={{ color: "#f87171", fontWeight: 600 }}>Sequence Length:</span> Total length in base pairs or amino acids.</div>
              {seqType === "nucleotide" && <div><span style={{ color: "#4ade80", fontWeight: 600 }}>GC Content:</span> Percentage of G and C bases in the sequence.</div>}
              <div><span style={{ color: "#fbbf24", fontWeight: 600 }}>Distribution bars:</span> Count and percentage of each residue present.</div>
            </div>
          </div>
        )}
      </main>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700&display=swap');
        @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        textarea:focus { border-color: #129423 !important; }
        button:hover { opacity: 0.88; }
        select { appearance: none; }
      `}</style>
    </div>
  );
}
