/** Example figures for the dashboard, standing in for a real data source. */

export interface Stat {
  label: string;
  value: string;
  /** How it moved since last week, e.g. `+12%`. */
  change: string;
}

export interface Activity {
  id: string;
  /** An ISO date and time, in UTC. */
  at: string;
  text: string;
}

export interface DayCount {
  day: string;
  jobs: number;
}

export interface Dashboard {
  stats: Stat[];
  activity: Activity[];
  week: DayCount[];
}

export const dashboard: Dashboard = {
  stats: [
    { label: "Active workers", value: "42", change: "+3 since last week" },
    { label: "Open accounts", value: "128", change: "+5 since last week" },
    { label: "Jobs this week", value: "317", change: "+12% on last week" },
    { label: "Revenue", value: "£48,250", change: "+8% on last week" },
  ],
  activity: [
    {
      id: "a1",
      at: "2026-12-03T09:42:00Z",
      text: "Alice Chen completed a boiler service in London",
    },
    {
      id: "a2",
      at: "2026-12-03T09:15:00Z",
      text: "Cobalt Facilities started a trial",
    },
    {
      id: "a3",
      at: "2026-12-03T08:50:00Z",
      text: "Ben Okafor was assigned a rewiring job in Manchester",
    },
    {
      id: "a4",
      at: "2026-12-02T17:05:00Z",
      text: "Harbour Property Group added 12 seats",
    },
    {
      id: "a5",
      at: "2026-12-02T14:30:00Z",
      text: "Chloe Martin went on leave",
    },
    {
      id: "a6",
      at: "2026-12-02T11:20:00Z",
      text: "Fairway Lettings cancelled their plan",
    },
  ],
  week: [
    { day: "Mon", jobs: 58 },
    { day: "Tue", jobs: 64 },
    { day: "Wed", jobs: 71 },
    { day: "Thu", jobs: 49 },
    { day: "Fri", jobs: 53 },
    { day: "Sat", jobs: 17 },
    { day: "Sun", jobs: 5 },
  ],
};
