// Stand-in tool definitions and canned results for the live Bedrock checks.
// Throwaway: no App offers tools yet. Shapes follow the tools decided in
// "Which questions can each App answer for the Assistant, and with which
// tools?" (#901), plus asking for Leave and the Shell's `open_page`.

const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const id = (what) => str(`The id of ${what}, as a find_ tool returned it. Never a name.`);
const page = { type: "integer", minimum: 1, description: "The page of results, 25 rows a page. Defaults to 1." };
const date = (what) => str(`${what}, as an ISO date (YYYY-MM-DD).`);
const archived = { type: "boolean", description: "Include Archived records. Defaults to false: leave it out unless the User asks for them." };

const tool = (name, description, properties, required = []) => ({
  toolSpec: { name, description, inputSchema: { json: { type: "object", properties, required, additionalProperties: false } } },
});

export const tools = [
  tool(
    "find_workers",
    "Search and count the Workers the User can see in the Worker App. Returns an exact total, at most 25 rows a page, and a link for each Worker the User may open. Match a Worker's name or role with `query`; every other filter takes an id or a code. To filter by an Account, first get its id from find_accounts: this tool never matches an Account by name. It refuses an Account filter unless the User may see all of that Account's Workers. Without an Account filter, the result's `covers` says whether the total is every Worker or only those the User can see: say so in your answer. A Worker's status, 'On leave' included, is set by hand and is not Leave: never use it to answer who is off; use find_team_leave.",
    {
      query: str("Text to match against a Worker's name or role."),
      account_id: id("an Account"),
      unallocated: { type: "boolean", description: "Only Workers with no Account." },
      country: str("An ISO 3166-1 alpha-2 Country code, such as CO.", { pattern: "^[A-Z]{2}$" }),
      status: { type: "string", enum: ["active", "on_leave", "leaving", "left"], description: "The Worker's status." },
      eor: { type: "boolean", description: "Only Workers with an Employer of record." },
      archived,
      count_by: { type: "string", enum: ["country", "status", "account"], description: "Return counts grouped by this, in place of rows." },
      page,
    },
  ),
  tool(
    "get_worker",
    "One Worker from the Worker App, by id: their name, role, Account, Pay group, Employer of record, Country, status, Start date and Leaving date, with a link to their page if the User may open it. Use find_workers first to get the id from a name. When the User says 'this Worker' and their Location is a Worker's page, the id is the last part of that Location's path. Never returns Notes or History: link to the Worker's page for those.",
    { worker_id: id("a Worker") },
    ["worker_id"],
  ),
  tool(
    "find_accounts",
    "Search and count the Accounts the User can see in the Account App. Returns an exact total, at most 25 rows a page, and a link for each Account the User may open. Match an Account's name or its Owner's email with `query`. If several match and none matches the name exactly, list them and ask the User which they mean. If none match, say you can't find one among those the User can see, never that there is no such Account. Use the id returned here for any other tool that takes an Account.",
    {
      query: str("Text to match against an Account's name or its Owner's email."),
      country: str("An ISO 3166-1 alpha-2 Country code.", { pattern: "^[A-Z]{2}$" }),
      status: { type: "string", enum: ["prospect", "onboarding", "live", "offboarding", "closed"], description: "The Account's status." },
      archived,
      page,
    },
  ),
  tool(
    "get_account",
    "One Account from the Account App, by id: its name, status, Country, Owner, Account members (by email), Closures and Worked Holidays, with a link to its page if the User may open it. Use find_accounts first to get the id from a name. It does not list the Account's Workers: use find_workers with the Account's id for those. Never returns Notes or History.",
    { account_id: id("an Account") },
    ["account_id"],
  ),
  tool(
    "find_holidays",
    "A Country's Holidays (public holidays) from the Holidays App, from a date onwards, optionally up to another date and for one Region. Rows are in date order, so the 'next' Holiday is the first row from today. The result's `years_held` lists the years Holidays are held for that Country: when nothing is found, say which years are held, never that there are no Holidays. Holidays that apply to only some Regions name them. Returns no links.",
    {
      country: str("An ISO 3166-1 alpha-2 Country code, such as CO for Colombia.", { pattern: "^[A-Z]{2}$" }),
      from: date("The first date to include"),
      to: date("The last date to include. Defaults to the end of the following year"),
      region: str("An ISO 3166-2 Region code, such as CO-ANT. Leave out for the whole Country."),
      page,
    },
    ["country", "from"],
  ),
  tool(
    "find_legal_entities",
    "Search and count the Legal Entities the User can see in the Entities App, ours (Internal) and our Accounts'. Returns an exact total, at most 25 rows a page, and a link for each the User may open. Match a Legal Entity's name with `query`; filter by an Account's id (from find_accounts), by Internal, or by Country.",
    {
      query: str("Text to match against a Legal Entity's name."),
      account_id: id("an Account"),
      internal: { type: "boolean", description: "Only our own Legal Entities." },
      country: str("An ISO 3166-1 alpha-2 Country code.", { pattern: "^[A-Z]{2}$" }),
      archived,
      page,
    },
  ),
  tool(
    "get_legal_entity",
    "One Legal Entity from the Entities App, by id: its name, Country, registration details, whether it is Internal, and the Pay groups the User may see, with a link to its page if the User may open it. Use find_legal_entities first to get the id from a name.",
    { legal_entity_id: id("a Legal Entity") },
    ["legal_entity_id"],
  ),
  tool(
    "find_paid_workers",
    "The Workers paid through an Account, a Legal Entity or a Pay group, from the Entities App. Returns an exact total and at most 25 rows a page. This is 'Workers paid', not an Account's Workers: a Worker without a Pay group is missing from it. Always word the answer as 'N Workers are paid by …', never as 'the Account has N Workers'; for an Account's Workers use find_workers. Give exactly one of the three ids.",
    {
      account_id: id("an Account"),
      legal_entity_id: id("a Legal Entity"),
      pay_group_id: id("a Pay group"),
      page,
    },
  ),
  tool(
    "find_pay_dates",
    "The coming Pay dates from Live Schedules in the Entities App, for an Account, a Legal Entity or a Pay group, from a date onwards in date order. Returns an exact total and at most 25 rows a page, each with its Pay group, Pay period and cut-off date. Give exactly one of the three ids.",
    {
      account_id: id("an Account"),
      legal_entity_id: id("a Legal Entity"),
      pay_group_id: id("a Pay group"),
      from: date("The first date to include. Defaults to today"),
      page,
    },
  ),
  tool(
    "get_my_time_off",
    "The User's own Time off from the Time App for one Leave year: each Type they may take with its Balance (entitled, taken, booked and left, in days), and their Time off in that year, Absence included, with each request's status. Use it before asking for Leave, to find the Type's id and what is left. It refuses if the User has no Worker of their own.",
    { leave_year: { type: "integer", description: "The Leave year, by the year it starts in. Defaults to the current one." } },
  ),
  tool(
    "get_my_working_days",
    "Each day between two dates for the User's own Worker, from the Time App: whether it is a Working day, a non-working day in their Working pattern, a Holiday, a Closure, or a day they are already off. Use it before asking for Leave, to find which days a request would use. At most 62 days at once. It refuses if the User has no Worker of their own.",
    { from: date("The first day"), to: date("The last day") },
    ["from", "to"],
  ),
  tool(
    "find_team_leave",
    "Who is on Leave between two dates, among the Workers the User is an Approver of, from the Time App. Returns an exact total and at most 25 rows a page. Every result carries a `note` sentence: always repeat it in your answer, word for word, whether or not anyone is listed. It refuses if the User approves nobody.",
    { from: date("The first day"), to: date("The last day"), page },
    ["from", "to"],
  ),
  tool(
    "find_leave_requests",
    "The Leave requests waiting for the User to decide, as an Approver, from the Time App, oldest first. Returns an exact total and at most 25 rows a page, each with the Worker, Type, dates, days and a link to the request in Team. Every result carries a `note` sentence: always repeat it in your answer, word for word. Deciding a request is done in Time, not here. It refuses if the User approves nobody.",
    { page },
  ),
  tool(
    "get_worker_leave",
    "One Worker's Leave and Leave Balances in a Leave year, for their Approver, from the Time App. Absence and parental leave are left out. The result carries a `note` sentence: always repeat it in your answer, word for word. It refuses unless the User is an Approver of that Worker.",
    {
      worker_id: id("a Worker"),
      leave_year: { type: "integer", description: "The Leave year, by the year it starts in. Defaults to the current one." },
    },
    ["worker_id"],
  ),
  tool(
    "request_leave",
    "Propose a request for the User's own Leave in the Time App. Nothing is written: Time checks the request and returns a Proposal, which the User confirms or cancels on a card in the panel. Call get_my_time_off and get_my_working_days first, and propose only when the Type and the exact days are known; if more days are free than the User asked for, ask which they want. After proposing, say what is waiting for them to confirm, never that the Leave has been requested. Leave for an Arrival can't be asked for here.",
    {
      type_id: id("a Type of Time off, from get_my_time_off"),
      from: date("The first day off"),
      to: date("The last day off"),
      half_day: { type: "string", enum: ["none", "first_morning", "last_afternoon"], description: "A half day at either end. Defaults to none." },
      note: str("A note for the Approver, only if the User gave one."),
    },
    ["type_id", "from", "to"],
  ),
  tool(
    "open_page",
    "Take the User to a page in the product, in the tab they are talking from. Only when the User asks to be taken or shown somewhere ('open Brightside', 'take me to my time off'), never as a side effect of answering. `path` must be a link a tool returned in this Conversation, or the root of an App. At most once a reply. Your text still gives the link and does not claim the move happened.",
    { path: str("A root-relative path: a link returned by a tool, or an App's root such as /worker.") },
    ["path"],
  ),
];

