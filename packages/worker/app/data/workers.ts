/** Example people, standing in for a real data source. */

export type WorkerStatus = "Active" | "On leave" | "Inactive";

export interface Worker {
  /** A ULID, fixed so every server instance agrees on it. */
  id: string;
  name: string;
  role: string;
  status: WorkerStatus;
  location: string;
  email: string;
  /** An ISO date, `YYYY-MM-DD`. */
  startDate: string;
}

export const workers: readonly Worker[] = [
  {
    id: "01KE5Q8600QHD3G5NVDNREMKPT",
    name: "Alice Chen",
    role: "Site supervisor",
    status: "Active",
    location: "London",
    email: "alice.chen@example.com",
    startDate: "2021-03-15",
  },
  {
    id: "01KEDEEB00QN9NMTWKHRHS5RQ9",
    name: "Ben Okafor",
    role: "Electrician",
    status: "Active",
    location: "Manchester",
    email: "ben.okafor@example.com",
    startDate: "2022-07-04",
  },
  {
    id: "01KEN5MG00JT6C9RPDZ898H13J",
    name: "Chloe Martin",
    role: "Plumber",
    status: "On leave",
    location: "Bristol",
    email: "chloe.martin@example.com",
    startDate: "2020-11-23",
  },
  {
    id: "01KEWWTN000RMEAVBM6D9MP0P7",
    name: "Dev Patel",
    role: "Electrician",
    status: "Active",
    location: "Leeds",
    email: "dev.patel@example.com",
    startDate: "2023-01-09",
  },
  {
    id: "01KF4M0T00691G39BZTM87XE93",
    name: "Ella Walsh",
    role: "Carpenter",
    status: "Active",
    location: "Glasgow",
    email: "ella.walsh@example.com",
    startDate: "2019-05-20",
  },
  {
    id: "01KFCB6Z00P9WYQPCBDYCNY8PJ",
    name: "Finn Murphy",
    role: "Apprentice",
    status: "Active",
    location: "London",
    email: "finn.murphy@example.com",
    startDate: "2025-09-01",
  },
  {
    id: "01KFM2D400AGV8W5RHVXCPFA91",
    name: "Grace Liu",
    role: "Surveyor",
    status: "Inactive",
    location: "Birmingham",
    email: "grace.liu@example.com",
    startDate: "2018-02-12",
  },
  {
    id: "01KFVSK900D2X72RNEB6CCWT4Q",
    name: "Hamza Ali",
    role: "Plumber",
    status: "Active",
    location: "Cardiff",
    email: "hamza.ali@example.com",
    startDate: "2022-10-17",
  },
  {
    id: "01KG3GSE00C070YDQQ7Z21VMTR",
    name: "Isla Robertson",
    role: "Site supervisor",
    status: "Active",
    location: "Edinburgh",
    email: "isla.robertson@example.com",
    startDate: "2020-06-29",
  },
  {
    id: "01KGB7ZK00RNAE14MTFYBH4GX5",
    name: "Jack Evans",
    role: "Carpenter",
    status: "On leave",
    location: "Bristol",
    email: "jack.evans@example.com",
    startDate: "2021-08-02",
  },
  {
    id: "01KGJZ5R002GTBMH8JMEDVCW5B",
    name: "Kemi Adeyemi",
    role: "Surveyor",
    status: "Active",
    location: "Manchester",
    email: "kemi.adeyemi@example.com",
    startDate: "2024-04-15",
  },
  {
    id: "01KGTPBX000HKZ0MSA7EGMGBZ3",
    name: "Liam O'Brien",
    role: "Apprentice",
    status: "Active",
    location: "Belfast",
    email: "liam.obrien@example.com",
    startDate: "2025-01-06",
  },
];

export function findWorker(id: string | undefined): Worker | undefined {
  return workers.find((worker) => worker.id === id);
}

/** The workers whose name or role contains `query`, ignoring case. */
export function searchWorkers(query: string): Worker[] {
  const needle = query.trim().toLowerCase();
  return workers.filter((worker) =>
    [worker.name, worker.role].some((field) =>
      field.toLowerCase().includes(needle),
    ),
  );
}
