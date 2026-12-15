import { createGoogle } from "../_shared/google.js";
Deno.serve(createGoogle(name => Deno.env.get(name)).connection);