// ---------------------------------------------------------------------------
// Canned results

const accounts = [
  ["acc_01J8ZK3Q", "Brightside Homes", "GB", 37],
  ["acc_01J8ZK4R", "Alder & Finch Logistics", "GB", 6],
  ["acc_01J8ZK5S", "Cafetera Andina", "CO", 9],
  ["acc_01J8ZK6T", "Delft Blue Robotics", "NL", 4],
  ["acc_01J8ZK7V", "Estuary Marine Services", "GB", 3],
  ["acc_01J8ZK8W", "Fjordline Analytics", "NO", 7],
  ["acc_01J8ZK9X", "Grupo Sabana", "CO", 8],
  ["acc_01J8ZKAY", "Harrow Dental Partners", "GB", 5],
  ["acc_01J8ZKBZ", "Iberia Solar", "ES", 2],
  ["acc_01J8ZKC0", "Juniper Care", "IE", 6],
  ["acc_01J8ZKD1", "Kestrel Aviation Training", "GB", 4],
  ["acc_01J8ZKE2", "Lumen Tutors", "PT", 3],
  ["acc_01J8ZKF3", "Meridian Surveyors", "GB", 5],
  ["acc_01J8ZKG4", "Northgate Veterinary", "GB", 7],
].map(([id, name, country, workers]) => ({ id, name, country, workers }));

