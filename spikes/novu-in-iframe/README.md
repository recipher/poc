# Spike: Novu's Inbox session inside a Shell iframe

Throwaway, for the wayfinder ticket "Does Novu's Inbox session work inside a Shell iframe?". Never merged.

`localhost:4801` (the "Shell") frames `127.0.0.1:4802` (the "App"), a different site, so the frame is third-party. The App's page opens a Novu Inbox session against the EU region with either the HMAC `subscriberHash` (`?mode=hash`) or signed login tokens from its own `/token` (`?mode=token`), lists Notifications, then hears a triggered one over the socket.

```sh
cp .env.example .env   # fill in the Dev environment's keys
npm install
npm run spike          # starts both servers and runs Chromium, Firefox, WebKit with third-party cookies blocked
```

`npm run build && npm start` serves it for a look by hand.
