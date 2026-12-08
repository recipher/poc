// `SettingsCluster`'s link, which only `SettingsMigrator` reads. SST's generated
// `sst-env.d.ts` lists it only after a deploy, since under `sst dev` there's
// no cluster, so it's declared here too, exactly as SST generates an
// `sst.aws.Aurora`'s link, so the two declarations merge.

declare module "sst" {
  export interface Resource {
    SettingsCluster: {
      clusterArn: string;
      database: string;
      host: string;
      password: string;
      port: number;
      reader: string;
      secretArn: string;
      type: "sst.aws.Aurora";
      username: string;
    };
  }
}

export {};