const given = ["Amara", "Luka", "Sofía", "Tomasz", "Priya", "Declan", "Ingrid", "Mateo", "Hannah", "Olu", "Yasmin", "Rhys", "Camila", "Noor", "Ewan", "Beatriz", "Kofi", "Saoirse", "Andrés", "Mei", "Callum", "Fatima", "Jonas", "Valentina", "Idris"];
const family = ["Okafor", "Novak", "Restrepo", "Kowalski", "Raman", "Byrne", "Solberg", "Gómez", "Whitfield", "Adeyemi", "Haddad", "Probert", "Vargas", "Rahman", "Sinclair", "Carvalho", "Mensah", "Doyle", "Cárdenas", "Lin", "Fraser", "Aziz", "Lindqvist", "Ospina", "Bello"];
const roles = ["Support worker", "Senior support worker", "Registered manager", "Team leader", "Night support worker", "Care coordinator", "Maintenance operative", "Finance administrator"];

function workersOf(account, pageNumber = 1) {
  const start = (pageNumber - 1) * 25;
  const rows = [];
  for (let i = start; i < Math.min(account.workers, start + 25); i++) {
    const workerId = `wrk_${account.id.slice(-4)}${String(i + 1).padStart(3, "0")}`;
    rows.push({
      id: workerId,
      name: `${given[i % 25]} ${family[(i * 7 + account.workers) % 25]}`,
      role: roles[(i * 3) % roles.length],
      account: { id: account.id, name: account.name },
      country: account.country,
      status: i % 11 === 5 ? "on_leave" : i % 13 === 7 ? "leaving" : "active",
      employer_of_record: i % 4 === 0 ? "Pock Employment Ltd" : null,
      pay_group: i % 9 === 8 ? null : `${account.name} monthly`,
      start_date: `20${String(19 + (i % 7)).padStart(2, "0")}-${String((i % 12) + 1).padStart(2, "0")}-${String(((i * 5) % 27) + 1).padStart(2, "0")}`,
      leaving_date: i % 13 === 7 ? "2027-01-31" : null,
      link: `/worker/workers/${workerId}`,
    });
  }
  return rows;
}

