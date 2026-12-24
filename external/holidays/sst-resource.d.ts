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
    GatewayCredential: {
      audience: string;
      clientId: string;
      publicKeys: string;
      type: "sst.sst.Linkable";
    };
    HolidayApiKey: {
      type: "sst.sst.Secret";
      value: string;
    };
    Holidays: {
      type: "sst.aws.React";
      url: string;
    };
    HolidaysAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    HolidaysDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    HolidaysFga: {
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
    HolidaysSync: {
      name: string;
      type: "sst.aws.Function";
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
    SignOutRecord: {
      name: string;
      type: "sst.sst.Linkable";
    };
  }
}

import "sst";
export {};
