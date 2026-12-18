import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

// Must run before any Zod schema is constructed in Zod v4 so trait/prototype
// copying preserves `.openapi(...)` on refined/piped schemas.
extendZodWithOpenApi(z);

export { z };
