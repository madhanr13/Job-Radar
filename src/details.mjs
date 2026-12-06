// Retain short source excerpts, not complete descriptions. Split at the
// employer's headings rather than inferring qualifications from a job title.
function lines(text = "") {
  return String(text)
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/<\/(?:p|div|h[1-6]|li|strong|b)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .split(/\n+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}
const headings = [
  [
    "qualifications",
    /qualifications|what you(?:'|’)?ll bring|what you bring|education|preferred experience|nice.to.have/i,
  ],
  [
    "requirements",
    /requirements|what it takes|who you are|what we(?:'|’)?re looking for|skills (?:needed|required)|your background|what you have|you (?:might|may) thrive|what you(?:'|’)ve accomplished/i,
  ],
  [
    "company",
    /^about (?:us|the company)|^who we are|^company (?:overview|description)/i,
  ],
  [
    "responsibilities",
    /responsibilities|what you(?:'|’)?ll do|what you will do|your (?:role|impact)|what you(?:'|’)?ll work on|in this role,? you/i,
  ],
  [
    "overview",
    /about the (?:role|team)|role overview|the opportunity|job description/i,
  ],
];
export function jobDetails(description, company, lists = []) {
  const result = {
    overview: [],
    responsibilities: [],
    requirements: [],
    qualifications: [],
    company: [],
  };
  function add(section, line) {
    if (section && result[section].length < 3 && line.length > 8) {
      const clipped =
        line.length > 280
          ? line.slice(0, 277).replace(/\s+\S*$/, "") + "…"
          : line;
      if (!result[section].includes(clipped)) result[section].push(clipped);
    }
  }
  function sectionFor(line) {
    if (line.length > 100) return;
    if (line.toLowerCase().startsWith("about " + company.toLowerCase()))
      return "company";
    return headings.find(([, re]) => re.test(line))?.[0];
  }
  let section = "overview";
  for (const line of lines(description)) {
    const heading = sectionFor(line);
    if (heading) {
      section = heading;
      continue;
    }
    if (
      /^(?:benefits|compensation|pay and benefits|equal opportunity|how to apply)\b/i.test(
        line,
      )
    ) {
      section = null;
      continue;
    }
    add(section, line);
  }
  for (const list of lists) {
    const section = sectionFor(list.text || "");
    if (section) for (const line of lines(list.content)) add(section, line);
  }
  return result;
}
