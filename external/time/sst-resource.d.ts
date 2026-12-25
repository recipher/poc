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
    Time: {
      type: "sst.aws.React";
      url: string;
    };
    TimeAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    TimeDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    TimeEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    TimeFailedEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    TimeFga: {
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
    TimeSubscriber: {
      name: string;
      type: "sst.aws.Function";
    };
  }
}

import "sst";
export {};
