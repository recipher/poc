/**
 * One origin for everything: Core at `/` and each sub-app under `/_apps/<app>`,
 * so Core's iframes are same-origin with the shell.
 */
export const router = new sst.aws.Router("Router");
