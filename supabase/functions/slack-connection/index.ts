import { slackConnection } from "./handler.mjs";

// The pilot is disabled unless the operator sets the workspace and tester allowlists.
Deno.serve(slackConnection({ env: (key: string) => Deno.env.get(key) }));
