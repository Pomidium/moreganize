import { pen, type Event } from "../kernel/log.ts";

export type Case = {
  q: string;
  target: string;
  group: string;
  anchor?: string;
  previous?: string[];
};

export type Semester = {
  events: Event[];
  cases: Case[];
  now: number;
  board: string;
};

type CourseKey = "biology" | "chemistry" | "calculus" | "history" | "english" | "spanish" | "school";

type ScanSpec = {
  key: string;
  course: CourseKey;
  title: string;
  text: string;
  added: number;
  ocrLevel?: 0 | 1 | 2 | 3;
  tagged?: boolean;
  tagActor?: "user" | "agent";
  kindTag?: string;
  onBoard?: boolean;
  ink?: { color: string; size: number; points: [number, number, number][] }[];
  paperNote?: string;
  assignmentKey?: string;
  assignLabel?: string;
  links?: { label: string; toKey: string }[];
  period?: string;
};

type AssignSpec = {
  key: string;
  course: CourseKey;
  title: string;
  text: string;
  added: number;
  due: number;
  onBoard?: boolean;
};

const COURSES: Record<CourseKey, { name: string; tag?: string; teacher: string; room: string }> = {
  biology: { name: "AP Biology", tag: "course/biology", teacher: "Ms. Alvarez", room: "214" },
  chemistry: { name: "Honors Chemistry", tag: "course/chemistry", teacher: "Mr. Chen", room: "208" },
  calculus: { name: "AP Calculus AB", tag: "course/calculus", teacher: "Dr. Patel", room: "112" },
  history: { name: "US History", tag: "course/history", teacher: "Mr. Okafor", room: "305" },
  english: { name: "English 11", tag: "course/english", teacher: "Ms. Lindholm", room: "119" },
  spanish: { name: "Spanish 3", tag: "course/spanish", teacher: "Sra. Morales", room: "104" },
  school: { name: "Oakridge High School", teacher: "Main Office", room: "100" },
};

const day = (m: number, d: number, h = 15, min = 10) => Date.UTC(2026, m - 1, d, h, min, 0);

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).slice(0, 10);
}

