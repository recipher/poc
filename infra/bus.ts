// The stage's one EventBridge Bus, which Apps announce Events on when their
// records change (`@poc/events`). Each publishing App links it to its server
// and its outbox sweep. Real AWS even under `sst dev`, where it's the
// personal stage's own.

export const bus = new sst.aws.Bus("Bus");