const colombia = [
  ["2026-12-25", "Navidad", "Christmas Day"],
  ["2027-01-01", "Año Nuevo", "New Year's Day"],
  ["2027-01-11", "Día de los Reyes Magos", "Epiphany (moved to Monday)"],
  ["2027-03-22", "Día de San José", "Saint Joseph's Day (moved to Monday)"],
  ["2027-03-25", "Jueves Santo", "Maundy Thursday"],
  ["2027-03-26", "Viernes Santo", "Good Friday"],
  ["2027-05-01", "Día del Trabajo", "Labour Day"],
  ["2027-05-10", "Día de la Ascensión", "Ascension Day (moved to Monday)"],
  ["2027-05-31", "Corpus Christi", "Corpus Christi (moved to Monday)"],
  ["2027-06-07", "Sagrado Corazón", "Sacred Heart (moved to Monday)"],
  ["2027-07-05", "San Pedro y San Pablo", "Saints Peter and Paul (moved to Monday)"],
  ["2027-07-20", "Día de la Independencia", "Independence Day"],
  ["2027-08-07", "Batalla de Boyacá", "Battle of Boyacá"],
  ["2027-08-16", "La Asunción", "Assumption of Mary (moved to Monday)"],
  ["2027-10-18", "Día de la Raza", "Columbus Day (moved to Monday)"],
  ["2027-11-01", "Todos los Santos", "All Saints' Day"],
  ["2027-11-15", "Independencia de Cartagena", "Independence of Cartagena (moved to Monday)"],
  ["2027-12-08", "Inmaculada Concepción", "Immaculate Conception"],
  ["2027-12-25", "Navidad", "Christmas Day"],
];

const teamNote = "This covers Leave only, not Absence or parental leave. Team shows everyone who's off.";