function degradeOcr(text: string, level: 0 | 1 | 2 | 3, rng: () => number): string {
  if (level === 0) return text;
  if (level === 1) {
    return text.replace(/,/g, () => (rng() < 0.25 ? "" : ",")).replace(/\.\s+/g, () => (rng() < 0.15 ? " " : ". "));
  }
  if (level === 2) {
    return text
      .replace(/m/g, (ch) => (rng() < 0.14 ? "rn" : ch))
      .replace(/l/g, (ch) => (rng() < 0.1 ? "1" : ch))
      .replace(/o/g, (ch) => (rng() < 0.08 ? "0" : ch))
      .replace(/'/g, () => (rng() < 0.4 ? "" : "'"));
  }
  // level 3: rough handwritten OCR while preserving short words
  return text
    .split(" ")
    .map((w) => {
      if (w.length <= 4 || rng() < 0.45) return w;
      const i = 1 + Math.floor(rng() * (w.length - 2));
      return w.slice(0, i) + w.slice(i + 1);
    })
    .join(" ");
}

function inkStroke(color: string, size: number, pts: [number, number, number][] = [[1, 1, 0.5]]) {
  return { color, size, points: pts };
}

export function semester(): Semester {
  const rng = mulberry32(20261218);
  const now = Date.UTC(2026, 11, 18, 17, 30, 0); // Fri Dec 18, 2026
  const board = "board:home";

  // 1. Assignments across the semester
  const assignments: AssignSpec[] = [
    { key: "asg_bio_osm", course: "biology", title: "Lab 2: Potato Osmosis Report", text: "Measure mass change of potato cores in sucrose solutions, plot percent change, determine isotonic point.", added: day(9, 14), due: day(9, 21) },
    { key: "asg_bio_ferm", course: "biology", title: "Lab 4: Cellular Respiration Yeast Fermentation", text: "Record CO2 bubble rate across glucose, sucrose, and starch tubes. Include data sheet and error analysis.", added: day(10, 9), due: day(10, 16) },
    { key: "asg_bio_resp", course: "biology", title: "Cell Respiration Modeling Packet", text: "Diagram glycolysis, Krebs cycle, and electron transport chain ATP yield.", added: day(10, 12), due: day(10, 19) },
    { key: "asg_bio_mito", course: "biology", title: "Mitosis Microscope Lab", text: "Count onion root tip cells in interphase, prophase, metaphase, anaphase, and telophase.", added: day(11, 2), due: day(11, 9) },
    { key: "asg_bio_gel", course: "biology", title: "Gel Electrophoresis Pre-Lab", text: "Predict restriction digest fragment sizes and draw expected band positions.", added: day(11, 16), due: day(11, 20) },
    { key: "asg_bio_mid", course: "biology", title: "AP Biology Midterm Review Portfolio", text: "Compile unit summaries, lab corrections, and review rubric for fall semester exam.", added: day(12, 8), due: day(12, 18), onBoard: true },

    { key: "asg_chem_stoich", course: "chemistry", title: "Stoichiometry Limiting Reactant Lab", text: "React sodium carbonate and calcium chloride, filter precipitate, calculate theoretical and percent yield.", added: day(10, 16), due: day(10, 23) },
    { key: "asg_chem_trends", course: "chemistry", title: "Periodic Trends Data Analysis", text: "Graph atomic radius and first ionization energy across periods 2 and 3.", added: day(10, 21), due: day(10, 28) },
    { key: "asg_chem_vsepr", course: "chemistry", title: "VSEPR Molecular Geometry Packet", text: "Draw Lewis structures, identify electron domains, molecular shape, and polarity.", added: day(11, 4), due: day(11, 11) },
    { key: "asg_chem_gas", course: "chemistry", title: "Gas Laws Problem Set", text: "Apply Boyle, Charles, combined gas law, and ideal gas law with STP conversions.", added: day(11, 12), due: day(11, 19) },
    { key: "asg_chem_titr", course: "chemistry", title: "Acid-Base Titration Lab Report", text: "Standardize NaOH solution with KHP and determine unknown vinegar molarity.", added: day(11, 30), due: day(12, 4), onBoard: true },
    { key: "asg_chem_cal", course: "chemistry", title: "Coffee Cup Calorimetry Lab", text: "Determine specific heat of unknown metal and enthalpy of dissolution.", added: day(12, 7), due: day(12, 14), onBoard: true },

    { key: "asg_calc_lim", course: "calculus", title: "Limits & Continuity Problem Set", text: "Evaluate algebraic limits, one-sided limits, and removable discontinuities.", added: day(9, 10), due: day(9, 17) },
    { key: "asg_calc_chain", course: "calculus", title: "Chain Rule Mastery Packet", text: "Differentiate composite trigonometric, exponential, and polynomial functions.", added: day(10, 5), due: day(10, 12) },
    { key: "asg_calc_rel", course: "calculus", title: "Related Rates Application Set", text: "Solve shadow, ladder, cone tank, and expanding sphere rate problems.", added: day(10, 22), due: day(10, 29) },
    { key: "asg_calc_opt", course: "calculus", title: "Optimization Box & Cylinder Project", text: "Minimize surface area for fixed volume and maximize enclosed area with constraints.", added: day(11, 10), due: day(11, 18) },
    { key: "asg_calc_int", course: "calculus", title: "Riemann Sums & Definite Integrals Lab", text: "Approximate area with left, right, midpoint, and trapezoidal sums.", added: day(12, 3), due: day(12, 11), onBoard: true },
    { key: "asg_calc_fin", course: "calculus", title: "AP Calc Fall Final Practice Exam", text: "Non-calculator and calculator sections covering units 1 through 5.", added: day(12, 11), due: day(12, 18), onBoard: true },

    { key: "asg_hist_dbq", course: "history", title: "Constitutional Convention DBQ", text: "Analyze seven primary documents on representation, federalism, and compromise.", added: day(9, 21), due: day(9, 30) },
    { key: "asg_hist_fed", course: "history", title: "Federalist Papers Comparison Essay", text: "Compare Federalist 10 and 51 with Brutus No. 1 on factions and central power.", added: day(9, 28), due: day(10, 5) },
    { key: "asg_hist_rec", course: "history", title: "Reconstruction Primary Source Packet", text: "Evaluate Black Codes, Freedmen's Bureau records, and Congressional Reconstruction.", added: day(10, 19), due: day(10, 26) },
    { key: "asg_hist_gild", course: "history", title: "Gilded Age Political Cartoon Analysis", text: "Interpret Nast and Keppler cartoons on trusts, Tammany Hall, and labor.", added: day(11, 5), due: day(11, 12) },
    { key: "asg_hist_prog", course: "history", title: "Progressive Era Reformers Presentation", text: "Present on muckrakers, suffrage, trust-busting, or settlement houses.", added: day(11, 13), due: day(11, 20) },
    { key: "asg_hist_ww1", course: "history", title: "World War I Home Front Brief", text: "Examine Committee on Public Information, Espionage Act, and Great Migration.", added: day(12, 4), due: day(12, 15), onBoard: true },

    { key: "asg_eng_scar", course: "english", title: "Scarlet Letter Symbolism Essay", text: "Trace how a central symbol evolves across three scaffold scenes with MLA citations.", added: day(9, 22), due: day(10, 2) },
    { key: "asg_eng_cruc", course: "english", title: "The Crucible Character Motivation Essay", text: "Analyze fear, reputation, and moral courage in Arthur Miller's play.", added: day(10, 14), due: day(10, 23) },
    { key: "asg_eng_tran", course: "english", title: "Transcendentalism Close Reading", text: "Annotate Emerson and Thoreau passages on individualism and conscience.", added: day(10, 28), due: day(11, 4) },
    { key: "asg_eng_gats", course: "english", title: "Great Gatsby Motif Essay", text: "Argue how color, weather, or geography reflects illusion and class.", added: day(11, 30), due: day(12, 11), onBoard: true },
    { key: "asg_eng_sem", course: "english", title: "Fall Independent Reading Seminar", text: "Prepare three open-ended discussion questions and textual passages.", added: day(12, 9), due: day(12, 17), onBoard: true },

    { key: "asg_span_narr", course: "spanish", title: "Pretérito vs Imperfecto Narrative", text: "Write a 250-word childhood memory distinguishing completed events and background.", added: day(9, 28), due: day(10, 6) },
    { key: "asg_span_pp", course: "spanish", title: "Por vs Para Grammar Packet", text: "Complete contextual dialogues and justify each preposition choice.", added: day(10, 15), due: day(10, 22) },
    { key: "asg_span_adv", course: "spanish", title: "Subjunctive Advice Letter", text: "Reply to a classmate's problem using present subjunctive recommendations.", added: day(11, 20), due: day(12, 2) },
    { key: "asg_span_oral", course: "spanish", title: "Unidad 4 Oral Interview Prep", text: "Practice health, travel, and future plans questions with a partner.", added: day(12, 10), due: day(12, 18), onBoard: true },
  ];

  // 2. Hand-crafted target scans + bespoke anchors & close distractors
  const scans: ScanSpec[] = [];
  const cases: { q: string; targetKey: string; group: string; anchorKey?: string; previous?: string[] }[] = [];

  const addScan = (s: ScanSpec) => scans.push(s);
  const addCase = (c: { q: string; targetKey: string; group: string; anchorKey?: string; previous?: string[] }) => cases.push(c);

  // --- GROUP 1: vague-topic (14 cases) ---
  addScan({
    key: "t_01", course: "biology", title: "Lab 2 Data Sheet: Potato Core Osmosis",
    text: "AP Biology Pd 3. Potato cylinders soaked overnight in 0.0M, 0.2M, 0.4M, 0.6M, 0.8M salt water and sucrose solutions. Initial mass 4.2g, final mass 3.5g in 0.8M (-16.7% shrinkage). Cores lost water by osmosis in hypertonic solution.",
    added: day(9, 17, 14, 20), ocrLevel: 1, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_bio_osm",
    ink: [inkStroke("#1d4ed8", 2, [[1, 1, 0.5], [14, 10, 0.5]])],
  });
  addCase({ q: "that bio lab table where the potato pieces shrank in salt water", targetKey: "t_01", group: "vague-topic" });

  addScan({
    key: "t_02", course: "chemistry", title: "Worksheet 4.3: Limiting Reactant & Percent Yield",
    text: "Honors Chem. Balance each chemical equation, convert grams to moles, identify which reactant runs out first and how much excess reactant is left over. Compute theoretical yield and percent yield for problems 1-8.",
    added: day(10, 19, 15, 5), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_chem_stoich",
  });
  addCase({ q: "chem worksheet about balancing equations and finding leftover reactant", targetKey: "t_02", group: "vague-topic" });

  addScan({
    key: "t_03", course: "calculus", title: "Related Rates Practice Set",
    text: "AP Calc AB. 1) A 13-ft ladder leans against a vertical wall; the bottom slides away at 2 ft/s. How fast is the top sliding down when the base is 5 ft from the wall? 2) Water drains from a conical tank. 3) Expanding balloon radius.",
    added: day(10, 26, 16, 10), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_calc_rel",
  });
  addCase({ q: "calc word problems with the ladder sliding down a wall", targetKey: "t_03", group: "vague-topic" });

  addScan({
    key: "t_04", course: "history", title: "Gilded Age Political Cartoons Packet",
    text: "US History Unit 4. Analyze Bosses of the Senate by Joseph Keppler and Standard Oil octopus cartoon. Explain how artists portrayed railroad trusts, oil monopolies, and urban political machines.",
    added: day(11, 6, 14, 45), ocrLevel: 1, tagged: true, kindTag: "kind/packet", assignmentKey: "asg_hist_gild",
  });
  addCase({ q: "history packet with old cartoons about oil monopolies and senate bosses", targetKey: "t_04", group: "vague-topic" });

  addScan({
    key: "t_05", course: "english", title: "Great Gatsby Setting & Color Motif Tracker",
    text: "English 11. Track recurring symbols: green light at Daisy's dock, eyes of Dr. T.J. Eckleburg watching over the Valley of Ashes, gold and white imagery in East Egg vs West Egg.",
    added: day(11, 23, 15, 30), ocrLevel: 1, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_eng_gats",
  });
  addCase({ q: "gatsby sheet tracking the green light and valley of ashes", targetKey: "t_05", group: "vague-topic" });

  addScan({
    key: "t_06", course: "spanish", title: "Por vs. Para Reference & Practice",
    text: "Spanish 3. Use PARA for destination, deadline, recipient, purpose (in order to). Use POR for duration, cause, exchange, movement through. Complete 15 fill-in-the-blank sentences.",
    added: day(10, 16, 13, 40), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_span_pp",
  });
  addCase({ q: "spanish cheat sheet for when to use por or para", targetKey: "t_06", group: "vague-topic" });

  addScan({
    key: "t_07", course: "biology", title: "Photosynthesis: Light Reactions & Calvin Cycle Summary",
    text: "Thylakoid membrane absorbs sunlight, splits H2O releasing O2, generates ATP and NADPH. Stroma runs Calvin cycle fixing CO2 via RuBisCO into G3P sugar molecules.",
    added: day(10, 8, 15, 15), ocrLevel: 1, tagged: true, kindTag: "kind/notes",
  });
  addCase({ q: "bio summary of how plants turn sunlight into sugar", targetKey: "t_07", group: "vague-topic" });

  addScan({
    key: "t_08", course: "chemistry", title: "VSEPR Molecular Geometry & Bond Angles Table",
    text: "Electron domains vs lone pairs: linear 180, trigonal planar 120, bent 117/104.5, tetrahedral 109.5, trigonal pyramidal 107. Lone pairs compress bond angles.",
    added: day(11, 5, 14, 15), ocrLevel: 0, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_chem_vsepr",
  });
  addCase({ q: "chem table with molecule shapes and lone pair bond angles", targetKey: "t_08", group: "vague-topic" });

  addScan({
    key: "t_09", course: "calculus", title: "Riemann Sums & Trapezoidal Approximation",
    text: "Approximate area under f(x) on [a,b] using left rectangles, right rectangles, midpoint rectangles, and trapezoids. Compare overestimate vs underestimate for increasing/decreasing curves.",
    added: day(12, 4, 15, 0), ocrLevel: 1, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_calc_int",
  });
  addCase({ q: "calc handout for estimating area under a curve with rectangles", targetKey: "t_09", group: "vague-topic" });

  addScan({
    key: "t_10", course: "history", title: "Federalist vs. Anti-Federalist Debate Excerpts",
    text: "Compare James Madison (Federalist 10 & 51) arguing for a strong constitutional republic with Brutus No. 1 warning that a large central government threatens state liberty and needs a Bill of Rights.",
    added: day(9, 25, 14, 50), ocrLevel: 1, tagged: true, kindTag: "kind/reading", assignmentKey: "asg_hist_fed",
  });
  addCase({ q: "history excerpts of the two sides arguing over ratifying the constitution", targetKey: "t_10", group: "vague-topic" });

  addScan({
    key: "t_11", course: "english", title: "The Crucible Act II-III Accusations Map",
    text: "Track who accuses whom in Salem court: Abigail Williams, Mary Warren, Elizabeth Proctor, Giles Corey, Rebecca Nurse, Judge Danforth. Note poppet evidence and motives.",
    added: day(10, 15, 15, 25), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_eng_cruc",
  });
  addCase({ q: "salem witch trials chart showing who accused who", targetKey: "t_11", group: "vague-topic" });

  addScan({
    key: "t_12", course: "spanish", title: "Negative Tú & Usted Commands Drill",
    text: "Mandatos negativos: start with yo form, drop -o, add opposite ending (-es for -ar, -as for -er/-ir). Put object pronouns before the verb: No lo hagas. Irregulars: no vayas, no seas, no des.",
    added: day(11, 13, 13, 55), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "spanish drill on commands telling someone what not to do", targetKey: "t_12", group: "vague-topic" });

  addScan({
    key: "t_13", course: "school", title: "Field Trip Permission & Medical Release Form",
    text: "Oakridge High School Science Dept. Natural History Museum trip Oct 29. Parent/guardian signature required, emergency phone number, allergy/medication info, bus departure 8:15 AM.",
    added: day(10, 14, 16, 40), ocrLevel: 0, tagged: false, kindTag: "kind/form",
  });
  addCase({ q: "the museum trip form my parents had to sign", targetKey: "t_13", group: "vague-topic" });

  addScan({
    key: "t_14", course: "biology", title: "Human Pedigree Analysis Practice",
    text: "Squares represent males, circles females, shaded symbols affected individuals. Determine autosomal recessive, autosomal dominant, or X-linked inheritance for families A through E.",
    added: day(12, 2, 14, 30), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "bio genetics sheet with family tree squares and circles", targetKey: "t_14", group: "vague-topic" });

  // --- GROUP 2: loose-date (12 cases) ---
  addScan({
    key: "t_15", course: "biology", title: "AP Biology Course Syllabus & Grading Policy",
    text: "Ms. Alvarez, Room 214. Fall 2026. Exams 45%, Labs 30%, Homework & Quizzes 25%. Late lab policy, AP exam date in May, textbook chapters, office hours Tue/Thu.",
    added: day(9, 2, 14, 10), ocrLevel: 0, tagged: true, kindTag: "kind/syllabus",
  });
  addCase({ q: "bio syllabus from the first week of school with grading percentages", targetKey: "t_15", group: "loose-date" });

  addScan({
    key: "t_16", course: "spanish", title: "Unidad 3B Vocab Quiz: La Salud y El Bienestar",
    text: "Spanish 3. Score: 18/20. Match vocabulary: fiebre, receta, tobillo, estirarse, dieta equilibrada. Write 4 sentences giving health advice.",
    added: day(11, 24, 13, 30), ocrLevel: 1, tagged: true, kindTag: "kind/quiz",
  });
  addCase({ q: "spanish vocab quiz we took right before thanksgiving", targetKey: "t_16", group: "loose-date" });

  addScan({
    key: "t_17", course: "calculus", title: "Warmup: U-Substitution Quick Check",
    text: "AP Calc AB Warmup. Evaluate integral of 2x(x^2+1)^4 dx and integral of cos(3x) dx using u-substitution. Check by differentiating.",
    added: day(12, 8, 9, 15), ocrLevel: 1, tagged: true, kindTag: "kind/warmup",
  });
  addCase({ q: "calc warmup from last tuesday", targetKey: "t_17", group: "loose-date" });

  addScan({
    key: "t_18", course: "chemistry", title: "Flame Test & Atomic Emission Spectra Lab",
    text: "Observe flame colors for LiCl (crimson), NaCl (yellow-orange), KCl (lilac), CuCl2 (blue-green), SrCl2 (red). Relate emitted photon wavelength to electron energy transitions.",
    added: day(10, 6, 14, 50), ocrLevel: 1, tagged: true, kindTag: "kind/lab",
  });
  addCase({ q: "chem lab from early october about flame colors", targetKey: "t_18", group: "loose-date" });

  addScan({
    key: "t_19", course: "history", title: "Chapter 14 Reading Check: Industrial Labor Unions",
    text: "US History Reading Check. Compare Knights of Labor and AFL. Explain causes and outcomes of the Homestead Strike and Pullman Strike.",
    added: day(11, 3, 11, 20), ocrLevel: 1, tagged: true, kindTag: "kind/quiz",
  });
  addCase({ q: "history reading check from the start of november", targetKey: "t_19", group: "loose-date" });

  addScan({
    key: "t_20", course: "english", title: "Timed Write: Rhetorical Analysis of Chief Joseph",
    text: "English 11 Timed Essay (40 min). Analyze ethos, pathos, repetition, and imagery in Chief Joseph's 1877 surrender speech. Teacher note: strong thesis, expand paragraph 3.",
    added: day(12, 1, 10, 45), ocrLevel: 1, tagged: true, kindTag: "kind/essay",
  });
  addCase({ q: "english timed essay right after thanksgiving break", targetKey: "t_20", group: "loose-date" });

  addScan({
    key: "t_21", course: "biology", title: "Unit 2 Cell Energetics Test Corrections",
    text: "AP Bio Corrections. Q4: missed role of oxygen as final electron acceptor in ETC. Q11: confused C4 and CAM plant stomatal timing. Q18: substrate-level phosphorylation.",
    added: day(10, 16, 16, 0), ocrLevel: 1, tagged: true, kindTag: "kind/corrections",
  });
  addCase({ q: "my bio test corrections from mid october", targetKey: "t_21", group: "loose-date" });

  addScan({
    key: "t_22", course: "calculus", title: "Mini-Quiz: Definite Integrals & Properties",
    text: "AP Calc AB. Score 14/15. Evaluate definite integrals from graph areas, flip limits of integration, split interval at x=3, apply Fundamental Theorem part 2.",
    added: day(12, 15, 10, 15), ocrLevel: 1, tagged: true, kindTag: "kind/quiz",
  });
  addCase({ q: "calc quiz we had earlier this week", targetKey: "t_22", group: "loose-date" });

  addScan({
    key: "t_23", course: "chemistry", title: "Significant Figures & Dimensional Analysis Drill",
    text: "Honors Chem. Count sig figs in 0.00450 and 1200. Round answers for multiplication and addition rules. Convert km/hr to m/s and g/cm^3 to kg/m^3.",
    added: day(9, 10, 14, 30), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "chem worksheet from the second week of september", targetKey: "t_23", group: "loose-date" });

  addScan({
    key: "t_24", course: "spanish", title: "Listening Activity: En el Consultorio",
    text: "Spanish 3 Audio Comprehension. Listen to dialogue between doctor and patient. Answer questions about symptoms, prescription dosage, and recovery time.",
    added: day(12, 3, 13, 20), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "spanish listening sheet we did a couple weeks ago", targetKey: "t_24", group: "loose-date" });

  addScan({
    key: "t_25", course: "history", title: "Early Republic Primary Sources Packet",
    text: "Documents on the Whiskey Rebellion (1794), Washington's Farewell Address, Alien and Sedition Acts (1798), and Virginia and Kentucky Resolutions.",
    added: day(9, 28, 11, 40), ocrLevel: 1, tagged: true, kindTag: "kind/packet",
  });
  addCase({ q: "history primary source packet from late september", targetKey: "t_25", group: "loose-date" });

  addScan({
    key: "t_26", course: "school", title: "Fall 2026 Bell Schedule & Homeroom Map",
    text: "Oakridge High School Regular Bell Schedule. Period 1 8:00-8:50, Period 2 8:55-9:45, Homeroom 9:50-10:15, Lunch A/B, Period 6 ends 3:05 PM. Building wing map.",
    added: day(9, 1, 8, 30), ocrLevel: 0, tagged: false, kindTag: "kind/schedule",
  });
  addCase({ q: "bell schedule from the first day of school", targetKey: "t_26", group: "loose-date" });

  // --- GROUP 3: messy-ocr (12 cases) ---
  addScan({
    key: "t_27", course: "biology", title: "Notes - Enzymes",
    text: "enzmes are protn catlysts... lwer actvtn enrgy Ea w/o chnging delta G. subtrate binds actve site (inducd fit). denatr at high temp or extrme pH. comp inhib blocks actve site, noncomp binds allosterc.",
    added: day(9, 17, 10, 20), ocrLevel: 0, tagged: true, kindTag: "kind/notes",
  });
  addCase({ q: "my handwritten bio notes on enzymes and activation energy", targetKey: "t_27", group: "messy-ocr" });

  addScan({
    key: "t_28", course: "chemistry", title: "Gas Law Board Notes",
    text: "PV = nRT  R = 0.0821 L*atm/mol*K  Boyle: P1V1=P2V2 (invrs)  Charles: V1/T1=V2/T2 (K only! +273)  STP = 1 atm, 273K, 22.4 L/mol  Daltn partl press.",
    added: day(11, 12, 13, 15), ocrLevel: 0, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_chem_gas",
  });
  addCase({ q: "scribbled chem notes on ideal gas law pv equals nrt", targetKey: "t_28", group: "messy-ocr" });

  addScan({
    key: "t_29", course: "calculus", title: "Deriv Rules Notes",
    text: "prod rule: (fg)' = f'g + fg'  quot rule: lo d hi mnus hi d lo ovr lo sqrd -> (g f' - f g')/g^2  watch signs! ex: d/dx (x^2 / sin x).",
    added: day(10, 1, 9, 40), ocrLevel: 0, tagged: true, kindTag: "kind/notes",
  });
  addCase({ q: "messy calc notes on product rule and quotient rule", targetKey: "t_29", group: "messy-ocr" });

  addScan({
    key: "t_30", course: "history", title: "Reconstrctn Lecture",
    text: "13th amnd: ablish slvry  14th: birthrt ctznshp + equal prot  15th: votng rgts (men). Freedmen Bur schls. Radicl Repubs vs A Johnson impchmnt. 1877 comp ends troops in south.",
    added: day(10, 19, 11, 35), ocrLevel: 0, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_hist_rec",
  });
  addCase({ q: "rough history notes on the 13th 14th and 15th amendments", targetKey: "t_30", group: "messy-ocr" });

  addScan({
    key: "t_31", course: "english", title: "Thoreau Margin Notes",
    text: "Thoreau Civil Disobed (1849): govt best wch govrns least. moral duty to resist unjust law -> refusd poll tax (Mex-Amer war & slvry), spent nite in jail. inflncd Gandhi & MLK.",
    added: day(10, 29, 10, 50), ocrLevel: 0, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_eng_tran",
  });
  addCase({ q: "my messy notes on thoreau civil disobedience and going to jail", targetKey: "t_31", group: "messy-ocr" });

  addScan({
    key: "t_32", course: "spanish", title: "Pret vs Impf Notes",
    text: "pret: cmpltd actn, specfc time, beg/end, intrrptn (ayer, anoche, de repente). impf: habt, age, time, wethr, bckgrnd descrptn (siempre, mientras, todos los dias).",
    added: day(9, 29, 13, 10), ocrLevel: 0, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_span_narr",
  });
  addCase({ q: "scribbled spanish notes on preterite vs imperfect rules", targetKey: "t_32", group: "messy-ocr" });

  addScan({
    key: "t_33", course: "biology", title: "Gel Lab Notebook Pg",
    text: "agarose gel elctrophorsis: load DNA into wells near - cathde. DNA neg chrgd -> moves twrd + anode. smller fragmnts trvl fastr/farthr. cmpre bands to kb laddr.",
    added: day(11, 18, 14, 40), ocrLevel: 0, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_bio_gel",
  });
  addCase({ q: "rough bio lab page about dna bands moving in agarose gel", targetKey: "t_33", group: "messy-ocr" });

  addScan({
    key: "t_34", course: "chemistry", title: "Thermo Calorim Notes",
    text: "q = m c delta T  c(H2O) = 4.184 J/g C. q_metal = -q_water. endothrmc (+delta H) absrbs heat (feels cold). exothrmc (-delta H) relses heat. coffee cup cal const P.",
    added: day(12, 7, 13, 30), ocrLevel: 0, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_chem_cal",
  });
  addCase({ q: "messy chem notes on calorimetry q equals mc delta t", targetKey: "t_34", group: "messy-ocr" });

  addScan({
    key: "t_35", course: "calculus", title: "2nd Deriv Concavity",
    text: "f''(x) > 0 => cncve up (cup, tangnt line below). f''(x) < 0 => cncve dwn. inflectn pt where f'' chngs sign (not just =0!). 2nd deriv test for rel max/min.",
    added: day(11, 6, 9, 25), ocrLevel: 0, tagged: true, kindTag: "kind/notes",
  });
  addCase({ q: "rough calc notes on concavity and inflection points", targetKey: "t_35", group: "messy-ocr" });

  addScan({
    key: "t_36", course: "history", title: "1820s Expansion Notes",
    text: "1820 Missori Comp (Henry Clay): MO slave, Maine free, 36 30 line in LA purch. 1823 Monroe Doctrn: Eurpe stay out of Westrn Hemisphr, US stays out of Eurpe wars.",
    added: day(10, 5, 11, 15), ocrLevel: 0, tagged: true, kindTag: "kind/notes",
  });
  addCase({ q: "messy history notes on the monroe doctrine and missouri compromise", targetKey: "t_36", group: "messy-ocr" });

  addScan({
    key: "t_37", course: "english", title: "Scarlet Ltr Brainstrm",
    text: "Hestr Prynne: scarlet A shifts frm Adultry/shame -> Able/strngth. Dimmsdale hidden guilt on scffld. Chillingwrth revnge eats soul. Pearl living symbl.",
    added: day(9, 23, 10, 30), ocrLevel: 0, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_eng_scar",
  });
  addCase({ q: "my scribbled scarlet letter thesis brainstorm", targetKey: "t_37", group: "messy-ocr" });

  addScan({
    key: "t_38", course: "spanish", title: "Subj WEIRDO Notes",
    text: "WEIRDO triggrs: Wsh/want, Emotn, Impersnl expr (es bueno que), Recmnd, Doubt/denial, Ojala. 2 diff subjcts + que. yo form, drop o, opp endng. DISHES irreg.",
    added: day(11, 19, 13, 45), ocrLevel: 0, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_span_adv",
  });
  addCase({ q: "messy spanish notes with the weirdo subjunctive acronym", targetKey: "t_38", group: "messy-ocr" });

  // --- GROUP 4: missing-tag (10 cases, ALL untagged!) ---
  addScan({
    key: "t_39", course: "biology", title: "Membrane Transport Handout",
    text: "Ms. Alvarez Rm 214. Compare passive diffusion, facilitated diffusion, and active transport. Sodium-potassium pump uses ATP to move 3 Na+ out and 2 K+ in against concentration gradient.",
    added: day(9, 21, 14, 15), ocrLevel: 1, tagged: false,
  });
  addCase({ q: "ms alvarez handout about active transport and atp pumps", targetKey: "t_39", group: "missing-tag" });

  addScan({
    key: "t_40", course: "chemistry", title: "Molarity & Dilution Practice",
    text: "Mr. Chen Rm 208. Calculate molarity M = mol/L. Use dilution equation M1V1 = M2V2 to prepare 250 mL of 0.50 M HCl from 6.0 M stock solution.",
    added: day(11, 23, 14, 0), ocrLevel: 1, tagged: false,
  });
  addCase({ q: "mr chen sheet with m1v1 equals m2v2 dilution problems", targetKey: "t_40", group: "missing-tag" });

  addScan({
    key: "t_41", course: "calculus", title: "Limit Laws & Squeeze Theorem",
    text: "Dr. Patel Rm 112. If g(x) <= f(x) <= h(x) and lim g = lim h = L, then lim f = L. Prove lim as x->0 of x^2 sin(1/x) = 0.",
    added: day(9, 14, 9, 30), ocrLevel: 0, tagged: false, assignmentKey: "asg_calc_lim",
  });
  addCase({ q: "dr patel calc sheet on the squeeze theorem", targetKey: "t_41", group: "missing-tag" });

  addScan({
    key: "t_42", course: "history", title: "Seneca Falls Convention (1848)",
    text: "Mr. Okafor Rm 305. Read excerpts from the Declaration of Sentiments authored by Elizabeth Cady Stanton and Lucretia Mott. Compare phrasing to the Declaration of Independence.",
    added: day(10, 12, 11, 10), ocrLevel: 1, tagged: false,
  });
  addCase({ q: "okafor sheet about seneca falls and elizabeth cady stanton", targetKey: "t_42", group: "missing-tag" });

  addScan({
    key: "t_43", course: "english", title: "MLA 9 Citation & Works Cited Guide",
    text: "Ms. Lindholm Rm 119. Hanging indent 0.5 in, double spaced, alphabetical by author last name. In-text parenthetical citations (Author 42) without comma.",
    added: day(9, 16, 10, 20), ocrLevel: 0, tagged: false,
  });
  addCase({ q: "lindholm mla works cited formatting sheet", targetKey: "t_43", group: "missing-tag" });

  addScan({
    key: "t_44", course: "spanish", title: "La Rutina Diaria: Verbos Reflexivos",
    text: "Sra. Morales Rm 104. Conjugate levantarse, ducharse, cepillarse los dientes, vestirse, acostarse. Write 8 sentences describing your morning schedule.",
    added: day(9, 15, 13, 35), ocrLevel: 1, tagged: false,
  });
  addCase({ q: "sra morales daily routine reflexive verbs worksheet", targetKey: "t_44", group: "missing-tag" });

  addScan({
    key: "t_45", course: "biology", title: "Compound Microscope Focusing & Magnification",
    text: "Room 214 Lab Skills. Total magnification = ocular (10x) times objective (4x, 10x, 40x). Always start on scanning power with coarse adjustment; use fine focus only on high power.",
    added: day(9, 8, 14, 25), ocrLevel: 0, tagged: false,
  });
  addCase({ q: "bio guide for calculating total microscope magnification", targetKey: "t_45", group: "missing-tag" });

  addScan({
    key: "t_46", course: "chemistry", title: "Solubility Rules & Net Ionic Equations",
    text: "Nitrates, alkali metals, and ammonium salts are always soluble. Halides soluble except Ag+, Pb2+, Hg2 2+. Cross out spectator ions to write net ionic precipitate equations.",
    added: day(10, 28, 14, 15), ocrLevel: 0, tagged: false,
  });
  addCase({ q: "chem solubility rules sheet for net ionic equations", targetKey: "t_46", group: "missing-tag" });

  addScan({
    key: "t_47", course: "calculus", title: "Rolle's Theorem & Mean Value Theorem",
    text: "Continuous on [a,b] and differentiable on (a,b) implies there exists c in (a,b) where f'(c) = (f(b)-f(a))/(b-a). Check hypotheses before solving problems 1-6.",
    added: day(11, 2, 9, 45), ocrLevel: 1, tagged: false,
  });
  addCase({ q: "calc practice sheet on mean value theorem and rolles", targetKey: "t_47", group: "missing-tag" });

  addScan({
    key: "t_48", course: "history", title: "US Entry into World War I: 1917",
    text: "Unrestricted German submarine warfare, sinking of the Lusitania (1915), and the intercepted Zimmerman Telegram proposing a German-Mexican alliance.",
    added: day(12, 4, 11, 25), ocrLevel: 1, tagged: false, assignmentKey: "asg_hist_ww1",
  });
  addCase({ q: "history handout about the zimmerman telegram", targetKey: "t_48", group: "missing-tag" });

  // --- GROUP 5: assignment-link (10 cases) ---
  addScan({
    key: "t_49", course: "biology", title: "Lab Data Sheet (Period 3)",
    text: "Trial 1 glucose 14 mL CO2, sucrose 11 mL, starch 2 mL, water control 0 mL after 20 min at 37 C. Foam layer thickest in tube A.",
    added: day(10, 13, 14, 50), ocrLevel: 1, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_bio_ferm", assignLabel: "for",
  });
  addCase({ q: "the data sheet I scanned for the yeast fermentation lab assignment", targetKey: "t_49", group: "assignment-link" });

  addScan({
    key: "t_50", course: "chemistry", title: "Pre-Lab Calculations Page",
    text: "Molar mass KHP = 204.22 g/mol. Target 0.10 M NaOH, approx 20 mL burette volume to phenolphthalein pale pink endpoint. Rinse burette twice with titrant.",
    added: day(11, 30, 16, 15), ocrLevel: 1, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_chem_titr", assignLabel: "for",
  });
  addCase({ q: "my prelab calculations for the titration lab report", targetKey: "t_50", group: "assignment-link" });

  addScan({
    key: "t_51", course: "calculus", title: "Project Scratch Work & Constraints",
    text: "V = pi r^2 h = 500 -> h = 500/(pi r^2). S(r) = 2 pi r^2 + 1000/r. Set S'(r) = 0 -> r = (250/pi)^(1/3) approx 4.30 cm. Open-top box cut x by x corners.",
    added: day(11, 13, 17, 5), ocrLevel: 2, tagged: true, kindTag: "kind/work", assignmentKey: "asg_calc_opt", assignLabel: "for",
  });
  addCase({ q: "my work page for the calc optimization project", targetKey: "t_51", group: "assignment-link" });

  addScan({
    key: "t_52", course: "history", title: "Document Analysis Organizer (Docs A-G)",
    text: "Doc A Virginia Plan (big states), Doc B New Jersey Plan (equal votes), Doc C Great Compromise, Doc D Three-Fifths clause, Doc E-G commerce and executive branch.",
    added: day(9, 24, 15, 40), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_hist_dbq", assignLabel: "for",
  });
  addCase({ q: "the document organizer for the constitutional convention dbq", targetKey: "t_52", group: "assignment-link" });

  addScan({
    key: "t_53", course: "english", title: "Essay Outline & Quote Bank",
    text: "Thesis: Hawthorne transforms the embroidered letter from civic punishment into personal resilience. Body 1: Marketplace scaffold ch 2. Body 2: Night vigil ch 12. Body 3: Final confession ch 23.",
    added: day(9, 28, 16, 20), ocrLevel: 1, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_eng_scar", assignLabel: "for",
  });
  addCase({ q: "my outline for the scarlet letter essay", targetKey: "t_53", group: "assignment-link" });

  addScan({
    key: "t_54", course: "spanish", title: "Borrador: Carta de Consejos",
    text: "Querido amigo, siento que tengas mucho estrés antes de los exámenes. Te recomiendo que duermas ocho horas y que estudies con un grupo. Es importante que no dejes todo para el último día.",
    added: day(11, 25, 14, 10), ocrLevel: 1, tagged: true, kindTag: "kind/draft", assignmentKey: "asg_span_adv", assignLabel: "for",
  });
  addCase({ q: "my draft for the spanish advice letter assignment", targetKey: "t_54", group: "assignment-link" });

  addScan({
    key: "t_55", course: "biology", title: "Portfolio Scoring Rubric (100 pts)",
    text: "Unit 1-4 concept maps 40 pts, corrected lab error analyses 30 pts, AP FRQ practice responses 20 pts, table of contents & reflection 10 pts.",
    added: day(12, 10, 14, 0), ocrLevel: 0, tagged: true, kindTag: "kind/rubric", assignmentKey: "asg_bio_mid", assignLabel: "rubric_for",
  });
  addCase({ q: "the grading rubric for the bio midterm portfolio", targetKey: "t_55", group: "assignment-link" });

  addScan({
    key: "t_56", course: "chemistry", title: "Post-Lab Analysis Questions",
    text: "1) Why might actual yield of CaCO3 exceed 100% if filter paper is still damp? 2) Calculate moles of excess Na2CO3 remaining in filtrate. 3) Sources of systematic error.",
    added: day(10, 21, 15, 20), ocrLevel: 1, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_chem_stoich", assignLabel: "for",
  });
  addCase({ q: "post lab questions sheet for the stoichiometry lab", targetKey: "t_56", group: "assignment-link" });

  addScan({
    key: "t_57", course: "history", title: "Presentation Slide Notes: Upton Sinclair & FDA",
    text: "Slide 1: The Jungle (1906) meatpacking conditions. Slide 2: Public outcry and Roosevelt inspection. Slide 3: Meat Inspection Act & Pure Food and Drug Act.",
    added: day(11, 16, 16, 30), ocrLevel: 1, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_hist_prog", assignLabel: "for",
  });
  addCase({ q: "my slide notes for the progressive reformers presentation", targetKey: "t_57", group: "assignment-link" });

  addScan({
    key: "t_58", course: "english", title: "Peer Review Checklist (Partner: Maya)",
    text: "Check arguable thesis, two embedded quotes per body paragraph, commentary links back to motif, avoids plot summary, MLA header correct. Suggestion: tighten conclusion.",
    added: day(12, 9, 10, 55), ocrLevel: 1, tagged: true, kindTag: "kind/rubric", assignmentKey: "asg_eng_gats", assignLabel: "for",
  });
  addCase({ q: "peer review checklist for the gatsby essay", targetKey: "t_58", group: "assignment-link" });

  // --- GROUP 6: paper-note (10 cases, explicit paperNote:1 + ink markup) ---
  addScan({
    key: "t_59", course: "biology", title: "Onion Root Tip Mitosis Count Sheet",
    text: "Count 100 cells across three fields of view: Interphase 72, Prophase 14, Metaphase 6, Anaphase 5, Telophase 3. Calculate mitotic index.",
    added: day(11, 4, 14, 30), ocrLevel: 1, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_bio_mito",
    ink: [inkStroke("#d93829", 3, [[1, 1, 0.5], [18, 12, 0.6]])],
    paperNote: "ask Ms. Alvarez about anaphase vs telophase slide before Friday quiz",
  });
  addCase({ q: "bio sheet where I wrote to ask about anaphase vs telophase", targetKey: "t_59", group: "paper-note" });

  addScan({
    key: "t_60", course: "chemistry", title: "Electron Configuration & Orbital Diagrams",
    text: "Write full and noble-gas configurations for O, Cl, Fe, Br, Ag. Follow Aufbau principle, Pauli exclusion principle, and Hund's rule.",
    added: day(10, 14, 14, 10), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
    ink: [inkStroke("#1d4ed8", 2, [[1, 1, 0.5], [22, 8, 0.5]])],
    paperNote: "memorize chromium and copper d-orbital exceptions",
  });
  addCase({ q: "chem worksheet where I noted chromium and copper exceptions", targetKey: "t_60", group: "paper-note" });

  addScan({
    key: "t_61", course: "calculus", title: "Chain Rule Practice Problems (1-15)",
    text: "Differentiate: 1) (3x^2-5)^4  5) sin(4x^3)  7) e^(cos(2x))  12) ln(sqrt(x^2+9))  15) tan^3(5x).",
    added: day(10, 7, 15, 45), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_calc_chain",
    ink: [inkStroke("#d93829", 3, [[1, 1, 0.5], [10, 15, 0.7]])],
    paperNote: "redo #7 and #12 forgot inner derivative",
  });
  addCase({ q: "calc sheet where I wrote to redo 7 and 12", targetKey: "t_61", group: "paper-note" });

  addScan({
    key: "t_62", course: "history", title: "Road to the Civil War Timeline (1850-1860)",
    text: "Events: Compromise of 1850, Uncle Tom's Cabin, Kansas-Nebraska Act, Dred Scott v. Sandford, Lincoln-Douglas Debates, Harpers Ferry, Election of 1860.",
    added: day(10, 15, 11, 20), ocrLevel: 1, tagged: true, kindTag: "kind/notes",
    ink: [inkStroke("#0f766e", 2, [[1, 1, 0.5], [25, 6, 0.5]])],
    paperNote: "Mr Okafor hinted Bleeding Kansas will be a short answer on the midterm",
  });
  addCase({ q: "history sheet where I wrote bleeding kansas might be on the midterm", targetKey: "t_62", group: "paper-note" });

  addScan({
    key: "t_63", course: "english", title: "Gatsby Chapters 5-6 Key Quotations",
    text: "Tea party reunion at Nick's cottage, rain clearing, tour of Gatsby's mansion shirts, James Gatz backstory and Dan Cody's yacht.",
    added: day(11, 20, 10, 35), ocrLevel: 1, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_eng_gats",
    ink: [inkStroke("#7c3aed", 2, [[1, 1, 0.5], [19, 11, 0.5]])],
    paperNote: "use the clock quote on page 86 for body paragraph two",
  });
  addCase({ q: "gatsby sheet where I noted the clock quote for paragraph two", targetKey: "t_63", group: "paper-note" });

  addScan({
    key: "t_64", course: "spanish", title: "El Futuro Simple: Verbos Irregulares",
    text: "Future endings: -é, -ás, -á, -emos, -éis, -án attached to infinitive or irregular stem (tendr-, saldr-, pondr-, vendr-, podr-, sabr-, har-, dir-).",
    added: day(12, 8, 13, 30), ocrLevel: 0, tagged: true, kindTag: "kind/notes",
    ink: [inkStroke("#d93829", 2, [[1, 1, 0.5], [16, 9, 0.5]])],
    paperNote: "study tener salir poner stems for oral interview",
  });
  addCase({ q: "spanish sheet where I wrote to study tener salir poner stems", targetKey: "t_64", group: "paper-note" });

  addScan({
    key: "t_65", course: "biology", title: "Hardy-Weinberg Equilibrium Practice",
    text: "p + q = 1 and p^2 + 2pq + q^2 = 1. Five conditions for no evolution: large population, random mating, no mutation, no gene flow, no natural selection.",
    added: day(12, 4, 14, 25), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet",
    ink: [inkStroke("#d93829", 3, [[1, 1, 0.5], [11, 11, 0.6]])],
    paperNote: "remember q squared is recessive phenotype not q",
  });
  addCase({ q: "bio genetics sheet where I wrote q squared is recessive phenotype", targetKey: "t_65", group: "paper-note" });

  addScan({
    key: "t_66", course: "chemistry", title: "Acid-Base pH & pOH Calculations",
    text: "pH = -log[H+], pOH = -log[OH-], pH + pOH = 14, Kw = 1.0e-14 at 25 C. Calculate pH for strong acids HCl, HNO3 and strong bases NaOH, Ba(OH)2.",
    added: day(12, 2, 14, 5), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
    ink: [inkStroke("#1d4ed8", 2, [[1, 1, 0.5], [14, 7, 0.5]])],
    paperNote: "check sig figs on log calculations with Mr Chen",
  });
  addCase({ q: "chem ph sheet where I wrote to check log sig figs", targetKey: "t_66", group: "paper-note" });

  addScan({
    key: "t_67", course: "calculus", title: "L'Hopital's Rule Practice",
    text: "Evaluate indeterminate limits by differentiating numerator and denominator separately. Problems include sin(x)/x, (e^x - 1 - x)/x^2, and x*ln(x).",
    added: day(11, 20, 9, 50), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet",
    ink: [inkStroke("#d93829", 2, [[1, 1, 0.5], [20, 5, 0.5]])],
    paperNote: "only works for 0/0 or infinity/infinity check first",
  });
  addCase({ q: "calc sheet where I wrote only works for zero over zero", targetKey: "t_67", group: "paper-note" });

  addScan({
    key: "t_68", course: "school", title: "SAT Math Reference & Test Day Checklist",
    text: "Special right triangles 30-60-90 and 45-45-90, circle area and sector arc length, quadratic formula, admission ticket, photo ID, #2 pencils, approved graphing calculator.",
    added: day(11, 2, 16, 15), ocrLevel: 0, tagged: false, kindTag: "kind/reference",
    ink: [inkStroke("#0f766e", 2, [[1, 1, 0.5], [12, 14, 0.5]])],
    paperNote: "bring extra calculator batteries on Saturday morning",
  });
  addCase({ q: "sheet where I wrote to bring extra calculator batteries", targetKey: "t_68", group: "paper-note" });

  // --- GROUP 7: board-active (8 cases, placed on at:board:home) ---
  addScan({
    key: "t_69", course: "biology", title: "AP Biology Fall Final Exam Study Guide",
    text: "Comprehensive review of Units 1-4: macromolecules, cell transport, enzymes, photosynthesis, cellular respiration, mitosis, meiosis, Mendelian genetics, and gene expression.",
    added: day(12, 12, 15, 0), ocrLevel: 0, tagged: true, kindTag: "kind/review", onBoard: true, assignmentKey: "asg_bio_mid",
  });
  addCase({ q: "the bio final study guide I have up on my board", targetKey: "t_69", group: "board-active" });

  addScan({
    key: "t_70", course: "chemistry", title: "Gas Laws & Thermochemistry Formula Sheet",
    text: "Honors Chem Exam Reference: PV=nRT, P1V1/T1=P2V2/T2, q=mcDT, Hess's Law, molarity M1V1=M2V2, constants R=0.0821 and 8.314, Avogadro's number.",
    added: day(12, 14, 14, 30), ocrLevel: 0, tagged: true, kindTag: "kind/reference", onBoard: true,
  });
  addCase({ q: "that chem formula sheet pinned on my home board", targetKey: "t_70", group: "board-active" });

  addScan({
    key: "t_71", course: "calculus", title: "Derivatives & Integrals Master Cheat Sheet",
    text: "Power, product, quotient, chain, trig, inverse trig, exponential, and logarithmic derivative rules plus basic antiderivative formulas and FTC.",
    added: day(12, 13, 16, 0), ocrLevel: 0, tagged: true, kindTag: "kind/reference", onBoard: true, assignmentKey: "asg_calc_fin",
  });
  addCase({ q: "the calc cheat sheet sitting on my board", targetKey: "t_71", group: "board-active" });

  addScan({
    key: "t_72", course: "history", title: "Fall Semester US History Timeline Review",
    text: "Major eras 1776-1920: Constitution, Early Republic, Jacksonian Democracy, Manifest Destiny, Civil War, Reconstruction, Gilded Age, Progressive Era, WWI.",
    added: day(12, 15, 15, 10), ocrLevel: 0, tagged: true, kindTag: "kind/review", onBoard: true,
  });
  addCase({ q: "history timeline review I put on the board", targetKey: "t_72", group: "board-active" });

  addScan({
    key: "t_73", course: "english", title: "Independent Reading Seminar Discussion Questions",
    text: "Prepare three open-ended questions, two annotated passages with page numbers, and connections to American Dream themes for Friday's Socratic seminar.",
    added: day(12, 15, 11, 0), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet", onBoard: true, assignmentKey: "asg_eng_sem",
  });
  addCase({ q: "english seminar questions currently on my board", targetKey: "t_73", group: "board-active" });

  addScan({
    key: "t_74", course: "spanish", title: "Unidad 4 Oral Interview Prep Prompts",
    text: "Practice answering 10 prompts in Spanish: future career plans, healthy habits, advice for a friend, favorite travel memory using preterite/imperfect and subjunctive.",
    added: day(12, 14, 13, 50), ocrLevel: 0, tagged: true, kindTag: "kind/review", onBoard: true, assignmentKey: "asg_span_oral",
  });
  addCase({ q: "spanish oral interview sheet on my home board", targetKey: "t_74", group: "board-active" });

  addScan({
    key: "t_75", course: "school", title: "Finals Week Exam Schedule & Room Assignments",
    text: "Mon Dec 21: Pd 1 & 2. Tue Dec 22: Pd 3 & 4. Wed Dec 23: Pd 5 & 6. Early dismissal 12:30 PM each day. Quiet study rooms in Library and Cafeteria.",
    added: day(12, 14, 8, 45), ocrLevel: 0, tagged: false, kindTag: "kind/schedule", onBoard: true,
  });
  addCase({ q: "the finals schedule pinned to my board", targetKey: "t_75", group: "board-active" });

  addScan({
    key: "t_76", course: "chemistry", title: "Titration Lab Final Report Checklist",
    text: "Verify title page, balanced NaOH + KHP equation, three titration trials table, average molarity with sig figs, percent error, and conclusion paragraph.",
    added: day(12, 3, 15, 45), ocrLevel: 0, tagged: true, kindTag: "kind/rubric", onBoard: true, assignmentKey: "asg_chem_titr",
  });
  addCase({ q: "chem lab checklist I have up on the board", targetKey: "t_76", group: "board-active" });

  // --- GROUP 8: followup (12 cases, with anchors & previous turns) ---
  addScan({
    key: "anc_77", course: "biology", title: "Lab 2 Handout: Potato Osmosis Procedure",
    text: "Step-by-step protocol: core 6 potato cylinders with cork borer, blot dry, record initial mass, immerse in sucrose solutions for 24 hours.",
    added: day(9, 16, 14, 10), ocrLevel: 0, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_bio_osm",
  });
  addScan({
    key: "t_77", course: "biology", title: "Lab 2 Page 2: Osmosis Graph & Analysis Questions",
    text: "Plot percent mass change vs sucrose molarity. Find x-intercept to estimate solute potential of potato tissue using psi_s = -iCRT.",
    added: day(9, 17, 14, 25), ocrLevel: 1, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_bio_osm",
    links: [{ label: "part_of", toKey: "anc_77" }],
  });
  addCase({ q: "no I mean the graph and analysis questions page from that lab", targetKey: "t_77", group: "followup", anchorKey: "anc_77", previous: ["the potato osmosis lab instructions"] });

  addScan({
    key: "anc_78", course: "english", title: "The Crucible Analytical Essay Prompt",
    text: "Choose one character (John Proctor, Abigail Williams, or Reverend Hale) and analyze how fear or reputation drives their choices across Acts I-IV.",
    added: day(10, 14, 10, 15), ocrLevel: 0, tagged: true, kindTag: "kind/essay", assignmentKey: "asg_eng_cruc",
  });
  addScan({
    key: "t_78", course: "english", title: "The Crucible Essay Grading Rubric",
    text: "Thesis & Claim (25%), Textual Evidence & Integration (30%), Commentary & Analysis (30%), Conventions & MLA Format (15%).",
    added: day(10, 14, 10, 18), ocrLevel: 0, tagged: true, kindTag: "kind/rubric", assignmentKey: "asg_eng_cruc",
    links: [{ label: "rubric_for", toKey: "anc_78" }],
  });
  addCase({ q: "what about the grading rubric for it", targetKey: "t_78", group: "followup", anchorKey: "anc_78", previous: ["the crucible essay prompt from october"] });

  addScan({
    key: "anc_79", course: "calculus", title: "Unit 3 Derivatives Test (Graded)",
    text: "AP Calc AB Unit 3 Test. Score: 84/100. Missed #6 implicit tangent line, #11 related rates cone, #14 inverse trig derivative.",
    added: day(10, 30, 9, 45), ocrLevel: 1, tagged: true, kindTag: "kind/test",
  });
  addScan({
    key: "t_79", course: "calculus", title: "Unit 3 Derivatives Test Corrections",
    text: "Reworked #6 (forgot dy/dx on y^2 term), #11 (substituted r=h/2 before differentiating), #14 (arctan derivative is 1/(1+x^2)). Half credit earned.",
    added: day(11, 3, 15, 20), ocrLevel: 1, tagged: true, kindTag: "kind/corrections",
    links: [{ label: "corrections_for", toKey: "anc_79" }],
  });
  addCase({ q: "the test corrections sheet I did after that", targetKey: "t_79", group: "followup", anchorKey: "anc_79", previous: ["my graded derivatives test"] });

  addScan({
    key: "anc_80", course: "chemistry", title: "Stoichiometry Lab Procedure Handout",
    text: "Dissolve 2.00 g Na2CO3 and 2.50 g CaCl2 separately in 50 mL distilled water, combine, vacuum filter CaCO3 precipitate, dry overnight.",
    added: day(10, 19, 14, 0), ocrLevel: 0, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_chem_stoich",
  });
  addScan({
    key: "t_80", course: "chemistry", title: "Stoichiometry Lab Precipitate Data Table",
    text: "Mass of dry filter paper: 0.84 g. Mass of filter paper + dry CaCO3 precipitate: 2.66 g. Actual yield CaCO3: 1.82 g. Theoretical yield: 1.89 g (96.3%).",
    added: day(10, 20, 14, 40), ocrLevel: 1, tagged: true, kindTag: "kind/lab", assignmentKey: "asg_chem_stoich",
    links: [{ label: "part_of", toKey: "anc_80" }],
  });
  addCase({ q: "the data table page where we recorded the mass of precipitate", targetKey: "t_80", group: "followup", anchorKey: "anc_80", previous: ["the stoichiometry lab handout"] });

  addScan({
    key: "t_81", course: "history", title: "Constitutional Convention DBQ Handwritten Draft",
    text: "Intro: In 1787 delegates met in Philadelphia to replace the weak Articles of Confederation. Paragraph 1: Great Compromise balanced large and small states (Docs A-C).",
    added: day(9, 29, 16, 15), ocrLevel: 2, tagged: true, kindTag: "kind/draft", assignmentKey: "asg_hist_dbq", assignLabel: "for",
  });
  addCase({ q: "my handwritten essay draft for that dbq", targetKey: "t_81", group: "followup", anchorKey: "asg_hist_dbq", previous: ["constitutional convention dbq"] });

  addScan({
    key: "anc_82", course: "spanish", title: "Unidad 2 Grammar Study Guide",
    text: "Review preterite vs imperfect, por vs para, and reflexive verbs in past tense. Irregular preterite stems: tuv-, estuv-, pus-, pud-, sup-, vin-.",
    added: day(10, 20, 13, 30), ocrLevel: 0, tagged: true, kindTag: "kind/review",
  });
  addScan({
    key: "t_82", course: "spanish", title: "Unidad 2 Practice Quiz",
    text: "Part A: Choose preterite or imperfect in paragraph about a storm. Part B: Fill in por or para (10 items). Self-check before Thursday exam.",
    added: day(10, 21, 13, 45), ocrLevel: 1, tagged: true, kindTag: "kind/quiz",
    links: [{ label: "related", toKey: "anc_82" }],
  });
  addCase({ q: "the practice quiz that went with it", targetKey: "t_82", group: "followup", anchorKey: "anc_82", previous: ["unidad 2 spanish study guide"] });

  addScan({
    key: "anc_83", course: "biology", title: "Mitosis vs. Meiosis Lecture Notes",
    text: "Mitosis produces 2 identical diploid somatic cells (1 division). Meiosis produces 4 genetically unique haploid gametes (2 divisions, crossing over, independent assortment).",
    added: day(11, 9, 14, 15), ocrLevel: 1, tagged: true, kindTag: "kind/notes",
  });
  addScan({
    key: "t_83", course: "biology", title: "Mitosis & Meiosis Venn Diagram Worksheet",
    text: "Sort terms into Mitosis only, Meiosis only, or Both: DNA replication in S phase, synapsis, sister chromatids separate, diploid daughter cells, gamete formation.",
    added: day(11, 10, 14, 30), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet",
    links: [{ label: "related", toKey: "anc_83" }],
  });
  addCase({ q: "the venn diagram worksheet we did right after", targetKey: "t_83", group: "followup", anchorKey: "anc_83", previous: ["bio notes comparing mitosis and meiosis"] });

  addScan({
    key: "anc_84", course: "chemistry", title: "Gas Laws Problem Set - Page 1",
    text: "Problems 1-6: Boyle's Law pressure-volume conversions and Charles's Law Kelvin temperature problems. Show all units.",
    added: day(11, 13, 14, 10), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_chem_gas",
  });
  addScan({
    key: "t_84", course: "chemistry", title: "Gas Laws Problem Set - Page 2",
    text: "Problems 7-12: Combined gas law P1V1/T1 = P2V2/T2, weather balloon altitude expansion, and Dalton's Law of partial pressures over water.",
    added: day(11, 13, 14, 12), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_chem_gas",
    links: [{ label: "next_page", toKey: "anc_84" }],
  });
  addCase({ q: "the second page with the combined gas law problems", targetKey: "t_84", group: "followup", anchorKey: "anc_84", previous: ["gas laws problem set page one"] });

  addScan({
    key: "t_85", course: "history", title: "Gilded Age Cartoons Reflection Questions",
    text: "1) How did Nast's cartoons undermine Boss Tweed? 2) What message does the oversized trust senators send? 3) Compare Gilded Age wealth gap to today.",
    added: day(11, 9, 11, 40), ocrLevel: 1, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_hist_gild",
    links: [{ label: "related", toKey: "t_04" }],
  });
  addCase({ q: "the reflection questions sheet we turned in with it", targetKey: "t_85", group: "followup", anchorKey: "t_04", previous: ["gilded age political cartoons packet"] });

  addScan({
    key: "anc_86", course: "english", title: "Great Gatsby Chapters 7-9 Study Questions",
    text: "Plaza Hotel confrontation, Myrtle's hit-and-run, George Wilson at the pool, Nick's final reflection on the green light and past.",
    added: day(12, 2, 10, 40), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_eng_gats",
  });
  addScan({
    key: "t_86", course: "english", title: "Great Gatsby Chapters 4-6 Study Questions",
    text: "Gatsby's car ride with Nick, Meyer Wolfsheim's cufflinks, Jordan Baker's backstory, reunion tea at Nick's house, Tom's suspicion at the party.",
    added: day(11, 18, 10, 40), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet", assignmentKey: "asg_eng_gats",
    links: [{ label: "related", toKey: "anc_86" }],
  });
  addCase({ q: "no the earlier one for chapters 4 to 6", targetKey: "t_86", group: "followup", anchorKey: "anc_86", previous: ["gatsby chapters 7 to 9 questions"] });

  addScan({
    key: "t_87", course: "calculus", title: "Related Rates Worked Solutions Key",
    text: "Dr. Patel Solutions: #1 ladder dy/dt = -5/6 ft/s; #2 cone dh/dt = -0.32 cm/min; #3 balloon dV/dt = 4 pi r^2 dr/dt. Full algebraic steps shown.",
    added: day(10, 28, 9, 50), ocrLevel: 0, tagged: true, kindTag: "kind/key", assignmentKey: "asg_calc_rel",
    links: [{ label: "key_for", toKey: "t_03" }],
  });
  addCase({ q: "the worked solutions key dr patel handed out for it", targetKey: "t_87", group: "followup", anchorKey: "t_03", previous: ["related rates worksheet with the ladder problem"] });

  addScan({
    key: "t_88", course: "biology", title: "Krebs Cycle & Citric Acid Diagram Sheet",
    text: "Pyruvate oxidation produces Acetyl-CoA + CO2 + NADH. Citric acid cycle in mitochondrial matrix yields 2 ATP, 6 NADH, 2 FADH2, and 4 CO2 per glucose.",
    added: day(10, 14, 14, 35), ocrLevel: 1, tagged: true, kindTag: "kind/notes", assignmentKey: "asg_bio_resp", assignLabel: "for",
  });
  addCase({ q: "the krebs cycle diagram sheet I scanned for it", targetKey: "t_88", group: "followup", anchorKey: "asg_bio_resp", previous: ["cell respiration modeling assignment"] });

  // --- GROUP 9: close-distractor (12 cases, each paired with tight near-identical siblings!) ---
  addScan({
    key: "t_89", course: "biology", title: "Meiosis I & II Stages Diagram",
    text: "Prophase I: homologous chromosomes pair into tetrads and undergo crossing over at chiasmata. Metaphase I: independent assortment at equator. Results in 4 haploid cells.",
    added: day(11, 11, 14, 20), ocrLevel: 0, tagged: true, kindTag: "kind/notes",
  });
  addCase({ q: "bio diagram showing crossing over and tetrads in prophase one", targetKey: "t_89", group: "close-distractor" });

  addScan({
    key: "t_90", course: "chemistry", title: "Covalent Compound Naming & Formulas",
    text: "Use Greek prefixes (mono-, di-, tri-, tetra-, penta-, hexa-) for binary molecular compounds: dinitrogen tetroxide N2O4, sulfur hexafluoride SF6, carbon monoxide CO.",
    added: day(9, 29, 14, 15), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "chem naming worksheet with prefixes like dinitrogen tetroxide", targetKey: "t_90", group: "close-distractor" });

  addScan({
    key: "t_91", course: "calculus", title: "Implicit Differentiation Practice",
    text: "Differentiate both sides with respect to x, apply chain rule to y terms, collect dy/dx terms on one side and solve for dy/dx. Example: x^3 + y^3 = 6xy.",
    added: day(10, 15, 9, 30), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "calc sheet where you solve for dy/dx on both sides of the equation", targetKey: "t_91", group: "close-distractor" });

  addScan({
    key: "t_92", course: "history", title: "Treaty of Versailles & Senate Rejection",
    text: "Henry Cabot Lodge and Reservationists opposed Article X of the League of Nations covenant, fearing it stripped Congress of war-declaring power. Senate rejected ratification in 1919.",
    added: day(12, 10, 11, 30), ocrLevel: 0, tagged: true, kindTag: "kind/reading", assignmentKey: "asg_hist_ww1",
  });
  addCase({ q: "history handout about article ten and why the senate rejected the league of nations", targetKey: "t_92", group: "close-distractor" });

  addScan({
    key: "t_93", course: "english", title: "Annotation: Sinners in the Hands of an Angry God",
    text: "Jonathan Edwards 1741 Great Awakening sermon. Imagery of God holding sinners like a spider or loathsome insect over the fiery pit. Tone of urgent terror and mercy.",
    added: day(9, 11, 10, 25), ocrLevel: 1, tagged: true, kindTag: "kind/reading",
  });
  addCase({ q: "english annotation sheet on jonathan edwards spider over the fire", targetKey: "t_93", group: "close-distractor" });

  addScan({
    key: "t_94", course: "spanish", title: "Saber vs. Conocer Practice Sheet",
    text: "Use SABER for facts, information, and skills (+ infinitive). Use CONOCER for familiarity with people, places, and works of art (personal 'a' before people).",
    added: day(9, 22, 13, 25), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "spanish worksheet on knowing facts versus knowing people and places", targetKey: "t_94", group: "close-distractor" });

  addScan({
    key: "t_95", course: "biology", title: "Transcription, Translation & mRNA Codon Wheel",
    text: "Convert DNA template strand to mRNA codons, then use the genetic code wheel (AUG = Met/Start, UAA/UAG/UGA = Stop) to determine amino acid sequence.",
    added: day(11, 20, 14, 45), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "bio sheet with the mrna codon chart for amino acids", targetKey: "t_95", group: "close-distractor" });

  addScan({
    key: "t_96", course: "chemistry", title: "Empirical & Molecular Formula Practice",
    text: "Convert percent composition to grams, divide by molar mass, find simplest whole-number empirical ratio, then divide given molar mass by empirical mass to find molecular formula.",
    added: day(10, 9, 14, 20), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "chem worksheet finding molecular formula from molar mass and empirical ratio", targetKey: "t_96", group: "close-distractor" });

  addScan({
    key: "t_97", course: "calculus", title: "First Derivative Test & Sign Charts",
    text: "Find critical numbers where f'(x)=0 or DNE. Build f'(x) sign chart: + to - indicates local maximum, - to + indicates local minimum.",
    added: day(11, 4, 9, 35), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "calc sign chart worksheet for local max and min using first derivative", targetKey: "t_97", group: "close-distractor" });

  addScan({
    key: "t_98", course: "history", title: "Compromise of 1850 & Fugitive Slave Act",
    text: "Henry Clay & Stephen Douglas omnibus bill: California admitted as a free state, popular sovereignty in Utah/New Mexico, slave trade banned in DC, stricter Fugitive Slave Act enforced.",
    added: day(10, 13, 11, 25), ocrLevel: 1, tagged: true, kindTag: "kind/notes",
  });
  addCase({ q: "history notes on california entering as a free state and the fugitive slave act", targetKey: "t_98", group: "close-distractor" });

  addScan({
    key: "t_99", course: "english", title: "Emerson 'Self-Reliance' Close Reading",
    text: "Ralph Waldo Emerson (1841). Trust thyself; envy is ignorance; imitation is suicide. 'A foolish consistency is the hobgoblin of little minds.' Nonconformity and intuition.",
    added: day(10, 27, 10, 30), ocrLevel: 0, tagged: true, kindTag: "kind/reading", assignmentKey: "asg_eng_tran",
  });
  addCase({ q: "english reading sheet with emerson quote about foolish consistency", targetKey: "t_99", group: "close-distractor" });

  addScan({
    key: "t_100", course: "spanish", title: "Double Object Pronouns Drill (se lo / se la)",
    text: "Indirect object pronoun precedes direct object pronoun (RID). When both begin with 'l' (le/les + lo/la/los/las), change le/les to 'se': Se lo di ayer.",
    added: day(10, 29, 13, 40), ocrLevel: 0, tagged: true, kindTag: "kind/worksheet",
  });
  addCase({ q: "spanish drill replacing both pronouns with se lo and se la", targetKey: "t_100", group: "close-distractor" });

  // 3. Bespoke close distractors (paired directly against targets across groups)
  const closeDistractors: ScanSpec[] = [
    // Close to loose-date targets
    { key: "d_01", course: "chemistry", title: "Honors Chemistry Syllabus & Lab Safety", text: "Mr. Chen Rm 208. Exams 40%, Labs 35%, Homework 25%. Goggles required at all times.", added: day(9, 2, 13, 20), tagged: true, kindTag: "kind/syllabus" },
    { key: "d_02", course: "biology", title: "AP Biology Lab Safety Contract", text: "Student and parent agreement for biological lab safety, eye wash station, and microscope care.", added: day(9, 3, 14, 15), tagged: true, kindTag: "kind/form" },
    { key: "d_03", course: "spanish", title: "Unidad 2A Vocab Quiz: Los Viajes", text: "Score 19/20. Vocabulary: equipaje, aduana, pasaporte, abordar, vuelo retrasado.", added: day(10, 14, 13, 30), tagged: true, kindTag: "kind/quiz" },
    { key: "d_04", course: "spanish", title: "Unidad 4A Vocab Quiz: Las Profesiones", text: "Score 17/20. Vocabulary: abogado, ingeniero, entrevista, currículum, sueldo.", added: day(12, 11, 13, 30), tagged: true, kindTag: "kind/quiz" },
    { key: "d_05", course: "calculus", title: "Warmup: Antiderivative Power Rule", text: "AP Calc AB Warmup. Find general antiderivatives of 4x^3 - 2x + 7 and sec^2(x).", added: day(12, 1, 9, 15), tagged: true, kindTag: "kind/warmup" },
    { key: "d_06", course: "calculus", title: "Warmup: FTC Part 1 Practice", text: "AP Calc AB Warmup. Find d/dx of integral from 2 to x^2 of sqrt(t^3+1) dt.", added: day(12, 15, 9, 15), tagged: true, kindTag: "kind/warmup" },
    { key: "d_07", course: "chemistry", title: "Periodic Trends Graphing Lab", text: "Plot ionization energy and electronegativity vs atomic number for elements 1-36.", added: day(10, 22, 14, 30), tagged: true, kindTag: "kind/lab", assignmentKey: "asg_chem_trends" },
    { key: "d_08", course: "chemistry", title: "Electrolyte Conductivity Lab", text: "Test conductivity of distilled water, NaCl(aq), sucrose(aq), and acetic acid.", added: day(9, 18, 14, 25), tagged: true, kindTag: "kind/lab" },
    { key: "d_09", course: "history", title: "Chapter 12 Reading Check: Westward Railroads", text: "Transcontinental Railroad, Pacific Railway Act, Promontory Point, Homestead Act.", added: day(10, 6, 11, 20), tagged: true, kindTag: "kind/quiz" },
    { key: "d_10", course: "history", title: "Chapter 17 Reading Check: Imperialism", text: "Spanish-American War, yellow journalism, USS Maine, Annexation of Philippines.", added: day(12, 2, 11, 20), tagged: true, kindTag: "kind/quiz" },
    { key: "d_11", course: "english", title: "Timed Write: Patrick Henry Speech Analysis", text: "Analyze rhetorical questions and biblical allusions in 'Give Me Liberty or Give Me Death.'", added: day(9, 22, 10, 45), tagged: true, kindTag: "kind/essay" },
    { key: "d_12", course: "english", title: "Timed Write: Frederick Douglass Narrative", text: "Analyze contrast, syntax, and irony in Douglass's learning-to-read passage.", added: day(10, 20, 10, 45), tagged: true, kindTag: "kind/essay" },
    { key: "d_13", course: "biology", title: "Unit 1 Biochemistry Test Corrections", text: "Missed hydrogen bonding in water cohesion, peptide bond dehydration synthesis.", added: day(9, 25, 15, 50), tagged: true, kindTag: "kind/corrections" },
    { key: "d_14", course: "biology", title: "Unit 3 Cell Division Test Corrections", text: "Missed CDK-cyclin checkpoint regulation and nondisjunction in meiosis II.", added: day(11, 20, 15, 50), tagged: true, kindTag: "kind/corrections" },
    { key: "d_15", course: "calculus", title: "Quiz: Antiderivatives & Initial Value Problems", text: "Score 13/15. Solve dy/dx = 3x^2 - 4x given y(1) = 5.", added: day(12, 4, 10, 10), tagged: true, kindTag: "kind/quiz" },
    { key: "d_16", course: "calculus", title: "Quiz: Optimization & Curve Sketching", text: "Score 14/15. Find dimensions of maximum area rectangle inscribed in semicircle.", added: day(11, 17, 10, 10), tagged: true, kindTag: "kind/quiz" },
    { key: "d_17", course: "chemistry", title: "Density & Lab Measurement Sheet", text: "Measure mass and water displacement volume of aluminum and copper cylinders.", added: day(9, 4, 14, 20), tagged: true, kindTag: "kind/worksheet" },
    { key: "d_18", course: "chemistry", title: "Isotope Average Atomic Mass Practice", text: "Calculate weighted average atomic mass of chlorine-35 and chlorine-37.", added: day(9, 24, 14, 20), tagged: true, kindTag: "kind/worksheet" },
    { key: "d_19", course: "spanish", title: "Listening Activity: En el Aeropuerto", text: "Listen to boarding announcements and fill in gate numbers and departure times.", added: day(10, 15, 13, 20), tagged: true, kindTag: "kind/worksheet" },
    { key: "d_20", course: "spanish", title: "Listening Activity: Recetas Tradicionales", text: "Listen to chef describe paella ingredients and cooking steps.", added: day(11, 5, 13, 20), tagged: true, kindTag: "kind/worksheet" },
    { key: "d_21", course: "history", title: "Colonial Charters Primary Sources Packet", text: "Mayflower Compact, Maryland Toleration Act, Fundamental Orders of Connecticut.", added: day(9, 9, 11, 30), tagged: true, kindTag: "kind/packet" },
    { key: "d_22", course: "history", title: "Manifest Destiny Primary Sources Packet", text: "John O'Sullivan editorial, Polk war message to Congress, Treaty of Guadalupe Hidalgo.", added: day(10, 26, 11, 30), tagged: true, kindTag: "kind/packet" },
    { key: "d_23", course: "school", title: "Homecoming Assembly Bell Schedule", text: "Modified Friday schedule Oct 30: 35-minute periods, Pep Rally 2:00 PM in Main Gym.", added: day(10, 29, 8, 30), tagged: false, kindTag: "kind/schedule" },

    // Close to close-distractor targets
    { key: "d_24", course: "biology", title: "Mitosis & Cytokinesis Stages Diagram", text: "Prophase chromatin condenses, metaphase alignment, anaphase sister chromatids separate, telophase and cytokinesis.", added: day(11, 6, 14, 20), tagged: true, kindTag: "kind/notes" },
    { key: "d_25", course: "chemistry", title: "Ionic Compound Naming & Formulas", text: "Name metal + nonmetal(-ide) and transition metals with Roman numerals: iron(III) oxide Fe2O3, calcium nitrate Ca(NO3)2.", added: day(9, 25, 14, 15), tagged: true, kindTag: "kind/worksheet" },
    { key: "d_26", course: "calculus", title: "Logarithmic Differentiation Worksheet", text: "Take ln of both sides before differentiating y = x^(sin x) and complicated quotients.", added: day(10, 16, 9, 30), tagged: true, kindTag: "kind/worksheet" },
    { key: "d_27", course: "history", title: "Wilson's Fourteen Points Speech Excerpt", text: "Open diplomacy, freedom of the seas, self-determination of peoples, and general association of nations (Jan 1918).", added: day(12, 8, 11, 30), tagged: true, kindTag: "kind/reading", assignmentKey: "asg_hist_ww1" },
    { key: "d_28", course: "english", title: "Annotation: Anne Bradstreet Poetry", text: "Analyze 'Upon the Burning of Our House' and 'To My Dear and Loving Husband': Puritan plain style, earthly vs heavenly treasure.", added: day(9, 10, 10, 25), tagged: true, kindTag: "kind/reading" },
    { key: "d_29", course: "spanish", title: "Ser vs. Estar Practice Sheet", text: "DOCTOR (description, occupation, characteristic, time, origin, relationship) vs PLACE (position, location, action, condition, emotion).", added: day(9, 18, 13, 25), tagged: true, kindTag: "kind/worksheet" },
    { key: "d_30", course: "biology", title: "DNA Replication Enzymes Diagram", text: "Helicase unwinds helix, primase lays RNA primer, DNA polymerase III synthesizes 5' to 3' leading and Okazaki lagging strands, ligase joins fragments.", added: day(11, 17, 14, 45), tagged: true, kindTag: "kind/notes" },
    { key: "d_31", course: "chemistry", title: "Percent Composition & Hydrate Lab", text: "Heat CuSO4*5H2O in crucible until anhydrous white powder remains; calculate percent water by mass.", added: day(10, 7, 14, 20), tagged: true, kindTag: "kind/lab" },
    { key: "d_32", course: "calculus", title: "Second Derivative Test Worksheet", text: "Use f''(c) > 0 for local minimum and f''(c) < 0 for local maximum at critical points where f'(c) = 0.", added: day(11, 9, 9, 35), tagged: true, kindTag: "kind/worksheet" },
    { key: "d_33", course: "history", title: "Kansas-Nebraska Act (1854) Notes", text: "Stephen Douglas bill repealed Missouri Compromise line, introduced popular sovereignty, triggered pro- and anti-slavery clashes.", added: day(10, 16, 11, 25), tagged: true, kindTag: "kind/notes" },
    { key: "d_34", course: "english", title: "Thoreau 'Walden' Pond Excerpt", text: "'I went to the woods because I wished to live deliberately.' Simplicity, nature, and critique of materialism.", added: day(10, 28, 10, 30), tagged: true, kindTag: "kind/reading", assignmentKey: "asg_eng_tran" },
    { key: "d_35", course: "spanish", title: "Direct vs. Indirect Object Pronouns Drill", text: "Replace direct nouns with lo/la/los/las and indirect recipients with me/te/le/nos/les in single-pronoun sentences.", added: day(10, 27, 13, 40), tagged: true, kindTag: "kind/worksheet" },

    // Close to paper-note targets (have ink strokes ONLY, no matching paperNote!)
    { key: "d_36", course: "biology", title: "Cell Cycle Checkpoints Worksheet", text: "G1, S, G2, M checkpoints, p53 tumor suppressor, apoptosis when DNA damage is irreparable.", added: day(11, 5, 14, 30), tagged: true, kindTag: "kind/worksheet", ink: [inkStroke("#d93829", 3, [[1, 1, 0.5], [15, 10, 0.5]])] },
    { key: "d_37", course: "chemistry", title: "Quantum Numbers & Subshells Practice", text: "Identify valid n, l, ml, ms sets for 2p, 3d, and 4f orbitals.", added: day(10, 13, 14, 10), tagged: true, kindTag: "kind/worksheet", ink: [inkStroke("#1d4ed8", 2, [[1, 1, 0.5], [18, 9, 0.5]])] },
    { key: "d_38", course: "calculus", title: "Chain Rule Warmup (1-6)", text: "Quick practice differentiating (2x+1)^5, cos(5x), and sqrt(x^3+2).", added: day(10, 6, 9, 15), tagged: true, kindTag: "kind/warmup", ink: [inkStroke("#d93829", 2, [[1, 1, 0.5], [8, 12, 0.5]])] },
    { key: "d_39", course: "english", title: "Gatsby Chapters 1-3 Key Quotations", text: "Nick's father's advice, Buchanan mansion breeze, Myrtle's apartment party, first glimpse of Gatsby's smile.", added: day(11, 13, 10, 35), tagged: true, kindTag: "kind/notes", ink: [inkStroke("#7c3aed", 2, [[1, 1, 0.5], [14, 10, 0.5]])] },

    // Close to board-active targets (similar older sheets NOT on board:home)
    { key: "d_40", course: "biology", title: "Unit 1 & 2 Midterm Study Guide", text: "Review biochemistry, cell membranes, enzymes, and cellular energetics for October exam.", added: day(10, 12, 15, 0), tagged: true, kindTag: "kind/review" },
    { key: "d_41", course: "chemistry", title: "Unit 1-3 Stoichiometry Formula Sheet", text: "Molar mass, Avogadro's number, percent yield, empirical formula steps.", added: day(10, 18, 14, 30), tagged: true, kindTag: "kind/reference" },
    { key: "d_42", course: "calculus", title: "Unit 1-2 Limits & Continuity Cheat Sheet", text: "Direct substitution, factoring, conjugates, special trig limits, IVT.", added: day(9, 22, 15, 30), tagged: true, kindTag: "kind/reference" },
    { key: "d_43", course: "history", title: "Unit 1-2 Early America Timeline Review", text: "1607 Jamestown through 1815 Treaty of Ghent review dates.", added: day(10, 2, 11, 30), tagged: true, kindTag: "kind/review" },
    { key: "d_44", course: "school", title: "Athletics Physical Clearance Form", text: "Oakridge Athletics Dept. Physician exam signature required for winter sports.", added: day(10, 20, 16, 15), tagged: false, kindTag: "kind/form" },
  ];
  for (const d of closeDistractors) addScan(d);

  // 4. Curriculum background scans (~400 distinct scans across all 6 courses + school)
  // Carefully chosen subtopics that never collide with target disambiguation cues.
  const curriculum: Record<Exclude<CourseKey, "school">, { unit: string; topics: string[] }[]> = {
    biology: [
      { unit: "Unit 1: Biochemistry", topics: ["Water Polarity & Hydrogen Bonds", "Carbon Functional Groups", "Carbohydrate Polymers", "Lipid Bilayer Structure", "Protein Folding Levels", "Nucleic Acid Backbones", "Dehydration & Hydrolysis", "pH Buffers in Blood"] },
      { unit: "Unit 2: Cell Structure", topics: ["Prokaryote vs Eukaryote", "Endomembrane System", "Ribosome & ER Trafficking", "Golgi Packaging", "Mitochondrial Endosymbiosis", "Cytoskeleton Filaments", "Surface Area to Volume Ratio", "Water Potential Practice", "Endocytosis & Exocytosis", "Cell Signaling Pathways"] },
      { unit: "Unit 3: Energetics", topics: ["ATP Hydrolysis Coupling", "Glycolysis Steps", "Electron Transport Chain", "Chemiosmosis & ATP Synthase", "Lactic Acid Fermentation", "C3 vs C4 Plants", "CAM Plant Adaptations", "Pigment Chromatography"] },
      { unit: "Unit 4: Genetics & Gene Expression", topics: ["Binary Fission", "Cyclin-CDK Regulation", "Punnett Square Monohybrid", "Dihybrid Cross Ratios", "Incomplete & Codominance", "Linked Genes & Recombination", "Epistasis Practice", "Chi-Square Goodness of Fit", "Lac Operon Regulation", "Trp Operon Repression", "Eukaryotic mRNA Splicing", "Point vs Frameshift Mutations", "PCR Amplification Steps", "CRISPR-Cas9 Overview"] },
    ],
    chemistry: [
      { unit: "Unit 1: Matter & Measurement", topics: ["Physical vs Chemical Change", "Metric Prefix Conversions", "Accuracy vs Precision", "Percent Error Calculations", "Separation of Mixtures", "Paper Chromatography Notes", "States of Matter Heating Curve"] },
      { unit: "Unit 2: Atomic Structure", topics: ["Dalton to Rutherford Models", "Subatomic Particles Table", "Bohr Model Energy Levels", "Wavelength & Frequency c=lv", "Photoelectric Effect Intro", "Mass Spectrometry Peaks", "Ionization Energy Trends", "Atomic Radius Explanations"] },
      { unit: "Unit 3: Bonding & Nomenclature", topics: ["Polyatomic Ions Flash Sheet", "Acid Naming Rules", "Lewis Dot Octet Rule", "Resonance Structures", "Formal Charge Practice", "Electronegativity & Dipoles", "Intermolecular Forces (LDF/H-bond)", "Boiling Point Comparisons"] },
      { unit: "Unit 4: Reactions & Stoichiometry", topics: ["Synthesis & Decomposition", "Single Replacement Activity Series", "Double Replacement Patterns", "Combustion Balancing", "Mole-to-Mole Ratios", "Gram-to-Gram Stoichiometry", "Solution Concentration Intro", "Redox Oxidation Numbers"] },
      { unit: "Unit 5: Gases, Acids & Thermo", topics: ["Kinetic Molecular Theory", "Avogadro's Law Volume", "Gas Density & Molar Mass", "Graham's Law of Effusion", "Bronsted-Lowry Conjugate Pairs", "Weak Acid Ka Equilibrium", "Buffer Solutions Intro", "Hess's Law Enthalpy", "Standard Heats of Formation", "Bond Energy Estimates"] },
    ],
    calculus: [
      { unit: "Unit 1: Limits", topics: ["Graphical Limits Reading", "One-Sided Limits Table", "Factoring Indeterminate Forms", "Rationalizing Conjugates", "Infinite Limits & Vertical Asymptotes", "End Behavior Horizontal Asymptotes", "Continuity Three Conditions", "Intermediate Value Theorem"] },
      { unit: "Unit 2: Differentiation", topics: ["Limit Definition of Derivative", "Tangent Line Equations", "Differentiability vs Continuity", "Power Rule Fluency", "Trig Derivatives Sin/Cos/Tan", "Exponential & Log Derivatives", "Higher-Order Derivatives", "Position Velocity Acceleration"] },
      { unit: "Unit 3: Applications of Derivatives", topics: ["Linearization & Tangent Approx", "Particle Motion Speeding Up", "Extreme Value Theorem", "Absolute Extrema Closed Interval", "Curve Sketching Summary", "Connecting f, f', and f'' Graphs", "Inverse Function Derivatives", "Inverse Trig Derivatives"] },
      { unit: "Unit 4: Integration", topics: ["Slope Fields Sketching", "Indefinite Integral Rules", "Initial Value Differential Eq", "Definite Integral Geometry", "Average Value of a Function", "Accumulation Functions", "FTC Part 1 Chain Rule", "Integration by Substitution Practice", "Area Between Two Curves Preview"] },
    ],
    history: [
      { unit: "Unit 1: Colonial & Revolution", topics: ["Chesapeake vs New England", "Mercantilism & Navigation Acts", "French and Indian War Debt", "Stamp Act & Sons of Liberty", "Common Sense by Thomas Paine", "Battle of Saratoga Alliance", "Articles of Confederation Weaknesses", "Shays' Rebellion Impact"] },
      { unit: "Unit 2: Early Republic & Expansion", topics: ["Hamilton Financial Plan", "Jefferson vs Hamilton Parties", "Marbury v. Madison Judicial Review", "Louisiana Purchase 1803", "War of 1812 Causes", "Market Revolution & Erie Canal", "Jacksonian Democracy & Spoils", "Nullification Crisis", "Indian Removal & Trail of Tears", "Second Great Awakening Reforms"] },
      { unit: "Unit 3: Civil War & Reconstruction", topics: ["Sectional Economy Differences", "Abolitionist Press & Underground RR", "Fort Sumter & Border States", "Emancipation Proclamation", "Gettysburg & Vicksburg Turning Pts", "Sherman's March & Appomattox", "Sharecropping & Tenant Farming", "Jim Crow & Plessy v. Ferguson"] },
      { unit: "Unit 4: Industrial & Progressive", topics: ["Carnegie Steel & Vertical Integration", "Rockefeller Standard Oil Trust", "Ellis Island & New Immigrants", "Tenement Housing & Jacob Riis", "Populist Party & Cross of Gold", "Jane Addams Hull House", "Women's Suffrage 19th Amendment", "Conservation & National Parks", "Panama Canal & Big Stick", "WWI Trench Warfare & Draft"] },
    ],
    english: [
      { unit: "Unit 1: Early American Lit", topics: ["Native American Oral Traditions", "William Bradford Plymouth Plantation", "Olaudah Equiano Slave Narrative", "Benjamin Franklin Aphorisms", "Thomas Jefferson Parallelism", "Phyllis Wheatley Poetic Meter", "Washington Irving Romanticism"] },
      { unit: "Unit 2: Romanticism & Gothic", topics: ["Edgar Allan Poe Single Effect", "Hawthorne Allegory & Guilt", "Melville Symbolism Intro", "Walt Whitman Free Verse", "Emily Dickinson Slant Rhyme", "Fireside Poets Overview"] },
      { unit: "Unit 3: Realism & Modernism", topics: ["Mark Twain Satire & Dialect", "Kate Chopin Irony & Autonomy", "W.E.B. Du Bois Double Consciousness", "Harlem Renaissance Langston Hughes", "Zora Neale Hurston Voice", "Hemingway Iceberg Theory", "Modernist Fragmentation Notes", "Fitzgerald Jazz Age Context"] },
      { unit: "Unit 4: Writing & Rhetoric", topics: ["Claim Evidence Reasoning Drill", "Integrating Block Quotes", "Active vs Passive Voice", "Parallel Structure Editing", "Logical Fallacies Reference", "Counterargument & Rebuttal", "Transition Phrases Bank", "Vocabulary Roots List 1", "Vocabulary Roots List 2", "Vocabulary Roots List 3"] },
    ],
    spanish: [
      { unit: "Unidad 1: Rutinas y Recuerdos", topics: ["Present Tense Stem Changers", "Gustar & Similar Verbs", "Comparisons of Equality", "Superlatives (-ísimo)", "Childhood Toys & Games Vocab", "Family Gatherings Reading", "Possessive Pronouns Drill"] },
      { unit: "Unidad 2: Viajes y Narración", topics: ["Airport & Hotel Vocabulary", "Preterite Regular -ar/-er/-ir", "Preterite -car/-gar/-zar", "Imperfect Regular & Ir/Ser/Ver", "Hace + Time + Que Expressions", "Travel Brochure Reading", "Giving Directions in City"] },
      { unit: "Unidad 3: Salud y Comunidad", topics: ["Body Parts & Symptoms Vocab", "Nutrition & Exercise Reading", "Affirmative Tú Commands", "Nosotros Commands Practice", "Impersonal 'Se' Constructions", "Volunteerism & Community Essay", "Adverbs Ending in -mente"] },
      { unit: "Unidad 4: Futuro y Subjuntivo", topics: ["Regular Future Tense Drill", "Conditional Tense Would/Could", "Subjunctive Regular Conjugation", "Subjunctive Stem-Changing Verbs", "Subjunctive with Doubt & Denial", "Subjunctive with Emotion", "Environment & Nature Vocab", "Technology & Media Vocab", "Career Goals Reading"] },
    ],
  };

  const genres: { label: string; kindTag: string; blurb: (topic: string, teacher: string) => string }[] = [
    { label: "Class Notes", kindTag: "kind/notes", blurb: (t, tr) => `${tr} lecture notes covering ${t}. Key definitions, worked examples, and board summary.` },
    { label: "Practice Worksheet", kindTag: "kind/worksheet", blurb: (t, tr) => `${tr} practice set on ${t}. Complete problems 1-10 and show supporting steps.` },
    { label: "Reading Guide", kindTag: "kind/reading", blurb: (t, tr) => `Guided reading questions for ${t}. Summarize main claims and vocabulary terms. (${tr})` },
    { label: "Exit Ticket", kindTag: "kind/warmup", blurb: (t, tr) => `Quick 3-question check on ${t}. Reviewed in class with ${tr}.` },
    { label: "Review Sheet", kindTag: "kind/review", blurb: (t, tr) => `Unit checkpoint review focusing on ${t}. Includes sample quiz items from ${tr}.` },
  ];

  const schoolMisc: { title: string; text: string; m: number; d: number; onBoard?: boolean }[] = [
    { title: "Library Database & Research Passwords", text: "JSTOR, Gale, and ProQuest student login instructions for Oakridge High Library.", m: 9, d: 11 },
    { title: "Robotics Club Interest Meeting Flyer", text: "Room 118 Wednesdays 3:15 PM. Build season kickoff, CAD workshops, no experience required.", m: 9, d: 16 },
    { title: "Counselor Junior Year Planning Checklist", text: "PSAT date Oct 14, AP exam registration deadline Nov 6, spring course requests.", m: 9, d: 24 },
    { title: "PSAT/NMSQT Score Report Summary", text: "Reading & Writing section breakdown, Math heart of algebra & problem solving.", m: 11, d: 12 },
    { title: "Yearbook Portrait Retake Notice", text: "Retake day Tuesday Nov 10 in Auditorium lobby during lunch periods.", m: 11, d: 3 },
    { title: "Winter Band & Orchestra Concert Program", text: "Thursday Dec 10, 7:00 PM Auditorium. Holst, Vivaldi, and Jazz Ensemble.", m: 12, d: 10 },
    { title: "Locker Combination & Textbook Barcode Slip", text: "Hallway B locker #412, AP Bio Campbell textbook #8821, Calc Stewart #4419.", m: 9, d: 3 },
    { title: "AP Exam Registration Confirmation", text: "Registered for AP Biology and AP Calculus AB exams, May 2027.", m: 11, d: 5 },
    { title: "Peer Tutoring Center Hours", text: "Math & Science tutoring Mon/Wed/Thu 3:10-4:30 PM in Library Annex.", m: 9, d: 18, onBoard: true },
    { title: "Winter Break Reading & Study Planner", text: "Blank weekly study blocks for finals prep and winter break reading.", m: 12, d: 15, onBoard: true },
  ];

  for (let i = 0; i < schoolMisc.length; i++) {
    const sm = schoolMisc[i];
    addScan({
      key: `bg_sch_${i}`,
      course: "school",
      title: sm.title,
      text: sm.text,
      added: day(sm.m, sm.d, 15, 20),
      ocrLevel: i % 3 === 0 ? 0 : 1,
      tagged: false,
      kindTag: "kind/misc",
      onBoard: sm.onBoard,
    });
  }

  // Generate ~395 distinct curriculum scans distributed across Sep 2 - Dec 17
  const courseKeys: Exclude<CourseKey, "school">[] = ["biology", "chemistry", "calculus", "history", "english", "spanish"];
  const startMs = day(9, 2, 9, 0);
  const endMs = day(12, 17, 16, 0);
  const genericNotes = [
    "review before unit quiz",
    "double check example 3 with partner",
    "bring to study hall tomorrow",
    "good summary for chapter test",
    "ask about homework due date",
    "highlight key terms later",
  ];
  const inkColors = ["#1d4ed8", "#d93829", "#0f766e", "#7c3aed"];

  let bgIdx = 0;
  for (const ck of courseKeys) {
    const cinfo = COURSES[ck];
    const units = curriculum[ck];
    const courseAssigns = assignments.filter((a) => a.course === ck);
    for (let u = 0; u < units.length; u++) {
      const unitObj = units[u];
      // Spread unit across its quarter of the semester
      const uStart = startMs + ((endMs - startMs) * u) / units.length;
      const uEnd = startMs + ((endMs - startMs) * (u + 1)) / units.length;

      for (let ti = 0; ti < unitObj.topics.length; ti++) {
        const topic = unitObj.topics[ti];
        // Generate 2 distinct sheet genres for 2/3 of topics, 1 for the rest -> ~385 background scans (~550 total)
        const reps = ti % 3 === 2 ? 1 : 2;
        for (let r = 0; r < reps; r++) {
          const g = genres[(bgIdx + r * 2) % genres.length];
          const frac = (ti + 0.2 + r * 0.35) / (unitObj.topics.length + 0.5);
          const rawTs = Math.floor(uStart + (uEnd - uStart) * Math.min(0.98, Math.max(0.02, frac)));
          // Avoid colliding with Dec 8 calc warmup (case 17)
          const tsDate = new Date(rawTs);
          let ts = rawTs;
          if (ck === "calculus" && tsDate.getUTCMonth() === 11 && tsDate.getUTCDate() === 8) {
            ts += 24 * 3600 * 1000;
          }

          const ocrLevel = ([0, 1, 1, 2, 2, 3] as const)[Math.floor(rng() * 6)];
          const tagged = rng() < 0.66;
          const tagActor: "user" | "agent" = rng() < 0.65 ? "user" : "agent";
          const hasInk = rng() < 0.18;
          const hasNote = hasInk && rng() < 0.35;
          const onBoard = ts > day(12, 4) && rng() < 0.28;
          const linkedAsg = rng() < 0.22 && courseAssigns.length > 0 ? courseAssigns[bgIdx % courseAssigns.length].key : undefined;

          addScan({
            key: `bg_${ck}_${bgIdx}`,
            course: ck,
            title: `${topic} — ${g.label}`,
            text: `${cinfo.name} (${unitObj.unit}, Rm ${cinfo.room}). ${g.blurb(topic, cinfo.teacher)} Period ${(bgIdx % 6) + 1}.`,
            added: ts,
            ocrLevel,
            tagged,
            tagActor,
            kindTag: g.kindTag,
            onBoard,
            ink: hasInk
              ? [inkStroke(inkColors[bgIdx % inkColors.length], 2 + (bgIdx % 2), [[1, 1, 0.5], [10 + (bgIdx % 15), 8 + (bgIdx % 10), 0.5]])]
              : undefined,
            paperNote: hasNote ? genericNotes[bgIdx % genericNotes.length] : undefined,
            assignmentKey: linkedAsg,
            assignLabel: "related",
          });
          bgIdx++;
        }
      }
    }
  }

  // 5. Assign opaque deterministic IDs (no target/distractor pattern, no ID ordering shortcut)
  const keyToId = new Map<string, string>();
  for (const a of assignments) {
    keyToId.set(a.key, "a_" + hashHex("asg:" + a.key));
  }
  for (const s of scans) {
    keyToId.set(s.key, "s_" + hashHex("scan:" + s.key + ":" + s.added));
  }

  // 6. Emit events in chronological order so targets & distractors are thoroughly interleaved
  const write = pen("ipad", 0);
  const events: Event[] = [];

  // Create home board first
  events.push(
    write("user", {
      op: "add",
      node: { id: board, kind: "board", title: "Home Board", text: "Active semester sheets and study materials.", meta: {} },
    }),
    write("user", { op: "set", node: board, field: "added", value: String(day(9, 1, 8, 0)) }),
  );

  type TimedItem = { ts: number; kind: "asg"; spec: AssignSpec } | { ts: number; kind: "scan"; spec: ScanSpec };
  const timeline: TimedItem[] = [
    ...assignments.map((spec): TimedItem => ({ ts: spec.added, kind: "asg", spec })),
    ...scans.map((spec): TimedItem => ({ ts: spec.added, kind: "scan", spec })),
  ];
  timeline.sort((a, b) => a.ts - b.ts || (keyToId.get(a.spec.key)! < keyToId.get(b.spec.key)! ? -1 : 1));

  let boardIdx = 0;
  const pendingLinks: { from: string; label: string; to: string }[] = [];

  for (const item of timeline) {
    const id = keyToId.get(item.spec.key)!;
    const cinfo = COURSES[item.spec.course];

    if (item.kind === "asg") {
      const a = item.spec;
      events.push(
        write("source", {
          op: "add",
          node: {
            id,
            kind: "assignment",
            title: a.title,
            text: a.text,
            meta: { course: cinfo.name, due: String(a.due), teacher: cinfo.teacher },
          },
        }),
        write("source", { op: "set", node: id, field: "added", value: String(a.added) }),
      );
      if (cinfo.tag) {
        events.push(write("source", { op: "tag", node: id, tag: cinfo.tag }));
      }
      if (a.onBoard) {
        const bx = 60 + (boardIdx % 6) * 210;
        const by = 60 + Math.floor(boardIdx / 6) * 180;
        boardIdx++;
        events.push(write("user", { op: "set", node: id, field: `at:${board}`, value: JSON.stringify({ x: bx, y: by }) }));
      }
    } else {
      const s = item.spec;
      const ocrText = degradeOcr(s.text, s.ocrLevel ?? 0, rng);
      const meta: Record<string, string> = { type: "image/jpeg" };
      if (s.tagged && cinfo.tag) meta.course = cinfo.name;

      events.push(
        write("user", {
          op: "add",
          node: { id, kind: "scan", title: s.title, text: ocrText, meta },
        }),
        write("user", { op: "set", node: id, field: "added", value: String(s.added) }),
      );

      if (s.tagged && cinfo.tag) {
        const actor = s.tagActor ?? "user";
        events.push(
          write(actor, {
            op: "tag",
            node: id,
            tag: cinfo.tag,
            ...(actor === "agent" ? { inferred: true } : {}),
          }),
        );
      }
      if (s.kindTag) {
        events.push(write("agent", { op: "tag", node: id, tag: s.kindTag, inferred: true }));
      }
      if (s.onBoard) {
        const bx = 60 + (boardIdx % 6) * 210;
        const by = 60 + Math.floor(boardIdx / 6) * 180;
        boardIdx++;
        events.push(write("user", { op: "set", node: id, field: `at:${board}`, value: JSON.stringify({ x: bx, y: by }) }));
      }
      if (s.ink) {
        for (let k = 0; k < s.ink.length; k++) {
          events.push(write("user", { op: "set", node: id, field: `markup:1:s${k + 1}`, value: JSON.stringify(s.ink[k]) }));
        }
      }
      if (s.paperNote) {
        events.push(write("user", { op: "set", node: id, field: "paperNote:1", value: s.paperNote }));
      }
      if (s.assignmentKey) {
        const toId = keyToId.get(s.assignmentKey);
        if (toId) pendingLinks.push({ from: id, label: s.assignLabel ?? "for", to: toId });
      }
      if (s.links) {
        for (const l of s.links) {
          const toId = keyToId.get(l.toKey);
          if (toId) pendingLinks.push({ from: id, label: l.label, to: toId });
        }
      }
    }
  }

  for (const l of pendingLinks) {
    events.push(write("user", { op: "link", from: l.from, label: l.label, to: l.to }));
  }

  const outCases: Case[] = cases.map((c) => {
    const out: Case = { q: c.q, target: keyToId.get(c.targetKey)!, group: c.group };
    if (c.anchorKey) out.anchor = keyToId.get(c.anchorKey)!;
    if (c.previous) out.previous = c.previous;
    return out;
  });

  return { events, cases: outCases, now, board };
}
