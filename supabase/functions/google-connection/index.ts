import { createGoogle } from "./google.js";
Deno.serve(createGoogle(name => Deno.env.get(name)).connection);
