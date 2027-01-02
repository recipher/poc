// The links SST's `Resource` holds, typed for every stage. SST's generated
// sst-env.d.ts types only the stage it last ran on, so it is gitignored and
// left out of the typecheck, and this file is kept by hand: add a link here
// when infra/ adds one (docs/development/secrets-and-infra.md#link-types).

declare module "sst" {
  export interface Resource {
    Access: {
      type: "sst.aws.Nextjs";
      url: string;
    };
    AccessAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    AccessEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    AccessFailedEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    AccessManagement: {
      clientId: string;
      clientSecret: string;
      domain: string;
      type: "sst.sst.Linkable";
    };
    AccessSubscriber: {
      name: string;
      type: "sst.aws.Function";
    };
    Account: {
      type: "sst.aws.React";
      url: string;
    };
    AccountAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    AccountDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    AccountEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    AccountFailedEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    AccountSubscriber: {
      name: string;
      type: "sst.aws.Function";
    };
    Assistant: {
      type: "sst.sst.Linkable";
    };
    AssistantExpiryGrants: {
      type: "sst.sst.Linkable";
    };
    AssistantTable: {
      name: string;
      type: "sst.aws.Dynamo";
    };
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
      type: "sst.aws.Bus";
    };
    Connections: {
      externalAgents: { clientId: string; name: string }[];
      gateway: string;
      type: "sst.sst.Linkable";
    };
    Credential: {
      publicKeys: string;
      type: "sst.sst.Linkable";
    };
    CredentialSigner: {
      privateKey: string;
      type: "sst.sst.Linkable";
    };
    Entities: {
      type: "sst.sst.Linkable";
      url: string;
    };
    Fga: {
      apiUrl: string;
      modelId: string;
      storeId: string;
      type: "sst.sst.Linkable";
    };
    FgaWriter: {
      apiUrl: string;
      modelId: string;
      storeId: string;
      type: "sst.sst.Linkable";
    };
    Files: {
      type: "sst.sst.Linkable";
      url: string;
    };
    GatewayAuth: {
      audience: string;
      clientId: string;
      clientSecret: string;
      type: "sst.sst.Linkable";
    };
    GatewayCredential: {
      audience: string;
      clientId: string;
      publicKeys: string;
      type: "sst.sst.Linkable";
    };
    GatewayCredentialSigner: {
      privateKey: string;
      type: "sst.sst.Linkable";
    };
    Holidays: {
      type: "sst.sst.Linkable";
      url: string;
    };
    Home: {
      type: "sst.aws.React";
      url: string;
    };
    HomeAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    HomeCredentialSigner: {
      privateKey: string;
      type: "sst.sst.Linkable";
    };
    HomeDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    HomeEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    HomeFailedEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    HomeSubscriber: {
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
    GatewayFga: {
      apiUrl: string;
      modelId: string;
      storeId: string;
      type: "sst.sst.Linkable";
    };
    ImpersonationRecordWriter: {
      type: "sst.sst.Linkable";
    };
    ImpersonationTable: {
      name: string;
      type: "sst.aws.Dynamo";
    };
    Inbox: {
      type: "sst.aws.Nextjs";
      url: string;
    };
    InboxAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    InboxEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    InboxFailedEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    InboxFga: {
      apiUrl: string;
      modelId: string;
      storeId: string;
      type: "sst.sst.Linkable";
    };
    InboxSubscriber: {
      name: string;
      type: "sst.aws.Function";
    };
    Novu: {
      apiUrl: string;
      applicationIdentifier: string;
      email: boolean;
      secretKey: string;
      socketUrl: string;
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
    OwnerDefaultPassword: {
      type: "sst.sst.Secret";
      value: string;
    };
    Expenses: {
      type: "sst.sst.Linkable";
      url: string;
    };
    Payroll: {
      type: "sst.sst.Linkable";
      url: string;
    };
    Realtime: {
      authorizer: string;
      endpoint: string;
      type: "sst.aws.Realtime";
    };
    Service: {
      type: "sst.aws.React";
      url: string;
    };
    ServiceAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    ServiceDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    ServiceManagement: {
      clientId: string;
      clientSecret: string;
      domain: string;
      type: "sst.sst.Linkable";
    };
    ServiceRetentionDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    Settings: {
      type: "sst.aws.React";
      url: string;
    };
    SettingsAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    SettingsDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    SettingsEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    SettingsFailedEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    SettingsManagement: {
      clientId: string;
      clientSecret: string;
      domain: string;
      type: "sst.sst.Linkable";
    };
    SettingsSubscriber: {
      name: string;
      type: "sst.aws.Function";
    };
    Shell: {
      type: "sst.aws.React";
      url: string;
    };
    ShellAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    SignOutRecord: {
      name: string;
      type: "sst.sst.Linkable";
    };
    SignOutRecordWriter: {
      type: "sst.sst.Linkable";
    };
    SignOutTable: {
      name: string;
      type: "sst.aws.Dynamo";
    };
    Time: {
      type: "sst.sst.Linkable";
      url: string;
    };
    Track: {
      type: "sst.sst.Linkable";
      url: string;
    };
    Worker: {
      type: "sst.aws.React";
      url: string;
    };
    WorkerAuth: {
      clientId: string;
      clientSecret: string;
      cookieSecret: string;
      type: "sst.sst.Linkable";
    };
    WorkerDatabase: {
      database: string;
      host: string;
      password: string;
      port: number;
      ssl: boolean;
      type: "sst.sst.Linkable";
      user: string;
    };
    WorkerEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    WorkerFailedEvents: {
      type: "sst.aws.Queue";
      url: string;
    };
    WorkerSubscriber: {
      name: string;
      type: "sst.aws.Function";
    };
  }
}

import "sst";
export {};
