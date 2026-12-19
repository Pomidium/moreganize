import { pen, type Event } from "../kernel/log.ts";

export type Case = {
  q: string;
  target: string;
  group: string;
  anchor?: string;
  previous?: string[];
};

const DAY_MS = 86_400_000;
const SEM_START = Date.UTC(2026, 8, 1, 14, 0, 0); // Tue Sep 1 2026
const NOW = Date.UTC(2026, 11, 19, 15, 0, 0); // Sat Dec 19 2026
const BOARD_HOME = "board:home";
const BOARD_FINALS = "board:finals";

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashId(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

function degradeOcr(text: string, level: 0 | 1 | 2, r: () => number): string {
  if (level === 0) return text;
  const subs1: [RegExp, string][] = [
    [/m/g, "rn"],
    [/l/g, "1"],
    [/O/g, "0"],
    [/a/g, "@"],
    [/e/g, "3"],
  ];
  let out = text;
  const rate = level === 1 ? 0.04 : 0.14;
  out = out
    .split(" ")
    .map((w) => {
      if (w.length < 4 || r() > rate) return w;
      const [pat, rep] = subs1[Math.floor(r() * subs1.length)];
      return w.replace(pat, rep);
    })
    .join(" ");
  if (level === 2 && r() < 0.5) {
    out = out.replace(/,\s+/g, " ").replace(/\.\s+/g, "  ");
  }
  return out;
}

type CourseDef = {
  key: string;
  name: string;
  tag: string;
  teacher: string;
  units: { name: string; dayRange: [number, number]; terms: string[] }[];
};

const COURSES: CourseDef[] = [
  {
    key: "bio",
    name: "AP Biology",
    tag: "course/biology",
    teacher: "Ms. Patel",
    units: [
      { name: "Cell Membranes & Transport", dayRange: [4, 24], terms: ["phospholipid bilayer", "selective permeability", "active transport", "sodium-potassium pump", "tonicity", "hypertonic solution"] },
      { name: "Enzymes & Metabolism", dayRange: [25, 47], terms: ["activation energy", "substrate binding", "competitive inhibition", "denaturation", "ATP hydrolysis", "chloroplast thylakoid"] },
      { name: "Molecular Genetics", dayRange: [48, 70], terms: ["helicase", "leading strand", "RNA polymerase", "introns and exons", "ribosome tRNA", "point mutation"] },
      { name: "Cell Division & Heredity", dayRange: [71, 90], terms: ["metaphase plate", "crossing over", "homologous chromosomes", "incomplete dominance", "chi-square test", "carrier female"] },
      { name: "Ecology & Evolution", dayRange: [91, 107], terms: ["carrying capacity", "keystone species", "natural selection", "Hardy-Weinberg", "nitrogen cycle", "logistic growth"] },
    ],
  },
  {
    key: "precalc",
    name: "Pre-Calculus",
    tag: "course/precalc",
    teacher: "Mr. Alvarez",
    units: [
      { name: "Functions & Polynomials", dayRange: [4, 29], terms: ["end behavior", "synthetic division", "remainder theorem", "local extrema", "piecewise function", "vertical asymptote"] },
      { name: "Exponentials & Logarithms", dayRange: [30, 52], terms: ["compound interest", "natural base e", "change of base", "half-life decay", "extraneous solution", "horizontal shift"] },
      { name: "Trigonometry", dayRange: [53, 76], terms: ["radian measure", "coterminal angles", "phase shift", "inverse tangent", "Pythagorean identity", "Law of Cosines"] },
      { name: "Matrices & Sequences", dayRange: [77, 92], terms: ["row echelon form", "scalar multiplication", "recursive formula", "sigma notation", "convergent series", "partial sum"] },
      { name: "Conics & Limits", dayRange: [93, 107], terms: ["major axis", "asymptotes of hyperbola", "completing the square", "polar coordinates", "one-sided limit", "difference quotient"] },
    ],
  },
  {
    key: "ushist",
    name: "US History",
    tag: "course/ushistory",
    teacher: "Mr. Callahan",
    units: [
      { name: "Founding & Constitution", dayRange: [4, 26], terms: ["Articles of Confederation", "Shays' Rebellion", "separation of powers", "ratification debate", "judicial review", "Hamilton's bank"] },
      { name: "Expansion & Sectionalism", dayRange: [27, 45], terms: ["Louisiana Purchase", "Missouri Compromise", "Manifest Destiny", "Seneca Falls", "Kansas-Nebraska Act", "abolitionist press"] },
      { name: "Civil War & Reconstruction", dayRange: [46, 62], terms: ["Fort Sumter", "Gettysburg Address", "carpetbaggers", "sharecropping", "Black Codes", "Compromise of 1877"] },
      { name: "Gilded Age & Progressives", dayRange: [63, 82], terms: ["Sherman Antitrust", "Pullman Strike", "settlement houses", "tenement reform", "direct primary", "women's suffrage"] },
      { name: "WWI & Great Depression", dayRange: [83, 107], terms: ["Zimmermann Telegram", "Fourteen Points", "Harlem Renaissance", "buying on margin", "Social Security Act", "fireside chats"] },
    ],
  },
  {
    key: "eng",
    name: "English 11",
    tag: "course/english",
    teacher: "Ms. Nguyen",
    units: [
      { name: "Rhetoric & Close Reading", dayRange: [4, 24], terms: ["claim and warrant", "syntax variation", "parallel structure", "tone shift", "connotation", "counterargument"] },
      { name: "The Great Gatsby", dayRange: [25, 48], terms: ["unreliable narrator", "Nick Carraway", "old money vs new money", "Daisy Buchanan", "Jazz Age excess", "American Dream"] },
      { name: "The Crucible", dayRange: [49, 70], terms: ["John Proctor", "spectral evidence", "mass hysteria", "dramatic irony", "reputation and guilt", "stage directions"] },
      { name: "American Modernism", dayRange: [71, 93], terms: ["vernacular dialect", "free verse", "imagery and motif", "Langston Hughes", "stream of consciousness", "frame narrative"] },
      { name: "Research & Synthesis", dayRange: [94, 107], terms: ["annotated bibliography", "embedded quotation", "primary vs secondary", "thesis revision", "transition sentences", "conclusion framing"] },
    ],
  },
  {
    key: "chem",
    name: "Chemistry",
    tag: "course/chemistry",
    teacher: "Dr. Okafor",
    units: [
      { name: "Atomic Structure & Periodicity", dayRange: [4, 34], terms: ["isotopes and mass number", "valence electrons", "electronegativity", "alkali metals", "emission spectrum", "effective nuclear charge"] },
      { name: "Bonding & Geometry", dayRange: [35, 54], terms: ["Lewis dot structure", "dipole moment", "London dispersion", "hydrogen bonding", "lattice energy", "resonance hybrid"] },
      { name: "Stoichiometry & Gases", dayRange: [55, 76], terms: ["Avogadro's number", "empirical formula", "theoretical yield", "Boyle's law", "partial pressure", "molar volume"] },
      { name: "Solutions & Acids/Bases", dayRange: [77, 94], terms: ["solubility rules", "net ionic equation", "pH and pOH", "conjugate base", "strong electrolyte", "buffer capacity"] },
      { name: "Thermochem & Equilibrium", dayRange: [95, 107], terms: ["Hess's law", "endothermic reaction", "rate law", "activation complex", "equilibrium constant K", "reaction quotient Q"] },
    ],
  },
  {
    key: "span",
    name: "Spanish III",
    tag: "course/spanish",
    teacher: "Sra. Morales",
    units: [
      { name: "Narrando el Pasado", dayRange: [4, 30], terms: ["hace dos anos", "mientras caminaba", "de repente", "verbos reflexivos", "la niñez", "recuerdos familiares"] },
      { name: "Salud y Bienestar", dayRange: [31, 52], terms: ["mandatos formales", "dieta equilibrada", "hacer ejercicio", "el consultorio", "receta medica", "consejos saludables"] },
      { name: "El Subjuntivo", dayRange: [53, 74], terms: ["clausula nominal", "recomendar que", "es importante que", "duda y negacion", "emociones", "verbos de cambio radical"] },
      { name: "Viajes y Cultura", dayRange: [75, 92], terms: ["alojamiento", "aduana y pasaporte", "transporte publico", "patrimonio cultural", "gastronomia local", "folleto turistico"] },
      { name: "Medio Ambiente y Futuro", dayRange: [93, 107], terms: ["tiempo futuro", "energia renovable", "contaminacion", "especies en peligro", "condicional simple", "si tuviera tiempo"] },
    ],
  },
  {
    key: "phys",
    name: "Physics",
    tag: "course/physics",
    teacher: "Mr. Kim",
    units: [
      { name: "Kinematics", dayRange: [4, 28], terms: ["velocity-time graph", "uniform acceleration", "free fall", "displacement vector", "instantaneous speed", "slope and area"] },
      { name: "Forces & Newton's Laws", dayRange: [29, 54], terms: ["normal force", "tension in string", "net force", "static vs kinetic", "Atwood machine", "inertia"] },
      { name: "Energy & Momentum", dayRange: [55, 82], terms: ["work-energy theorem", "spring potential", "power in watts", "impulse area", "center of mass", "recoil velocity"] },
      { name: "Circular Motion & Gravity", dayRange: [83, 95], terms: ["centripetal acceleration", "banked curve", "orbital period", "Kepler's third law", "tangential velocity", "gravitational field"] },
      { name: "Waves, Optics & Circuits", dayRange: [96, 107], terms: ["wavelength and frequency", "constructive interference", "mirror equation", "voltage drop", "Kirchhoff's loop rule", "power dissipation"] },
    ],
  },
  {
    key: "art",
    name: "Art History & Studio",
    tag: "course/art",
    teacher: "Ms. Novak",
    units: [
      { name: "Drawing Foundations", dayRange: [4, 26], terms: ["contour line", "cross-hatching", "value scale", "foreshortening", "negative space", "charcoal study"] },
      { name: "Color & Composition", dayRange: [27, 46], terms: ["rule of thirds", "warm vs cool tones", "analogous palette", "focal point", "gouache wash", "visual balance"] },
      { name: "Medieval & Renaissance", dayRange: [47, 67], terms: ["chiaroscuro", "fresco plaster", "contrapposto", "humanist patronage", "altarpiece", "sfumato"] },
      { name: "Printmaking & Modern", dayRange: [68, 88], terms: ["relief ink brayer", "edition numbering", "registration marks", "post-impressionism", "cubist facets", "collage texture"] },
      { name: "Critique & Portfolio", dayRange: [89, 107], terms: ["artist statement", "matting and mounting", "lighting documentation", "peer critique", "series cohesion", "exhibition label"] },
    ],
  },
];

type ScanSpec = {
  key: string;
  day: number;
  course?: string; // key from COURSES or undefined
  title: string;
  text: string;
  tags?: string[];
  markup?: Record<string, string>;
  board?: string;
  omitCourseMeta?: boolean;
};

type ContextSpec = {
  key: string;
  kind: "assignment" | "email" | "note";
  day: number;
  title: string;
  text: string;
  meta: Record<string, string>;
  tags?: string[];
};

type LinkSpec = {
  from: string;
  label: string;
  to: string;
  day: number;
};

export function semester(): {
  events: Event[];
  cases: Case[];
  now: number;
  board: string;
} {
  const rand = makeRng(20261219);
  const courseByKey = new Map(COURSES.map((c) => [c.key, c]));

  const scans: ScanSpec[] = [
    // --- Group 1: vague-topic (22) ---
    {
      key: "t01_osmosis",
      day: 16,
      course: "bio",
      title: "Potato Core Osmosis & Water Potential Lab",
      text: "AP Biology Lab 4. Cut six uniform potato cylinders, blot dry, record initial mass. Submerge in 0.0M to 1.0M sucrose and saline cups overnight. Plot percent change in mass to estimate isotonic concentration and solute potential.",
      tags: ["course/biology", "kind/lab"],
      board: BOARD_HOME,
    },
    {
      key: "t02_dna_rna",
      day: 54,
      course: "bio",
      title: "Nucleic Acid Comparison Notes",
      text: "Side-by-side table: DNA uses deoxyribose sugar, double helix, bases A T C G. RNA uses ribose sugar, single stranded, uracil instead of thymine. mRNA carries code out of nucleus; tRNA brings amino acids.",
      tags: ["course/biology", "kind/notes"],
    },
    {
      key: "t03_catalase",
      day: 33,
      course: "bio",
      title: "Catalase Enzyme Activity Lab",
      text: "Measure oxygen gas evolution when blended beef liver catalase reacts with 3% hydrogen peroxide. Compare foam height and bubbling rate at 4C, room temperature, and boiled control. Explain thermal denaturation.",
      tags: ["kind/lab"],
      omitCourseMeta: true,
    },
    {
      key: "t04_trig_id",
      day: 67,
      course: "precalc",
      title: "Trigonometric Identities Reference",
      text: "Sum & difference formulas, double-angle sin(2x) = 2sinx cosx, cos(2x) = cos^2x - sin^2x, half-angle radicals, power-reducing identities. Keep in binder for verification proofs.",
      tags: ["course/precalc", "kind/handout"],
      board: BOARD_FINALS,
    },
    {
      key: "t05_logs",
      day: 39,
      course: "precalc",
      title: "Properties of Logarithms Practice",
      text: "Expand and condense expressions using product rule log(ab) = log a + log b, quotient rule, and power rule. Turning multiplication inside a log into addition simplifies exponential equations. Problems 1-24 odd.",
      tags: ["course/precalc", "kind/worksheet"],
    },
    {
      key: "t06_fed51",
      day: 19,
      course: "ushist",
      title: "Primary Source Excerpt: Checks & Balances",
      text: "James Madison, February 1788: Ambition must be made to counteract ambition. If men were angels, no government would be necessary. Annotate how federalism and three branches guard against tyranny.",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t07_newdeal",
      day: 95,
      course: "ushist",
      title: "Relief, Recovery, Reform Programs Chart",
      text: "1930s Alphabet Agencies matrix: CCC conservation camps, WPA public works, AAA farm subsidies, FDIC bank deposit insurance, TVA hydroelectric dams, SEC stock oversight, NLRB labor rights.",
      tags: ["course/ushistory", "kind/notes"],
      board: BOARD_HOME,
    },
    {
      key: "t08_gilded",
      day: 64,
      course: "ushist",
      title: "Industrial Captains & Trusts Lecture Notes",
      text: "Horizontal integration in Standard Oil under John D. Rockefeller; vertical integration in Carnegie Steel; Vanderbilt and Gould railroad rebates. Robber barons vs captains of industry debate.",
      tags: ["kind/notes"],
      omitCourseMeta: true,
    },
    {
      key: "t09_gatsby_sym",
      day: 27,
      course: "eng",
      title: "Symbolism Tracker: East Egg & Valley of Ashes",
      text: "Track recurring motifs in Fitzgerald: green light at the end of Daisy's dock (unreachable longing), billboard eyes of Dr. T.J. Eckleburg overlooking the ash heaps, Gatsby's gold tie and shirts.",
      tags: ["course/english", "kind/worksheet"],
    },
    {
      key: "t10_crucible_alg",
      day: 56,
      course: "eng",
      title: "Allegory & Red Scare Seminar Handout",
      text: "Arthur Miller wrote the 1692 Salem witch trials as a parallel to 1950s McCarthyism and HUAC hearings. Compare naming names under pressure, spectral testimony, and fear of dissent.",
      tags: ["course/english", "kind/handout"],
    },
    {
      key: "t11_rhetoric",
      day: 11,
      course: "eng",
      title: "Persuasive Appeals & Audience Analysis",
      text: "Aristotle's triangle: ethos (credibility and trust), pathos (emotional pull), logos (data and logic). Analyze three magazine advertisements and a short editorial for dominant appeal.",
      tags: ["kind/handout"],
      omitCourseMeta: true,
    },
    {
      key: "t12_vsepr",
      day: 43,
      course: "chem",
      title: "Molecular Geometry & Polarity Reference",
      text: "VSEPR shapes by steric number: linear 180 deg, trigonal planar 120 deg, tetrahedral 109.5 deg (CH4), trigonal pyramidal 107 deg (NH3), bent 104.5 deg (H2O). Lone pairs compress bond angles.",
      tags: ["course/chemistry", "kind/handout"],
      board: BOARD_FINALS,
    },
    {
      key: "t13_gas_laws",
      day: 72,
      course: "chem",
      title: "Combined & Ideal Gas Law Problems",
      text: "Convert Celsius to Kelvin (+273.15) before solving. PV = nRT with R = 0.0821 L atm / mol K. Problem 3: A weather balloon holds 4.2 L at 1.0 atm and 22 C; find volume at high altitude.",
      tags: ["course/chemistry", "kind/worksheet"],
    },
    {
      key: "t14_limiting",
      day: 59,
      course: "chem",
      title: "Limiting Reagent & Percent Yield Intro",
      text: "Ham sandwich analogy: 10 slices of bread and 3 slices of cheese make at most 3 sandwiches; cheese runs out first (limiting reactant), bread is in excess. Apply mole ratios to Fe2O3 + CO.",
      tags: ["course/chemistry", "kind/notes"],
    },
    {
      key: "t15_pret_imp",
      day: 22,
      course: "span",
      title: "Contraste de Pasados: Acciones vs Descripciones",
      text: "Preterito para acciones terminadas de una sola vez (ayer fui, comio, llego). Imperfecto para descripciones, rutinas habituales, edad, hora y acciones en progreso (llovia cuando sali).",
      tags: ["course/spanish", "kind/notes"],
    },
    {
      key: "t16_por_para",
      day: 61,
      course: "span",
      title: "Usos de Por y Para Guia Rapida",
      text: "POR: duracion (por dos horas), intercambio/precio ($10 por el libro), causa, medio de transporte. PARA: destino, fecha limite (para el viernes), destinatario, proposito (para estudiar).",
      tags: ["course/spanish", "kind/handout"],
    },
    {
      key: "t17_proj_notes",
      day: 24,
      course: "phys",
      title: "2D Kinematics: Horizontal & Angled Launch",
      text: "X and Y components are independent. Ball rolled horizontally off a 45 m cliff: initial vy = 0, time depends only on height y = 1/2 g t^2, horizontal range dx = vx * t.",
      tags: ["course/physics", "kind/notes"],
    },
    {
      key: "t18_inclined",
      day: 46,
      course: "phys",
      title: "Inclined Planes & Coefficient of Friction",
      text: "Rotate axes parallel and perpendicular to the ramp. Gravity splits into mg sin(theta) down the slope and mg cos(theta) into the surface. Boxes sliding at constant speed: mu_k = tan(theta).",
      tags: ["course/physics", "kind/worksheet"],
    },
    {
      key: "t19_circuits",
      day: 98,
      course: "phys",
      title: "Equivalent Resistance & Ohm's Law Lab",
      text: "Wire three identical lightbulbs in series (same current, dimmer glow, R_eq = R1+R2+R3) then in parallel (same voltage, brighter, 1/R_eq = 1/R1 + 1/R2 + 1/R3). Measure current with ammeter.",
      tags: ["course/physics", "kind/lab"],
      board: BOARD_HOME,
    },
    {
      key: "t20_persp",
      day: 14,
      course: "art",
      title: "Two-Point Linear Perspective Exercise",
      text: "Place eye-level horizon line across the page and mark left and right vanishing points near the margins. Draw street corner buildings with vertical edges true and roof lines receding cleanly.",
      tags: ["course/art", "kind/handout"],
    },
    {
      key: "t21_gothic",
      day: 49,
      course: "art",
      title: "Medieval Architecture: Structural Shifts",
      text: "Romanesque: thick stone walls, rounded barrel vaults, small windows. Gothic cathedrals (Chartres, Notre-Dame): pointed arches, ribbed vaults, exterior flying buttresses allowing tall stained glass rose windows.",
      tags: ["course/art", "kind/notes"],
    },
    {
      key: "t22_counselor",
      day: 36,
      title: "Junior Year Planning & PSAT/SAT Timeline",
      text: "Guidance Office Checklist: October PSAT/NMSQT, winter course selection, spring SAT/ACT registration windows, ask two teachers for recommendation letters by May, visit local campuses.",
      tags: ["kind/handout"],
      omitCourseMeta: true,
    },

    // --- Group 2: temporal (15) ---
    {
      key: "t23_bio_safety",
      day: 2,
      course: "bio",
      title: "Lab Safety Contract & Equipment Map",
      text: "Locate eyewash station, fire blanket, and broken glass bin. Goggles required whenever heating or using reagents. Signed by student and guardian first week of fall term.",
      tags: ["course/biology", "kind/handout"],
    },
    {
      key: "t24_precalc_diag",
      day: 3,
      course: "precalc",
      title: "Prerequisite Diagnostic: Factoring & Functions",
      text: "Summer/Algebra II warm-up packet: factor quadratics and difference of cubes, simplify rational exponents, evaluate f(x+h), solve linear systems. Not graded for accuracy.",
      tags: ["course/precalc", "kind/worksheet"],
    },
    {
      key: "t25_colonial_map",
      day: 15,
      course: "ushist",
      title: "Triangular Trade & Navigation Acts Map",
      text: "Label Atlantic routes connecting New England, West Africa, and the Caribbean sugar islands. Shade raw timber, rum, molasses, and Middle Passage corridors. Mercantilism questions on back.",
      tags: ["course/ushistory", "kind/worksheet"],
    },
    {
      key: "t26_dickinson",
      day: 32,
      course: "eng",
      title: "Selected Poems: Dash, Slant Rhyme & Meter",
      text: "Emily Dickinson packet: 'Because I could not stop for Death', 'I heard a Fly buzz', 'Hope is the thing with feathers'. Mark hymn meter (8-6-8-6) and abrupt dashes.",
      tags: ["course/english", "kind/handout"],
    },
    {
      key: "t27_chem_trends_q",
      day: 47,
      course: "chem",
      title: "Unit 2 Quiz: Ionization Energy & Atomic Radius",
      text: "Rank Na, Mg, Al, Si by first ionization energy and atomic radius. Explain why oxygen has slightly lower IE1 than nitrogen due to paired 2p electrons. Score: 18/20.",
      tags: ["course/chemistry", "kind/quiz"],
    },
    {
      key: "t28_dia_muertos",
      day: 59,
      course: "span",
      title: "Lectura Cultural: Ofrendas y Tradiciones",
      text: "El Dia de los Muertos se celebra el 1 y 2 de noviembre en Mexico. Las familias preparan altares con flores de cempasuchil, velas, papel picado, pan de muerto y fotos de sus seres queridos.",
      tags: ["course/spanish", "kind/handout"],
    },
    {
      key: "t29_coaster_e",
      day: 66,
      course: "phys",
      title: "Conservation of Mechanical Energy Practice",
      text: "A 450 kg roller coaster car starts from rest at a 38 m hill. Ignore friction to find speed at the bottom of the valley and at the top of a 16 m circular loop. U_g + K = constant.",
      tags: ["course/physics", "kind/worksheet"],
    },
    {
      key: "t30_color_wheel",
      day: 44,
      course: "art",
      title: "Complementary & Split-Complementary Study",
      text: "Studio critique sheet: paint twelve-hue color wheel mixing only primary red, yellow, blue gouache. Test tint/shade strips and neutral brown created by mixing opposites.",
      tags: ["course/art", "kind/worksheet"],
    },
    {
      key: "t31_mitosis_lab",
      day: 74,
      course: "bio",
      title: "Onion Root Tip Cell Division Observations",
      text: "Microscope sketch sheet at 400x. Count 50 cells in the meristem zone and tally interphase, prophase, metaphase, anaphase, telophase to estimate relative time spent in each phase.",
      tags: ["course/biology", "kind/lab"],
    },
    {
      key: "t32_ww1_trench",
      day: 84,
      course: "ushist",
      title: "Voices from the Western Front: 1917 Letters",
      text: "Primary source excerpts from doughboys in muddy trenches near the Marne: gas masks, barbed wire, letters home before winter. Discussion questions on industrial warfare.",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t33_calorimetry",
      day: 91,
      course: "chem",
      title: "Specific Heat & Enthalpy Lab Sheet",
      text: "Nested styrofoam coffee-cup calorimeter. Drop heated copper cylinder into 100 mL water, record T_initial and T_max. Compute q = m c delta T and compare experimental c_Cu to 0.385 J/gC.",
      tags: ["course/chemistry", "kind/lab"],
      board: BOARD_HOME,
    },
    {
      key: "t34_conics",
      day: 96,
      course: "precalc",
      title: "Conics Summary: Foci, Directrix & Eccentricity",
      text: "Standard equations for parabolas (x-h)^2 = 4p(y-k), ellipses (x-h)^2/a^2 + (y-k)^2/b^2 = 1 with c^2 = a^2 - b^2, and hyperbolas with c^2 = a^2 + b^2. Identify vertices and foci.",
      tags: ["course/precalc", "kind/review"],
      board: BOARD_FINALS,
    },
    {
      key: "t35_peer_edit",
      day: 103,
      course: "eng",
      title: "Peer Review Workshop: Thesis & Evidence",
      text: "Swap final synthesis drafts with a partner. Underline the arguable thesis, check that every body paragraph integrates at least two quoted sources, and note one spot needing clearer transition.",
      tags: ["course/english", "kind/worksheet"],
      board: BOARD_HOME,
    },
    {
      key: "t36_waves_rev",
      day: 106,
      course: "phys",
      title: "Waves, Resonance & Doppler Review",
      text: "Standing waves on a string fixed at both ends (L = n lambda/2) vs open-closed air column (odd harmonics only). Beat frequency |f1 - f2| and approaching siren pitch shift.",
      tags: ["course/physics", "kind/review"],
      board: BOARD_HOME,
    },
    {
      key: "t37_finals_bell",
      day: 105,
      title: "Fall 2026 Exam Week Bell Schedule",
      text: "Monday Dec 21: Periods 1 & 2 (8:15-10:15, 10:35-12:35). Tuesday: Periods 3 & 4. Wednesday: Periods 5 & 6. Thursday: Periods 7 & makeup exams. Early dismissal at 12:40 daily.",
      tags: ["kind/handout"],
      board: BOARD_HOME,
      omitCourseMeta: true,
    },

    // --- Group 3: contextual-link (15) ---
    {
      key: "t38_titration_data",
      day: 82,
      course: "chem",
      title: "Burette Trials & Molarity Readings",
      text: "Trial 1: initial 0.40 mL, endpoint 24.85 mL (faint pink phenolphthalein). Trial 2: initial 1.10 mL, endpoint 25.40 mL. Trial 3: 0.25 mL to 24.65 mL. NaOH standard 0.100 M; unknown HCl 25.0 mL.",
      tags: ["kind/lab"],
      omitCourseMeta: true,
    },
    {
      key: "t39_gatsby_rubric",
      day: 35,
      course: "eng",
      title: "Analytical Essay Scoring Guide",
      text: "100-point scale: Thesis & Insight (25), Textual Evidence & Analysis (30), Organization & Flow (20), Voice & Conventions (15), MLA Formatting (10). Exemplar commentary notes at bottom.",
      tags: ["course/english", "kind/handout"],
    },
    {
      key: "t40_pedigree",
      day: 87,
      course: "bio",
      title: "Autosomal & X-Linked Pedigree Practice",
      text: "Determine mode of inheritance for Families A, B, and C. Shaded circles and squares indicate affected individuals. Identify obligate carriers in Generation II and predict probability for IV-2.",
      tags: ["kind/worksheet"],
      omitCourseMeta: true,
    },
    {
      key: "t41_mom_data",
      day: 78,
      course: "phys",
      title: "Elastic & Inelastic Cart Trials Log",
      text: "Low-friction track with photogates. Cart A (0.50 kg) collides with stationary Cart B (0.50 kg) using magnetic bumpers (elastic) then velcro pads (stick together). Compare total p_before vs p_after.",
      tags: ["course/physics", "kind/lab"],
    },
    {
      key: "t42_recon_dbq",
      day: 53,
      course: "ushist",
      title: "Primary Sources: Freedmen's Bureau & 14th Amendment",
      text: "Documents A-F: Jourdon Anderson letter to former master, Thomas Nast political cartoon, 14th Amendment Section 1 text, Mississippi sharecropping contract 1867, Hiram Revels Senate speech.",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t43_span_rubric",
      day: 79,
      course: "span",
      title: "Evaluacion Oral: Itinerario de Viaje",
      text: "Criterios de calificacion (50 puntos): fluidez y pronunciacion, uso del vocabulario de viajes, tres recomendaciones con subjuntivo, apoyo visual sin leer diapositivas. Duracion: 3-4 minutos.",
      tags: ["course/spanish", "kind/handout"],
    },
    {
      key: "t44_precalc_mid",
      day: 50,
      course: "precalc",
      title: "Semester Midterm Practice Problems",
      text: "Cumulative problems covering Units 1-2: domain of radical-rational functions, end behavior, polynomial zeros, exponential growth/decay word problems, solving log equations. 30 questions.",
      tags: ["course/precalc", "kind/review"],
    },
    {
      key: "t45_museum_prompt",
      day: 68,
      course: "art",
      title: "Gallery Visit Observation Prompt",
      text: "Choose two works from different centuries in the European wing. Sketch compositional lines in the box below, record medium and dimensions, and write 150 words on how light directs the viewer's eye.",
      tags: ["kind/worksheet"],
      omitCourseMeta: true,
    },
    {
      key: "t46_resp_diag",
      day: 41,
      course: "bio",
      title: "Aerobic Respiration Pathway Overview",
      text: "Visual flow diagram: Glycolysis in cytosol (glucose -> 2 pyruvate, 2 net ATP, 2 NADH) -> Pyruvate oxidation -> Citric Acid / Krebs cycle in mitochondrial matrix -> Oxidative phosphorylation ETC.",
      tags: ["course/biology", "kind/handout"],
    },
    {
      key: "t47_mole_map",
      day: 57,
      course: "chem",
      title: "Mass-Mole-Particle Conversion Flowchart",
      text: "Central hub: Moles. Divide by molar mass to go grams -> moles; multiply by 6.022e23 for atoms/molecules; multiply by 22.4 L at STP for gases. Bridge between Substance A and B via balanced coefficients.",
      tags: ["course/chemistry", "kind/handout"],
    },
    {
      key: "t48_fbd_p2",
      day: 37,
      course: "phys",
      title: "Free Body Diagrams Practice (Page 2)",
      text: "Continued from #6: elevator accelerating upward, two hanging blocks over a frictionless pulley, car rounding a flat curve. Draw every force vector from the center dot and label F_g, F_N, F_T, F_f.",
      tags: ["kind/worksheet"],
      omitCourseMeta: true,
    },
    {
      key: "t49_rat_key",
      day: 28,
      course: "precalc",
      title: "Rational Functions Practice — Worked Key",
      text: "Solutions: #1 VA at x = -3, HA at y = 2, hole at x = 1. #4 slant asymptote y = x + 4 by long division. #7 sign chart intervals (-inf, -2) U (3, inf). Verify domain restrictions first.",
      tags: ["course/precalc", "kind/handout"],
    },
    {
      key: "t50_cw_exam",
      day: 51,
      course: "ushist",
      title: "Unit 4 Exam: Secession & Emancipation",
      text: "Graded test (92/100). Multiple choice on Antietam, Emancipation Proclamation limits, Anaconda Plan, Sherman's March. Short essay on how Gettysburg shifted Union war aims.",
      tags: ["course/ushistory", "kind/quiz"],
    },
    {
      key: "t51_cruc_outline",
      day: 62,
      course: "eng",
      title: "Crucible Character Arc Essay Outline",
      text: "Thesis: John Proctor moves from private shame to public integrity. Body 1: guilt over Abigail in Act I. Body 2: confrontation with Danforth in Act III. Body 3: tearing the confession in Act IV.",
      tags: ["course/english", "kind/notes"],
    },
    {
      key: "t52_perm_slip",
      day: 93,
      title: "Parent Consent Form: Natural History & Physics Exhibit",
      text: "Field trip Thursday Dec 10, 8:30 AM - 2:45 PM. Bus departs main gym loop. Bring sack lunch or $12 cafeteria voucher. Emergency contact phone and medical notes required below.",
      tags: ["kind/handout"],
      omitCourseMeta: true,
    },

    // --- Group 4: markup-ink (12) ---
    {
      key: "t53_bio_atp",
      day: 40,
      course: "bio",
      title: "Cellular Respiration Lecture Notes",
      text: "Substrate-level vs oxidative phosphorylation. Proton gradient across inner mitochondrial membrane drives ATP synthase. NADH yields ~2.5 ATP, FADH2 yields ~1.5 ATP; older textbooks list higher totals.",
      tags: ["course/biology", "kind/notes"],
      markup: { "markup:1:margin": "ASK MS PATEL: 32 or 38 ATP yield on AP exam?" },
    },
    {
      key: "t54_unit_circle",
      day: 63,
      course: "precalc",
      title: "Unit Circle & Exact Values Reference",
      text: "Coordinates (cos theta, sin theta) for 0, pi/6, pi/4, pi/3, pi/2 and all four quadrants. All Students Take Calculus sign mnemonic for ASTC.",
      tags: ["course/precalc", "kind/handout"],
      markup: { "markup:1:box": "MEMORIZE BEFORE FINAL!! especially pi/6 and pi/3" },
      board: BOARD_FINALS,
    },
    {
      key: "t55_chem_dilut",
      day: 75,
      course: "chem",
      title: "Molarity & Dilution Problem Set",
      text: "Use M = mol / L and M1V1 = M2V2. #5 prepare 250 mL of 0.25 M KCl from solid. #6 dilute 12.0 M HCl stock to make 500.0 mL of 1.50 M solution.",
      tags: ["course/chemistry", "kind/worksheet"],
      markup: { "markup:1:note": "redo #6 - forgot sig figs, check with lab partner" },
    },
    {
      key: "t56_prog_notes",
      day: 71,
      course: "ushist",
      title: "Progressive Era Reforms & Muckrakers",
      text: "Upton Sinclair's The Jungle -> Meat Inspection Act & FDA. Jacob Riis photographs of urban tenements. Triangle Shirtwaist Factory fire 1911 spurred workplace safety codes.",
      tags: ["course/ushistory", "kind/notes"],
      markup: { "markup:1:star": "*** POSSIBLE ESSAY PROMPT: Triangle Shirtwaist + FDA" },
    },
    {
      key: "t57_grammar",
      day: 21,
      course: "eng",
      title: "Clauses, Semicolons & Punctuation Drill",
      text: "Independent vs subordinate clauses. Fix run-ons with a period, semicolon, or comma + FANBOYS conjunction. Practice sentences 1-15.",
      tags: ["course/english", "kind/worksheet"],
      markup: { "markup:1:top": "stop using comma splices! ms nguyen circled 3 on last essay" },
    },
    {
      key: "t58_span_env",
      day: 86,
      course: "span",
      title: "Vocabulario: El Medio Ambiente y Reciclaje",
      text: "el calentamiento global, la sequia, conservar recursos, el plastico desechable, la energia solar, proteger la selva, reducir la huella de carbono.",
      tags: ["course/spanish", "kind/handout"],
      markup: { "markup:1:corner": "QUIZ ON THURSDAY - study irregular stems too" },
    },
    {
      key: "t59_circ_grav",
      day: 88,
      course: "phys",
      title: "Circular Motion & Universal Gravitation Review",
      text: "a_c = v^2 / r, F_g = G m1 m2 / r^2 where G = 6.67e-11. Satellite orbital speed v = sqrt(GM/r). Practice problems on geostationary orbits and banked highway curves.",
      tags: ["course/physics", "kind/review"],
      markup: { "markup:1:header": "BRING GRAPHING CALCULATOR + formula card" },
      board: BOARD_HOME,
    },
    {
      key: "t60_linocut",
      day: 77,
      course: "art",
      title: "Linocut Block Carving Safety & Steps",
      text: "Transfer reversed sketch onto battleship linoleum with carbon paper. Use bench hook to stabilize block. Select U-gouge for broad clearing and V-gouge for fine line work. Roll thin even ink.",
      tags: ["course/art", "kind/handout"],
      markup: { "markup:1:warn": "carve away from fingers! warm linoleum first" },
    },
    {
      key: "t61_photosyn",
      day: 45,
      course: "bio",
      title: "Light Reactions & Carbon Fixation",
      text: "Photosystems II and I in thylakoid membrane split H2O, release O2, and generate ATP and NADPH. Stroma Calvin cycle uses RuBisCO to fix CO2 into G3P sugars.",
      tags: ["course/biology", "kind/notes"],
      markup: { "markup:1:margin": "check Calvin cycle inputs: 3 CO2, 9 ATP, 6 NADPH" },
    },
    {
      key: "t62_series",
      day: 83,
      course: "precalc",
      title: "Arithmetic & Geometric Series Practice",
      text: "Find S_n for arithmetic progressions n(a1 + an)/2 and finite geometric sums a1(1 - r^n)/(1 - r). Determine whether infinite geometric series converges (|r| < 1).",
      tags: ["course/precalc", "kind/worksheet"],
      markup: { "markup:1:q8": "used wrong formula for geometric sum on #8, fix!" },
    },
    {
      key: "t63_equilib",
      day: 100,
      course: "chem",
      title: "Chemical Equilibrium & Stress Shifts",
      text: "Reversible reactions reach dynamic equilibrium when forward and reverse rates equal. Concentration, pressure/volume, and temperature stresses shift reaction to restore K.",
      tags: ["course/chemistry", "kind/notes"],
      markup: { "markup:1:highlight": "exothermic: Le Chatelier shifts left when heated!" },
      board: BOARD_HOME,
    },
    {
      key: "t64_const_deb",
      day: 17,
      course: "ushist",
      title: "Constitutional Convention Debates",
      text: "Philadelphia 1787: Virginia Plan (population) vs New Jersey Plan (equal state vote) resolved by Connecticut Great Compromise. Representation of enslaved population and Electoral College.",
      tags: ["course/ushistory", "kind/notes"],
      markup: { "markup:1:hl": "highlighted: Great Compromise vs 3/5 compromise" },
    },

    // --- Group 5: ocr-noisy (13) ---
    {
      key: "t65_punnett",
      day: 85,
      course: "bio",
      title: "IMG_4812",
      text: "Dihybr1d Cr0ss Pr@ctice ... pea pl@nts RrYy x RrYy ... 16-b0x Punnett squ@re ... r0und yell0w : r0und green : wr1nkled yell0w : wr1nkled green = 9:3:3:1 ph3notype rat1o",
      tags: ["course/biology"],
      omitCourseMeta: true,
    },
    {
      key: "t66_matrix",
      day: 78,
      course: "precalc",
      title: "Scan 2026-11-18",
      text: "2x2 Matr1x Determ1nant det(A) = ad - bc ... f1nd A^-1 swap d1agonal negate 0ff-d1agonal ... s0lve syst3m w1th Cr@mer rule",
      tags: ["kind/worksheet"],
      omitCourseMeta: true,
    },
    {
      key: "t67_jackson",
      day: 34,
      course: "ushist",
      title: "Untitled scan",
      text: "Andr3w Jacks0n pres1dency ... sp0ils syst3m ... Bank W@r ... Ind1an Rem0val Act 1830 ... W0rcester v Ge0rgia ... Cher0kee Tra1l of Te@rs 1838",
      tags: ["course/ushistory"],
    },
    {
      key: "t68_tewwg",
      day: 81,
      course: "eng",
      title: "IMG_5104",
      text: "Z0ra Ne@le Hurst0n ... The1r Ey3s Were W@tching G0d ... Jan1e under the pe@r tree bl0ssoms ... h0rizon ... Eat0nville p0rch talk ... Tea C@ke",
      tags: ["kind/notes"],
      omitCourseMeta: true,
    },
    {
      key: "t69_orbitals",
      day: 31,
      course: "chem",
      title: "Scan 10-02",
      text: "Electr0n C0nfigurat1on ... Aufb@u Pr1nciple f1lling 0rder 1s2 2s2 2p6 3s2 3p6 4s2 3d10 ... Hunds ru1e s1ngle sp1ns f1rst ... Paul1 exclus1on",
      tags: ["course/chemistry"],
    },
    {
      key: "t70_weirdo",
      day: 56,
      course: "span",
      title: "Photo Oct 27",
      text: "Subjunt1vo Pr3sente ... W E I R D O tr1ggers ... W1sh Esper@r que, Em0tion Alegr@rse, Impers0nal Es neces@rio, Rec0mmend, D0ubt Dud@r que, 0jal@",
      tags: ["course/spanish"],
      omitCourseMeta: true,
    },
    {
      key: "t71_snell",
      day: 102,
      course: "phys",
      title: "IMG_5390",
      text: "Sn3ll's L@w ... n1 s1n theta1 = n2 s1n theta2 ... t0tal intern@l reflect1on cr1tical @ngle ... c0nvex 1ens r@y d1agram f0cal po1nt 1/f = 1/do + 1/di",
      tags: ["course/physics"],
      board: BOARD_HOME,
    },
    {
      key: "t72_monet",
      day: 69,
      course: "art",
      title: "Scan Nov 09",
      text: "Impress1onism 1870s ... C1aude M0net ... en ple1n @ir p@inting ... br0ken brushstr0kes c@pturing sh1fting l1ght ... Hayst@cks, Water L1lies, R0uen Cathedr@l",
      tags: ["kind/notes"],
      omitCourseMeta: true,
    },
    {
      key: "t73_foodweb",
      day: 97,
      course: "bio",
      title: "Untitled",
      text: "Ec0logy Energ1 Pyram1d ... pr0ducers -> pr1mary c0nsumers -> sec0ndary -> tert1ary ... 10% ru1e energ1 tr@nsfer ... 90% l0st as h3at ... b1omass f0od web",
      tags: ["course/biology"],
    },
    {
      key: "t74_ssa",
      day: 73,
      course: "precalc",
      title: "IMG_4933",
      text: "L@w 0f S1nes ... a/s1nA = b/s1nB = c/s1nC ... amb1guous c@se SSA ... ch3ck he1ght h = b s1nA ... 0, 1, 0r 2 poss1ble tr1angles",
      tags: ["course/precalc"],
      omitCourseMeta: true,
    },
    {
      key: "t75_naming",
      day: 37,
      course: "chem",
      title: "Scan 10-08",
      text: "Chem1cal N0menclature ... B1nary Ion1c metal + nonmetal -1de ... r0man numer@ls f0r transit1on meta1s (FeCl3 Iron III) ... c0valent pref1xes m0no di tri tetr@ pent@",
      tags: ["kind/handout"],
      omitCourseMeta: true,
    },
    {
      key: "t76_dustbowl",
      day: 94,
      course: "ushist",
      title: "IMG_5277",
      text: "1930s Dust B0wl ... Great Pla1ns dr0ught + overpl0wing ... 0kies m1grating to Calif0rnia ... St3inbeck Gr@pes of Wr@th ... D0rothea Lange M1grant M0ther phot0s",
      tags: ["course/ushistory"],
    },
    {
      key: "t77_psat",
      day: 80,
      title: "Photo Nov 20",
      text: "PSAT/NMSQT Sc0re Rep0rt N0tes ... Ev1dence B@sed Read1ng & Wr1ting 660 ... M@th 690 ... p@cing g0al 1.2 m1n per quest1on ... rev1ew heart 0f algebr@",
      tags: ["kind/notes"],
      omitCourseMeta: true,
    },

    // --- Group 6: followup targets (15) ---
    {
      key: "t78_proj_p2",
      day: 25,
      course: "phys",
      title: "Projectile Motion Practice (Page 2)",
      text: "Problems 6-10: soccer ball kicked at 22 m/s at 35 degrees above ground; find peak height, hang time, and horizontal range. Challenge: arrow fired from 12 m tower.",
      tags: ["course/physics", "kind/worksheet"],
    },
    {
      key: "t79_poly_key",
      day: 20,
      course: "precalc",
      title: "Polynomials & Zeros Quiz — Solutions",
      text: "Answer key: #1 factored (x-2)(x+3)(2x-1). #2 remainder = -14 by synthetic division. #3 complex conjugate pair 2 +/- 3i. #4 degree 4 with even multiplicity bounce at x = 0.",
      tags: ["course/precalc", "kind/handout"],
    },
    {
      key: "t80_gatsby_quotes",
      day: 29,
      course: "eng",
      title: "Great Gatsby Quotation Bank & Page Numbers",
      text: "Key passages for essays: 'So we beat on, boats against the current' (p. 180), 'Her voice is full of money' (p. 120), 'They were careless people, Tom and Daisy' (p. 179).",
      tags: ["course/english", "kind/notes"],
    },
    {
      key: "t81_osmosis_data",
      day: 16,
      course: "bio",
      title: "Osmosis Lab Class Data & Mass Change Table",
      text: "Recorded masses (g): 0.0M +14.2%, 0.2M +6.1%, 0.4M -2.3%, 0.6M -11.5%, 0.8M -18.0%, 1.0M -21.4%. X-intercept near 0.35 M sucrose. Graph plotted on grid.",
      tags: ["course/biology", "kind/lab"],
    },
    {
      key: "t82_titration_pre",
      day: 81,
      course: "chem",
      title: "Titration Pre-Lab Calculations",
      text: "1. Write balanced neutralization equation HCl + NaOH -> NaCl + H2O. 2. Why rinse burette with titrant instead of distilled water? 3. Calculate moles NaOH in 24.5 mL of 0.100 M solution.",
      tags: ["course/chemistry", "kind/lab"],
    },
    {
      key: "t83_cw_timeline",
      day: 48,
      course: "ushist",
      title: "Civil War Major Battles & Turning Points Timeline",
      text: "Apr 1861 Fort Sumter -> Jul 1861 Bull Run -> Sep 1862 Antietam -> Jan 1863 Emancipation -> Jul 1863 Gettysburg & Vicksburg -> Nov 1864 Sherman's March -> Apr 1865 Appomattox.",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t84_span_draft",
      day: 79,
      course: "span",
      title: "Borrador: Mi Viaje a Costa Rica",
      text: "Guion para la presentacion oral: Bienvenidos a San Jose y el bosque nuboso de Monteverde. Les recomiendo que lleven impermeable y que prueben el gallo pinto por la manana.",
      tags: ["course/spanish", "kind/notes"],
    },
    {
      key: "t85_baroque",
      day: 58,
      course: "art",
      title: "Renaissance vs Baroque Visual Analysis",
      text: "Compare Michelangelo's calm, balanced David to Bernini's dynamic twisting David mid-action. Caravaggio tenebrism, dramatic diagonals, theatrical emotion vs serene Renaissance symmetry.",
      tags: ["course/art", "kind/notes"],
    },
    {
      key: "t86_phys_gas",
      day: 72,
      course: "phys",
      title: "Thermal Expansion & Gas Pressure Notes",
      text: "Physics unit on fluids and heat: pressure P = F/A in Pascals, gauge vs absolute pressure, kinetic theory linking average molecular kinetic energy to temperature, thermal expansion delta L = alpha L0 delta T.",
      tags: ["course/physics", "kind/notes"],
    },
    {
      key: "t87_leaf_disk",
      day: 46,
      course: "bio",
      title: "Spinach Leaf Disk Floating Photosynthesis Lab",
      text: "Punch 20 leaf disks, vacuum-infiltrate with baking soda bicarbonate solution so disks sink. Place under lamp and record ET50 (time for half the disks to float from O2 production).",
      tags: ["course/biology", "kind/lab"],
    },
    {
      key: "t88_trig_graph",
      day: 65,
      course: "precalc",
      title: "Graphing Sine & Cosine Transformations",
      text: "y = A sin(B(x - C)) + D. Amplitude |A|, period 2pi/B, phase shift C, midline y = D. Sketch two full periods and label five key quarter-points.",
      tags: ["course/precalc", "kind/worksheet"],
    },
    {
      key: "t89_cruc_map",
      day: 55,
      course: "eng",
      title: "The Crucible Character Relationships Map",
      text: "Web diagram linking John & Elizabeth Proctor, Abigail Williams, Reverend Parris, Reverend Hale, Rebecca Nurse, Giles Corey, Thomas Putnam, and Deputy Governor Danforth.",
      tags: ["course/english", "kind/handout"],
    },
    {
      key: "t90_crash29",
      day: 92,
      course: "ushist",
      title: "Causes of the 1929 Crash & Bank Runs",
      text: "Overproduction in agriculture and factories, installment credit debt, stock speculation buying on 10% margin. Black Tuesday Oct 29 1929 triggered panic withdrawals and 9,000 bank failures.",
      tags: ["course/ushistory", "kind/notes"],
    },
    {
      key: "t91_codon",
      day: 57,
      course: "bio",
      title: "mRNA Codon Table & Protein Synthesis Practice",
      text: "Use circular codon wheel to translate 5'-AUG GCU UAC GGA UGA-3' into Met-Ala-Tyr-Gly-STOP. Distinguish silent, missense, and nonsense mutations.",
      tags: ["course/biology", "kind/worksheet"],
    },
    {
      key: "t92_mom_rev",
      day: 80,
      course: "phys",
      title: "Impulse & Momentum Conservation Review",
      text: "J = F delta t = delta p. Ballistic pendulum, ice skaters pushing apart, car crumple zones extending impact time to reduce peak force. 12 review problems for Friday quiz.",
      tags: ["course/physics", "kind/review"],
    },

    // --- Group 7: direct-natural (8) ---
    {
      key: "t93_mla",
      day: 9,
      course: "eng",
      title: "MLA 9th Edition Citation & Works Cited Guide",
      text: "In-text parenthetical citations (Author page). Hanging indent, double-spaced Works Cited entries for books, journal articles, and websites. No comma between author and page number.",
      tags: ["course/english", "kind/handout"],
    },
    {
      key: "t94_polyatomic",
      day: 36,
      course: "chem",
      title: "Common Polyatomic Ions & Charges",
      text: "Memorize formula and charge: NH4+ ammonium, OH- hydroxide, NO3- nitrate, SO4 2- sulfate, CO3 2- carbonate, PO4 3- phosphate, C2H3O2- acetate, ClO3- chlorate.",
      tags: ["course/chemistry", "kind/handout"],
      board: BOARD_FINALS,
    },
    {
      key: "t95_parent_fn",
      day: 12,
      course: "precalc",
      title: "Twelve Basic Parent Functions Reference",
      text: "Graphs, domain, range, symmetry, and asymptotes for linear, quadratic, cubic, reciprocal 1/x, square root, exponential, natural log, sine, cosine, absolute value, greatest integer, logistic.",
      tags: ["course/precalc", "kind/handout"],
    },
    {
      key: "t96_irreg_pret",
      day: 26,
      course: "span",
      title: "Verbos Irregulares en el Preterito",
      text: "Raices irregulares sin acentos: tener (tuv-), estar (estuv-), poder (pud-), poner (pus-), saber (sup-), hacer (hic-/hiz-), venir (vin-), querer (quis-), decir (dij-). Terminaciones -e, -iste, -o, -imos, -ieron.",
      tags: ["course/spanish", "kind/handout"],
    },
    {
      key: "t97_bill_rights",
      day: 21,
      course: "ushist",
      title: "The Bill of Rights: Plain-English Summary",
      text: "First ten amendments ratified 1791: 1st speech/religion/press, 2nd arms, 3rd quartering, 4th search & seizure warrants, 5th due process/self-incrimination, 6th speedy jury trial, 8th cruel punishment, 10th state powers.",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t98_kin_eq",
      day: 13,
      course: "phys",
      title: "1D Kinematics Equations & Units Sheet",
      text: "Big Four constant-acceleration equations: vf = vi + at, dx = vi t + 1/2 a t^2, vf^2 = vi^2 + 2 a dx, dx = (vi + vf)/2 * t. SI units: m, s, m/s, m/s^2.",
      tags: ["course/physics", "kind/handout"],
      board: BOARD_FINALS,
    },
    {
      key: "t99_portfolio",
      day: 89,
      course: "art",
      title: "Fall Semester Portfolio Requirements & Deadlines",
      text: "Submit 8 finished pieces mounted on black mat board: 2 observational drawings, 1 perspective study, 1 color wheel, 2 linocut prints, 2 open concentration works, plus typed artist statement.",
      tags: ["course/art", "kind/handout"],
      board: BOARD_HOME,
    },
    {
      key: "t100_debate",
      day: 60,
      title: "Fall Debate League Tournament Dates & Rooms",
      text: "Varsity & JV Public Forum schedule: Nov 7 Oakridge Invitational, Nov 14 Regional Qualifier (bus 6:45 AM), Nov 21 Metro Classic. Topic: federal clean-energy subsidies. Room assignments on back.",
      tags: ["kind/handout"],
      omitCourseMeta: true,
    },

    // --- Companion / anchor scan nodes (10) ---
    {
      key: "c01_proj_p1",
      day: 25,
      course: "phys",
      title: "Projectile Motion Practice (Page 1)",
      text: "Problems 1-5: horizontal launches from tables and cliffs, marble rolling off lab bench, package dropped from level-flying rescue plane. Show component tables for x and y.",
      tags: ["course/physics", "kind/worksheet"],
    },
    {
      key: "c02_poly_quiz",
      day: 19,
      course: "precalc",
      title: "Unit 1 Quiz: Polynomials & Zeros",
      text: "25-minute quiz: factor cubic completely, apply synthetic division, construct lowest-degree polynomial with complex roots, sketch graph noting multiplicity at intercepts.",
      tags: ["course/precalc", "kind/quiz"],
    },
    {
      key: "c03_cw_guide",
      day: 47,
      course: "ushist",
      title: "Unit 4 Study Guide: Civil War",
      text: "Key terms and short-answer prompts for Friday exam: Border States, suspension of habeas corpus, Gettysburg, Vicksburg, total war strategy, 13th Amendment passage.",
      tags: ["course/ushistory", "kind/review"],
    },
    {
      key: "c04_ren_notes",
      day: 55,
      course: "art",
      title: "High Renaissance Masters Lecture Notes",
      text: "Leonardo da Vinci (Mona Lisa, Last Supper linear perspective), Michelangelo (Sistine Chapel ceiling, David), Raphael (School of Athens). Classical harmony and anatomical proportion.",
      tags: ["course/art", "kind/notes"],
    },
    {
      key: "c05_dna_rep",
      day: 53,
      course: "bio",
      title: "DNA Replication Fork Notes",
      text: "Semiconservative replication: helicase unwinds helix, primase adds RNA primer, DNA polymerase III synthesizes 5' to 3', leading strand continuous, lagging strand Okazaki fragments joined by ligase.",
      tags: ["course/biology", "kind/notes"],
    },
    {
      key: "c06_fbd_p1",
      day: 37,
      course: "phys",
      title: "Free Body Diagrams Practice (Page 1)",
      text: "Problems 1-5: book resting on desk, sled pulled at an angle across snow, skydiver at terminal velocity, crate pushed against rough floor. Draw scaled force arrows.",
      tags: ["course/physics", "kind/worksheet"],
    },
    {
      key: "c07_rat_ws",
      day: 27,
      course: "precalc",
      title: "Rational Functions Asymptotes Worksheet",
      text: "Find vertical asymptotes, removable discontinuities (holes), horizontal or slant asymptotes, and intercepts for #1-10. Sketch each graph on coordinate axes.",
      tags: ["course/precalc", "kind/worksheet"],
    },
    {
      key: "c08_cruc_draft",
      day: 64,
      course: "eng",
      title: "Crucible Essay Rough Draft",
      text: "Draft 1 (hand-marked): In Arthur Miller's The Crucible, John Proctor's refusal to sign his name shows that personal truth outweighs survival. Needs stronger quote integration in paragraph 2.",
      tags: ["course/english", "kind/essay"],
    },
    {
      key: "c09_titration_ho",
      day: 81,
      course: "chem",
      title: "Acid-Base Titration Procedure Handout",
      text: "Clamp 50 mL burette, fill with standardized 0.100 M NaOH, pipette 25.0 mL unknown HCl into Erlenmeyer flask with 3 drops phenolphthalein. Swirl continuously near equivalence point.",
      tags: ["course/chemistry", "kind/lab"],
    },
    {
      key: "c10_bio_genetics_ho",
      day: 86,
      course: "bio",
      title: "Human Inheritance Patterns Overview",
      text: "Notes on autosomal recessive (cystic fibrosis), autosomal dominant (Huntington's), and X-linked recessive (color blindness, hemophilia) traits in multi-generation family trees.",
      tags: ["course/biology", "kind/notes"],
    },
  ];

  // --- Contextual non-scan nodes: assignments, emails, notes ---
  const contexts: ContextSpec[] = [
    { key: "asg_titration", kind: "assignment", day: 80, title: "Acid-Base Titration Lab Report", text: "Submit pre-lab, burette data table, and calculated molarity of unknown HCl with percent error.", meta: { course: "Chemistry", due: String(SEM_START + 85 * DAY_MS) }, tags: ["course/chemistry"] },
    { key: "asg_gatsby", kind: "assignment", day: 34, title: "The Great Gatsby Analytical Essay", text: "Write 1000-1200 words analyzing one symbol or character foil in Fitzgerald's novel. Follow attached scoring guide.", meta: { course: "English 11", due: String(SEM_START + 42 * DAY_MS) }, tags: ["course/english"] },
    { key: "asg_genetics", kind: "assignment", day: 86, title: "Genetics Pedigree Problem Set", text: "Complete all three family pedigrees and justify your inheritance hypothesis with generation evidence.", meta: { course: "AP Biology", due: String(SEM_START + 90 * DAY_MS) }, tags: ["course/biology"] },
    { key: "asg_momentum", kind: "assignment", day: 77, title: "Conservation of Momentum Lab", text: "Collect elastic and inelastic cart trial velocities and verify momentum conservation within 5%.", meta: { course: "Physics", due: String(SEM_START + 82 * DAY_MS) }, tags: ["course/physics"] },
    { key: "asg_recon_dbq", kind: "assignment", day: 52, title: "Reconstruction DBQ Essay", text: "Evaluate the extent to which Reconstruction reshaped citizenship from 1865 to 1877 using at least five documents.", meta: { course: "US History", due: String(SEM_START + 58 * DAY_MS) }, tags: ["course/ushistory"] },
    { key: "asg_span_oral", kind: "assignment", day: 77, title: "Presentacion Oral: Plan de Viaje", text: "Presenta un itinerario de cuatro dias en un pais hispanohablante siguiendo la rubrica adjunta.", meta: { course: "Spanish III", due: String(SEM_START + 83 * DAY_MS) }, tags: ["course/spanish"] },
    { key: "asg_precalc_mid", kind: "assignment", day: 49, title: "Midterm Exam Review Packet", text: "Complete the practice test before Wednesday's review session. Bring questions on logs and rational graphs.", meta: { course: "Pre-Calculus", due: String(SEM_START + 52 * DAY_MS) }, tags: ["course/precalc"] },
    { key: "asg_osmosis", kind: "assignment", day: 15, title: "AP Bio Lab 4: Water Potential", text: "Graph class percent-mass-change data and calculate potato core solute potential at 22 C.", meta: { course: "AP Biology", due: String(SEM_START + 20 * DAY_MS) }, tags: ["course/biology"] },
    { key: "asg_crucible", kind: "assignment", day: 61, title: "The Crucible Character Essay", text: "Submit outline first, then rough draft for peer conference. Focus on moral choice under pressure.", meta: { course: "English 11", due: String(SEM_START + 68 * DAY_MS) }, tags: ["course/english"] },
    { key: "asg_portfolio", kind: "assignment", day: 88, title: "Fall Studio Portfolio Submission", text: "Mount eight selected studio pieces and include typed artist statement before winter break.", meta: { course: "Art History & Studio", due: String(SEM_START + 104 * DAY_MS) }, tags: ["course/art"] },

    { key: "eml_okafor", kind: "email", day: 81, title: "Titration Lab Schedule & Data Sheet", text: "Hi Period 3, remember to record burette readings to two decimal places tomorrow. Wear closed-toe shoes. - Dr. Okafor", meta: { sender: "Dr. Okafor", course: "Chemistry" } },
    { key: "eml_nguyen", kind: "email", day: 35, title: "Gatsby Essay Rubric Posted", text: "Attached is the 100-point scoring guide we walked through in class today. Pay attention to embedded quote analysis. - Ms. Nguyen", meta: { sender: "Ms. Nguyen", course: "English 11" } },
    { key: "eml_novak", kind: "email", day: 67, title: "Art Museum Field Trip Reminder", text: "Bring a pencil and clipboard to the gallery Friday; complete the two-work observation reflection before boarding the bus. - Ms. Novak", meta: { sender: "Ms. Novak", course: "Art History & Studio" } },
    { key: "eml_patel", kind: "email", day: 41, title: "Respiration Pathway Diagram", text: "Here is the clean glycolysis, Krebs cycle, and ETC summary diagram I promised after 4th period. - Ms. Patel", meta: { sender: "Ms. Patel", course: "AP Biology" } },
    { key: "eml_trip", kind: "email", day: 92, title: "December Science Museum Permission Forms", text: "All junior physics and bio students attending the Dec 10 museum exhibit must return signed parent consent forms by Monday.", meta: { sender: "Activities Office" } },

    { key: "note_stoich", kind: "note", day: 58, title: "Stoichiometry Quiz Prep Note", text: "Always balance first! Use the mole map flowchart when going grams -> moles -> moles -> grams. Check limiting reagent when two masses are given.", meta: { course: "Chemistry" }, tags: ["course/chemistry"] },
    { key: "note_finals", kind: "note", day: 104, title: "Finals Week Study Plan", text: "Sunday: Pre-Calc conics & unit circle. Monday night: Physics waves & circuits. Tuesday: Chem equilibrium & Bio ecology.", meta: {} },
  ];

  const links: LinkSpec[] = [
    { from: "asg_titration", label: "data", to: "t38_titration_data", day: 82 },
    { from: "asg_titration", label: "handout", to: "c09_titration_ho", day: 81 },
    { from: "eml_okafor", label: "attachment", to: "t38_titration_data", day: 82 },
    { from: "t38_titration_data", label: "prelab", to: "t82_titration_pre", day: 82 },
    { from: "asg_gatsby", label: "rubric", to: "t39_gatsby_rubric", day: 35 },
    { from: "eml_nguyen", label: "attachment", to: "t39_gatsby_rubric", day: 35 },
    { from: "t09_gatsby_sym", label: "related", to: "t80_gatsby_quotes", day: 29 },
    { from: "asg_genetics", label: "attachment", to: "t40_pedigree", day: 87 },
    { from: "c10_bio_genetics_ho", label: "related", to: "t40_pedigree", day: 87 },
    { from: "asg_momentum", label: "data", to: "t41_mom_data", day: 78 },
    { from: "t41_mom_data", label: "review", to: "t92_mom_rev", day: 80 },
    { from: "asg_recon_dbq", label: "sources", to: "t42_recon_dbq", day: 53 },
    { from: "asg_span_oral", label: "rubric", to: "t43_span_rubric", day: 79 },
    { from: "t43_span_rubric", label: "draft", to: "t84_span_draft", day: 79 },
    { from: "asg_precalc_mid", label: "practice", to: "t44_precalc_mid", day: 50 },
    { from: "eml_novak", label: "attachment", to: "t45_museum_prompt", day: 68 },
    { from: "eml_patel", label: "attachment", to: "t46_resp_diag", day: 41 },
    { from: "note_stoich", label: "reference", to: "t47_mole_map", day: 58 },
    { from: "c06_fbd_p1", label: "continues", to: "t48_fbd_p2", day: 37 },
    { from: "c07_rat_ws", label: "answers", to: "t49_rat_key", day: 28 },
    { from: "c03_cw_guide", label: "prep", to: "t50_cw_exam", day: 51 },
    { from: "c03_cw_guide", label: "related", to: "t83_cw_timeline", day: 48 },
    { from: "c08_cruc_draft", label: "outline", to: "t51_cruc_outline", day: 64 },
    { from: "asg_crucible", label: "outline", to: "t51_cruc_outline", day: 62 },
    { from: "eml_trip", label: "attachment", to: "t52_perm_slip", day: 93 },
    { from: "c01_proj_p1", label: "continues", to: "t78_proj_p2", day: 25 },
    { from: "c02_poly_quiz", label: "answers", to: "t79_poly_key", day: 20 },
    { from: "t01_osmosis", label: "data", to: "t81_osmosis_data", day: 16 },
    { from: "asg_osmosis", label: "handout", to: "t01_osmosis", day: 16 },
    { from: "c04_ren_notes", label: "next", to: "t85_baroque", day: 58 },
    { from: "c05_dna_rep", label: "next", to: "t91_codon", day: 57 },
    { from: "asg_portfolio", label: "handout", to: "t99_portfolio", day: 89 },
  ];

  // --- Generate ~410 diverse background semester papers (total scans = ~520) ---
  const docKinds = [
    { kindTag: "kind/notes", label: "Lecture Notes", stem: "Class notes and board examples covering" },
    { kindTag: "kind/worksheet", label: "Practice Worksheet", stem: "Homework exercises 1-14 practicing" },
    { kindTag: "kind/quiz", label: "Checkpoint Quiz", stem: "Short in-class quiz checking understanding of" },
    { kindTag: "kind/handout", label: "Reading Handout", stem: "Supplemental summary packet introducing" },
    { kindTag: "kind/review", label: "Unit Review", stem: "Study checklist and sample questions on" },
    { kindTag: "kind/lab", label: "Activity Sheet", stem: "Guided group activity and observation table for" },
  ];

  const genericTitles = [
    (d: number) => `IMG_${3100 + d * 19}`,
    (d: number) => `Scan_${d + 10}`,
    () => "Untitled scan",
    () => "Classroom handout",
    () => "Binder sheet",
  ];

  const bgMarkups = [
    "review before Friday",
    "check notes with partner",
    "good example for test",
    "finish back side tonight",
    "ask during office hours",
    "copy into study binder",
  ];

  let bgIdx = 0;
  for (const c of COURSES) {
    for (let uIdx = 0; uIdx < c.units.length; uIdx++) {
      const u = c.units[uIdx];
      const count = 9 + (uIdx % 2); // 47-48 background papers per course -> ~380 course papers
      for (let j = 0; j < count; j++) {
        bgIdx += 1;
        const [d0, d1] = u.dayRange;
        const day = d0 + Math.floor(rand() * (d1 - d0 + 1));
        const dk = docKinds[(bgIdx + j) % docKinds.length];
        const t1 = u.terms[j % u.terms.length];
        const t2 = u.terms[(j + 2) % u.terms.length];
        const t3 = u.terms[(j + 4) % u.terms.length];

        const ocrLevel: 0 | 1 | 2 = rand() < 0.3 ? 0 : rand() < 0.72 ? 1 : 2;
        const useGenericTitle = ocrLevel === 2 && rand() < 0.45;
        const title = useGenericTitle
          ? genericTitles[bgIdx % genericTitles.length](bgIdx)
          : `${u.name} — ${dk.label}`;

        const rawText = `${c.name} (${c.teacher}). ${dk.stem} ${t1}, ${t2}, and ${t3}. Name: ________ Period: ${(bgIdx % 6) + 1}. Show supporting work and cite textbook section ${uIdx + 1}.${(j % 5) + 1}.`;
        const text = degradeOcr(rawText, ocrLevel, rand);

        const tags: string[] = [];
        if (rand() < 0.6) tags.push(c.tag);
        if (rand() < 0.55) tags.push(dk.kindTag);

        const markup: Record<string, string> | undefined =
          rand() < 0.14 ? { "markup:1:note": bgMarkups[bgIdx % bgMarkups.length] } : undefined;

        const board =
          day >= 96 && rand() < 0.25 ? BOARD_HOME : rand() < 0.04 ? BOARD_HOME : undefined;

        scans.push({
          key: `bg_${c.key}_${uIdx}_${j}`,
          day,
          course: c.key,
          title,
          text,
          tags,
          markup,
          board,
          omitCourseMeta: rand() < 0.42,
        });
      }
    }
  }

  // Add 30 miscellaneous school / club / admin background scans
  const miscTopics = [
    ["Homeroom Attendance & Locker Combo", "Locker assignment, homeroom room 204, bell schedule reminders, ID badge replacement fee."],
    ["Library Database Passwords", "Remote access credentials for JSTOR, Gale Literature, and ProQuest historical newspapers."],
    ["Varsity Track Conditioning Calendar", "Autumn base mileage, core workouts, weight room hours Tuesday and Thursday after school."],
    ["Robotics Club Safety & Tool Signout", "Soldering iron bench rules, LiPo battery storage bag, CAD workstation reservation list."],
    ["Yearbook Photo Retake Notice", "Retake day in auxiliary gym; order packets due online or in activities office."],
    ["School Newspaper Pitch Sheet", "Fall issue story beats: cafeteria composting, auditorium renovation, fall sports recap."],
    ["SAT Reading Strategy Handout", "Passage mapping, evidence-pair questions, eliminating extreme qualifiers, pacing checkpoints."],
    ["SAT Math Grid-In Tips", "Fraction vs decimal rounding rules, plugging in test values, checking units on word problems."],
    ["Community Service Hours Log", "Record organization name, supervisor signature, date, and total hours toward 40-hour goal."],
    ["Parking Permit Application", "Student vehicle make, plate number, insurance verification, lot B sticker pickup."],
    ["Orchestra Winter Concert Repertoire", "Rehearsal call times, concert black attire guidelines, seating audition excerpts."],
    ["Model UN Position Paper Format", "Country delegation header, committee background, past UN actions, proposed resolution clauses."],
    ["Cafeteria Lunch Menu — October", "Daily hot entree, vegetarian grain bowl, allergen notice, reload account instructions."],
    ["Cafeteria Lunch Menu — November", "Thanksgiving harvest plate, soup bar rotation, grab-and-go sandwich line."],
    ["Parent-Teacher Conference Sign-Up", "Evening conference slots in main hallway; bring current grade portal printout."],
    ["Winter Sports Physical Clearance", "Doctor signature form, concussion awareness sheet, athletic trainer submission deadline."],
    ["AP Exam Registration Memo", "Join codes for AP Classroom, exam fee waivers, late order penalty dates."],
    ["Honor Society Induction Guidelines", "GPA threshold, character reference forms, autumn tutoring shift signup."],
    ["Peer Tutoring Center Schedule", "Drop-in math and science tutors in library annex Monday-Thursday 3:15 to 4:45."],
    ["Computer Lab Acceptable Use Policy", "Printing quota, USB drive policy, saving work to cloud folder before logout."],
    ["Fall Blood Drive Donor Info", "Minimum age and weight requirements, hydration tips, parental consent slip."],
    ["Drama Club Fall Play Audition Sides", "Cold reading monologues, stage crew tech signup, rehearsal conflict calendar."],
    ["Math Team Practice Set — October", "Combinatorics, modular arithmetic, and geometry sprint round warmups."],
    ["Math Team Practice Set — November", "Number theory divisibility tricks and probability counting problems."],
    ["Science Olympiad Event Assignments", "Team pairings for Forensics, Fermi Questions, Optics, and Experimental Design."],
    ["Student Council Homecoming Flyer", "Spirit week dress themes, pep rally schedule, ticket booth hours."],
    ["Bus Route 14 Snow Delay Notice", "Two-hour delay pickup times and alternate stop at Elm & 5th."],
    ["Textbook Return & Barcode Record", "Assigned ISBN numbers for Pre-Calculus, Chemistry, and US History hardcovers."],
    ["Health Office Immunization Reminder", "Required booster documentation due before spring semester registration."],
    ["Winter Break Library Checkout Rules", "Extended loan period until January 6, e-book holds, no overdue fines during break."],
  ];

  for (let i = 0; i < miscTopics.length; i++) {
    const [title, rawText] = miscTopics[i];
    const day = 2 + Math.floor((i / miscTopics.length) * 102);
    const lvl: 0 | 1 | 2 = i % 4 === 0 ? 1 : 0;
    scans.push({
      key: `bg_misc_${i}`,
      day,
      title,
      text: degradeOcr(rawText, lvl, rand),
      tags: rand() < 0.4 ? ["kind/handout"] : [],
      omitCourseMeta: true,
    });
  }

  // Assign neutral deterministic hash IDs to every node key
  const idOf = new Map<string, string>();
  for (const s of scans) idOf.set(s.key, hashId("scan:" + s.key + ":" + s.title));
  for (const c of contexts) idOf.set(c.key, hashId(c.kind + ":" + c.key + ":" + c.title));

  // Build chronological timeline of items so event order & IDs carry no target shortcut
  type Scheduled = { ts: number; emit: (write: ReturnType<typeof pen>, out: Event[]) => void };
  const timeline: Scheduled[] = [];

  for (const s of scans) {
    const id = idOf.get(s.key)!;
    const jitter = Math.floor(rand() * 10 * 3600_000);
    const ts = SEM_START + s.day * DAY_MS + jitter;
    const cDef = s.course ? courseByKey.get(s.course) : undefined;
    const meta: Record<string, string> = { type: "image/jpeg" };
    if (cDef && !s.omitCourseMeta) meta.course = cDef.name;
    const bx = Math.floor(rand() * 900);
    const by = Math.floor(rand() * 650);

    timeline.push({
      ts,
      emit(write, out) {
        out.push(write("source", { op: "add", node: { id, kind: "scan", title: s.title, text: s.text, meta } }));
        out.push(write("source", { op: "set", node: id, field: "added", value: String(ts) }));
        if (s.tags) {
          for (const tag of s.tags) {
            const actor = tag.startsWith("course/") && rand() < 0.4 ? "agent" : "user";
            out.push(write(actor, { op: "tag", node: id, tag }));
          }
        }
        if (s.markup) {
          for (const [field, value] of Object.entries(s.markup)) {
            out.push(write("user", { op: "set", node: id, field, value }));
          }
        }
        if (s.board) {
          out.push(write("user", { op: "set", node: id, field: `at:${s.board}`, value: `${bx},${by}` }));
        }
      },
    });
  }

  for (const c of contexts) {
    const id = idOf.get(c.key)!;
    const ts = SEM_START + c.day * DAY_MS + Math.floor(rand() * 6 * 3600_000);
    timeline.push({
      ts,
      emit(write, out) {
        out.push(write("source", { op: "add", node: { id, kind: c.kind, title: c.title, text: c.text, meta: c.meta } }));
        out.push(write("source", { op: "set", node: id, field: "added", value: String(ts) }));
        if (c.tags) {
          for (const tag of c.tags) out.push(write("source", { op: "tag", node: id, tag }));
        }
      },
    });
  }

  for (const l of links) {
    const fromId = idOf.get(l.from)!;
    const toId = idOf.get(l.to)!;
    const ts = SEM_START + l.day * DAY_MS + 11 * 3600_000;
    timeline.push({
      ts,
      emit(write, out) {
        out.push(write("user", { op: "link", from: fromId, label: l.label, to: toId }));
      },
    });
  }

  timeline.sort((a, b) => a.ts - b.ts);

  const write = pen("ipad-student");
  const events: Event[] = [
    write("user", { op: "add", node: { id: BOARD_HOME, kind: "board", title: "Home", text: "", meta: {} } }),
    write("user", { op: "add", node: { id: BOARD_FINALS, kind: "board", title: "Finals Week", text: "", meta: {} } }),
  ];

  for (const item of timeline) item.emit(write, events);

  const ref = (k: string) => idOf.get(k)!;

  const cases: Case[] = [
    // Group 1: vague-topic (22)
    { q: "that bio lab where we weighed potato slices in salt water", target: ref("t01_osmosis"), group: "vague-topic" },
    { q: "the chart comparing DNA and RNA sugar and bases", target: ref("t02_dna_rna"), group: "vague-topic" },
    { q: "the sheet about liver catalase bubbling with peroxide", target: ref("t03_catalase"), group: "vague-topic" },
    { q: "the cheat sheet with all the double angle and half angle formulas", target: ref("t04_trig_id"), group: "vague-topic" },
    { q: "the math worksheet about turning multiplication into adding logs", target: ref("t05_logs"), group: "vague-topic" },
    { q: "the reading where Madison talks about ambition checking ambition", target: ref("t06_fed51"), group: "vague-topic" },
    { q: "the table of all those alphabet agencies from the 1930s", target: ref("t07_newdeal"), group: "vague-topic" },
    { q: "notes about Rockefeller oil monopoly and railroad robber barons", target: ref("t08_gilded"), group: "vague-topic" },
    { q: "my sheet about the green light and the billboard eyes in Gatsby", target: ref("t09_gatsby_sym"), group: "vague-topic" },
    { q: "the paper comparing Salem witch trials to McCarthyism", target: ref("t10_crucible_alg"), group: "vague-topic" },
    { q: "the handout explaining ethos pathos logos with ad examples", target: ref("t11_rhetoric"), group: "vague-topic" },
    { q: "the sheet with tetrahedral and bent molecule shapes and bond angles", target: ref("t12_vsepr"), group: "vague-topic" },
    { q: "the worksheet with balloon pressure and kelvin temperature conversions", target: ref("t13_gas_laws"), group: "vague-topic" },
    { q: "the stoichiometry page with the sandwich analogy for running out first", target: ref("t14_limiting"), group: "vague-topic" },
    { q: "the Spanish sheet about when to use ongoing past vs one time past", target: ref("t15_pret_imp"), group: "vague-topic" },
    { q: "the list of reasons to use por instead of para like duration and exchange", target: ref("t16_por_para"), group: "vague-topic" },
    { q: "the physics notes about launching a ball off a cliff horizontally", target: ref("t17_proj_notes"), group: "vague-topic" },
    { q: "the worksheet with boxes sliding down angled ramps", target: ref("t18_inclined"), group: "vague-topic" },
    { q: "the diagram showing series vs parallel lightbulbs and total resistance", target: ref("t19_circuits"), group: "vague-topic" },
    { q: "the drawing guide with vanishing points and horizon line", target: ref("t20_persp"), group: "vague-topic" },
    { q: "the comparison of flying buttresses and stained glass cathedrals", target: ref("t21_gothic"), group: "vague-topic" },
    { q: "that college counselor checklist about junior year testing dates", target: ref("t22_counselor"), group: "vague-topic" },

    // Group 2: temporal (15)
    { q: "my bio safety rules sheet from the first week of school", target: ref("t23_bio_safety"), group: "temporal" },
    { q: "the algebra review packet we got right at the start of September", target: ref("t24_precalc_diag"), group: "temporal" },
    { q: "that colonial trade map from mid September", target: ref("t25_colonial_map"), group: "temporal" },
    { q: "the Dickinson poetry packet from early October", target: ref("t26_dickinson"), group: "temporal" },
    { q: "the periodic table trends quiz we took right before midterms", target: ref("t27_chem_trends_q"), group: "temporal" },
    { q: "the Dia de los Muertos cultural reading from around Halloween", target: ref("t28_dia_muertos"), group: "temporal" },
    { q: "the roller coaster energy worksheet from early November", target: ref("t29_coaster_e"), group: "temporal" },
    { q: "the color mixing wheel critique from mid October", target: ref("t30_color_wheel"), group: "temporal" },
    { q: "the mitosis microscope drawing sheet from mid November", target: ref("t31_mitosis_lab"), group: "temporal" },
    { q: "the WWI trench warfare letter we read right before Thanksgiving", target: ref("t32_ww1_trench"), group: "temporal" },
    { q: "the calorimetry coffee cup lab from right after Thanksgiving", target: ref("t33_calorimetry"), group: "temporal" },
    { q: "the conic sections parabola and ellipse review from early December", target: ref("t34_conics"), group: "temporal" },
    { q: "the final essay peer editing checklist from last week", target: ref("t35_peer_edit"), group: "temporal" },
    { q: "the standing waves and harmonics review sheet from this past week", target: ref("t36_waves_rev"), group: "temporal" },
    { q: "the winter finals bell schedule we got a few days ago", target: ref("t37_finals_bell"), group: "temporal" },

    // Group 3: contextual-link (15)
    { q: "the data table for Dr Okafor's acid base titration lab", target: ref("t38_titration_data"), group: "contextual-link" },
    { q: "the grading rubric Ms Nguyen sent for the Gatsby essay", target: ref("t39_gatsby_rubric"), group: "contextual-link" },
    { q: "the pedigree chart sheet attached to the genetics homework", target: ref("t40_pedigree"), group: "contextual-link" },
    { q: "the cart collision data sheet for the momentum lab", target: ref("t41_mom_data"), group: "contextual-link" },
    { q: "the document packet for the Reconstruction DBQ", target: ref("t42_recon_dbq"), group: "contextual-link" },
    { q: "the speaking rubric for our travel presentation in Spanish", target: ref("t43_span_rubric"), group: "contextual-link" },
    { q: "the practice test Mr Alvarez linked for the midterm", target: ref("t44_precalc_mid"), group: "contextual-link" },
    { q: "the reflection questions for the art museum field trip", target: ref("t45_museum_prompt"), group: "contextual-link" },
    { q: "the diagram Ms Patel emailed about glycolysis and Krebs cycle", target: ref("t46_resp_diag"), group: "contextual-link" },
    { q: "the mole map handout linked to my stoichiometry study note", target: ref("t47_mole_map"), group: "contextual-link" },
    { q: "the second page of the Newton's laws free body diagram packet", target: ref("t48_fbd_p2"), group: "contextual-link" },
    { q: "the worked solutions for the rational functions asymptotes worksheet", target: ref("t49_rat_key"), group: "contextual-link" },
    { q: "the graded test that goes with the Civil War study guide", target: ref("t50_cw_exam"), group: "contextual-link" },
    { q: "the outline I made before my Crucible essay draft", target: ref("t51_cruc_outline"), group: "contextual-link" },
    { q: "the permission slip for the December science museum trip", target: ref("t52_perm_slip"), group: "contextual-link" },

    // Group 4: markup-ink (12)
    { q: "the bio sheet where I wrote ask Ms Patel about ATP yield", target: ref("t53_bio_atp"), group: "markup-ink" },
    { q: "the trig sheet where I circled memorize before final", target: ref("t54_unit_circle"), group: "markup-ink" },
    { q: "the chemistry worksheet where I wrote redo number 6 sig figs", target: ref("t55_chem_dilut"), group: "markup-ink" },
    { q: "the history notes where I starred possible essay prompt", target: ref("t56_prog_notes"), group: "markup-ink" },
    { q: "the grammar handout where I wrote stop using comma splices", target: ref("t57_grammar"), group: "markup-ink" },
    { q: "the vocab sheet where I scribbled quiz on Thursday", target: ref("t58_span_env"), group: "markup-ink" },
    { q: "the physics sheet where I wrote bring graphing calculator", target: ref("t59_circ_grav"), group: "markup-ink" },
    { q: "the printmaking sheet where I wrote carve away from fingers", target: ref("t60_linocut"), group: "markup-ink" },
    { q: "the photosynthesis notes where I wrote check Calvin cycle inputs", target: ref("t61_photosyn"), group: "markup-ink" },
    { q: "the sequences worksheet where I wrote wrong formula for geometric sum", target: ref("t62_series"), group: "markup-ink" },
    { q: "the equilibrium sheet where I wrote Le Chatelier shifts left when heated", target: ref("t63_equilib"), group: "markup-ink" },
    { q: "the Constitution notes where I highlighted 3/5 compromise", target: ref("t64_const_deb"), group: "markup-ink" },

    // Group 5: ocr-noisy (13)
    { q: "the Punnett square dihybrid cross worksheet with the pea plants", target: ref("t65_punnett"), group: "ocr-noisy" },
    { q: "the matrix inverse and determinant practice sheet", target: ref("t66_matrix"), group: "ocr-noisy" },
    { q: "the Jacksonian democracy and Trail of Tears handout", target: ref("t67_jackson"), group: "ocr-noisy" },
    { q: "my notes on Janie and the pear tree in Their Eyes Were Watching God", target: ref("t68_tewwg"), group: "ocr-noisy" },
    { q: "the electron configuration and orbital filling diagram sheet", target: ref("t69_orbitals"), group: "ocr-noisy" },
    { q: "the Spanish subjunctive WEIRDO triggers notes", target: ref("t70_weirdo"), group: "ocr-noisy" },
    { q: "the Snell's law refraction and lens ray diagram sheet", target: ref("t71_snell"), group: "ocr-noisy" },
    { q: "the Impressionism Monet light and brushwork notes", target: ref("t72_monet"), group: "ocr-noisy" },
    { q: "the food web trophic levels and 10 percent energy rule sheet", target: ref("t73_foodweb"), group: "ocr-noisy" },
    { q: "the Law of Sines ambiguous case SSA notes", target: ref("t74_ssa"), group: "ocr-noisy" },
    { q: "the ionic vs covalent naming rules cheat sheet", target: ref("t75_naming"), group: "ocr-noisy" },
    { q: "the Dust Bowl and Grapes of Wrath migrant photos worksheet", target: ref("t76_dustbowl"), group: "ocr-noisy" },
    { q: "my PSAT score breakdown and math section timing notes", target: ref("t77_psat"), group: "ocr-noisy" },

    // Group 6: followup (15)
    { q: "the second page of this physics packet", target: ref("t78_proj_p2"), group: "followup", anchor: ref("c01_proj_p1") },
    { q: "the answer key for this quiz", target: ref("t79_poly_key"), group: "followup", anchor: ref("c02_poly_quiz") },
    { q: "the quotation bank with page numbers for this book", target: ref("t80_gatsby_quotes"), group: "followup", anchor: ref("t09_gatsby_sym") },
    { q: "the class data table from this lab", target: ref("t81_osmosis_data"), group: "followup", anchor: ref("t01_osmosis") },
    { q: "the pre-lab questions for this experiment", target: ref("t82_titration_pre"), group: "followup", anchor: ref("t38_titration_data") },
    { q: "the battles timeline that goes with this unit", target: ref("t83_cw_timeline"), group: "followup", anchor: ref("c03_cw_guide") },
    { q: "my rough draft script for this presentation", target: ref("t84_span_draft"), group: "followup", anchor: ref("t43_span_rubric") },
    { q: "the Baroque comparison sheet we did right after this", target: ref("t85_baroque"), group: "followup", anchor: ref("c04_ren_notes") },
    { q: "no, the one about gas and pressure from physics, not chemistry", target: ref("t86_phys_gas"), group: "followup", previous: [ref("t13_gas_laws")] },
    { q: "not the enzyme lab, the photosynthesis leaf disk lab", target: ref("t87_leaf_disk"), group: "followup", previous: [ref("t03_catalase")] },
    { q: "not the identities sheet, the trig graphing amplitude and period one", target: ref("t88_trig_graph"), group: "followup", previous: [ref("t04_trig_id")] },
    { q: "no, the character map for the Crucible", target: ref("t89_cruc_map"), group: "followup", previous: [ref("t10_crucible_alg")] },
    { q: "the earlier one about the 1929 stock market crash", target: ref("t90_crash29"), group: "followup", previous: [ref("t07_newdeal")] },
    { q: "the codon wheel and protein synthesis sheet after this", target: ref("t91_codon"), group: "followup", anchor: ref("c05_dna_rep") },
    { q: "the review problems for this same unit", target: ref("t92_mom_rev"), group: "followup", anchor: ref("t41_mom_data") },

    // Group 7: direct-natural (8)
    { q: "my MLA works cited formatting guide", target: ref("t93_mla"), group: "direct-natural" },
    { q: "the polyatomic ions memorization list", target: ref("t94_polyatomic"), group: "direct-natural" },
    { q: "the parent functions and domain range summary sheet", target: ref("t95_parent_fn"), group: "direct-natural" },
    { q: "the irregular preterite stem changers chart", target: ref("t96_irreg_pret"), group: "direct-natural" },
    { q: "the Bill of Rights first ten amendments summary", target: ref("t97_bill_rights"), group: "direct-natural" },
    { q: "the kinematics big four equations formula sheet", target: ref("t98_kin_eq"), group: "direct-natural" },
    { q: "my studio art fall portfolio checklist", target: ref("t99_portfolio"), group: "direct-natural" },
    { q: "the varsity debate tournament schedule for November", target: ref("t100_debate"), group: "direct-natural" },
  ];

  return { events, cases, now: NOW, board: BOARD_HOME };
}
