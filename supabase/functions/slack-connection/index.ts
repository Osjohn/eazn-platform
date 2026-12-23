import { slackConnection } from "./handler.mjs";
const pins: Record<string, string> = {
  EAZN_SLACK_APP_ORIGIN: "https://eazn.com.ng",
  EAZN_SLACK_CLIENT_ID: "9304696088498.12939853859106",
  EAZN_SLACK_SECOND_PILOT_USER: "d4569cc3-daaa-4aa1-8fb8-0735a4a4c226",
  EAZN_SLACK_SECOND_PILOT_TEAM_ID: "T0CTWR6J6GK",
  EAZN_SLACK_PILOT_TEAM_ID: "T098YLG2LEN",
};
Deno.serve(slackConnection({ env: (key: string) => pins[key] ?? Deno.env.get(key) }));
