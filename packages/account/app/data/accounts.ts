/** Example customer organisations, standing in for a real data source. */

export type Plan = "Free" | "Team" | "Enterprise";
export type AccountStatus = "Active" | "Trial" | "Churned";

export interface Account {
  /** A ULID, fixed so every server instance agrees on it. */
  id: string;
  name: string;
  plan: Plan;
  status: AccountStatus;
  owner: string;
  /** An ISO date, `YYYY-MM-DD`. */
  created: string;
  seats: number;
}

export const accounts: readonly Account[] = [
  {
    id: "01KH2DJ200SHCYE5YWRWCEN6CD",
    name: "Acme Construction",
    plan: "Enterprise",
    status: "Active",
    owner: "Priya Shah",
    created: "2020-02-11",
    seats: 120,
  },
  {
    id: "01KHA4R700G65WGGBC6TEJW7C0",
    name: "Brightside Homes",
    plan: "Team",
    status: "Active",
    owner: "Tom Hughes",
    created: "2021-06-30",
    seats: 24,
  },
  {
    id: "01KHHVYC00NXFW6B26SM9D5VRJ",
    name: "Cobalt Facilities",
    plan: "Team",
    status: "Trial",
    owner: "Sara Nilsson",
    created: "2026-11-18",
    seats: 10,
  },
  {
    id: "01KHSK4H004SR7C4EFY1NCMP2G",
    name: "Dunmore Estates",
    plan: "Free",
    status: "Active",
    owner: "Owen Price",
    created: "2023-09-05",
    seats: 3,
  },
  {
    id: "01KJ1AAP00PSEQBBXCNDT44NS0",
    name: "Evergreen Maintenance",
    plan: "Enterprise",
    status: "Active",
    owner: "Mei Tanaka",
    created: "2019-12-02",
    seats: 85,
  },
  {
    id: "01KJ91GV009EH32Y3ZDAE4GTMA",
    name: "Fairway Lettings",
    plan: "Team",
    status: "Churned",
    owner: "Ravi Kumar",
    created: "2022-03-21",
    seats: 15,
  },
  {
    id: "01KJGRQ000DBGVB49K713GZJ9S",
    name: "Granite & Co",
    plan: "Free",
    status: "Trial",
    owner: "Lucy Fraser",
    created: "2026-11-27",
    seats: 2,
  },
  {
    id: "01KJRFX500SHZX7MWT5JRFK92V",
    name: "Harbour Property Group",
    plan: "Enterprise",
    status: "Active",
    owner: "Daniel Moreau",
    created: "2021-01-14",
    seats: 210,
  },
];

export function findAccount(id: string | undefined): Account | undefined {
  return accounts.find((account) => account.id === id);
}

/** The accounts whose name or owner contains `query`, ignoring case. */
export function searchAccounts(query: string): Account[] {
  const needle = query.trim().toLowerCase();
  return accounts.filter((account) =>
    [account.name, account.owner].some((field) =>
      field.toLowerCase().includes(needle),
    ),
  );
}
