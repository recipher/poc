// The links SST's `Resource` holds, typed for every stage. SST's generated
// sst-env.d.ts types only the stage it last ran on, so it is gitignored and
// left out of the typecheck, and this file is kept by hand: add a link here
// when infra/ adds one (docs/development/secrets-and-infra.md#link-types).

declare module "sst" {
  export interface Resource {
    Auth0: {
      domain: string;
      shellClientId: string;
      type: "sst.sst.Linkable";
    };
    Auth0ClientId: {
      type: "sst.sst.Secret";
      value: string;
    };
    Auth0ClientSecret: {
      type: "sst.sst.Secret";
      value: string;
    };
    Auth0Domain: {
      type: "sst.sst.Secret";
      value: string;
    };
    Bus: {
      arn: string;
      name: string;
      type: "sst.sst.Linkable";
    };
    Credential: {
      publicKeys: string;
      type: "sst.sst.Linkable";
    };
    Files: {
      type: "sst.aws.React";
      url: string;
    };
    FilesAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    FilesDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    FilesErasureDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    FilesFga: {
      apiUrl: string;
      credentials?: {
        clientId: string;
        clientSecret: string;
        issuer: string;
      };
      modelId: string;
      storeId: string;
      type: "sst.sst.Linkable";
    };
    FilesRetentionDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    FilesStorage: {
      bucket: string;
      credentials?: { accessKeyId: string; secretAccessKey: string };
      endpoint?: string;
      region: string;
      type: "sst.sst.Linkable";
    };
    FilesStorageCheck: {
      keyArn: string;
      logGroup: string;
      planId: string;
      ruleName: string;
      type: "sst.sst.Linkable";
    };
    GatewayCredential: {
      audience: string;
      clientId: string;
      publicKeys: string;
      type: "sst.sst.Linkable";
    };
    HomeCredential: {
      clientId: string;
      publicKeys: string;
      type: "sst.sst.Linkable";
    };
    ImpersonationLookup: {
      clientId: string;
      clientSecret: string;
      domain: string;
      type: "sst.sst.Linkable";
    };
    ImpersonationRecord: {
      name: string;
      type: "sst.sst.Linkable";
    };
    Nudges: {
      topicPrefix: string;
      type: "sst.sst.Linkable";
    };
    NudgesSecret: {
      secret: string;
      type: "sst.sst.Linkable";
    };
    Realtime: {
      authorizer: string;
      endpoint: string;
      type: "sst.sst.Linkable";
    };
    SignOutRecord: {
      name: string;
      type: "sst.sst.Linkable";
    };
  }
}

import "sst";
export {};