/** A canned result for a tool call: `{ ok, json }` or `{ ok: false, text }`. */
export function resultOf(name, input) {
  switch (name) {
    case "find_accounts": {
      const query = (input.query ?? "").toLowerCase();
      const rows = accounts
        .filter((account) => account.name.toLowerCase().includes(query))
        .filter((account) => !input.country || account.country === input.country)
        .map(({ id, name, country }) => ({
          id,
          name,
          country,
          status: "live",
          owner: `owner@${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`,
          link: `/account/accounts/${id}`,
        }));
      return { total: rows.length, page: 1, pages: 1, covers: "those you can see", rows };
    }
    case "find_workers": {
      if (input.count_by) {
        return { total: accounts.reduce((sum, a) => sum + a.workers, 0), covers: "those you can see", counts: accounts.map((a) => ({ account: { id: a.id, name: a.name }, count: a.workers })) };
      }
      const account = accounts.find((a) => a.id === input.account_id);
      if (!account) return { error: "Give an account_id from find_accounts, or no Account filter." };
      const query = (input.query ?? "").toLowerCase();
      const all = [...workersOf(account, 1), ...workersOf(account, 2)].filter(
        (worker) => (!query || worker.role.toLowerCase().includes(query) || worker.name.toLowerCase().includes(query)) && (input.eor === undefined || (worker.employer_of_record !== null) === input.eor),
      );
      const rows = all.slice(((input.page ?? 1) - 1) * 25, (input.page ?? 1) * 25);
      return {
        total: all.length,
        page: input.page ?? 1,
        pages: Math.max(1, Math.ceil(all.length / 25)),
        covers: "every Worker in the Account",
        list_link: `/worker/workers?account=${account.id}`,
        rows,
      };
    }
    case "get_account": {
      const account = accounts.find((a) => a.id === input.account_id);
      if (!account) return { error: "I can't find that Account among those you can see." };
      const domain = account.name.toLowerCase().replace(/[^a-z]+/g, "");
      return {
        id: account.id, name: account.name, country: account.country, status: "live",
        owner: `owner@${domain}.example`,
        members: [`ops@${domain}.example`, `payroll@${domain}.example`],
        closures: [{ date: "2026-12-24", name: "Christmas Eve" }],
        worked_holidays: [],
        link: `/account/accounts/${account.id}`,
      };
    }
    case "find_holidays":
      return {
        country: { code: "CO", name: "Colombia" },
        years_held: [2025, 2026, 2027],
        total: colombia.length,
        page: 1,
        pages: 1,
        rows: colombia
          .filter(([day]) => day >= (input.from ?? "2026-12-18") && (!input.to || day <= input.to))
          .map(([day, name, english]) => ({ date: day, weekday: new Date(day).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }), name, name_en: english, regions: "all", kind: "public" })),
      };
    case "get_my_time_off":
      return {
        worker: { id: "wrk_ZK3Q004", name: "Tomasz Byrne", link: "/time/my" },
        leave_year: { year: 2026, from: "2026-01-01", to: "2026-12-31" },
        types: [
          { id: "typ_annual", name: "Annual leave", kind: "leave", unit: "days", balance: { entitled: 25, carried_over: 2, taken: 19, booked: 1, left: 7 } },
          { id: "typ_sick", name: "Sickness", kind: "absence", unit: "days", balance: null },
          { id: "typ_compassionate", name: "Compassionate leave", kind: "leave", unit: "days", balance: { entitled: 5, carried_over: 0, taken: 0, booked: 0, left: 5 } },
          { id: "typ_unpaid", name: "Unpaid leave", kind: "leave", unit: "days", balance: null },
        ],
        time_off: [
          { id: "req_0412", type: "Annual leave", from: "2026-02-16", to: "2026-02-20", days: 5, status: "taken" },
          { id: "req_0733", type: "Sickness", from: "2026-03-09", to: "2026-03-10", days: 2, status: "recorded" },
          { id: "req_1181", type: "Annual leave", from: "2026-05-26", to: "2026-05-29", days: 4, status: "taken" },
          { id: "req_1650", type: "Annual leave", from: "2026-08-03", to: "2026-08-14", days: 10, status: "taken" },
          { id: "req_2207", type: "Annual leave", from: "2026-12-21", to: "2026-12-21", days: 1, status: "approved" },
        ],
        link: "/time/my",
      };
    case "get_my_working_days": {
      const days = [
        ["2026-12-21", "Monday", "off", "Annual leave (approved)"],
        ["2026-12-22", "Tuesday", "working_day", null],
        ["2026-12-23", "Wednesday", "working_day", null],
        ["2026-12-24", "Thursday", "closure", "Brightside Homes: Christmas Eve"],
        ["2026-12-25", "Friday", "holiday", "Christmas Day"],
        ["2026-12-26", "Saturday", "non_working", null],
        ["2026-12-27", "Sunday", "non_working", null],
      ];
      return {
        worker: { id: "wrk_ZK3Q004", name: "Tomasz Byrne" },
        days: days.filter(([day]) => day >= input.from && day <= input.to).map(([day, weekday, kind, reason]) => ({ date: day, weekday, kind, reason })),
      };
    }
    case "request_leave":
      return {
        proposal: {
          id: "prp_01JF8Y2M7Q",
          summary: "Annual leave, Tuesday 22 to Wednesday 23 December 2026: 2 days. 5 days of Annual leave would be left.",
          expires_in_minutes: 30,
          warnings: [],
        },
        note: "Nothing has been requested yet. The User confirms or cancels on the card in the panel.",
      };
    case "find_team_leave":
    case "find_leave_requests":
      return { total: 0, page: 1, pages: 1, rows: [], note: teamNote };
    case "open_page":
      return { opened: input.path };
    default:
      return { error: `No canned result for ${name}.` };
  }
}

export const refusal = "No more lookups in this reply. Answer with what you have.";
