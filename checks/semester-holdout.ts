import { pen, type Event } from "../kernel/log.ts";

export interface HoldoutCase {
  q: string;
  target: string;
  group: string;
  anchor?: string;
  previous?: string[];
}

export interface SemesterFixture {
  events: Event[];
  cases: HoldoutCase[];
  now: number;
  board: string;
}

type LinkSpec = { to: string; label: string };
type ScanSpec = {
  key: string;
  title: string;
  text: string;
  ts: number;
  course?: string;
  tags?: string[];
  kind?: "scan" | "file";
  ink?: string[];
  boardPos?: string;
  links?: LinkSpec[];
  device?: string;
  metaCourse?: boolean;
};

type ExtraNodeSpec = {
  key: string;
  kind: "assignment" | "email" | "note";
  title: string;
  text: string;
  ts: number;
  meta?: Record<string, string>;
  tags?: string[];
  links?: LinkSpec[];
};

const day = (m: number, d: number, h = 15, min = 15) => Date.UTC(2026, m - 1, d, h, min);

function hid(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function degradeOcr(text: string, level: 0 | 1 | 2, rng: () => number): string {
  if (level === 0) return text;
  let out = text;
  const subs: [RegExp, string][] =
    level === 1
      ? [
          [/m/g, "rn"],
          [/l/g, "1"],
          [/O/g, "0"],
          [/ti/g, "tl"],
        ]
      : [
          [/m/g, "rn"],
          [/w/g, "vv"],
          [/l/g, "1"],
          [/I/g, "l"],
          [/O/g, "0"],
          [/e/g, "c"],
          [/a/g, "o"],
        ];
  const words = out.split(" ");
  for (let i = 0; i < words.length; i++) {
    if (words[i].length > 3 && rng() < (level === 1 ? 0.14 : 0.3)) {
      const [pat, rep] = subs[Math.floor(rng() * subs.length)];
      words[i] = words[i].replace(pat, rep);
    }
    if (level === 2 && words[i].length > 6 && rng() < 0.12) {
      const cut = 2 + Math.floor(rng() * (words[i].length - 3));
      words[i] = words[i].slice(0, cut) + "-" + words[i].slice(cut);
    }
  }
  out = words.join(" ");
  if (level === 2 && rng() < 0.4) out = out.replace(/[,.;]/g, "");
  return out;
}

export function semester(): SemesterFixture {
  const now = day(12, 18, 16, 30);
  const board = "board:home";
  const rng = makeRng(20261219);

  // Supporting non-scan context nodes (assignments, emails, notes)
  const extras: ExtraNodeSpec[] = [
    {
      key: "asgn-chem-lab4",
      kind: "assignment",
      title: "Lab 4: Ideal Gas Law Molar Mass",
      text: "Determine molar mass of volatile liquid using Dumas method. Upload data table and calculations by Friday.",
      ts: day(10, 12, 9, 0),
      meta: { course: "chemistry", due: String(day(10, 16, 23, 59)) },
      tags: ["course/chemistry", "kind/assignment"],
    },
    {
      key: "asgn-phys-pendulum",
      kind: "assignment",
      title: "Pendulum SHM Lab Report",
      text: "Measure period T across five string lengths L. Graph T^2 vs L to estimate gravitational acceleration g.",
      ts: day(11, 9, 10, 0),
      meta: { course: "physics", due: String(day(11, 13, 23, 59)) },
      tags: ["course/physics", "kind/assignment"],
    },
    {
      key: "asgn-hist-dbq",
      kind: "assignment",
      title: "Progressive Era DBQ Essay",
      text: "Evaluate the effectiveness of Progressive Era reformers between 1890 and 1920 using at least six documents.",
      ts: day(11, 2, 11, 0),
      meta: { course: "ushistory", due: String(day(11, 10, 23, 59)) },
      tags: ["course/ushistory", "kind/assignment"],
    },
    {
      key: "asgn-eng-gatsby",
      kind: "assignment",
      title: "Gatsby Analytical Essay",
      text: "Write a 1200-word literary analysis examining illusion, class, or symbolism in Fitzgerald's The Great Gatsby.",
      ts: day(10, 19, 13, 0),
      meta: { course: "english", due: String(day(10, 28, 23, 59)) },
      tags: ["course/english", "kind/assignment"],
    },
    {
      key: "asgn-precalc-u5",
      kind: "assignment",
      title: "Unit 5 Trig Identities Exam",
      text: "Covers Pythagorean identities, double-angle formulas, verifying identities, and solving trig equations on [0, 2pi).",
      ts: day(11, 16, 8, 30),
      meta: { course: "precalc", due: String(day(11, 20, 10, 0)) },
      tags: ["course/precalc", "kind/assignment"],
    },
    {
      key: "asgn-cs-frq3",
      kind: "assignment",
      title: "AP FRQ #3 ArrayList Practice",
      text: "Complete the ClubMembers ArrayList removal and filtering free-response problem without IDE assistance.",
      ts: day(11, 30, 14, 0),
      meta: { course: "compsci", due: String(day(12, 4, 23, 59)) },
      tags: ["course/compsci", "kind/assignment"],
    },
    {
      key: "asgn-fr-oral",
      kind: "assignment",
      title: "Présentation Orale: Une Ville Francophone",
      text: "Three-minute spoken presentation about a French-speaking city. Only one index card of bullet keywords allowed.",
      ts: day(11, 12, 12, 0),
      meta: { course: "french", due: String(day(11, 19, 13, 30)) },
      tags: ["course/french", "kind/assignment"],
    },
    {
      key: "asgn-chem-titr",
      kind: "assignment",
      title: "Acid-Base Titration Lab",
      text: "Standardize NaOH against KHP and determine unknown acetic acid concentration in vinegar.",
      ts: day(11, 3, 9, 0),
      meta: { course: "chemistry", due: String(day(11, 6, 23, 59)) },
      tags: ["course/chemistry", "kind/assignment"],
    },
    {
      key: "asgn-phys-atwood",
      kind: "assignment",
      title: "Atwood Machine Newton's 2nd Law Lab",
      text: "Compare measured acceleration of unequal hanging masses against theoretical prediction.",
      ts: day(10, 5, 10, 30),
      meta: { course: "physics", due: String(day(10, 9, 23, 59)) },
      tags: ["course/physics", "kind/assignment"],
    },
    {
      key: "mail-robotics-trip",
      kind: "email",
      title: "Regional Robotics Trip - Signed Form Due Wednesday",
      text: "Hi team, bus leaves Saturday at 6:15 AM for the Oakridge regional qualifier. Bring your signed parent consent slip and safety glasses. - Mr. Kowalski",
      ts: day(11, 4, 16, 10),
      meta: { sender: "mkowalski@westviewhs.edu" },
      tags: ["topic/robotics"],
    },
    {
      key: "mail-chem-makeup",
      kind: "email",
      title: "Makeup Stoichiometry Quiz - Room 214",
      text: "Since you were out Tuesday for the dentist, please complete the attached alternate stoichiometry quiz sheet during study hall Thursday. - Ms. Halvorsen",
      ts: day(9, 23, 15, 40),
      meta: { sender: "ahalvorsen@westviewhs.edu", course: "chemistry" },
      tags: ["course/chemistry"],
    },
    {
      key: "mail-counselor-jr",
      kind: "email",
      title: "Junior Night Follow-up & College Checklist",
      text: "Thanks to families who attended Junior Night. Attached is the timeline checklist for spring SAT dates, teacher recs, and campus visits. - Ms. Vance",
      ts: day(10, 14, 17, 5),
      meta: { sender: "lvance@westviewhs.edu" },
      tags: ["topic/college"],
    },
    {
      key: "mail-track-winter",
      kind: "email",
      title: "Winter Indoor Track Conditioning Schedule",
      text: "Athletes: winter conditioning starts December 1. Print and keep the workout calendar attached so you know turf vs weight room days. - Coach Delgado",
      ts: day(11, 20, 14, 50),
      meta: { sender: "rdelgado@westviewhs.edu" },
      tags: ["topic/athletics"],
    },
    {
      key: "note-finals-plan",
      kind: "note",
      title: "Finals Week Study Plan",
      text: "Mon: Chem & English. Tue: Precalc & French. Wed: Physics & US History. Thu: AP CS. Keep formula sheets pinned on home board.",
      ts: day(12, 10, 20, 15),
    },
    {
      key: "note-chem-office",
      kind: "note",
      title: "Ms. Halvorsen Office Hours",
      text: "Room 214 Tue/Thu after school 3:15-4:15. Bring titration calculations and Hess law practice.",
      ts: day(11, 10, 15, 30),
      tags: ["course/chemistry"],
    },
  ];

  // 100 bespoke target scans + companion/anchor/closely-matched distractor scans
  const scans: ScanSpec[] = [
    // --- GROUP 1: vague-topic (20 targets) ---
    {
      key: "t-vt-01",
      title: "VSEPR Molecular Geometry & Dipole Moments",
      text: "AP Chemistry Unit 3. Electron domain geometry vs molecular shape. H2O has 2 bonding pairs and 2 lone pairs on oxygen -> bent shape (104.5 deg). Lone pair repulsion compresses bond angle; net dipole points toward O making water strongly polar. Compare CO2 linear nonpolar vs NH3 trigonal pyramidal.",
      ts: day(10, 8, 14, 20),
      course: "chemistry",
      tags: ["course/chemistry", "kind/notes"],
    },
    {
      key: "t-vt-02",
      title: "Coffee-Cup Calorimetry & Enthalpy Curves",
      text: "q = m c deltaT. Exothermic reaction releases heat to surroundings (deltaH < 0, products lower than reactants). Endothermic absorbs thermal energy (deltaH > 0). Activation energy Ea peak. Lab example: dissolving NH4NO3 drops water temp by 4.2 C.",
      ts: day(11, 11, 11, 10),
      course: "chemistry",
      tags: ["course/chemistry"],
    },
    {
      key: "t-vt-03",
      title: "Voltaic Cells & Electrode Potentials",
      text: "Zn(s) | Zn2+(aq) || Cu2+(aq) | Cu(s). Anode oxidation (AN OX), cathode reduction (RED CAT). Electrons flow through external wire from Zn to Cu. KNO3 salt bridge maintains electrical neutrality by migrating anions to anode compartment. Ecell = +1.10 V.",
      ts: day(12, 3, 13, 45),
      course: "chemistry",
      tags: ["kind/notes"], // intentionally missing course tag
    },
    {
      key: "t-vt-04",
      title: "Unit Circle Reference Angles & Radians",
      text: "Pre-Calc Ch 4. Quadrants ASTC (All Students Take Calculus). Key angles: pi/6 (30 deg: sqrt3/2, 1/2), pi/4 (45 deg: sqrt2/2, sqrt2/2), pi/3 (60 deg: 1/2, sqrt3/2). Hand trick for first quadrant sine and cosine values without calculator.",
      ts: day(10, 21, 9, 50),
      course: "precalc",
      tags: ["course/precalc", "kind/handout"],
    },
    {
      key: "t-vt-05",
      title: "Conic Sections: Ellipses & Hyperbolas",
      text: "Standard form (x-h)^2/a^2 + (y-k)^2/b^2 = 1 for ellipse with foci c^2 = a^2 - b^2. Hyperbola uses subtraction and c^2 = a^2 + b^2 with asymptotes y - k = +/-(b/a)(x - h). Sketch vertices, covertices, and transverse axis.",
      ts: day(11, 18, 10, 15),
      course: "precalc",
      tags: ["course/precalc"],
    },
    {
      key: "t-vt-06",
      title: "Infinite Geometric Series Convergence",
      text: "Series sum_{n=0}^{inf} a*r^n converges if and only if |r| < 1, with sum S = a / (1 - r). Diverges when |r| >= 1. Practice: repeating decimal 0.363636... = 36/99 = 4/11; bouncing ball total vertical distance.",
      ts: day(12, 4, 9, 30),
      course: "precalc",
      tags: ["kind/homework"],
    },
    {
      key: "t-vt-07",
      title: "Primary Source: Lowell Offering Excerpts (1844)",
      text: "Market Revolution in New England. Young farm women recruited to Massachusetts cotton textile mills lived in company boardinghouses under strict curfew. Accounts describe 13-hour shifts, deafening power looms, lint-filled air, and early wage-cut turnouts.",
      ts: day(9, 28, 11, 20),
      course: "ushistory",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t-vt-08",
      title: "Investigative Journalism & The Jungle",
      text: "Progressive Era muckrakers exposed industrial abuses. Upton Sinclair's 1906 novel detailed unsanitary Chicago meatpacking plants, spoiled beef, and injured workers. Public outrage led President Theodore Roosevelt to back the Meat Inspection Act and Pure Food and Drug Act.",
      ts: day(11, 5, 11, 40),
      course: "ushistory",
      tags: ["course/ushistory"],
    },
    {
      key: "t-vt-09",
      title: "Great Plains Drought & Western Migration",
      text: "1930s Dust Bowl: overplowing prairie sod plus severe drought triggered black blizzards across Oklahoma, Texas panhandle, and Kansas. Displaced tenant farmers ('Okies') drove Route 66 toward California agricultural valleys.",
      ts: day(11, 24, 11, 15),
      course: "ushistory",
      tags: ["kind/notes"],
    },
    {
      key: "t-vt-10",
      title: "Motifs & Symbolism in Chapters 1-5",
      text: "Fitzgerald contrasts West Egg new money with East Egg old wealth. At the end of Daisy's dock burns the green light—representing Gatsby's idealized yearning and the elusive American Dream. Also note the Valley of Ashes and eyes of Dr. T.J. Eckleburg.",
      ts: day(10, 15, 13, 30),
      course: "english",
      tags: ["course/english", "kind/notes"],
    },
    {
      key: "t-vt-11",
      title: "Close Reading: Act V Scene 1 Soliloquy",
      text: "Lady Macbeth sleepwalks carrying a taper, frantically rubbing her hands: 'Out, damned spot! out, I say!' Prose replaces blank verse, signaling fractured psyche and overwhelming guilt over Duncan's murder. Contrast with Act II 'A little water clears us of this deed.'",
      ts: day(11, 17, 13, 25),
      course: "english",
      tags: ["course/english"],
    },
    {
      key: "t-vt-12",
      title: "Persuasive Appeals Advertisement Workshop",
      text: "Analyze three magazine ads for ethos (credibility/expert endorsement), pathos (emotional pull, nostalgia, fear), and logos (statistics, cost comparisons). Identify target demographic and logical fallacies such as bandwagon or false dilemma.",
      ts: day(9, 17, 13, 50),
      course: "english",
      tags: ["kind/handout"],
    },
    {
      key: "t-vt-13",
      title: "Les Temps du Passé: Récit et Description",
      text: "Français III. Passé composé pour les actions ponctuelles et achevées (auxiliaire avoir ou être — DR MRS VANDERTRAMP: devenir, revenir, monter, rester, sortir, venir, aller, naître, descendre, entrer, rentrer, tomber, retourner, arriver, mourir, partir). Imparfait pour le décor, les habitudes et les descriptions.",
      ts: day(9, 25, 12, 15),
      course: "french",
      tags: ["course/french", "kind/handout"],
    },
    {
      key: "t-vt-14",
      title: "Le Petit Prince — Chapitre XXI (Le Renard)",
      text: "Extrait: 'On ne voit bien qu'avec le coeur. L'essentiel est invisible pour les yeux.' Que signifie 'apprivoiser'? Créer des liens. Tu deviens responsable pour toujours de ce que tu as apprivoisé. Questions de réflexion.",
      ts: day(10, 29, 12, 30),
      course: "french",
      tags: ["course/french"],
    },
    {
      key: "t-vt-15",
      title: "Lecture Culturelle: Gastronomie Lyonnaise",
      text: "Lyon est surnommée la capitale mondiale de la gastronomie. Les 'bouchons' traditionnels servent des quenelles de brochet, la salade lyonnaise et la tarte aux pralines roses. Le confluent du Rhône et de la Saône.",
      ts: day(11, 13, 12, 10),
      course: "french",
      tags: ["kind/handout"],
    },
    {
      key: "t-vt-16",
      title: "Divide-and-Conquer Sorting Trace",
      text: "AP CS Unit 7. MergeSort recursively splits array [38, 27, 43, 3, 9, 82, 10] in halves until subarrays of size 1, then merges sorted halves in O(n) per level. Total time O(n log n) worst case; requires O(n) auxiliary space.",
      ts: day(11, 19, 14, 30),
      course: "compsci",
      tags: ["course/compsci", "kind/notes"],
    },
    {
      key: "t-vt-17",
      title: "Inheritance, Abstract Classes & Dynamic Dispatch",
      text: "Java OOP hierarchy: Shape (abstract) -> Circle, Rectangle. Subclass overrides area() and toString(). Polymorphic array Shape[] figs calls runtime subclass method. super() must be first line in constructor.",
      ts: day(10, 27, 14, 15),
      course: "compsci",
      tags: ["course/compsci"],
    },
    {
      key: "t-vt-18",
      title: "Circular Motion on Inclined Roadways",
      text: "Honors Physics. A race car rounds a frictionless banked curve of radius R = 85 m banked at theta = 22 deg. Horizontal component of normal force N sin(theta) provides centripetal force m v^2 / R. Design speed v = sqrt(R g tan(theta)).",
      ts: day(10, 22, 10, 40),
      course: "physics",
      tags: ["course/physics", "kind/homework"],
    },
    {
      key: "t-vt-19",
      title: "Linear Momentum & Collision Problems",
      text: "p = m v. Total momentum conserved in isolated system. Elastic collisions conserve both momentum and kinetic energy; perfectly inelastic collisions stick together (m1v1 + m2v2 = (m1+m2)vf). Problem 3: 1400 kg sedan rear-ends stopped 2100 kg SUV.",
      ts: day(11, 6, 10, 20),
      course: "physics",
      tags: ["course/physics"],
    },
    {
      key: "t-vt-20",
      title: "Wave Interference & Young's Experiment",
      text: "Coherent light passing through two narrow slits separated by d produces alternating bright and dark fringes on screen distance L away. Constructive interference: d sin(theta) = m lambda. Destructive: (m + 1/2) lambda.",
      ts: day(12, 2, 10, 35),
      course: "physics",
      tags: ["kind/notes"],
    },

    // --- GROUP 2: loose-time (15 targets) ---
    {
      key: "t-lt-01",
      title: "Chemistry Laboratory Safety Agreement",
      text: "Westview High School Science Dept. Goggles required whenever heating or handling acids/bases. Locate eyewash station, safety shower, and fire blanket. Never pipette by mouth. Tie back long hair. Student & guardian signature required before Lab 1.",
      ts: day(9, 3, 9, 15),
      course: "chemistry",
      tags: ["course/chemistry", "kind/handout"],
    },
    {
      key: "t-lt-02",
      title: "Pre-Lab: Vinegar Titration Calculations",
      text: "Before entering lab: write balanced equation HC2H3O2 + NaOH -> NaC2H3O2 + H2O. Phenolphthalein indicator turns faint pink at endpoint around pH 8.3. Rinse burette with titrant before filling.",
      ts: day(11, 3, 18, 20),
      course: "chemistry",
      tags: ["course/chemistry", "kind/lab"],
      links: [{ to: "asgn-chem-titr", label: "for" }],
    },
    {
      key: "t-lt-03",
      title: "Quiz 3B: Polynomial Zeros & End Behavior",
      text: "Find all real and complex roots of P(x) = x^3 - 4x^2 + x + 6 using Rational Root Theorem and synthetic division. Sketch graph labeling multiplicity and y-intercept. No graphing calculator.",
      ts: day(10, 14, 9, 45),
      course: "precalc",
      tags: ["course/precalc", "kind/quiz"],
    },
    {
      key: "t-lt-04",
      title: "Introduction to Polar Coordinates (r, theta)",
      text: "Convert rectangular (x, y) to polar: r = sqrt(x^2 + y^2), tan(theta) = y/x. Plot rose curves r = 3 cos(2theta) and cardioids r = 2 + 2 sin(theta) on polar grid.",
      ts: day(12, 1, 9, 25),
      course: "precalc",
      tags: ["course/precalc", "kind/handout"],
    },
    {
      key: "t-lt-05",
      title: "Federalist No. 10 vs Brutus No. 1 Chart",
      text: "Madison argues a large republic controls the mischief of factions; Anti-Federalist Brutus warns a distant central government will swallow state autonomy and threaten individual liberty without a Bill of Rights.",
      ts: day(9, 24, 11, 30),
      course: "ushistory",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t-lt-06",
      title: "New Deal Relief, Recovery & Reform Matrix",
      text: "Compare CCC, WPA, AAA, TVA, FDIC, SEC, and Social Security Act. Categorize each agency under Relief, Recovery, or Reform and note constitutional challenges by the Supreme Court.",
      ts: day(11, 23, 11, 20),
      course: "ushistory",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t-lt-07",
      title: "Summer Reading Reflection Prompt",
      text: "Junior English opening diagnostic. Choose one pivotal scene from your summer reading novel and explain in two well-developed paragraphs how setting shapes the protagonist's decision.",
      ts: day(9, 4, 13, 15),
      course: "english",
      tags: ["course/english"],
    },
    {
      key: "t-lt-08",
      title: "Scansion & Poetic Meter Practice",
      text: "Mark stressed (/) and unstressed (u) syllables in excerpts from Shakespeare sonnets and Robert Frost. Identify iambic pentameter, trochaic tetrameter, caesura, and enjambment.",
      ts: day(11, 12, 13, 40),
      course: "english",
      tags: ["course/english", "kind/homework"],
    },
    {
      key: "t-lt-09",
      title: "La Toussaint en France — Lecture",
      text: "Le 1er novembre, jour férié en France, les familles visitent les cimetières et déposent des chrysanthèmes sur les tombes. Comparaison avec Halloween aux États-Unis et le Día de los Muertos.",
      ts: day(10, 30, 12, 20),
      course: "french",
      tags: ["course/french", "kind/handout"],
    },
    {
      key: "t-lt-10",
      title: "Expressions Déclenchant le Subjonctif",
      text: "WEIRDO: Wishes (vouloir que), Emotions (être content que), Impersonal (il faut que, il est important que), Recommendations, Doubt (douter que), Ojalá/Conjunctions (bien que, avant que, pour que). Irregular stems: sois, aie, fasse, aille, sache.",
      ts: day(12, 3, 12, 15),
      course: "french",
      tags: ["course/french", "kind/notes"],
    },
    {
      key: "t-lt-11",
      title: "Binary, Octal & Hexadecimal Conversions",
      text: "Convert 10110110_2 to decimal and hex (0xB6). Two's complement 8-bit signed integer range -128 to 127. Overflow examples when adding 01111111 + 00000001.",
      ts: day(9, 16, 14, 10),
      course: "compsci",
      tags: ["course/compsci", "kind/homework"],
    },
    {
      key: "t-lt-12",
      title: "Quiz 6: Tracing Recursive Methods",
      text: "Trace mystery(5) and count base-case hits. Identify infinite recursion bug when parameter never reaches n <= 1. Draw call stack frames for fib(4).",
      ts: day(12, 4, 14, 25),
      course: "compsci",
      tags: ["course/compsci", "kind/quiz"],
    },
    {
      key: "t-lt-13",
      title: "Horizontal Launch & Cliff Trajectory Problems",
      text: "A stone is kicked horizontally at 14 m/s off a 45 m cliff. Calculate time of flight t = sqrt(2h/g), horizontal range x, and impact velocity vector magnitude and angle.",
      ts: day(9, 25, 10, 45),
      course: "physics",
      tags: ["course/physics", "kind/homework"],
    },
    {
      key: "t-lt-14",
      title: "Semester 1 Physics Review Packet",
      text: "Comprehensive practice covering Units 1-6: 1D/2D kinematics, Newton's laws, circular motion, work-energy theorem, impulse-momentum, and SHM. Show all free-body diagrams and units.",
      ts: day(12, 11, 10, 50),
      course: "physics",
      tags: ["course/physics", "kind/handout"],
    },
    {
      key: "t-lt-15",
      title: "PSAT/NMSQT Test Day Room & Calculator Notice",
      text: "Wednesday Oct 14. Report to Room 312 by 7:55 AM with two #2 pencils, student ID, and approved graphing calculator. Phones collected in bin before Section 1.",
      ts: day(10, 7, 15, 0),
      tags: ["topic/college"],
    },

    // --- GROUP 3: contextual-link (15 targets — sparse/generic OCR, grounded via links) ---
    {
      key: "t-cl-01",
      title: "Lab Data Sheet",
      text: "Trial 1: flask 88.42 g, +condensate 89.11 g, T=99.4 C, P=754 torr, V=262 mL. Trial 2: 88.42 g -> 89.08 g, T=99.6 C. M = mRT/PV approx 72.1 g/mol.",
      ts: day(10, 15, 14, 5),
      links: [{ to: "asgn-chem-lab4", label: "for" }],
    },
    {
      key: "t-cl-02",
      title: "Trial Measurements",
      text: "L=0.30m: 10T=11.0s | L=0.50m: 10T=14.2s | L=0.75m: 10T=17.4s | L=1.00m: 10T=20.1s | L=1.20m: 10T=22.0s. Slope of T^2 vs L = 4.04 s^2/m -> g = 9.77.",
      ts: day(11, 11, 10, 55),
      links: [{ to: "asgn-phys-pendulum", label: "for" }],
    },
    {
      key: "t-cl-03",
      title: "Essay Outline Notes",
      text: "Thesis: mixed success—strong federal regulation of trusts/food, weak on civil rights. Body 1: Doc A, C, F (economic/consumer). Body 2: Doc B, E (labor/suffrage). Body 3: Doc D, G (limits, Jim Crow). Outside ev: Sherman/Clayton, NAACP.",
      ts: day(11, 7, 19, 30),
      links: [{ to: "asgn-hist-dbq", label: "for" }],
    },
    {
      key: "t-cl-04",
      title: "Grading Sheet",
      text: "Thesis & Line of Reasoning (20 pts). Textual Evidence & Quote Integration (30 pts). Commentary & Literary Devices (30 pts). Mechanics & MLA Format (20 pts). Late penalty -10% per school day.",
      ts: day(10, 19, 13, 20),
      links: [{ to: "asgn-eng-gatsby", label: "rubric" }],
    },
    {
      key: "t-cl-05",
      title: "Review Sheet",
      text: "1. Simplify (1 - cos^2 x)/sin x. 2. Verify sec x - cos x = sin x tan x. 3. Solve 2 sin^2 x - sin x - 1 = 0 on [0, 2pi). 4. Find exact cos(105 deg). 5. Prove sin(2x) = 2 sin x cos x.",
      ts: day(11, 18, 16, 40),
      links: [{ to: "asgn-precalc-u5", label: "for" }],
    },
    {
      key: "t-cl-06",
      title: "Scratch Code Page",
      text: "for (int i = memberList.size() - 1; i >= 0; i--) { MemberInfo m = memberList.get(i); if (m.getGradYear() <= year) { if (m.inGoodStanding()) out.add(m); memberList.remove(i); } } // loop backwards so remove doesnt skip!",
      ts: day(12, 2, 16, 15),
      links: [{ to: "asgn-cs-frq3", label: "for" }],
    },
    {
      key: "t-cl-07",
      title: "Index Card Notes",
      text: "Montréal - Québec - fleuve Saint-Laurent - Vieux-Port - métro souterrain - poutine / bagels - Festival de Jazz - bilingue - hiver rigoureux.",
      ts: day(11, 17, 20, 10),
      links: [{ to: "asgn-fr-oral", label: "for" }],
    },
    {
      key: "t-cl-08",
      title: "Parent Consent & Emergency Form",
      text: "Student Name: ________ Emergency Phone: ________ Allergies/Meds: ________ I grant permission for my student to travel by district bus to the Saturday off-campus event and authorize emergency care.",
      ts: day(11, 5, 19, 5),
      links: [{ to: "mail-robotics-trip", label: "attachment" }],
    },
    {
      key: "t-cl-09",
      title: "Alternate Quiz Form B",
      text: "1. Balance Fe2O3 + CO -> Fe + CO2. 2. Grams of Fe from 18.5 g Fe2O3 with excess CO. 3. Theoretical yield if 11.2 g Fe recovered -> percent yield.",
      ts: day(9, 24, 13, 5),
      links: [{ to: "mail-chem-makeup", label: "attachment" }],
    },
    {
      key: "t-cl-10",
      title: "Spring Planning Checklist",
      text: "[ ] Register for March or May SAT [ ] Request two junior teacher recommendations by May 1 [ ] Draft activity resume [ ] Build balanced list of 8-10 schools [ ] Schedule summer tour.",
      ts: day(10, 15, 18, 0),
      links: [{ to: "mail-counselor-jr", label: "attachment" }],
    },
    {
      key: "t-cl-11",
      title: "December Workout Calendar",
      text: "Mon: 300m repeats + core (turf). Tue: Olympic lifts + plyos (weight room). Wed: tempo 200s. Thu: mobility + hurdle drills. Fri: relay handoffs. Bring spikes and water.",
      ts: day(11, 21, 11, 0),
      links: [{ to: "mail-track-winter", label: "attachment" }],
    },
    {
      key: "t-cl-12",
      title: "Worked Answers",
      text: "1) c = sqrt(49 + 64 - 112 cos 42) = 5.46. 2) cos A = (81 + 100 - 49)/180 = 0.733 -> A = 42.8 deg. 3) Area = 1/2 (12)(9) sin 110 = 50.7. 4) Bearing 218 deg.",
      ts: day(11, 4, 17, 25),
      links: [{ to: "comp-law-cosines", label: "answer-key" }],
    },
    {
      key: "t-cl-13",
      title: "Teacher Comment Slip",
      text: "Strong hook and clear analysis of the author's tone shift in para 3. Watch passive voice in conclusion and cite line numbers. Score: 92/100.",
      ts: day(9, 29, 14, 0),
      links: [{ to: "comp-rhet-draft", label: "feedback-for" }],
    },
    {
      key: "t-cl-14",
      title: "Experimental Procedure",
      text: "Clamp low-friction pulley to ring stand. Hang m1 = 100 g and m2 = 120 g over light string. Release from rest 1.2 m above floor; record fall time with photogate for five mass differences.",
      ts: day(10, 6, 10, 15),
      links: [
        { to: "asgn-phys-atwood", label: "for" },
        { to: "comp-atwood-data", label: "procedure-for" },
      ],
    },
    {
      key: "t-cl-15",
      title: "Liste de Vocabulaire",
      text: "l'environnement (m), le recyclage, gaspiller (to waste), durable (sustainable), les énergies renouvelables, la sécheresse (drought), protéger, réduire l'empreinte carbone.",
      ts: day(11, 20, 12, 35),
      links: [{ to: "comp-fr-ch6", label: "companion" }],
    },

    // Companion nodes for contextual-link targets
    {
      key: "comp-law-cosines",
      title: "Law of Cosines Practice Worksheet",
      text: "Pre-Calc Ch 6. Solve oblique triangles SAS and SSS using c^2 = a^2 + b^2 - 2ab cos C. Four problems including navigation bearing word problem.",
      ts: day(11, 3, 9, 40),
      course: "precalc",
      tags: ["course/precalc", "kind/homework"],
    },
    {
      key: "comp-rhet-draft",
      title: "Rhetorical Analysis Draft — Letter from Birmingham Jail",
      text: "Draft essay analyzing Dr. King's use of antithesis, biblical allusion, and measured urgency in responding to the clergymen's statement.",
      ts: day(9, 22, 21, 10),
      course: "english",
      tags: ["course/english"],
    },
    {
      key: "comp-atwood-data",
      title: "Atwood Machine Timing Data",
      text: "m1=100g m2=120g t=1.64s a_exp=0.89 m/s^2 (theory 0.89). m1=100g m2=150g t=1.12s a_exp=1.91 m/s^2.",
      ts: day(10, 7, 10, 40),
      course: "physics",
      tags: ["course/physics", "kind/lab"],
      links: [{ to: "asgn-phys-atwood", label: "for" }],
    },
    {
      key: "comp-fr-ch6",
      title: "Chapitre 6 Lecture: Villes Vertes en Europe",
      text: "Article sur les pistes cyclables à Strasbourg et les jardins partagés à Paris pour lutter contre la pollution urbaine.",
      ts: day(11, 19, 12, 10),
      course: "french",
      tags: ["course/french", "kind/handout"],
    },

    // --- GROUP 4: markup-ink (12 targets) ---
    {
      key: "t-mi-01",
      title: "Inverse Trig Functions Homework",
      text: "Evaluate arcsin(-1/2), arccos(0), arctan(-sqrt(3)). Simplify sin(arccos(3/5)). Problem 7: domain restriction of cos(arcsin(2x - 1)).",
      ts: day(10, 28, 17, 10),
      course: "precalc",
      tags: ["course/precalc", "kind/homework"],
      ink: ["ask Mr Okafor about #7 before quiz", "circle domain [-1,1]"],
    },
    {
      key: "t-mi-02",
      title: "Unit 2 Solutions & Concentration Quiz",
      text: "Molarity M = mol/L, dilution M1V1 = M2V2, net ionic equations for precipitation of AgCl and BaSO4. Five short-response problems.",
      ts: day(10, 2, 9, 30),
      course: "chemistry",
      tags: ["course/chemistry", "kind/quiz"],
      ink: ["41/50 - redo molarity part", "missed dilution units mL->L"],
    },
    {
      key: "t-mi-03",
      title: "Civil War Turning Points Lecture Notes",
      text: "Antietam (Sept 1862) -> Emancipation Proclamation shifts war aims and deters British recognition. Gettysburg & Vicksburg (July 1863). Sherman's March to the Sea & total war.",
      ts: day(10, 13, 11, 25),
      course: "ushistory",
      tags: ["course/ushistory", "kind/notes"],
      ink: ["STAR: definitely on Friday's essay", "connect Antietam to diplomacy"],
    },
    {
      key: "t-mi-04",
      title: "Vertical Free-Fall Kinematics Problems",
      text: "Ball thrown straight up at 18 m/s from balcony 12 m high. Find max height, time to apex, and velocity when passing balcony on way down.",
      ts: day(9, 18, 10, 35),
      course: "physics",
      tags: ["course/physics", "kind/homework"],
      ink: ["forgot negative sign on gravity -9.8!!", "recheck #4"],
    },
    {
      key: "t-mi-05",
      title: "Macbeth Act I Scene 7 Passage",
      text: "'If it were done when 'tis done, then 'twere well / It were done quickly...' Macbeth weighs hospitality, Duncan's virtues, and 'Vaulting ambition, which o'erleaps itself.'",
      ts: day(11, 5, 13, 30),
      course: "english",
      tags: ["course/english", "kind/handout"],
      ink: ["use this quote for thesis paragraph", "highlight vaulting ambition"],
    },
    {
      key: "t-mi-06",
      title: "Exercices: Accord du Participe Passé",
      text: "Complétez avec le bon auxiliaire et accordez si nécessaire: Elle est allée, nous sommes partis, les lettres qu'elle a écrites, ils se sont lavé les mains.",
      ts: day(10, 1, 12, 25),
      course: "french",
      tags: ["course/french", "kind/homework"],
      ink: ["memorize avoir vs etre exceptions", "direct object before avoir agrees!"],
    },
    {
      key: "t-mi-07",
      title: "Nested Loops & 2D Array Traversal",
      text: "Row-major vs column-major iteration over int[][] grid. Find max element in each column and sum main diagonal elements.",
      ts: day(11, 6, 14, 20),
      course: "compsci",
      tags: ["course/compsci", "kind/homework"],
      ink: ["off-by-one bug on line 4", "use grid[0].length for cols"],
    },
    {
      key: "t-mi-08",
      title: "Periodic Table Trends Summary",
      text: "Atomic radius increases down a group and decreases across a period (greater Zeff). Ionization energy and electronegativity follow opposite pattern due to valence shell attraction.",
      ts: day(9, 29, 9, 20),
      course: "chemistry",
      tags: ["course/chemistry", "kind/notes"],
      ink: ["electronegativity goes up and right -> F is highest"],
    },
    {
      key: "t-mi-09",
      title: "Logarithmic Equations Problem Set",
      text: "Solve log2(x) + log2(x - 3) = 2. Check for extraneous solutions. Expand ln(a^3 * sqrt(b) / c^2). Compound interest continuous formula A = P e^(rt).",
      ts: day(10, 6, 16, 45),
      course: "precalc",
      tags: ["course/precalc", "kind/homework"],
      ink: ["skip #12 and #14 per class announcement"],
    },
    {
      key: "t-mi-10",
      title: "Gilded Age Industrialists Handout",
      text: "Vertical integration in Carnegie Steel vs horizontal consolidation in Rockefeller's Standard Oil Trust. Robber barons vs captains of industry debate; Gospel of Wealth excerpt.",
      ts: day(10, 26, 11, 15),
      course: "ushistory",
      tags: ["course/ushistory", "kind/handout"],
      ink: ["compare Carnegie vs Rockefeller", "vertical vs horizontal!"],
    },
    {
      key: "t-mi-11",
      title: "Inclined Plane Free-Body Diagrams",
      text: "Block of mass m rests on ramp tilted at angle theta. Decompose weight mg into parallel component mg sin(theta) down slope and perpendicular component mg cos(theta). Static friction f_s <= mu_s N.",
      ts: day(10, 12, 10, 30),
      course: "physics",
      tags: ["course/physics", "kind/notes"],
      ink: ["normal force is mg cos theta on ramp"],
    },
    {
      key: "t-mi-12",
      title: "SAT Math Quick Geometry Reference",
      text: "Area of circle, sector arc length, volume of cylinder/cone/sphere. Right triangle ratios: 45-45-90 (x, x, x sqrt2) and 30-60-90 (x, x sqrt3, 2x). Quadratic formula and discriminant.",
      ts: day(10, 9, 18, 30),
      tags: ["topic/college"],
      ink: ["review special right triangles 30-60-90"],
    },

    // --- GROUP 5: board-active (10 targets, pinned at:board:home) ---
    {
      key: "t-ba-01",
      title: "Physics Semester 1 Equation Sheet",
      text: "Kinematics: v = v0 + at, x = v0t + 1/2 at^2, v^2 = v0^2 + 2ax. Forces: F=ma, f=mu N, Fc=mv^2/r. Energy: K=1/2 mv^2, Ug=mgh, Us=1/2 kx^2. Momentum: J=Fdt=dp. SHM: T=2pi sqrt(m/k), T=2pi sqrt(L/g).",
      ts: day(12, 12, 15, 10),
      course: "physics",
      tags: ["course/physics", "kind/handout"],
      boardPos: "120,80",
    },
    {
      key: "t-ba-02",
      title: "Subjonctif vs Indicatif Quick Guide",
      text: "Rappel final: penser que / croire que (affirmatif) -> indicatif; ne pas penser que / il faut que / bien que -> subjonctif. Terminaisons: -e, -es, -e, -ions, -iez, -ent.",
      ts: day(12, 11, 16, 0),
      course: "french",
      tags: ["course/french", "kind/handout"],
      boardPos: "380,80",
    },
    {
      key: "t-ba-03",
      title: "Common Polyatomic Ions & Solubility Rules",
      text: "NO3- nitrate, SO4 2- sulfate, CO3 2- carbonate, PO4 3- phosphate, NH4+ ammonium, OH- hydroxide, C2H3O2- acetate, CrO4 2- chromate. Always soluble: Group 1, NH4+, NO3-, C2H3O2-.",
      ts: day(9, 10, 9, 20),
      course: "chemistry",
      tags: ["course/chemistry", "kind/handout"],
      boardPos: "640,80",
    },
    {
      key: "t-ba-04",
      title: "Final Comparative Essay Outline",
      text: "Comparing moral disillusionment in The Great Gatsby and Macbeth. Intro hook, comparative thesis, 3 thematic body sections (ambition, facade vs reality, downfall), conclusion.",
      ts: day(12, 13, 19, 45),
      course: "english",
      tags: ["course/english", "kind/notes"],
      boardPos: "120,300",
    },
    {
      key: "t-ba-05",
      title: "Trigonometric Identities Reference Card",
      text: "sin^2 + cos^2 = 1, 1 + tan^2 = sec^2, 1 + cot^2 = csc^2. Sum/diff: sin(a+-b) = sin a cos b +- cos a sin b. Double angle: cos(2x) = cos^2 x - sin^2 x = 2cos^2 x - 1.",
      ts: day(11, 15, 14, 0),
      course: "precalc",
      tags: ["course/precalc", "kind/handout"],
      boardPos: "380,300",
    },
    {
      key: "t-ba-06",
      title: "US History Fall Chronology Review",
      text: "1787 Constitution -> 1803 Louisiana Purchase -> 1820 Missouri Compromise -> 1848 Seneca Falls -> 1861 Civil War -> 1877 End of Reconstruction -> 1898 Spanish-American War -> 1917 WWI -> 1929 Crash -> 1933 New Deal.",
      ts: day(12, 12, 18, 20),
      course: "ushistory",
      tags: ["course/ushistory", "kind/handout"],
      boardPos: "640,300",
    },
    {
      key: "t-ba-07",
      title: "AP CS Java Quick Reference Subset",
      text: "String: length(), substring(from, to), indexOf(str), compareTo(other). ArrayList<E>: size(), add(obj), add(i, obj), get(i), set(i, obj), remove(i). Math: abs, pow, sqrt, random.",
      ts: day(10, 18, 14, 30),
      course: "compsci",
      tags: ["course/compsci", "kind/handout"],
      boardPos: "900,80",
    },
    {
      key: "t-ba-08",
      title: "Fall Semester Finals Bell Schedule",
      text: "Mon Dec 14: Period 1 (8:00-9:45), Period 2 (10:15-12:00). Tue Dec 15: Period 3 & 4. Wed Dec 16: Period 5 & 6. Thu Dec 17: Period 7 & Makeups. Early dismissal 12:10 daily.",
      ts: day(12, 7, 8, 15),
      tags: ["kind/handout"],
      boardPos: "900,300",
    },
    {
      key: "t-ba-09",
      title: "Robot Drivebase Wiring Pinout",
      text: "roboRIO PWM 0-1 left/right SparkMAX motor controllers, CAN ID 10-13 swerve steer, DIO 0 limit switch, PDP 40A breakers slots 0-3, 12V radio power module.",
      ts: day(11, 29, 17, 15),
      tags: ["topic/robotics", "kind/notes"],
      boardPos: "120,520",
    },
    {
      key: "t-ba-10",
      title: "Junior SAT Prep Weekly Calendar",
      text: "Jan-Mar study blocks: 20 min Khan reading Tue/Thu, timed math section Saturdays 9 AM, full Bluebook practice tests Jan 16, Feb 6, Feb 27 before March 13 SAT.",
      ts: day(12, 9, 20, 0),
      tags: ["topic/college"],
      boardPos: "380,520",
    },

    // --- GROUP 6: noisy-ocr (13 targets — heavily degraded photocopy/handwriting OCR) ---
    {
      key: "t-no-01",
      title: "Lirniting Reactant & Pcrcent Yie1d Wksht",
      text: "2 A1 + 3 C12 -> 2 A1C13. Givcn 12.5 g a1urninurn and 38.0 g ch1orinc gas: convcrt both to rno1cs, find 1irniting rcactant, ca1cu1ate thcorctica1 yic1d and excess rcactant 1eft ovcr.",
      ts: day(9, 21, 9, 40),
      course: "chemistry",
      tags: ["course/chemistry", "kind/homework"],
    },
    {
      key: "t-no-02",
      title: "Hcss's Law Enth01py N0tes",
      text: "dH_rxn = surn dH_f(pr0ducts) - surn dH_f(rcactants). F1ipping rcaction changcs sign of dH; rnu1tip1ying cocfficients sca1es dH. Examp1e: C(gr) + 1/2 O2 -> CO via CO2 steps.",
      ts: day(11, 13, 9, 30),
      course: "chemistry",
      tags: ["kind/notes"],
    },
    {
      key: "t-no-03",
      title: "Rationa1 Funct1ons & Asyrnpt0tes",
      text: "f(x) = (2x^2 - 8)/(x^2 - x - 6). Fact0r nurn & dcnorn: ho1e at x=2, vertica1 asyrnptote x=-3, h0rizonta1 asyrnptote y=2. Chcck x-intcrccpts and sign chart.",
      ts: day(10, 16, 9, 55),
      course: "precalc",
      tags: ["course/precalc", "kind/homework"],
    },
    {
      key: "t-no-04",
      title: "Matrlces Deterrninant & Invcrse Dri11",
      text: "For 2x2 rnatrix [[a,b],[c,d]], det(A) = ad - bc. If det != 0, A^-1 = (1/det) * [[d,-b],[-c,a]]. So1vc 2x2 1incar systcrn AX = B using invcrse rnatrix.",
      ts: day(12, 8, 9, 35),
      course: "precalc",
      tags: ["course/precalc"],
    },
    {
      key: "t-no-05",
      title: "C0nstitutiona1 C0nvention Cornprornises",
      text: "Phi1adc1phia 1787. Virginia P1an (popu1ation-based) vs Ncw Jcrscy P1an (equa1 statc votc) -> Grcat Cornprornise (bicarnCra1 Congrcss: House & Scnatc). Threc-Fifths Cornprornise & s1avc tradc c1ausc.",
      ts: day(9, 18, 11, 15),
      course: "ushistory",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t-no-06",
      title: "WWI Trcaty of Vcrsa11les & Lcague Notes",
      text: "Wi1son's Fourtecn P0ints vs A11icd rcparations & War Gui1t C1ause (Artic1e 231). Scnator Hcnry Cabot Lodgc and Ircconci1ab1cs opp0scd Artic1e X; US Scnatc rcjcctcd ratificati0n.",
      ts: day(11, 16, 11, 30),
      course: "ushistory",
      tags: ["kind/notes"],
    },
    {
      key: "t-no-07",
      title: "Thc Th1ngs Thcy Carricd Charactcr Chart",
      text: "Tirn O'Bricn - physical & crnotiona1 wcights in Victnarn. Ltc. Jlrnmy Cross (1cttcrs frorn Martha), Rat Ki1cy (cornic books & rnedica1 kit), N0rrnan Bowkcr, K1owa (New Tcstarnent & rn0ccasins).",
      ts: day(12, 2, 13, 20),
      course: "english",
      tags: ["course/english", "kind/handout"],
    },
    {
      key: "t-no-08",
      title: "Sernico1on & Co1on Grarnrnar Dri11",
      text: "J0in two indepcndcnt c1auscs w/o coordinating c0njunct1on using sernico1on; usc c01on aftcr cornplcte c1ausc to intr0duce 1ist or exp1anation. Fix cornrna sp1ices in scntcnces 1-12.",
      ts: day(9, 15, 13, 35),
      course: "english",
      tags: ["course/english", "kind/homework"],
    },
    {
      key: "t-no-09",
      title: "L'Irnparfa1t — Quand J'ctais Pctit",
      text: "Stcrn frorn nous prcscnt + -ais, -ais, -ait, -ions, -iez, -aient (ctre -> ct-). Dccris tcs vacanccs d'cnfance: jc jouais au foot, n0us a11ions a 1a p1agc chaquc ctc.",
      ts: day(9, 22, 12, 25),
      course: "french",
      tags: ["course/french", "kind/homework"],
    },
    {
      key: "t-no-10",
      title: "Dakar & 1e Sencga1 — Cornprchension",
      text: "L'i1e dc Gorce au 1argc dc Dakar, 1a Maison dcs Esc1aves, 1a rnusique rnba1ax, ct 1c p1at nati0na1 thicboudicnnc (riz au poiss0n). Lc francais ct 1e wo1of.",
      ts: day(10, 20, 12, 30),
      course: "french",
      tags: ["kind/handout"],
    },
    {
      key: "t-no-11",
      title: "De M0rgan's Laws & B0o1ean Truth Tab1cs",
      text: "!(A && B) == (!A || !B) and !(A || B) == (!A && !B). Short-circuit eva1uation prcvcnts Nu11PointcrExccption when chccking str != nu11 && str.1ength() > 0.",
      ts: day(10, 2, 14, 15),
      course: "compsci",
      tags: ["course/compsci", "kind/handout"],
    },
    {
      key: "t-no-12",
      title: "B1nary Scarch vs Lincar Scarch Tracc",
      text: "Lincar scarch chccks O(n) itcrns. Binary scarch rcquircs s0rtcd array: mid = (1ow + high)/2, ha1vcs intcrva1 cach stcp -> O(1og2 n). Tracc targct 42 in 16-e1cmcnt array.",
      ts: day(11, 12, 14, 30),
      course: "compsci",
      tags: ["course/compsci", "kind/notes"],
    },
    {
      key: "t-no-13",
      title: "R011er Coastcr Energy C0nscrvation",
      text: "Cart rnass 350 kg starts frorn rcst at h=28 rn. Find spccd at b0ttorn (h=0) and t0p of 1oop (h=16 rn) ignoring friction: rn g h_i = rn g h_f + 1/2 rn v^2. Part B: work donc by br0kcs.",
      ts: day(10, 29, 10, 25),
      course: "physics",
      tags: ["course/physics", "kind/homework"],
    },

    // --- GROUP 7: followup (15 targets + their anchor/previous companion scans) ---
    // 1. Anchor: titration procedure -> Target: titration data & calc
    {
      key: "anc-fu-01",
      title: "Vinegar Titration Lab Procedure",
      text: "Pipette 10.0 mL vinegar into Erlenmeyer flask, add 25 mL DI water and 3 drops phenolphthalein. Titrate slowly with 0.105 M NaOH until faint pink persists 30 seconds. Repeat 3 trials.",
      ts: day(11, 4, 9, 10),
      course: "chemistry",
      tags: ["course/chemistry", "kind/lab"],
      links: [{ to: "asgn-chem-titr", label: "for" }],
    },
    {
      key: "t-fu-01",
      title: "Titration Lab Results & Calculations",
      text: "Trial 1: V_NaOH = 24.6 mL. Trial 2: 24.3 mL. Trial 3: 24.5 mL. Avg = 24.47 mL -> 0.00257 mol NaOH -> 0.257 M acetic acid -> 1.54% (diluted 1:3) => 4.62% original vinegar.",
      ts: day(11, 4, 10, 20),
      course: "chemistry",
      tags: ["course/chemistry", "kind/lab"],
      links: [
        { to: "anc-fu-01", label: "data-for" },
        { to: "asgn-chem-titr", label: "for" },
      ],
    },
    // 2. Anchor: Precalc Unit 4 practice test -> Target: answer key
    {
      key: "anc-fu-02",
      title: "Pre-Calc Unit 4 Practice Test (Trig Graphs)",
      text: "12 questions covering amplitude, period, phase shift of y = -3 sin(2x - pi/2) + 1, tangent asymptotes, and sinusoidal ferris wheel modeling.",
      ts: day(10, 29, 9, 30),
      course: "precalc",
      tags: ["course/precalc", "kind/test"],
    },
    {
      key: "t-fu-02",
      title: "Unit 4 Practice Test Solutions Key",
      text: "1) Amp=3, Per=pi, Shift=pi/4 right, Midline y=1. 2) Asymptotes x = pi/4 + k*pi/2. 3) Ferris wheel h(t) = 25 - 22 cos(pi t / 15). 4) Max at t=15 s.",
      ts: day(10, 30, 15, 20),
      course: "precalc",
      tags: ["course/precalc"],
      links: [{ to: "anc-fu-02", label: "answer-key" }],
    },
    // 3. Anchor: Reconstruction notes p.1 -> Target: p.2
    {
      key: "anc-fu-03",
      title: "Reconstruction Era Notes (Page 1)",
      text: "Lincoln's 10% Plan vs Wade-Davis Bill. Andrew Johnson clashes with Radical Republicans. 13th Amendment abolishes slavery, 14th grants birthright citizenship & equal protection, 15th voting rights.",
      ts: day(10, 20, 11, 10),
      course: "ushistory",
      tags: ["course/ushistory", "kind/notes"],
    },
    {
      key: "t-fu-03",
      title: "Reconstruction Era Notes (Continued)",
      text: "Freedmen's Bureau schools, sharecropping & crop-lien cycle of debt. Black Codes and rise of KKK; Enforcement Acts. Compromise of 1877 withdraws federal troops -> Redeemer governments & Jim Crow.",
      ts: day(10, 20, 11, 45),
      course: "ushistory",
      tags: ["course/ushistory", "kind/notes"],
      links: [{ to: "anc-fu-03", label: "follows" }],
    },
    // 4. Anchor: Gatsby rough draft -> Target: peer review sheet
    {
      key: "anc-fu-04",
      title: "The Great Gatsby Essay — Rough Draft",
      text: "Working title: Chasing the Green Light. Draft paragraphs 1-4 examining Gatsby's self-invention as James Gatz and Daisy's voice 'full of money'.",
      ts: day(10, 24, 20, 30),
      course: "english",
      tags: ["course/english"],
      links: [{ to: "asgn-eng-gatsby", label: "for" }],
    },
    {
      key: "t-fu-04",
      title: "Peer Review Feedback Form",
      text: "Reviewer: Maya K. Thesis is sharp! Paragraph 3 needs smoother transition into the Valley of Ashes quote. Tighten conclusion so it doesn't just summarize plot.",
      ts: day(10, 26, 13, 45),
      course: "english",
      links: [{ to: "anc-fu-04", label: "review-of" }],
    },
    // 5. Anchor: French Ch 4 story -> Target: Ch 4 comprehension questions
    {
      key: "anc-fu-05",
      title: "Chapitre 4: Un Week-end à Avignon",
      text: "Récit de Camille et Lucas qui prennent le TGV vers la Provence, visitent le Palais des Papes et assistent à un spectacle de rue pendant le festival de théâtre.",
      ts: day(10, 13, 12, 10),
      course: "french",
      tags: ["course/french", "kind/handout"],
    },
    {
      key: "t-fu-05",
      title: "Questions de Compréhension — Avignon",
      text: "1. Comment Camille et Lucas voyagent-ils? 2. Quel monument célèbre visitent-ils? 3. Pourquoi Camille préfère-t-elle le théâtre en plein air? Répondez en phrases complètes.",
      ts: day(10, 13, 12, 40),
      course: "french",
      tags: ["course/french", "kind/homework"],
      links: [{ to: "anc-fu-05", label: "questions-for" }],
    },
    // 6. Anchor: CompSci recursion worksheet -> Target: worked solutions
    {
      key: "anc-fu-06",
      title: "AP CS Recursion Practice Worksheet",
      text: "Write recursive methods: sumDigits(int n), reverseString(String s), countChar(String s, char c), and power(int base, int exp) using halving.",
      ts: day(12, 1, 14, 10),
      course: "compsci",
      tags: ["course/compsci", "kind/homework"],
    },
    {
      key: "t-fu-06",
      title: "Recursion Worksheet Worked Key",
      text: "sumDigits: if (n < 10) return n; return n%10 + sumDigits(n/10). reverseString: if (s.length() <= 1) return s; return reverseString(s.substring(1)) + s.charAt(0).",
      ts: day(12, 3, 14, 40),
      course: "compsci",
      links: [{ to: "anc-fu-06", label: "answer-key" }],
    },
    // 7. Anchor: Physics momentum lab -> Target: post-lab analysis
    {
      key: "anc-fu-07",
      title: "Air Track Collisions Lab Sheet",
      text: "Measure velocities of glider A (250 g) and glider B (250 g) before and after magnetic elastic bounce and Velcro sticky collision using dual photogates.",
      ts: day(11, 5, 10, 15),
      course: "physics",
      tags: ["course/physics", "kind/lab"],
    },
    {
      key: "t-fu-07",
      title: "Collisions Post-Lab Analysis Questions",
      text: "1. Calculate percent difference between p_initial and p_final. 2. What fraction of kinetic energy was lost in the Velcro collision? 3. Where did missing energy go (sound, heat, deformation)?",
      ts: day(11, 6, 16, 20),
      course: "physics",
      tags: ["course/physics", "kind/lab"],
      links: [{ to: "anc-fu-07", label: "follows" }],
    },
    // 8. Anchor: Great Depression causes -> Target: New Deal response overview
    {
      key: "anc-fu-08",
      title: "Causes of the Great Depression Notes",
      text: "Buying on margin, agricultural overproduction, uneven wealth distribution, October 1929 Black Tuesday crash, bank runs, and Smoot-Hawley Tariff collapsing global trade.",
      ts: day(11, 19, 11, 15),
      course: "ushistory",
      tags: ["course/ushistory", "kind/notes"],
    },
    {
      key: "t-fu-08",
      title: "FDR First Hundred Days & New Deal Chart",
      text: "Emergency Banking Act, Fireside Chats restoring confidence, Glass-Steagall FDIC, NIRA, Civilian Conservation Corps. Contrast Hoover's rugged individualism with FDR's federal intervention.",
      ts: day(11, 20, 11, 20),
      course: "ushistory",
      tags: ["course/ushistory", "kind/notes"],
      links: [{ to: "anc-fu-08", label: "follows" }],
    },
    // 9. Anchor: Macbeth Act 1 -> Target: Macbeth Act 3 banquet scene
    {
      key: "anc-fu-09",
      title: "Macbeth Act I Reading Notes",
      text: "Three Witches' paradox 'Fair is foul, and foul is fair.' Prophecy that Macbeth will be Thane of Cawdor and King, while Banquo's sons shall be kings.",
      ts: day(11, 3, 13, 20),
      course: "english",
      tags: ["course/english", "kind/notes"],
    },
    {
      key: "t-fu-09",
      title: "Macbeth Act III Scene 4 — Banquet Hall Notes",
      text: "After hiring murderers to kill Banquo, Macbeth sees Banquo's blood-boltered ghost seated in his royal chair at the feast. Lady Macbeth tries to dismiss his outburst as a childhood fit.",
      ts: day(11, 10, 13, 30),
      course: "english",
      tags: ["course/english", "kind/notes"],
      links: [{ to: "anc-fu-09", label: "related" }],
    },
    // 10. Previous: Boyle's Law -> Target: Ideal Gas Law balloon lab
    {
      key: "prev-fu-10",
      title: "Boyle's & Charles's Gas Laws Worksheet",
      text: "P1V1 = P2V2 at constant T; V1/T1 = V2/T2 at constant P (Kelvin!). Syringe compression graph shows inverse pressure-volume hyperbola.",
      ts: day(10, 10, 9, 25),
      course: "chemistry",
      tags: ["course/chemistry", "kind/homework"],
    },
    {
      key: "t-fu-10",
      title: "Ideal Gas Law PV=nRT Balloon Lab",
      text: "React baking soda and vinegar inside flask to inflate latex balloon. Measure balloon circumference -> volume, room temp & barometric pressure, solve n = PV/RT for moles CO2.",
      ts: day(10, 13, 9, 45),
      course: "chemistry",
      tags: ["course/chemistry", "kind/lab"],
    },
    // 11. Previous: Sept Chem quiz -> Target: Nov Chem thermochemistry quiz
    {
      key: "prev-fu-11",
      title: "Chemistry Quiz 1: Sig Figs & Dimensional Analysis",
      text: "Convert 4.50 g/cm^3 to kg/m^3. Round 12.045 * 3.1 to proper significant figures. Density of irregular metal cylinder by water displacement.",
      ts: day(9, 11, 9, 30),
      course: "chemistry",
      tags: ["course/chemistry", "kind/quiz"],
    },
    {
      key: "t-fu-11",
      title: "Chemistry Quiz 5: Thermochemistry & Calorimetry",
      text: "Specific heat of unknown metal dropped into 100 g water. Bond enthalpy estimate for combustion of methane. Sign of deltaH for phase changes.",
      ts: day(11, 14, 9, 35),
      course: "chemistry",
      tags: ["course/chemistry", "kind/quiz"],
    },
    // 12. Previous: Law of Sines -> Target: Law of Cosines
    {
      key: "prev-fu-12",
      title: "Law of Sines & Ambiguous Case (SSA)",
      text: "sin A / a = sin B / b = sin C / c. Check 0, 1, or 2 triangles when given two sides and non-included acute angle. Area = 1/2 ab sin C.",
      ts: day(11, 2, 9, 35),
      course: "precalc",
      tags: ["course/precalc", "kind/homework"],
    },
    {
      key: "t-fu-12",
      title: "Law of Cosines Applications Sheet",
      text: "Given three sides of a triangular plot (140 m, 185 m, 210 m), find largest angle using Law of Cosines. Also distance between two ships departing port at 115 deg angle.",
      ts: day(11, 4, 9, 40),
      course: "precalc",
      tags: ["course/precalc", "kind/homework"],
    },
    // 13. Previous: 1D Kinematics quiz -> Target: 2D Projectile Motion quiz
    {
      key: "prev-fu-13",
      title: "Physics Quiz 1: 1D Motion Graphs",
      text: "Interpret position-time and velocity-time graphs. Slope of v-t is acceleration; area under v-t is displacement. Uniform acceleration word problem.",
      ts: day(9, 14, 10, 20),
      course: "physics",
      tags: ["course/physics", "kind/quiz"],
    },
    {
      key: "t-fu-13",
      title: "Physics Quiz 2: 2D Projectile Motion",
      text: "Soccer ball kicked at 22 m/s at 35 deg above flat field. Compute vx0, vy0, hang time, peak height, and horizontal range. Independence of x and y components.",
      ts: day(9, 29, 10, 25),
      course: "physics",
      tags: ["course/physics", "kind/quiz"],
    },
    // 14. Previous: French passé composé quiz -> Target: French futur simple quiz
    {
      key: "prev-fu-14",
      title: "Interrogation: Le Passé Composé",
      text: "Conjuguez au passé composé: finir, prendre, voir, venir, naître, se réveiller. Écrivez cinq phrases sur votre week-end dernier.",
      ts: day(9, 29, 12, 20),
      course: "french",
      tags: ["course/french", "kind/quiz"],
    },
    {
      key: "t-fu-14",
      title: "Interrogation: Le Futur Simple",
      text: "Terminaisons -ai, -as, -a, -ons, -ez, -ont sur l'infinitif. Radicaux irréguliers: ser-, aur-, fer-, ir-, verr-, pourr-, devr-. Projets après le lycée.",
      ts: day(11, 10, 12, 20),
      course: "french",
      tags: ["course/french", "kind/quiz"],
    },
    // 15. Previous: WWI Homefront -> Target: Roaring Twenties / Harlem Renaissance
    {
      key: "prev-fu-15",
      title: "WWI American Homefront Handout",
      text: "War Industries Board, Liberty Bonds, Committee on Public Information propaganda, Espionage & Sedition Acts, Great Migration to northern industrial cities.",
      ts: day(11, 12, 11, 15),
      course: "ushistory",
      tags: ["course/ushistory", "kind/handout"],
    },
    {
      key: "t-fu-15",
      title: "The Roaring Twenties & Harlem Renaissance",
      text: "Jazz Age consumer culture, Model T, radio, flappers, and Prohibition speakeasies. Harlem Renaissance flowering of African American literature and music: Langston Hughes, Zora Neale Hurston, Duke Ellington.",
      ts: day(11, 17, 11, 20),
      course: "ushistory",
      tags: ["course/ushistory", "kind/handout"],
    },
  ];

  // Add ~420 diverse background semester papers across all 7 subjects + general school admin
  // so total scan/file nodes is ~540 (well within 500-600), with realistic distractors in every course & month.
  type CourseBank = {
    course: string;
    teacher: string;
    units: { topic: string; month: number; startDay: number; terms: string[] }[];
  };

  const banks: CourseBank[] = [
    {
      course: "chemistry",
      teacher: "Ms. Halvorsen",
      units: [
        { topic: "Measurement & Atomic Structure", month: 9, startDay: 5, terms: ["isotopes", "mass spectrometry", "average atomic mass", "electron configuration", "Aufbau principle", "Coulomb's law"] },
        { topic: "Stoichiometry & Reactions", month: 9, startDay: 18, terms: ["molar mass", "empirical formula", "combustion analysis", "balancing equations", "redox half-reactions", "spectator ions"] },
        { topic: "Bonding & Intermolecular Forces", month: 10, startDay: 4, terms: ["Lewis structures", "formal charge", "resonance", "London dispersion", "hydrogen bonding", "hybridization sp2 sp3"] },
        { topic: "Gases & Kinetics", month: 10, startDay: 19, terms: ["partial pressure", "Dalton's law", "effusion", "rate law", "integrated first order", "collision theory"] },
        { topic: "Acids, Bases & Equilibrium", month: 11, startDay: 2, terms: ["pH scale", "Ka and Kb", "buffer capacity", "Henderson-Hasselbalch", "Le Chatelier's principle", "ICE table"] },
        { topic: "Thermodynamics & Electrochem", month: 11, startDay: 18, terms: ["entropy deltaS", "Gibbs free energy", "spontaneous reaction", "standard reduction potential", "Faraday's constant", "electrolysis"] },
      ],
    },
    {
      course: "precalc",
      teacher: "Mr. Okafor",
      units: [
        { topic: "Functions & Transformations", month: 9, startDay: 6, terms: ["domain and range", "piecewise function", "even and odd symmetry", "inverse function", "composition f(g(x))", "difference quotient"] },
        { topic: "Polynomial & Exponential", month: 9, startDay: 22, terms: ["synthetic division", "remainder theorem", "complex conjugates", "exponential decay", "half-life model", "change of base"] },
        { topic: "Trigonometric Functions", month: 10, startDay: 10, terms: ["coterminal angles", "arc length s=r theta", "angular velocity", "amplitude and period", "phase shift", "secant and cosecant graphs"] },
        { topic: "Analytic Trigonometry", month: 10, startDay: 25, terms: ["cofunction identity", "sum-to-product", "half-angle formula", "verifying trig proof", "general solutions +2pi k", "oblique triangle area"] },
        { topic: "Vectors & Conics", month: 11, startDay: 8, terms: ["component form", "dot product", "orthogonal vectors", "parabola focus directrix", "eccentricity", "parametric equations"] },
        { topic: "Sequences, Series & Limits", month: 11, startDay: 28, terms: ["arithmetic sequence", "sigma notation", "binomial theorem", "mathematical induction", "graphical limit", "one-sided continuity"] },
      ],
    },
    {
      course: "ushistory",
      teacher: "Dr. Chen-Ramirez",
      units: [
        { topic: "Early Republic & Constitution", month: 9, startDay: 5, terms: ["Articles of Confederation", "Shays' Rebellion", "Hamilton's financial plan", "Marbury v Madison", "War of 1812", "Monroe Doctrine"] },
        { topic: "Jacksonian Era & Reform", month: 9, startDay: 20, terms: ["Nullification Crisis", "Indian Removal Act", "Second Great Awakening", "Seneca Falls Convention", "abolitionist press", "Transcendentalism"] },
        { topic: "Sectionalism & Civil War", month: 10, startDay: 5, terms: ["Compromise of 1850", "Kansas-Nebraska Act", "Dred Scott decision", "Lincoln-Douglas debates", "Fort Sumter", "Gettysburg Address"] },
        { topic: "Gilded Age & Westward Expansion", month: 10, startDay: 22, terms: ["Transcontinental Railroad", "Homestead Act", "Dawes Act", "Knights of Labor", "Pullman Strike", "Populist Party Omaha Platform"] },
        { topic: "Imperialism & Progressive Era", month: 11, startDay: 3, terms: ["yellow journalism", "Open Door Policy", "Panama Canal", "Square Deal", "19th Amendment", "Federal Reserve Act"] },
        { topic: "Interwar & New Deal", month: 11, startDay: 18, terms: ["Red Scare Palmer Raids", "Scopes Monkey Trial", "Installment buying", "Bonus Army", "Wagner Act", "Court-packing plan"] },
      ],
    },
    {
      course: "english",
      teacher: "Ms. Patel",
      units: [
        { topic: "Rhetoric & Nonfiction", month: 9, startDay: 6, terms: ["SOAPSTone", "anaphora", "parallel syntax", "concession and rebuttal", "tone shift", "audience assumptions"] },
        { topic: "Colonial & Transcendentalist Texts", month: 9, startDay: 21, terms: ["Emerson Self-Reliance", "Thoreau Civil Disobedience", "nature imagery", "aphorism", "individual conscience", "moral duty"] },
        { topic: "The Great Gatsby", month: 10, startDay: 8, terms: ["Nick Carraway narrator", "unreliable perspective", "Buchanan mansion", "Myrtle Wilson", "jazz party catalog", "past vs future"] },
        { topic: "Macbeth", month: 10, startDay: 28, terms: ["tragic flaw", "equivocation", "blood imagery", "Macduff foil", "Birnam Wood", "iambic blank verse"] },
        { topic: "Modern Poetry & Short Fiction", month: 11, startDay: 14, terms: ["dramatic monologue", "enjambment", "imagism", "ironic understatement", "epiphany", "unspoken subtext"] },
        { topic: "Contemporary War Literature", month: 12, startDay: 1, terms: ["story-truth vs happening-truth", "metafiction", "vignette structure", "survivor guilt", "sensory detail", "comparative thesis"] },
      ],
    },
    {
      course: "french",
      teacher: "Mme. Laurent",
      units: [
        { topic: "Révision & Vie Quotidienne", month: 9, startDay: 5, terms: ["verbes pronominaux", "routine matinale", "les pronoms COD COI", "y et en", "adverbes de fréquence", "négation ne...jamais"] },
        { topic: "Raconter au Passé", month: 9, startDay: 20, terms: ["participe passé irrégulier", "plus-que-parfait", "expressions temporelles", "souvenirs d'école", "pendant que", "tout à coup"] },
        { topic: "Voyages & Francophonie", month: 10, startDay: 8, terms: ["réserver un billet", "à la gare SNCF", "le Maghreb", "le Québec", "itinéraire touristique", "comparatif et superlatif"] },
        { topic: "Littérature & Contes", month: 10, startDay: 24, terms: ["l'aviateur dans le désert", "la rose vaniteuse", "les astéroïdes", "le roi et le vaniteux", "style indirect", "résumé de chapitre"] },
        { topic: "L'Avenir & L'Environnement", month: 11, startDay: 9, terms: ["conditionnel présent", "phrases avec si", "les transports en commun", "le changement climatique", "métiers de demain", "débat en classe"] },
        { topic: "Opinion & Subjonctif", month: 11, startDay: 29, terms: ["il vaut mieux que", "je doute que", "avant que", "exprimer son avis", "presse francophone", "révision semestrielle"] },
      ],
    },
    {
      course: "compsci",
      teacher: "Mr. Kowalski",
      units: [
        { topic: "Primitive Types & Objects", month: 9, startDay: 6, terms: ["int vs double casting", "modulo operator", "String immutability", "wrapper classes Integer", "autoboxing", "Math.random range"] },
        { topic: "Booleans & Iteration", month: 9, startDay: 22, terms: ["if-else chains", "while vs for loop", "sentinel value", "string reversal loop", "nested triangle pattern", "loop invariant"] },
        { topic: "Writing Classes", month: 10, startDay: 10, terms: ["encapsulation private fields", "accessor and mutator", "static variable", "this keyword", "constructor overloading", "reference aliasing"] },
        { topic: "Arrays & ArrayLists", month: 10, startDay: 26, terms: ["enhanced for-each loop", "IndexOutOfBoundsException", "shifting elements", "ArrayList traversal", "wrapper removal pitfall", "2D array row sum"] },
        { topic: "Inheritance & Interfaces", month: 11, startDay: 10, terms: ["extends superclass", "method overriding", "polymorphic list", "Object.equals contract", "Comparable compareTo", "compile-time vs runtime type"] },
        { topic: "Searching, Sorting & Recursion", month: 11, startDay: 29, terms: ["selection sort swaps", "insertion sort shift", "execution count", "recursive base case", "merge helper method", "stack overflow"] },
      ],
    },
    {
      course: "physics",
      teacher: "Coach Delgado",
      units: [
        { topic: "1D Kinematics", month: 9, startDay: 5, terms: ["displacement vs distance", "average velocity", "constant acceleration", "motion detector graph", "reaction time", "free fall"] },
        { topic: "Vectors & 2D Motion", month: 9, startDay: 20, terms: ["vector components", "tip-to-tail addition", "relative riverboat velocity", "parabolic trajectory", "launch angle symmetry", "range equation"] },
        { topic: "Newton's Laws & Dynamics", month: 10, startDay: 6, terms: ["inertia", "tension in pulley", "static vs kinetic friction", "elevator apparent weight", "action-reaction pairs", "equilibrium net force"] },
        { topic: "Circular Motion & Gravitation", month: 10, startDay: 21, terms: ["centripetal acceleration", "vertical loop minimum speed", "Newton's universal gravitation", "orbital velocity", "Kepler's third law", "geostationary satellite"] },
        { topic: "Work, Energy & Momentum", month: 11, startDay: 4, terms: ["dot product work", "spring potential energy", "power in watts", "impulse area under F-t", "center of mass", "ballistic pendulum"] },
        { topic: "Oscillations & Waves", month: 11, startDay: 20, terms: ["Hooke's law", "angular frequency", "standing waves on string", "Doppler shift", "refraction Snell's law", "resonance tube"] },
      ],
    },
  ];

  const docTemplates = [
    { kindTag: "kind/notes", prefix: "Lecture Notes:", body: (u: string, t: string[], teacher: string) => `${teacher} class notes on ${u}. Key points covered: ${t[0]}, ${t[1]}, and ${t[2]}. Worked two board examples; review ${t[3]} before next class.` },
    { kindTag: "kind/homework", prefix: "Homework Set:", body: (u: string, t: string[]) => `Practice problems 1-10 on ${u}. Show step-by-step work for ${t[1]} and ${t[4]}. Challenge problem combines ${t[2]} with ${t[5]}.` },
    { kindTag: "kind/handout", prefix: "Class Handout:", body: (u: string, t: string[], teacher: string) => `${teacher} reference sheet for ${u}. Definitions and diagrams covering ${t[0]}, ${t[3]}, and ${t[5]}. Keep in binder for unit review.` },
    { kindTag: "kind/quiz", prefix: "Checkpoint Quiz:", body: (u: string, t: string[]) => `Short 20-minute assessment on ${u}. Part 1 multiple choice (${t[0]}, ${t[2]}). Part 2 free response applying ${t[4]}.` },
    { kindTag: "kind/notes", prefix: "Warmup & Practice:", body: (u: string, t: string[]) => `Bell-ringer warmup on ${t[1]} and ${t[3]}. Partner whiteboard exercise comparing ${t[4]} vs ${t[5]} in ${u}.` },
    { kindTag: "kind/handout", prefix: "Unit Study Guide:", body: (u: string, t: string[]) => `Review checklist for ${u}. Be able to explain ${t[0]}, solve problems with ${t[2]} and ${t[3]}, and avoid common errors in ${t[5]}.` },
    { kindTag: "kind/homework", prefix: "Worksheet:", body: (u: string, t: string[]) => `Guided worksheet on ${u}. Complete table for ${t[0]} and ${t[1]}, then answer reflection questions on ${t[4]}.` },
    { kindTag: "kind/lab", prefix: "Activity Sheet:", body: (u: string, t: string[]) => `In-class investigation of ${u}. Record observations for ${t[2]}, graph relationship with ${t[3]}, and summarize error sources.` },
    { kindTag: "kind/test", prefix: "Unit Test Review:", body: (u: string, t: string[]) => `Timed practice test covering ${u}: ${t[0]}, ${t[1]}, ${t[2]}, ${t[3]}, ${t[4]}, ${t[5]}. Check answers with study group.` },
  ];

  // Generate 6 * 9 = 54 background scans per course * 7 courses = 378 scans
  let bgIdx = 0;
  let extraBoardCount = 0;
  const distractorInks = [
    "check with partner",
    "review before unit test",
    "good example for quiz",
    "need to finish #8",
    "copied from whiteboard",
    "neat summary",
    "re-read tonight",
    "bring to study hall",
  ];

  for (const bank of banks) {
    for (let uIdx = 0; uIdx < bank.units.length; uIdx++) {
      const u = bank.units[uIdx];
      for (let dIdx = 0; dIdx < docTemplates.length; dIdx++) {
        bgIdx += 1;
        const tpl = docTemplates[dIdx];
        const dayOffset = Math.min(27, u.startDay + Math.floor(dIdx * 1.6));
        const hour = 8 + Math.floor(rng() * 11);
        const min = Math.floor(rng() * 60);
        const rawText = tpl.body(u.topic, u.terms, bank.teacher);
        const ocrLevel: 0 | 1 | 2 = rng() < 0.55 ? 0 : rng() < 0.85 ? 1 : 2;
        const text = degradeOcr(rawText, ocrLevel, rng);
        const taggedCourse = rng() < 0.62;
        const tags: string[] = [];
        if (taggedCourse) tags.push(`course/${bank.course}`);
        if (rng() < 0.55) tags.push(tpl.kindTag);

        let boardPos: string | undefined;
        if (extraBoardCount < 16 && u.month >= 11 && dIdx === 5 && rng() < 0.55) {
          extraBoardCount += 1;
          boardPos = `${640 + (extraBoardCount % 3) * 240},${520 + Math.floor(extraBoardCount / 3) * 180}`;
        }

        const ink = rng() < 0.14 ? [distractorInks[Math.floor(rng() * distractorInks.length)]] : undefined;
        scans.push({
          key: `bg-${bank.course}-${uIdx}-${dIdx}`,
          title: `${tpl.prefix} ${u.topic}`,
          text,
          ts: day(u.month, Math.max(1, dayOffset), hour, min),
          course: bank.course,
          tags,
          kind: rng() < 0.08 ? "file" : "scan",
          ink,
          boardPos,
          metaCourse: rng() < 0.35,
        });
      }
    }
  }

  // Add ~36 general/extracurricular/admin background scans so total scans is ~538
  const miscDocs: [string, string, number, number, string[]][] = [
    ["Westview HS Bell Schedule 2026-27", "Regular Mon-Fri schedule periods 1-7, Wednesday advisory block 9:45-10:15, A/B lunch waves.", 9, 2, ["kind/handout"]],
    ["Student Parking Permit Receipt", "Lot C pass #418 issued for junior year. Display hangtag on rearview mirror; no parking in visitor spaces.", 9, 3, []],
    ["Locker Combination & Map", "Main Hallway 2nd floor near Room 210. Keep combination private.", 9, 2, []],
    ["Robotics Club Kickoff Agenda", "Subteam signups: mechanical CAD, electrical wiring, Java autonomous programming, scouting.", 9, 9, ["topic/robotics"]],
    ["Robotics Budget & Parts List", "Ordered aluminum extrusion, neo brushless motors, rev spark max controllers, battery chargers.", 9, 23, ["topic/robotics"]],
    ["Robotics Drivetrain CAD Printout", "28x28 inch perimeter frame, 4-inch billet wheels, gear ratio 6.75:1, bumper mounting holes.", 10, 8, ["topic/robotics"]],
    ["Robotics Autonomous Path Sketch", "Start left community zone, score preloaded game piece, taxi 3.2 meters, balance on ramp.", 11, 1, ["topic/robotics"]],
    ["Robotics Pit Safety Checklist", "Safety glasses rack, first aid kit, fire extinguisher, battery spill kit, charged laptop.", 11, 14, ["topic/robotics"]],
    ["Homecoming Spirit Week Flyer", "Mon Pajama Day, Tue Twin Day, Wed Decade Day, Thu Class Colors (Juniors wear navy), Fri Pep Rally.", 10, 2, []],
    ["Homecoming Dance Ticket Info", "Saturday Oct 10 in Main Gym 7-10 PM. Guest forms due to Activities Office by Wednesday.", 10, 5, []],
    ["School Picture Day Order Form", "Lifetouch portrait packages A-D. Retake day scheduled for November 12 in auditorium lobby.", 9, 14, []],
    ["Library Database Passwords Sheet", "JSTOR, Gale Opposing Viewpoints, ProQuest remote login instructions for research papers.", 9, 19, ["kind/handout"]],
    ["Yearbook Junior Portrait Guidelines", "Submit candid club photos to yearbook portal by December 15.", 11, 18, []],
    ["NHS Service Hours Log", "Tutoring math after school (6 hrs), food pantry weekend shift (4 hrs), park cleanup (3 hrs). Supervisor initials.", 10, 28, ["topic/college"]],
    ["SAT Reading Strategy Notes", "Read question stem first for vocabulary-in-context, eliminate extreme modifiers, verify evidence directly in passage.", 10, 11, ["topic/college"]],
    ["SAT Writing Grammar Cheat Sheet", "Subject-verb agreement across prepositional phrases, dangling modifiers, concise transitions, colon vs dash.", 10, 18, ["topic/college"]],
    ["SAT Practice Test 2 Score Report", "Reading & Writing 690, Math 710, Total 1400. Missed mostly geometry circle theorems and data inference.", 11, 8, ["topic/college"]],
    ["College Fair Booth Notes", "Spoke with reps from Michigan, Purdue, Georgia Tech, and UMass. Engineering info sessions and co-op programs.", 10, 22, ["topic/college"]],
    ["AP Exam Registration Confirmation", "Registered for May AP Chemistry and AP Computer Science A exams. Join codes verified in College Board account.", 10, 30, ["topic/college"]],
    ["Driver's Ed Behind-the-Wheel Log", "Logged 32 daytime hours and 6 night hours. Parallel parking and highway merge practice completed.", 10, 17, []],
    ["Dentist Excused Absence Note", "Westview Dental Care: student seen Tuesday Sept 22 10:00 AM. Return to school excused.", 9, 22, []],
    ["Winter Concert Program Draft", "Orchestra & Jazz Ensemble Dec 10 7:00 PM Auditorium. Call time 6:15 PM concert black attire.", 12, 1, []],
    ["Track & Field Fall Conditioning Notes", "Warmup skips, A-skips, 6x150m strides at 80%, core circuit.", 9, 16, ["topic/athletics"]],
    ["Physical Examination Clearance Form", "Annual sports physical signed by pediatrician. Valid through August 2027.", 9, 4, ["topic/athletics"]],
    ["Cafeteria Lunch Menu — October", "Daily hot entrees, salad bar, vegetarian chili Thursdays, early release grab-and-go bags.", 10, 1, []],
    ["Cafeteria Lunch Menu — November", "Thanksgiving turkey bowl Nov 24, pasta bar Tuesdays, soup & grilled cheese Fridays.", 11, 2, []],
    ["Peer Tutoring Sign-in Sheet", "Math & Chemistry lab table C, Wednesdays 3:15-4:00 PM.", 10, 15, []],
    ["Graphing Calculator TI-84 Tips", "ZoomFit, Calc Intersect, LinReg (ax+b), switching Degree vs Radian mode, matrix rref.", 9, 12, ["course/precalc"]],
    ["Lab Notebook Formatting Rules", "Number every page, use blue or black ink only, cross out errors with single line, include units in headers.", 9, 8, ["course/chemistry"]],
    ["MLA 9 Works Cited Examples", "Book, scholarly journal, anthology poem, and website citation templates with hanging indent.", 10, 3, ["course/english"]],
    ["DBQ Essay Rubric Reference", "Thesis (1), Contextualization (1), Evidence (3), Analysis & Reasoning (2). AP History 7-point scale.", 10, 19, ["course/ushistory"]],
    ["French Accent Keyboard Shortcuts", "Mac option+e for é, option+` for è, option+c for ç, option+i for ê, option+u for ë.", 9, 11, ["course/french"]],
    ["Java Debugging Checklist", "Check == vs .equals for Strings, integer division 1/2==0, array bounds < length, uninitialized null objects.", 9, 27, ["course/compsci"]],
    ["Physics Significant Figures & Error", "Percent error = |exp - theo|/theo * 100. Propagating uncertainty in slope measurements.", 9, 9, ["course/physics"]],
    ["Snow Day Remote Learning Protocol", "If district calls e-learning day, check portal by 9:00 AM for asynchronous assignments.", 12, 4, []],
    ["Winter Break Reading List", "Optional extra-credit book suggestions across English and History departments.", 12, 15, []],
  ];

  for (let i = 0; i < miscDocs.length; i++) {
    const [title, text, m, d, tags] = miscDocs[i];
    scans.push({
      key: `misc-${i}`,
      title,
      text: degradeOcr(text, rng() < 0.7 ? 0 : 1, rng),
      ts: day(m, d, 9 + (i % 9), (i * 13) % 60),
      tags,
      kind: i % 7 === 0 ? "file" : "scan",
    });
  }

  // Assign deterministic opaque content-hashed IDs to all nodes
  const idOf = new Map<string, string>();
  for (const x of extras) idOf.set(x.key, hid(`${x.kind}\0${x.title}\0${x.text}\0${x.ts}`));
  for (const s of scans) idOf.set(s.key, hid(`${s.kind ?? "scan"}\0${s.title}\0${s.text}\0${s.ts}`));

  // Build chronologically ordered event emission so targets have zero stamp/order shortcut
  type Scheduled = { ts: number; emit: () => void };
  const timeline: Scheduled[] = [];

  const devices = [pen("phone"), pen("ipad"), pen("laptop")];
  const events: Event[] = [];

  // Create the active home board first
  events.push(
    devices[2]("user", {
      op: "add",
      node: { id: board, kind: "board", title: "Home Board", text: "Active desk and finals pins", meta: {} },
    }),
  );

  for (const x of extras) {
    timeline.push({
      ts: x.ts,
      emit: () => {
        const id = idOf.get(x.key)!;
        const p = devices[2];
        events.push(
          p("source", {
            op: "add",
            node: { id, kind: x.kind, title: x.title, text: x.text, meta: x.meta ?? {} },
          }),
        );
        events.push(p("source", { op: "set", node: id, field: "added", value: String(x.ts) }));
        for (const t of x.tags ?? []) {
          events.push(p("source", { op: "tag", node: id, tag: t }));
        }
      },
    });
  }

  for (const s of scans) {
    timeline.push({
      ts: s.ts,
      emit: () => {
        const id = idOf.get(s.key)!;
        const p = devices[s.ts % 3 === 0 ? 0 : s.ts % 3 === 1 ? 1 : 2];
        const meta: Record<string, string> = { type: "image/jpeg" };
        if (s.metaCourse && s.course) meta.course = s.course;
        events.push(
          p("user", {
            op: "add",
            node: { id, kind: s.kind ?? "scan", title: s.title, text: s.text, meta },
          }),
        );
        events.push(p("user", { op: "set", node: id, field: "added", value: String(s.ts) }));
        for (const t of s.tags ?? []) {
          const isAgent = t.startsWith("course/") && rng() < 0.4;
          events.push(
            p(isAgent ? "agent" : "user", {
              op: "tag",
              node: id,
              tag: t,
              ...(isAgent ? { inferred: true } : {}),
            }),
          );
        }
        if (s.ink) {
          for (let i = 0; i < s.ink.length; i++) {
            events.push(p("user", { op: "set", node: id, field: `markup:1:${i + 1}`, value: s.ink[i] }));
          }
        }
        if (s.boardPos) {
          events.push(p("user", { op: "set", node: id, field: `at:${board}`, value: s.boardPos }));
        }
      },
    });
  }

  // Sort chronologically (tie-break by key hash so target vs bg order is completely mixed)
  timeline.sort((a, b) => a.ts - b.ts);
  for (const item of timeline) item.emit();

  // Emit all links after all nodes exist
  const linkPen = devices[1];
  for (const s of scans) {
    if (!s.links) continue;
    const from = idOf.get(s.key)!;
    for (const l of s.links) {
      const to = idOf.get(l.to);
      if (to) events.push(linkPen("user", { op: "link", from, label: l.label, to }));
    }
  }

  const ref = (k: string) => idOf.get(k)!;

  // 100 independently hand-written realistic student requests
  const cases: HoldoutCase[] = [
    // vague-topic (20)
    { q: "that chem sheet explaining why water is bent and polar", target: ref("t-vt-01"), group: "vague-topic" },
    { q: "the heat curve and coffee cup calorimeter notes from chem", target: ref("t-vt-02"), group: "vague-topic" },
    { q: "notes with the zinc copper battery and salt bridge", target: ref("t-vt-03"), group: "vague-topic" },
    { q: "the unit circle radian hand trick handout", target: ref("t-vt-04"), group: "vague-topic" },
    { q: "precalc sheet comparing ellipse and hyperbola foci formulas", target: ref("t-vt-05"), group: "vague-topic" },
    { q: "the bouncing ball infinite series convergence homework", target: ref("t-vt-06"), group: "vague-topic" },
    { q: "history reading about the factory girls in massachusetts textile mills", target: ref("t-vt-07"), group: "vague-topic" },
    { q: "the muckraker handout on upton sinclair and meatpacking", target: ref("t-vt-08"), group: "vague-topic" },
    { q: "notes on the dust bowl drought and okies moving west", target: ref("t-vt-09"), group: "vague-topic" },
    { q: "english notes on the green light on daisy's dock", target: ref("t-vt-10"), group: "vague-topic" },
    { q: "lady macbeth sleepwalking out damned spot close reading", target: ref("t-vt-11"), group: "vague-topic" },
    { q: "the magazine ad ethos pathos logos activity", target: ref("t-vt-12"), group: "vague-topic" },
    { q: "french handout with dr mrs vandertramp and past tense rules", target: ref("t-vt-13"), group: "vague-topic" },
    { q: "le petit prince fox taming quote worksheet", target: ref("t-vt-14"), group: "vague-topic" },
    { q: "that french cultural reading about food and bouchons in lyon", target: ref("t-vt-15"), group: "vague-topic" },
    { q: "cs notes tracing merge sort splitting the array in halves", target: ref("t-vt-16"), group: "vague-topic" },
    { q: "java inheritance and abstract shape class hierarchy notes", target: ref("t-vt-17"), group: "vague-topic" },
    { q: "physics worksheet with the race car going around a banked curve", target: ref("t-vt-18"), group: "vague-topic" },
    { q: "the car crash momentum elastic vs inelastic problem sheet", target: ref("t-vt-19"), group: "vague-topic" },
    { q: "physics notes on double slit light interference fringes", target: ref("t-vt-20"), group: "vague-topic" },

    // loose-time (15)
    { q: "chem lab safety contract from the first week of school", target: ref("t-lt-01"), group: "loose-time" },
    { q: "the vinegar titration prelab we had early november", target: ref("t-lt-02"), group: "loose-time" },
    { q: "mid october precalc quiz on polynomial roots", target: ref("t-lt-03"), group: "loose-time" },
    { q: "polar coordinates intro handout right after thanksgiving", target: ref("t-lt-04"), group: "loose-time" },
    { q: "late september history comparison of federalist 10 and brutus", target: ref("t-lt-05"), group: "loose-time" },
    { q: "new deal agencies chart from right before thanksgiving break", target: ref("t-lt-06"), group: "loose-time" },
    { q: "my summer reading reflection prompt from early september", target: ref("t-lt-07"), group: "loose-time" },
    { q: "poetry meter and iambic pentameter sheet from mid november", target: ref("t-lt-08"), group: "loose-time" },
    { q: "french reading about toussaint around halloween", target: ref("t-lt-09"), group: "loose-time" },
    { q: "early december french notes on subjunctive trigger verbs", target: ref("t-lt-10"), group: "loose-time" },
    { q: "mid september cs homework on binary and hex conversions", target: ref("t-lt-11"), group: "loose-time" },
    { q: "that recursion tracing quiz from the first week of december", target: ref("t-lt-12"), group: "loose-time" },
    { q: "late september physics cliff projectile motion homework", target: ref("t-lt-13"), group: "loose-time" },
    { q: "semester 1 physics review packet from mid december", target: ref("t-lt-14"), group: "loose-time" },
    { q: "psat room assignment notice from early october", target: ref("t-lt-15"), group: "loose-time" },

    // contextual-link (15)
    { q: "the lab data table for the ideal gas law molar mass lab", target: ref("t-cl-01"), group: "contextual-link" },
    { q: "my trial measurements for the pendulum lab", target: ref("t-cl-02"), group: "contextual-link" },
    { q: "outline notes for the progressive era dbq essay", target: ref("t-cl-03"), group: "contextual-link" },
    { q: "grading rubric for the great gatsby essay", target: ref("t-cl-04"), group: "contextual-link" },
    { q: "the review sheet for the unit 5 trig identities exam", target: ref("t-cl-05"), group: "contextual-link" },
    { q: "my scratch code for the ap arraylist frq", target: ref("t-cl-06"), group: "contextual-link" },
    { q: "index card keywords for my french oral presentation", target: ref("t-cl-07"), group: "contextual-link" },
    { q: "parent permission slip from the robotics trip email", target: ref("t-cl-08"), group: "contextual-link" },
    { q: "makeup stoichiometry quiz ms halvorsen sent me", target: ref("t-cl-09"), group: "contextual-link" },
    { q: "college planning checklist from the junior night email", target: ref("t-cl-10"), group: "contextual-link" },
    { q: "winter indoor track workout calendar from coach delgado", target: ref("t-cl-11"), group: "contextual-link" },
    { q: "worked answer key for the law of cosines worksheet", target: ref("t-cl-12"), group: "contextual-link" },
    { q: "teacher feedback slip on my rhetorical analysis draft", target: ref("t-cl-13"), group: "contextual-link" },
    { q: "procedure handout for the atwood machine physics lab", target: ref("t-cl-14"), group: "contextual-link" },
    { q: "vocab list that goes with the french green cities reading", target: ref("t-cl-15"), group: "contextual-link" },

    // markup-ink (12)
    { q: "the precalc sheet where i wrote ask mr okafor about number 7", target: ref("t-mi-01"), group: "markup-ink" },
    { q: "chem quiz where i got 41 out of 50 and need to redo molarity", target: ref("t-mi-02"), group: "markup-ink" },
    { q: "history notes where i starred definitely on friday's essay", target: ref("t-mi-03"), group: "markup-ink" },
    { q: "physics sheet where i wrote forgot negative sign on gravity", target: ref("t-mi-04"), group: "markup-ink" },
    { q: "macbeth handout where i wrote use this quote for thesis paragraph", target: ref("t-mi-05"), group: "markup-ink" },
    { q: "french homework where i noted memorize avoir vs etre exceptions", target: ref("t-mi-06"), group: "markup-ink" },
    { q: "cs sheet where i marked off-by-one bug on line 4", target: ref("t-mi-07"), group: "markup-ink" },
    { q: "chem periodic trends notes where i wrote fluorine is highest", target: ref("t-mi-08"), group: "markup-ink" },
    { q: "logarithms homework where i wrote skip 12 and 14", target: ref("t-mi-09"), group: "markup-ink" },
    { q: "gilded age sheet where i scribbled compare carnegie vs rockefeller", target: ref("t-mi-10"), group: "markup-ink" },
    { q: "physics ramp notes where i wrote normal force is mg cos theta", target: ref("t-mi-11"), group: "markup-ink" },
    { q: "sat math sheet where i wrote review special right triangles", target: ref("t-mi-12"), group: "markup-ink" },

    // board-active (10)
    { q: "the physics formula sheet i pinned on my home board", target: ref("t-ba-01"), group: "board-active" },
    { q: "french subjunctive quick guide sitting on my board", target: ref("t-ba-02"), group: "board-active" },
    { q: "polyatomic ions table pinned up on my board for chem", target: ref("t-ba-03"), group: "board-active" },
    { q: "my final english essay outline on the board", target: ref("t-ba-04"), group: "board-active" },
    { q: "trig identities reference card pinned on my board", target: ref("t-ba-05"), group: "board-active" },
    { q: "us history timeline review sheet on my board", target: ref("t-ba-06"), group: "board-active" },
    { q: "java quick reference for string and arraylist on my board", target: ref("t-ba-07"), group: "board-active" },
    { q: "finals week bell schedule pinned on my board", target: ref("t-ba-08"), group: "board-active" },
    { q: "robot drivebase wiring pinout i kept on the board", target: ref("t-ba-09"), group: "board-active" },
    { q: "my sat study calendar pinned on the home board", target: ref("t-ba-10"), group: "board-active" },

    // noisy-ocr (13)
    { q: "limiting reactant and percent yield aluminum chlorine worksheet", target: ref("t-no-01"), group: "noisy-ocr" },
    { q: "hess's law enthalpy calculation notes from chem", target: ref("t-no-02"), group: "noisy-ocr" },
    { q: "precalc rational functions holes and asymptotes worksheet", target: ref("t-no-03"), group: "noisy-ocr" },
    { q: "matrices determinant and inverse 2x2 drill", target: ref("t-no-04"), group: "noisy-ocr" },
    { q: "constitutional convention virginia plan and great compromise handout", target: ref("t-no-05"), group: "noisy-ocr" },
    { q: "treaty of versailles and league of nations notes", target: ref("t-no-06"), group: "noisy-ocr" },
    { q: "the things they carried character weights chart", target: ref("t-no-07"), group: "noisy-ocr" },
    { q: "semicolon and colon comma splice grammar drill", target: ref("t-no-08"), group: "noisy-ocr" },
    { q: "french imperfect childhood routine worksheet", target: ref("t-no-09"), group: "noisy-ocr" },
    { q: "french comprehension reading about dakar and senegal", target: ref("t-no-10"), group: "noisy-ocr" },
    { q: "de morgan's laws and boolean truth tables handout", target: ref("t-no-11"), group: "noisy-ocr" },
    { q: "binary search vs linear search trace notes", target: ref("t-no-12"), group: "noisy-ocr" },
    { q: "roller coaster conservation of energy physics sheet", target: ref("t-no-13"), group: "noisy-ocr" },

    // followup (15)
    { q: "the data and calculations sheet that goes with this lab", target: ref("t-fu-01"), group: "followup", anchor: ref("anc-fu-01") },
    { q: "answer key for this practice test", target: ref("t-fu-02"), group: "followup", anchor: ref("anc-fu-02") },
    { q: "page two of these reconstruction notes", target: ref("t-fu-03"), group: "followup", anchor: ref("anc-fu-03") },
    { q: "the peer review feedback someone wrote for this draft", target: ref("t-fu-04"), group: "followup", anchor: ref("anc-fu-04") },
    { q: "comprehension questions worksheet for this french story", target: ref("t-fu-05"), group: "followup", anchor: ref("anc-fu-05") },
    { q: "worked solutions key for this recursion sheet", target: ref("t-fu-06"), group: "followup", anchor: ref("anc-fu-06") },
    { q: "post-lab analysis questions for this collisions experiment", target: ref("t-fu-07"), group: "followup", anchor: ref("anc-fu-07") },
    { q: "the follow up new deal chart we did right after these notes", target: ref("t-fu-08"), group: "followup", anchor: ref("anc-fu-08") },
    { q: "the later macbeth act notes with banquo's ghost at dinner", target: ref("t-fu-09"), group: "followup", anchor: ref("anc-fu-09") },
    { q: "no not boyles law, the other gas laws one with balloons", target: ref("t-fu-10"), group: "followup", previous: [ref("prev-fu-10")] },
    { q: "not the september one, the later chem quiz from november", target: ref("t-fu-11"), group: "followup", previous: [ref("prev-fu-11")] },
    { q: "actually the law of cosines sheet not sines", target: ref("t-fu-12"), group: "followup", previous: [ref("prev-fu-12")] },
    { q: "the other physics motion quiz, the 2d projectile one", target: ref("t-fu-13"), group: "followup", previous: [ref("prev-fu-13")] },
    { q: "no the future tense french quiz, not past tense", target: ref("t-fu-14"), group: "followup", previous: [ref("prev-fu-14")] },
    { q: "the handout from the unit right after that, with the harlem renaissance", target: ref("t-fu-15"), group: "followup", previous: [ref("prev-fu-15")] },
  ];

  return { events, cases, now, board };
}
