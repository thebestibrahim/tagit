// Ready-made documents. Written for how Tagit works, so a new page starts with
// the right questions instead of a blank one.

type Block = { type: string; props?: Record<string, unknown>; content?: unknown };
type Template = { id: string; name: string; hint: string; title: string; icon: string; content: Block[] };

const h = (text: string): Block => ({ type: "heading", props: { level: 2 }, content: text });
const p = (text = ""): Block => ({ type: "paragraph", content: text });
const li = (...items: string[]): Block[] => items.map((content) => ({ type: "bulletListItem", content }));
const todo = (...items: string[]): Block[] => items.map((content) => ({ type: "checkListItem", content }));
const quote = (text: string): Block => ({ type: "quote", content: text });
const table = (...rows: string[][]): Block => ({
  type: "table",
  content: { type: "tableContent", headerRows: 1, rows: rows.map((cells) => ({ cells })) },
});

export const TEMPLATES: Template[] = [
  {
    id: "research",
    name: "Research note",
    hint: "A question, the evidence, what we now believe",
    title: "Research: ",
    icon: "🔎",
    content: [
      quote("The answer in two sentences. Write this last, read it first."),
      h("Question"),
      p("What are we trying to find out, and which decision does it change?"),
      h("What we found"),
      ...li("Finding, with its source", "Finding, with its source"),
      h("Sources"),
      table(["Source", "What it says", "How much we trust it"], ["", "", ""], ["", "", ""]),
      h("What it means for Tagit"),
      p("For brands, for owners, and for the resale market."),
      h("Still unknown"),
      ...li("Open question"),
      h("Next steps"),
      ...todo("Action, owner, date"),
    ],
  },
  {
    id: "meeting",
    name: "Meeting notes",
    hint: "Decisions and actions, not a transcript",
    title: "Meeting: ",
    icon: "🗒️",
    content: [
      table(["Date", "People", "Purpose"], ["", "", ""]),
      h("Decisions"),
      ...li("What was decided, and why"),
      h("Actions"),
      ...todo("Action, owner, date"),
      h("Notes"),
      p(),
      h("Parked for later"),
      ...li("Topic"),
    ],
  },
  {
    id: "brand-pitch",
    name: "Brand pitch",
    hint: "Prepare for a conversation with a brand",
    title: "Pitch: ",
    icon: "✨",
    content: [
      quote("Every piece they make gets a permanent, verifiable identity that stays with it through every owner."),
      h("The brand"),
      table(["What they make", "Price range", "Pieces per year", "Who decides"], ["", "", "", ""]),
      h("What they are losing today"),
      ...li(
        "Counterfeits: where are fakes showing up?",
        "Ownership: do they know who holds their pieces after the first sale?",
        "Resale: who earns and who controls the story when a piece changes hands?"
      ),
      h("What Tagit changes for them"),
      ...li(
        "Proof: a scan confirms the piece is genuine",
        "Ownership: owners claim their piece and receive a certificate",
        "Resale: ownership transfers on record, and the brand can see it"
      ),
      h("The first collection"),
      p("Which pieces would we tag first, how many, and by when?"),
      h("Likely objections"),
      table(["They may say", "Our answer"], ["", ""], ["", ""]),
      h("The ask"),
      p("One clear next step to agree before the conversation ends."),
    ],
  },
  {
    id: "partner-brief",
    name: "Partner brief",
    hint: "Who they are, what each side brings",
    title: "Partner brief: ",
    icon: "🤝",
    content: [
      h("In short"),
      p("Who they are and why we should work together."),
      h("What each side brings"),
      table(["Tagit brings", "They bring"], ["", ""], ["", ""]),
      h("How it would work"),
      p("The first version, kept small enough to start this month."),
      h("Commercials"),
      table(["Term", "Proposal", "Status"], ["Who pays whom", "", ""], ["Length", "", ""], ["Exclusivity", "", ""]),
      h("Risks"),
      ...li("Risk, and how we reduce it"),
      h("Next steps"),
      ...todo("Action, owner, date"),
    ],
  },
  {
    id: "spec",
    name: "Product spec",
    hint: "The problem, the behaviour, the edges",
    title: "Spec: ",
    icon: "📐",
    content: [
      h("Problem"),
      p("Who has this problem, and what do they do about it today?"),
      h("Outcome"),
      p("What is true when this works? How will we measure it?"),
      h("How it behaves"),
      table(
        ["Person", "What they do", "What happens"],
        ["Brand", "", ""],
        ["Owner", "", ""],
        ["Someone scanning", "", ""],
        ["Tagit staff", "", ""]
      ),
      h("Not in this version"),
      ...li("Left out on purpose"),
      h("Trust and privacy"),
      ...li(
        "What could someone fake or abuse here?",
        "Which personal details are shown, and to whom?",
        "What happens to pieces already tagged?"
      ),
      h("Launch checklist"),
      ...todo("Tested on staging", "Database change applied to production", "Brands told, if they will notice"),
    ],
  },
  {
    id: "weekly",
    name: "Weekly update",
    hint: "Five minutes to write, one to read",
    title: "Week of ",
    icon: "📈",
    content: [
      quote("The week in one sentence."),
      h("Numbers"),
      table(
        ["Measure", "This week", "Last week"],
        ["Active brands", "", ""],
        ["Pieces tagged", "", ""],
        ["Ownership claims", "", ""],
        ["Revenue", "", ""]
      ),
      h("Moved forward"),
      ...li("Result"),
      h("Stuck"),
      ...li("What is blocked, and who can unblock it"),
      h("Next week"),
      ...todo("The one thing that matters most", "Then this"),
    ],
  },
];

export const getTemplate = (id: string) => TEMPLATES.find((t) => t.id === id) ?? null;
